import { Chess } from "chess.js";
import { parse, replay } from "./record.js";
import { evaluate, score } from "./evaluate.js";
import { explain, judge, winChance } from "./explain.js";
import { Engine, MODELS } from "./engine.js";
import { buildBook, lookup } from "./openings.js";
import { Position, uci } from "./position.js";
import { findTactics, MEANING } from "./tactics.js";
import { Graph } from "./graph.js";
import { Board } from "./board.js";

const $ = (selector) => document.querySelector(selector);
const FOCUS = { time: 5000, lines: 3 }; // 보고 있는 국면
const REVIEW = { time: 400, lines: 2 }; // 그래프용 나머지 국면. 유일수 판정에 차선수가 필요하다.
const LINE_LENGTH = 8;

let record = { start: new Chess().fen(), moves: [] };
let index = 0;
let game, data;
let model, // 분석에 쓰는 엔진
  focus, // 보고 있는 국면을 읽는다.
  review, // 나머지 국면을 읽는다.
  cache; // 진행 → 분석
const caches = Object.fromEntries(Object.keys(MODELS).map((name) => [name, new Map()]));
const opened = new Set(); // 펼쳐 둔 평가 기준
let book; // 국면 → 오프닝. 이름과 등급 표시에만 쓰며 첫 화면을 그린 뒤 만든다.
const board = new Board($("#board"), {
  movesFrom: (square) => game.moves({ square, verbose: true }),
  onMove: (move) => play(move),
});
const graph = new Graph($("#graph"), $("#tip"), (i) => go(i));

const uciMoves = (n) => record.moves.slice(0, n).map((m) => m.lan);
const keyOf = (n) => record.start + "|" + uciMoves(n).join(" ");
const text = ({ cp, mate }) =>
  mate ? (mate > 0 ? "+" : "−") + "M" + Math.abs(mate) : score(cp);
const numbered = (m, first) => {
  const number = m.before.split(" ")[5];
  return (m.color === "w" ? number + ". " : first ? number + "… " : "") + m.san;
};

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

const isError = (grade) => grade?.kind === "mistake" || grade?.kind === "blunder";
// 흔한 최선수와 좋은 수를 뺀 모든 등급은 기보와 보드에도 배지를 붙인다.
const isMarked = (grade) => grade && !["best", "good"].includes(grade.kind);
function badge(grade) {
  const node = element("i", "badge " + grade.kind, grade.mark);
  node.ariaLabel = grade.name;
  return node;
}

/* ---- 수 두기 ---- */

function play(move) {
  const old = record.moves[index];
  if (old?.san !== move.san) {
    if (old && !confirm("이 수 이후의 기보를 새 진행으로 교체할까요?")) return;
    record.moves.splice(index, Infinity, move);
  }
  go(index + 1);
}

/* ---- 엔진 ---- */

// 종국이면 탐색 없이 점수를 정한다.
function finished(g) {
  if (!g.isGameOver()) return null;
  const mated = g.isCheckmate();
  const cp = mated ? (g.turn() === "w" ? -10000 : 10000) : 0;
  return { depth: 0, done: true, lines: [{ cp, mate: 0, moves: [] }], over: mated ? "메이트" : "무승부" };
}

// 계산 중에는 더 깊은 기존 결과를 지키고, 세 수순 계산이 끝나면 항상 교체한다.
function store(key, result) {
  const old = cache.get(key);
  // 불러오지 못한 것을 기록해 되풀이해서 시도하지 않는다.
  if (result.failed) return cache.set(key, result);
  if (!result.lines.length || (!result.complete && old?.depth > result.depth)) return;
  cache.set(key, result);
}

function analyze() {
  const key = keyOf(index);
  const known = cache.get(key);
  focus.stop();
  const over = finished(game);
  if (over) cache.set(key, over);
  else if (!known?.complete)
    focus.analyze(record.start, uciMoves(index), FOCUS, (result) => {
      store(key, { ...result, complete: result.done });
      showEngine();
    });
  reviewNext();
}

// 그래프의 빈 자리를 뒤에서부터 채운다. 뒤 국면을 읽은 전치표가 앞 국면의 판단을 돕는다.
// 진행이 바뀌면 남은 결과는 버려진다.
function reviewNext() {
  if (review.busy) {
    if (review.key && uciLine().startsWith(review.key)) return;
    review.stop();
  }
  for (let n = record.moves.length; n >= 0; n--) {
    const key = keyOf(n);
    if (cache.has(key) || n === index) continue;
    const over = n === record.moves.length && finished(replay(record, n));
    if (over) {
      cache.set(key, over);
      continue;
    }
    review.key = key;
    review.analyze(record.start, uciMoves(n), REVIEW, (result) => {
      if (!result.done) return;
      store(key, result);
      showEngine();
      reviewNext();
    });
    return;
  }
}
const uciLine = () => keyOf(record.moves.length);

const facts = new Map(); // 수마다 변하지 않는 판정 재료
function factsOf(n) {
  const move = record.moves[n - 1];
  const key = move.before + move.lan;
  if (!facts.has(key)) {
    const pos = new Position(move.before);
    const legal = pos.legal();
    const played = legal.find((m) => uci(m) === move.lan);
    facts.set(key, { forced: legal.length === 1, fair: !!move.captured && pos.see(played) >= 0 });
  }
  const { forced, fair } = facts.get(key);
  // 되잡기와 손해 없는 포획은 교환에서 당연한 수다. 기물을 희생하는 포획은 남긴다.
  return { forced, exchange: fair || (!!move.captured && captureSquare(n) === move.to) };
}
// n번째 수를 두기 직전에 상대가 기물을 잡은 칸
const captureSquare = (n) => (record.moves[n - 2]?.captured ? record.moves[n - 2].to : undefined);

function verdict(n) {
  if (!model.explains) return null;
  const lines = cache.get(keyOf(n - 1))?.lines;
  const before = lines?.length ? lines : null,
    after = cache.get(keyOf(n))?.lines[0];
  const move = record.moves[n - 1];
  if (!move) return null;
  const known = { ...factsOf(n), book: !!lookup(book, move.after) };
  // 이론수와 강제수는 엔진을 기다리지 않고 정해진다.
  if (!known.book && !known.forced && (!before || !after)) return null;
  return { ...judge(move.color, move.lan, before, after?.cp, known), before: before?.[0], after };
}

// 지금까지 지나온 마지막 오프닝 이름
function openingName() {
  for (let n = index; n > 0; n--) {
    const entry = lookup(book, record.moves[n - 1].after);
    if (entry?.name) return entry.eco + " " + entry.name;
  }
  return "";
}

function tacticRow({ kind, text }, lead) {
  const row = element("div", "tactic");
  row.append(element("b", "", (lead ? lead + " " : "") + kind), element("span", "", text), element("small", "", MEANING[kind]));
  return row;
}

// 잘 둔 수는 그 수의 전술을, 아쉬운 수는 놓친 전술과 상대에게 허용한 전술을 보여 준다.
function tacticRows(grade) {
  const move = record.moves[index - 1];
  if (!move || !grade?.after) return [];
  const { before, after } = grade;
  if (!grade.bad)
    return findTactics(move.before, [move.lan, ...after.moves], { recapture: captureSquare(index) })
      .slice(0, 2)
      .map((t) => tacticRow(t));
  const missed = findTactics(move.before, before.moves, { plies: 3, recapture: captureSquare(index) })[0];
  const allowed = findTactics(move.after, after.moves, { plies: 3, recapture: move.captured && move.to })[0];
  return [missed && tacticRow(missed, "놓친"), allowed && tacticRow(allowed, "허용한")].filter(Boolean);
}

function sanLine(line) {
  const g = new Chess(game.fen());
  return line.moves.slice(0, LINE_LENGTH).map((m) => g.move(m));
}

/* ---- 표시 ---- */

function showEngine() {
  const result = cache.get(keyOf(index));
  const main = result?.lines[0];
  const value = !main ? (result?.failed ? "오류" : "…") : result.over === "메이트" ? "메이트" : text(main);
  const white = main ? winChance(main.cp * model.scale) : 50;
  $("#score").textContent = value;
  $("#leader").textContent = !main
    ? result?.failed ? "엔진을 불러오지 못했어요" : "계산 중"
    : Math.abs(main.cp) < 30
      ? "균형"
      : main.cp > 0
        ? "백 우세"
        : "흑 우세";
  $("#gauge i").style.width = white + "%";
  $("#gauge").ariaLabel = "백 예상 승률 " + Math.round(white) + "%";

  $("#reached").textContent = !model.explains && result?.depth ? "깊이 " + result.depth : "";

  // 평가치만 내는 엔진은 해석 부분을 건너뛴다.
  if (model.explains) showLines(result, main);
  showMove(value);
  showPoints();
}

// 최선 수순과 이론수
function showLines(result, main) {
  $("#lines").replaceChildren();
  $("#arrow").replaceChildren();
  $("#depth").textContent = result?.depth
    ? "깊이 " + result.depth + (focus.busy ? " · 계산 중" : "")
    : "";
  if (result?.over) $("#lines").append(element("p", "", data.result));
  else if (!main) $("#lines").append(element("p", "", "계산 중…"));
  else
    for (const line of result.lines) {
      const moves = sanLine(line);
      const row = element("div", "pv");
      const button = element("button", "", numbered(moves[0], true));
      button.ariaLabel = moves[0].san + " 두기";
      button.onclick = () => play(moves[0]);
      row.append(
        element("b", "", text(line)),
        button,
        element("span", "", moves.slice(1).map((m) => numbered(m)).join(" ")),
      );
      $("#lines").append(row);
      if (line === main) arrow(moves[0]);
    }
  if (main && !result.over) {
    const last = record.moves[index - 1];
    const plan = findTactics(game.fen(), main.moves, { plies: 5, recapture: last?.captured && last.to })[0];
    if (plan) $("#lines").append(tacticRow(plan, sanLine(main)[plan.ply].san));
  }
  const theory = [...(lookup(book, game.fen())?.moves || [])].sort((a, b) => b[1] - a[1]).slice(0, 4);
  $("#theory").replaceChildren();
  if (theory.length) $("#theory").append(element("small", "", "📖 이론수"));
  for (const [lan] of theory) {
    const m = new Chess(game.fen()).move(lan);
    const button = element("button", "", m.san);
    button.onclick = () => play(m);
    $("#theory").append(button);
  }
  $("#opening").textContent = openingName();

}

// 이번 수의 등급과 이유
function showMove(value) {
  const move = record.moves[index - 1];
  const grade = verdict(index);
  $("#heading").textContent = move ? numbered(move, true) : "첫 수를 두어 보세요!";
  if (grade) {
    const chip = element("span", "chip " + grade.kind);
    chip.append(badge(grade), grade.name);
    $("#heading").append(chip);
  }
  board.mark(move?.to, isMarked(grade) && badge(grade));
  const tactics = tacticRows(grade);
  const notes = move ? data.notes.slice(0, tactics.length ? 2 : 3) : ["기물을 누르고 표시된 칸을 누르면 돼요. 화살표가 최선수예요."];
  if (grade?.bad) {
    const best = new Chess(move.before).move(grade.before.moves[0]);
    notes.unshift(`${best.san}가 더 좋았어요 (${text(grade.before)} → ${value})`);
  }
  $("#notes").replaceChildren(...notes.map((n) => element("p", "", n)), ...tactics);

}

// 그래프와 기보 표시
function showPoints() {
  const cells = $("#history").querySelectorAll("button");
  const points = [];
  let ready = 0;
  for (let n = 0; n <= record.moves.length; n++) {
    const entry = cache.get(keyOf(n));
    const g = verdict(n),
      m = record.moves[n - 1];
    const cell = cells[n - 1];
    if (cell) {
      cell.querySelector(".badge")?.remove();
      if (isMarked(g)) cell.children[0].after(badge(g));
    }
    if (!entry?.lines.length) {
      points.push(null);
      ready += entry ? 1 : 0;
      continue;
    }
    ready++;
    const shown = entry.over || text(entry.lines[0]);
    points.push({
      cp: entry.lines[0].cp,
      text: shown,
      label: m ? numbered(m, true) + (g ? " · " + g.name : "") : "시작",
      error: isError(g) ? g.kind : "",
    });
    if (cell) cell.lastChild.textContent = shown;
  }
  graph.update(points, index);
  $("#progress").textContent =
    ready <= record.moves.length ? `분석 중 ${ready}/${record.moves.length + 1}` : "누르면 그 수로 이동";
}

function arrow(move) {
  const at = (s) => [s.charCodeAt(0) - 96.5, 8.5 - s[1]];
  const [x1, y1] = at(move.from),
    [x2, y2] = at(move.to);
  const length = Math.hypot(x2 - x1, y2 - y1),
    ux = (x2 - x1) / length,
    uy = (y2 - y1) / length;
  const bx = x2 - ux * 0.38,
    by = y2 - uy * 0.38;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const w = 0.08,
    h = 0.22;
  path.setAttribute(
    "d",
    "M" +
      [
        [x1 - uy * w, y1 + ux * w], [bx - uy * w, by + ux * w], [bx - uy * h, by + ux * h],
        [x2, y2],
        [bx + uy * h, by - ux * h], [bx + uy * w, by - ux * w], [x1 + uy * w, y1 - ux * w],
      ].map((p) => p.join(" ")).join("L") + "Z",
  );
  $("#arrow").replaceChildren(path);
}

function showCriteria() {
  const scale = Math.max(150, ...data.rows.map((r) => Math.abs(r.cp)));
  $("#static").textContent = score(data.raw);
  $("#rows").replaceChildren(
    ...data.rows.map((row) => {
      const details = element("details");
      const summary = element("summary");
      const bar = element("i", "bar " + (row.cp < 0 ? "black" : "white"));
      bar.style.width = (Math.abs(row.cp) / scale) * 50 + "%";
      const track = element("span", "track");
      track.append(bar);
      summary.append(
        element("span", "", row.name),
        track,
        element("b", "", score(row.cp)),
      );
      // 기물은 개수 차이로, 나머지는 영향이 큰 근거 세 개로 줄인다.
      const top =
        row === data.rows[0]
          ? material(row)
          : [...row.terms]
              .sort((a, b) => Math.abs(b.cp) - Math.abs(a.cp))
              .slice(0, 3)
              .map((t) => `${t.side} ${t.square} ${t.why || t.piece} ${score(t.cp)}`);
      details.append(summary, element("p", "", row.hint), element("p", "", top.join(" · ") || "해당 없음"));
      details.open = opened.has(row.name);
      details.ontoggle = () => (details.open ? opened.add(row.name) : opened.delete(row.name));
      return details;
    }),
  );
}

function material(row) {
  const count = {};
  for (const t of row.terms) count[t.piece] = (count[t.piece] || 0) + Math.sign(t.cp);
  const list = Object.entries(count)
    .filter(([, n]) => n)
    .map(([piece, n]) => `${n > 0 ? "백" : "흑"} ${piece} +${Math.abs(n)}`);
  return list.length ? list : ["양쪽이 같습니다"];
}

// 한 줄에 번호, 백의 수, 흑의 수를 놓는다.
function showHistory() {
  const history = $("#history");
  history.replaceChildren();
  $("#sides").hidden = !record.moves.length;
  if (!record.moves.length) history.append(element("p", "", "아직 둔 수가 없어요."));
  let row;
  record.moves.forEach((m, i) => {
    if (m.color === "w" || !i) {
      row = element("div", "turn");
      row.append(element("span", "", m.before.split(" ")[5]));
      if (m.color === "b") row.append(element("span", "", "…"));
      history.append(row);
    }
    const btn = element("button", i === index - 1 ? "active" : "");
    if (i === index - 1) btn.ariaCurrent = "true";
    btn.append(element("span", "", m.san), element("small", "", ""));
    btn.onclick = () => go(i + 1);
    row.append(btn);
  });
  const active = history.querySelector(".active");
  history.scrollTop = active ? active.offsetTop - history.clientHeight / 2 : 0;
}

function go(n) {
  const forward = n === index + 1;
  index = n;
  game = replay(record, n);
  const move = record.moves[n - 1];
  data = explain(game, move, move && evaluate(new Chess(move.before)));
  // 한 수 앞으로 갈 때만 기물이 미끄러진다. 분석에서는 포획 효과를 쓰지 않는다.
  if (forward) board.play(game, move, { effect: "none" });
  else board.set(game, move);
  $("#turn").textContent = data.result || (game.turn() === "w" ? "백" : "흑") + " 차례";
  showCriteria();
  $("#position").textContent = n + " / " + record.moves.length;
  $("#first").disabled = $("#prev").disabled = !n;
  $("#last").disabled = $("#next").disabled = n === record.moves.length;
  showHistory();
  analyze();
  showEngine();
}

$("#first").onclick = () => go(0);
$("#prev").onclick = () => go(index - 1);
$("#next").onclick = () => go(index + 1);
$("#last").onclick = () => go(record.moves.length);
document.addEventListener("keydown", (e) => {
  if ($("main[data-view=analysis]").hidden || e.target.matches("textarea") || $("dialog[open]")) return;
  if (e.key === "ArrowLeft" && index) go(index - 1);
  if (e.key === "ArrowRight" && index < record.moves.length) go(index + 1);
});
$("#turnaround").onclick = () => flip(!board.flipped);
$("#reset").onclick = () => {
  if (record.moves.length && !confirm("기보를 지우고 새 판을 시작할까요?")) return;
  record = { start: new Chess().fen(), moves: [] };
  go(0);
};
const dialog = $("#pgn");
$("#load").onclick = () => dialog.showModal();
$("#cancel").onclick = () => dialog.close();
$("#import").onclick = () => {
  try {
    record = parse($("textarea").value);
  } catch {
    $("#error").textContent = "PGN에서 유효한 경기를 읽지 못했습니다.";
    return;
  }
  $("#error").textContent = "";
  dialog.close();
  go(record.moves.length);
};
// 엔진을 바꾼다. 분석 결과는 엔진마다 따로 남는다.
function use(name) {
  focus?.close();
  review?.close();
  model = MODELS[name];
  focus = new Engine(name);
  review = new Engine(name);
  cache = caches[name];
  for (const [key, entry] of cache) if (entry.failed) cache.delete(key);
  $("main[data-view=analysis]").classList.toggle("plain", !model.explains);
}
$("#model").append(...Object.entries(MODELS).map(([name, { name: label }]) => new Option(label, name)));
$("#model").onchange = () => {
  use($("#model").value);
  board.mark();
  analyze();
  showEngine();
};
use("chesstrial");

function flip(flipped) {
  board.flip(flipped);
  $("#arrow").classList.toggle("flipped", flipped);
}
// 대국 기록을 받아 마지막 국면부터 분석한다. 기록이 없으면 하던 분석을 이어 간다.
export function open(next, flipped) {
  if (next) {
    record = { start: next.start, moves: [...next.moves] };
    flip(flipped);
  }
  index = -2;
  go(next ? record.moves.length : Math.min(record.moves.length, paused));
  if (!book)
    setTimeout(() => {
      book = buildBook();
      showEngine();
    });
}
// 화면을 떠나면 계산을 멈춘다.
let paused = 0;
export function leave() {
  paused = Math.max(0, index);
  focus.stop();
  review.stop();
}
