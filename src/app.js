import "@fontsource-variable/noto-sans-kr";
import { Chess } from "chess.js";
import { parse, replay } from "./record.js";
import { evaluate, score } from "./evaluate.js";
import { explain } from "./explain.js";

const $ = (selector) => document.querySelector(selector);
const glyph = { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" };
let record = { start: new Chess().fen(), moves: [] };
let index = 0;
let game,
  targets = [],
  selected;

function clickSquare(square) {
  if (game.isGameOver()) return;
  let choice = targets.find((m) => m.to === square);
  if (choice) {
    if (choice.promotion) {
      const type = prompt(
        "승격할 기물을 선택하세요. q 퀸 / r 룩 / b 비숍 / n 나이트",
        "q",
      )
        ?.trim()
        .toLowerCase();
      choice = targets.find((m) => m.to === square && m.promotion === type);
      if (!choice) return;
    }
    const old = record.moves[index];
    if (old?.san !== choice.san) {
      if (old && !confirm("이 수 이후의 기보를 새 진행으로 교체할까요?"))
        return;
      record.moves.splice(index, Infinity, choice);
    }
    go(index + 1);
  } else {
    selected =
      selected !== square && game.get(square)?.color === game.turn()
        ? square
        : null;
    targets = selected ? game.moves({ square, verbose: true }) : [];
    board();
  }
}

function board() {
  $("#board").replaceChildren();
  const last = record.moves[index - 1];
  for (let i = 0; i < 64; i++) {
    const file = "abcdefgh"[i % 8],
      rank = 8 - Math.floor(i / 8);
    const square = file + rank,
      piece = game.get(square);
    const btn = document.createElement("button");
    btn.ariaLabel = square + (piece ? " " + piece.color + piece.type : "");
    btn.className = ((i % 8) + rank) % 2 ? "dark" : "light";
    if (last && [last.from, last.to].includes(square))
      btn.classList.add("recent");
    if (selected === square) btn.classList.add("selected");
    if (targets.some((m) => m.to === square)) btn.classList.add("target");
    btn.dataset.rank = file === "a" ? rank : "";
    btn.dataset.file = rank === 1 ? file : "";
    if (piece)
      btn.innerHTML =
        '<span class="' + piece.color + '">' + glyph[piece.type] + "︎</span>";
    btn.onclick = () => clickSquare(square);
    $("#board").append(btn);
  }
}

function go(n) {
  index = n;
  selected = null;
  targets = [];
  game = replay(record, n);
  const move = record.moves[n - 1];
  const data = explain(game, move, move && evaluate(new Chess(move.before)));
  board();
  $("#turn").textContent =
    data.result || (game.turn() === "w" ? "백" : "흑") + " 차례";
  $("#score").textContent = score(data.raw);
  $("#delta").textContent = move ? "이번 수 " + score(data.delta) : "시작 위치";
  $("#rows").innerHTML = data.rows
    .map(
      (row) =>
        "<details><summary>" +
        row.name +
        " <b>" +
        score(row.cp) +
        "</b></summary>" +
        (row.terms
          .map((t) => (t.cp > 0 ? "백 " : "흑 ") + t.label + " " + score(t.cp))
          .join(" · ") || "해당 없음") +
        "</details>",
    )
    .join("");
  $("#heading").textContent = move
    ? move.san + " 수의 효과"
    : "첫 수를 두어 보세요";
  $("#notes").replaceChildren();
  for (const note of move
    ? data.notes
    : [
        "기물을 선택한 뒤 표시된 칸을 누르세요. 양수는 백, 음수는 흑에게 유리합니다. 평가 항목을 누르면 각 칸의 점수를 볼 수 있습니다.",
      ]) {
    const p = document.createElement("p");
    p.textContent = note;
    $("#notes").append(p);
  }
  $("#position").textContent = n + " / " + record.moves.length;
  $("#first").disabled = $("#prev").disabled = !n;
  $("#last").disabled = $("#next").disabled = n === record.moves.length;
  const history = $("#history");
  history.textContent = record.moves.length ? "" : "아직 둔 수가 없습니다.";
  record.moves.forEach((m, i) => {
    const btn = document.createElement("button");
    btn.textContent =
      (m.color === "w"
        ? m.before.split(" ")[5] + ". "
        : i
          ? ""
          : m.before.split(" ")[5] + "... ") + m.san;
    if (i === n - 1) btn.className = "active";
    btn.onclick = () => go(i + 1);
    history.append(btn);
  });
  history.scrollTop = history.querySelector(".active")?.offsetTop || 0;
}
$("#first").onclick = () => go(0);
$("#prev").onclick = () => go(index - 1);
$("#next").onclick = () => go(index + 1);
$("#last").onclick = () => go(record.moves.length);
$("#reset").onclick = () => {
  if (record.moves.length && !confirm("기보를 지우고 새 판을 시작할까요?"))
    return;
  record = { start: new Chess().fen(), moves: [] };
  go(0);
};
const dialog = $("dialog");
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
go(0);
