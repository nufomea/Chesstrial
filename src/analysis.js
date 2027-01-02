import { Chess } from "chess.js";
import { parse, replay } from "./record.js";
import { evaluate, score } from "./evaluate.js";
import { explain, judge, winChance } from "./explain.js";
import { Engine, MODELS } from "./engine.js";
import { buildBook, lookup } from "./openings.js";
import { Position, uci } from "./position.js";
import { findTactics, isSacrifice, MEANING } from "./tactics.js";
import { Graph } from "./graph.js";
import { Board } from "./board.js";
import { Tree, movesTo } from "./tree.js";
import { sound } from "./sound.js";
import { tune } from "./tune.js";
import { calm } from "./settings.js";

const $ = (selector) => document.querySelector(selector);
const FOCUS = { time: 5000, lines: 3 }; // 보고 있는 국면
const REVIEW = { time: 400, lines: 2 }; // 그래프용 나머지 국면. 유일수 판정에 차선수가 필요하다.
const LINE_LENGTH = 8;
// 한 국면을 읽는 최대 시간(초). 나머지 국면은 그 8%를 쓰되 너무 얕아지지 않게 한다.
const BUDGET = "chesstrial-analysis";
function allow(seconds) {
  FOCUS.time = seconds * 1000;
  REVIEW.time = Math.max(300, seconds * 80);
}

let tree = new Tree(new Chess().fen());
let line = tree.line(); // 보고 있는 수순의 마디들. line[0]은 시작 국면이다.
let current = null; // 보고 있는 마디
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
const graph = new Graph($("#graph"), $("#tip"), (i) => go(line[i]));

const uciMoves = (node) => movesTo(node).map((m) => m.lan);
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

// 그래프에 점으로 찍는 등급
const PLOTTED = ["brilliant", "only", "mistake", "blunder"];
function badge(grade) {
  const node = element("i", "badge " + grade.kind, grade.mark);
  node.ariaLabel = grade.name;
  return node;
}

/* ---- 수 두기 ---- */

// 본 수순에 없는 수는 만약의 수순으로 갈라진다.
function play(move) {
  go(tree.add(current, move));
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
  // 다 읽은 결과에는 들인 시간을 적어, 시간을 늘리면 다시 읽게 한다.
  const spent = Math.max(old?.spent || 0, result.done ? result.time : 0);
  if (!result.lines.length || (!result.complete && old?.depth > result.depth)) return old && (old.spent = spent);
  cache.set(key, { ...result, spent });
}
const enough = (entry, time) => !!entry && (entry.failed || entry.over || entry.spent >= time);

function analyze() {
  const { key } = current;
  const known = cache.get(key);
  focus.stop();
  const over = finished(game);
  if (over) cache.set(key, over);
  else if (!enough(known, FOCUS.time)) {
    const { time } = FOCUS;
    focus.analyze(tree.start, uciMoves(current), FOCUS, (result) => {
      store(key, { ...result, complete: result.done, time });
      showEngine();
    });
  }
  reviewNext();
}

// 그래프의 빈 자리를 뒤에서부터 채운다. 뒤 국면을 읽은 전치표가 앞 국면의 판단을 돕는다.
// 보고 있는 수순을 먼저, 본 수순을 그다음에 채운다.
function reviewNext() {
  const queue = [...line].reverse().concat(tree.line().reverse());
  if (review.busy) {
    if (queue.some((n) => n.key === review.key)) return;
    review.stop();
  }
  for (const node of queue) {
    const { key } = node;
    if (enough(cache.get(key), REVIEW.time) || node === current) continue;
    const moves = movesTo(node);
    const over = !node.children.length && finished(replay({ start: tree.start, moves }, moves.length));
    if (over) {
      cache.set(key, over);
      continue;
    }
    review.key = key;
    const { time } = REVIEW;
    review.analyze(tree.start, uciMoves(node), REVIEW, (result) => {
      if (!result.done) return;
      store(key, { ...result, time });
      showEngine();
      reviewNext();
    });
    return;
  }
}

const facts = new Map(); // 수마다 변하지 않는 판정 재료
function factsOf(node) {
  const { move } = node;
  const key = move.before + move.lan;
  if (!facts.has(key)) {
    const pos = new Position(move.before);
    const legal = pos.legal();
    const played = legal.find((m) => uci(m) === move.lan);
    facts.set(key, { forced: legal.length === 1, fair: !!move.captured && pos.see(played) >= 0 });
  }
  const { forced, fair } = facts.get(key);
  // 되잡기와 손해 없는 포획은 교환에서 당연한 수다. 기물을 희생하는 포획은 남긴다.
  return { forced, exchange: fair || (!!move.captured && captureSquare(node) === move.to) };
}
// 이 수를 두기 직전에 상대가 기물을 잡은 칸
const captureSquare = ({ parent }) => (parent.move?.captured ? parent.move.to : undefined);

const sacrifices = new Map();
function sacrificed({ before, lan }) {
  const key = before + lan;
  if (!sacrifices.has(key)) sacrifices.set(key, isSacrifice(before, lan));
  return sacrifices.get(key);
}
// 상대의 최선의 응수가 되잡기나 손해 없는 포획이면 누구나 찾는 수로 본다.
function obvious({ after, captured, to }, lan) {
  const pos = new Position(after);
  const reply = pos.legal().find((m) => uci(m) === lan);
  const square = lan.slice(2, 4);
  return new Chess(after).get(square) ? (captured && square === to) || pos.see(reply) >= 0 : false;
}
// 얕게 읽은 점수는 출렁이므로 탁월수를 가리지 않는다.
const settled = (entry) => entry?.done || entry?.depth >= 8;
// 같은 기준으로 등급을 매기도록 점수를 기본 엔진의 단위로 맞춘다. 메이트는 그대로 둔다.
const level = (cp) => (Math.abs(cp) >= 10000 ? cp : cp * model.scale);

const mating = (entry, color) => (entry?.lines[0]?.cp ?? 0) * (color === "w" ? 1 : -1) >= 10000;

function verdict(node) {
  const { move, parent } = node;
  if (!move) return null;
  const was = cache.get(parent.key),
    now = cache.get(node.key);
  const before = was?.lines.length ? was.lines : null,
    after = now?.lines[0];
  const lift = (lines) => lines?.map((l) => ({ ...l, cp: level(l.cp) }));
  const known = {
    ...factsOf(node),
    sight: was?.glance && lift([was.glance])[0],
    chasing: mating(parent.parent && cache.get(parent.parent.key), move.color),
    found: was?.glance?.moves[0] === move.lan,
    instant: was?.glance?.instant === move.lan,
    replies: lift(now?.lines),
    glance: now?.glance && lift([now.glance])[0],
    obvious: () => obvious(move, after.moves[0]),
    mate: move.san.endsWith("#"),
    book: !!lookup(book, move.after),
    sacrifice: () => sacrificed(move),
    settled: settled(was) && settled(now),
  };
  // 체크메이트, 이론수, 강제수는 엔진을 기다리지 않고 정해진다.
  if (!known.mate && !known.book && !known.forced && (!before || !after)) return null;
  return { ...judge(move.color, move.lan, lift(before), after && level(after.cp), known), before: before?.[0], after };
}

// 지금까지 지나온 마지막 오프닝 이름
function openingName() {
  for (let node = current; node.move; node = node.parent) {
    const entry = lookup(book, node.move.after);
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
  const { move } = current;
  if (!move || !grade?.after) return [];
  const { before, after } = grade;
  if (!grade.bad)
    return findTactics(move.before, [move.lan, ...after.moves], { recapture: captureSquare(current) })
      .slice(0, 2)
      .map((t) => tacticRow(t));
  const missed = findTactics(move.before, before.moves, { plies: 3, recapture: captureSquare(current) })[0];
  const allowed = findTactics(move.after, after.moves, { plies: 3, recapture: move.captured && move.to })[0];
  return [missed && tacticRow(missed, "놓친"), allowed && tacticRow(allowed, "허용한")].filter(Boolean);
}

function sanLine(best) {
  const g = new Chess(game.fen());
  return best.moves.slice(0, LINE_LENGTH).map((m) => g.move(m));
}

/* ---- 표시 ---- */

function showEngine() {
  const result = cache.get(current.key);
  const main = result?.lines[0];
  const value = !main ? (result?.failed ? "오류" : "…") : result.over === "메이트" ? "메이트" : text(main);
  const white = main ? winChance(level(main.cp)) : 50;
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

  showLines(result, main);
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
    for (const best of result.lines) {
      const moves = sanLine(best);
      const row = element("div", "pv");
      const button = element("button", "", numbered(moves[0], true));
      button.ariaLabel = moves[0].san + " 두기";
      button.onclick = () => play(moves[0]);
      row.append(
        element("b", "", text(best)),
        button,
        element("span", "", moves.slice(1).map((m) => numbered(m)).join(" ")),
      );
      $("#lines").append(row);
      if (best === main) arrow(moves[0]);
    }
  if (model.explains && main && !result.over) {
    const last = current.move;
    const plan = findTactics(game.fen(), main.moves, { plies: 5, recapture: last?.captured && last.to })[0];
    if (plan) $("#lines").append(tacticRow(plan, sanLine(main)[plan.ply].san));
  }
  const theory = [...(lookup(book, game.fen())?.moves || [])].sort((a, b) => b[1] - a[1]).slice(0, 4);
  $("#theory").replaceChildren();
  if (theory.length) {
    const label = element("small", "", " 이론수");
    label.prepend(badge({ kind: "book", mark: "/", name: "이론수" }));
    $("#theory").append(label);
  };
  for (const [lan] of theory) {
    const m = new Chess(game.fen()).move(lan);
    const button = element("button", "", m.san);
    button.onclick = () => play(m);
    $("#theory").append(button);
  }
  $("#opening").textContent = openingName();
}

// 탁월수와 유일수는 기물이 도착했을 때 기호의 색으로 파동을 일으킨다.
// 등급이 늦게 정해지면 그때 일으키고, 한 번 볼 때마다 한 번만 한다.
const CHEERS = { brilliant: "#14a89a", only: "#3d8df0" }; // analysis.css의 .badge와 같은 색
let waiting = null; // 아직 파동을 일으키지 않은 마디
let arrived = false;
function cheer(grade) {
  if (!arrived || waiting !== current || !CHEERS[grade?.kind]) return;
  waiting = null;
  if (!calm) board.pulse(current.move.to, CHEERS[grade.kind]);
}

// 이번 수의 등급과 이유
function showMove(value) {
  const { move } = current;
  const grade = verdict(current);
  $("#heading").textContent = move ? numbered(move, true) : "첫 수를 두어 보세요!";
  if (grade) {
    const chip = element("span", "chip " + grade.kind);
    chip.append(badge(grade), grade.name);
    $("#heading").append(chip);
  }
  board.mark(move?.to, grade && badge(grade));
  cheer(grade);
  // 전술과 평가 변화는 해석이 되는 엔진에서만 설명한다.
  const tactics = model.explains ? tacticRows(grade) : [];
  const notes = move ? (model.explains ? data.notes.slice(0, tactics.length ? 2 : 3) : []) : ["기물을 누르고 표시된 칸을 누르면 돼요. 화살표가 최선수예요."];
  if (grade?.why === "sacrifice") notes.unshift("기물을 내주고도 좋은 수예요");
  if (grade?.why === "mate") notes.unshift("찾기 어려운 메이트 수순을 찾았어요");
  if (grade?.why === "missed") notes.unshift(`${Math.abs(grade.before.mate)}수 메이트를 놓쳤어요`);
  if (grade?.why === "rise") notes.unshift(`평가를 크게 끌어올렸어요 (${text(grade.before)} → ${value})`);
  if (grade?.why === "trap") {
    const reply = new Chess(move.after).move(grade.after.moves[0]);
    notes.unshift(`상대가 ${reply.san}를 찾지 못하면 좋아져요`);
  }
  if (grade?.why === "tempting") notes.unshift("얼핏 좋아 보였지만 깊이 읽으면 손해예요");
  if (grade?.bad) {
    const best = new Chess(move.before).move(grade.before.moves[0]);
    notes.unshift(`${best.san}가 더 좋았어요 (${text(grade.before)} → ${value})`);
  }
  $("#notes").replaceChildren(...notes.map((n) => element("p", "", n)), ...tactics);
}

// 마디의 그래프 점. 분석 전이면 null
function point(node, grade) {
  const entry = cache.get(node.key);
  if (!entry?.lines.length) return null;
  return {
    cp: entry.lines[0].cp,
    text: entry.over || text(entry.lines[0]),
    label: node.move ? numbered(node.move, true) + (grade ? " · " + grade.name : "") : "시작",
    mark: PLOTTED.includes(grade?.kind) ? grade.kind : "",
  };
}

// 그래프와 기보 표시
function showPoints() {
  const points = new Map();
  for (const node of tree.all()) {
    const grade = verdict(node);
    points.set(node, point(node, grade));
    const cell = cells.get(node);
    if (!cell) continue;
    cell.querySelector(".badge")?.remove();
    if (grade) cell.children[0].after(badge(grade));
    cell.lastChild.textContent = points.get(node)?.text || "";
  }
  const branched = !line.at(-1).main;
  graph.update(line.map((n) => points.get(n)), current.ply, branched ? tree.line().map((n) => points.get(n)) : []);
  $("#compared").hidden = !branched;
  const ready = line.filter((n) => enough(cache.get(n.key), REVIEW.time) || (n === current && cache.has(n.key))).length;
  $("#progress").textContent = ready < line.length ? `분석 중 ${ready}/${line.length}` : "누르면 그 수로 이동";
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

const cells = new Map(); // 마디 → 기보의 단추
function cell(node, label) {
  const button = element("button", node === current ? "active" : "");
  if (node === current) button.ariaCurrent = "true";
  button.append(element("span", "", label), element("small", "", ""));
  button.onclick = () => go(node);
  cells.set(node, button);
  return button;
}

// 만약의 수순 하나. 그 안에서 다시 갈라진 수순은 안쪽에 넣는다.
function branch(first) {
  const box = element("div", "branch");
  const erase = element("button", "erase", "×");
  box.append(element("b", "", "만약"), erase);
  const inner = [];
  for (let node = first; node; node = node.children[0]) {
    box.append(cell(node, numbered(node.move, node === first)));
    inner.push(...node.children.slice(1).map(branch));
  }
  erase.ariaLabel = numbered(first.move, true) + " 가지 지우기";
  erase.onclick = () => {
    const inside = tree.all(first).includes(current);
    const kept = inside ? first.parent : current;
    tree.remove(first);
    go(kept);
  };
  box.append(...inner);
  return box;
}

// 한 줄에 번호, 백의 수, 흑의 수를 놓고, 갈라진 수순은 대신한 수의 아래에 붙인다.
function showHistory() {
  const history = $("#history");
  const top = history.scrollTop;
  history.replaceChildren();
  cells.clear();
  const main = tree.line().slice(1);
  const ifs = (parent) => parent.children.filter((c) => !c.main).map(branch);
  $("#sides").hidden = !main.length;
  if (!main.length) history.append(element("p", "", "아직 둔 수가 없어요."));
  let row,
    waiting = [];
  for (const node of main) {
    const { move } = node;
    if (move.color === "w" || !row) {
      history.append(...waiting);
      waiting = [];
      row = element("div", "turn");
      row.append(element("span", "", move.before.split(" ")[5]));
      if (move.color === "b") row.append(element("span", "", "…"));
      history.append(row);
    }
    row.append(cell(node, move.san));
    waiting.push(...ifs(node.parent));
  }
  history.append(...waiting, ...ifs(main.at(-1) || tree.root));
  history.scrollTop = top;
  const active = cells.get(current);
  if (!active) return (history.scrollTop = 0);
  // 보이지 않을 때만 스크롤한다.
  const view = history.getBoundingClientRect(),
    at = active.getBoundingClientRect();
  if (at.top < view.top || at.bottom > view.bottom) history.scrollTop += at.top - view.top - view.height / 2;
}

// 마디의 국면을 보여 준다. 보고 있던 수순 안이면 그 수순을 유지한다.
function go(node) {
  const from = current;
  current = node;
  // 지워진 가지가 남지 않도록 수순을 다시 읽는다.
  const last = line.at(-1);
  line = tree.line(line.includes(node) && tree.all(node).includes(last) ? last : node);
  const moves = movesTo(node);
  const { move } = node;
  game = replay({ start: tree.start, moves }, moves.length);
  data = explain(game, move, move && evaluate(new Chess(move.before)));
  // 이웃한 수로 갈 때만 기물이 미끄러진다. 분석에서는 이동과 포획 효과를 쓰지 않는다.
  // 수를 되돌릴 때는 파동을 일으키지 않는다.
  waiting = node === from || (from && node.ply < from.ply) ? null : node;
  arrived = false;
  const land = () => {
    if (current !== node) return;
    arrived = true;
    cheer(verdict(node));
  };
  if (from && node.parent === from) board.play(game, move, { effect: "none", walk: "none" }).then(land);
  else if (from?.parent === node) board.back(game, from.move, move);
  else board.set(game, move), setTimeout(land, 60);
  if (from && node.ply < from.ply) sound("back");
  $("#turn").textContent = data.result || (game.turn() === "w" ? "백" : "흑") + " 차례";
  showCriteria();
  $("#position").textContent = node.ply + " / " + (line.length - 1);
  $("#first").disabled = $("#prev").disabled = !node.ply;
  $("#undo").disabled = !node.ply;
  $("#last").disabled = $("#next").disabled = node === line.at(-1);
  const first = line.find((n) => !n.main);
  $("#variation").hidden = !first;
  if (first) $("#variation span").textContent = "만약의 수순 · " + numbered(first.move, true);
  showHistory();
  analyze();
  showEngine();
}

$("#first").onclick = () => go(tree.root);
$("#prev").onclick = () => go(current.parent);
$("#next").onclick = () => go(line[current.ply + 1]);
$("#last").onclick = () => go(line.at(-1));
// 갈라진 자리로 돌아가 본 수순을 본다.
$("#return").onclick = () => {
  const { parent } = line.find((n) => !n.main);
  line = tree.line(parent);
  go(parent);
};
// 보고 있는 수와 그 뒤를 지우고 그 자리에서 다시 둔다.
$("#undo").onclick = () => {
  const node = current;
  const count = tree.all(node).length - 1;
  if (count && !confirm(`${numbered(node.move, true)}와 그 뒤의 ${count}수를 지울까요?`)) return;
  tree.remove(node);
  go(node.parent);
};
document.addEventListener("keydown", (e) => {
  if ($("main[data-view=analysis]").hidden || e.target.matches("textarea") || $("dialog[open]")) return;
  if (e.key === "ArrowLeft" && current.parent) go(current.parent);
  if (e.key === "ArrowRight" && line[current.ply + 1]) go(line[current.ply + 1]);
});
$("#turnaround").onclick = () => flip(!board.flipped);
$("#reset").onclick = () => {
  if (tree.root.children.length && !confirm("기보를 지우고 새 판을 시작할까요?")) return;
  load(new Tree(new Chess().fen()));
};
// 다른 기보를 열고 마지막 국면을 보여 준다.
function load(next) {
  tree = next;
  current = null;
  line = tree.line();
  go(line.at(-1));
}
// 보고 있는 수순을 PGN으로 복사한다. 표준 시작 국면이면 수순만, 아니면 시작 국면도 적는다.
$("#export").onclick = async () => {
  const button = $("#export");
  const moves = line.slice(1).map((n) => n.move);
  const played = replay({ start: tree.start, moves }, moves.length);
  if (played.isCheckmate()) played.setHeader("Result", played.turn() === "w" ? "0-1" : "1-0");
  else if (played.isGameOver()) played.setHeader("Result", "1/2-1/2");
  const pgn = played.pgn().split("\n").filter((row) => !/^\[\w+ "[?.]*"\]$/.test(row) && !/^\[Result /.test(row)).join("\n").trim();
  try {
    if (!moves.length) throw new Error("빈 기보");
    await navigator.clipboard.writeText(pgn);
    button.textContent = "복사했어요";
  } catch {
    button.textContent = moves.length ? "복사하지 못했어요" : "둔 수가 없어요";
  }
  setTimeout(() => (button.textContent = "PGN 복사"), 1600);
};
const dialog = $("#pgn");
$("#load").onclick = () => dialog.showModal();
$("#cancel").onclick = () => dialog.close();
$("#import").onclick = () => {
  let record;
  try {
    record = parse($("textarea").value);
  } catch {
    $("#error").textContent = "PGN에서 유효한 경기를 읽지 못했습니다.";
    return;
  }
  $("#error").textContent = "";
  dialog.close();
  load(new Tree(record.start, record.moves));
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
const budget = tune($("#budget"), (seconds) => {
  allow(seconds);
  try {
    localStorage.setItem(BUDGET, String(seconds));
  } catch {
    // 저장하지 못해도 이번 분석에는 적용한다.
  }
  // 새 시간으로 모자란 국면만 다시 읽는다.
  review.stop();
  analyze();
  showEngine();
});
try {
  budget.set(localStorage.getItem(BUDGET) ?? "");
} catch {
  // 저장된 값을 못 읽으면 기본값을 쓴다.
}
allow(budget.read());
use("chesstrial");

function flip(flipped) {
  board.flip(flipped);
  $("#arrow").classList.toggle("flipped", flipped);
}
// 대국 기록을 받아 마지막 국면부터 분석한다. 기록이 없으면 하던 분석을 이어 간다.
export function open(next, flipped) {
  const key = next && next.start + "|" + next.moves.map((m) => m.lan).join(" ");
  // 같은 대국을 다시 열면 만들어 둔 만약의 수순을 지킨다.
  if (next && !(tree.fixed && tree.line().at(-1).key === key)) {
    flip(flipped);
    load(new Tree(next.start, next.moves));
  } else {
    const node = current || tree.root;
    current = null;
    go(node);
  }
  if (!book)
    setTimeout(() => {
      book = buildBook();
      showEngine();
    });
}
// 화면을 떠나면 계산을 멈춘다.
export function leave() {
  focus.stop();
  review.stop();
}
