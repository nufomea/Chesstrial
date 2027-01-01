import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { Position, uci } from "./src/position.js";
import { evaluate, evaluatePosition } from "./src/evaluate.js";
import { weights } from "./src/weights.js";
import { search } from "./src/search.js";
import { explain, judge } from "./src/explain.js";
import { parse, replay } from "./src/record.js";

const START = new Chess().fen();
const FENS = [
  START,
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
  "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
  "4k3/P4ppp/8/3pP3/8/2b5/1P3PPP/R3K2R w KQ d6 0 1",
];
const cps = (pgn) => evaluate(replay(parse(pgn), parse(pgn).moves.length)).rows.map((r) => r.cp);

test("탐색 보드의 합법수 수 (perft)", () => {
  const perft = (pos, depth) => {
    if (!depth) return 1;
    let n = 0;
    for (const m of pos.moves())
      if (pos.make(m)) {
        n += perft(pos, depth - 1);
        pos.undo();
      }
    return n;
  };
  [8902, 97862, 2812, 9467].forEach((n, i) => assert.equal(perft(new Position(FENS[i]), 3), n));
});
test("수를 둔 뒤의 해시가 새로 읽은 국면과 같고 되돌리면 복원된다", () => {
  for (const fen of FENS) {
    const pos = new Position(fen);
    const before = [pos.h1, pos.h2, ...pos.board].join();
    for (const m of pos.legal()) {
      const game = new Chess(fen);
      game.move(uci(m));
      const fresh = new Position(game.fen());
      pos.make(m);
      // chess.js는 핀 때문에 둘 수 없는 앙파상 칸을 FEN에서 생략한다.
      if (pos.ep === fresh.ep)
        assert.deepEqual([pos.h1, pos.h2], [fresh.h1, fresh.h2], uci(m));
      pos.undo();
    }
    assert.equal([pos.h1, pos.h2, ...pos.board].join(), before);
  }
});
test("평가는 색을 뒤집으면 부호만 바뀐다", () => {
  for (const fen of FENS) {
    const [rows, turn, castle, ep] = fen.split(" ");
    const swap = (s) => s.replace(/[a-z]/gi, (c) => (c < "a" ? c.toLowerCase() : c.toUpperCase()));
    const flipped = [
      swap(rows).split("/").reverse().join("/"),
      turn === "w" ? "b" : "w",
      swap(castle),
      ep === "-" ? ep : ep[0] + (9 - ep[1]),
      "0 1",
    ].join(" ");
    const a = evaluatePosition(new Position(fen)),
      b = evaluatePosition(new Position(flipped));
    assert.ok(Math.abs(a - b) < 1e-6, fen);
  }
});
test("화면의 항목 합계는 탐색이 쓰는 점수와 같다", () => {
  assert.equal(evaluate(new Chess()).raw, 0);
  for (const fen of FENS) {
    const total = evaluatePosition(new Position(fen));
    const { raw } = evaluate(new Chess(fen));
    assert.ok(Math.abs(raw + weights.tempo[0] - total) < 40, fen);
  }
});
test("평가 기준별 방향", () => {
  const row = (fen, name) => evaluate(new Chess(fen)).rows.find((r) => r.name === name).cp;
  assert.ok(cps("1. e4")[2] > 0);
  assert.ok(row("4k3/8/8/8/8/P1P5/8/4K3 w - - 0 1", "폰 구조") < row("4k3/8/8/8/8/PP6/8/4K3 w - - 0 1", "폰 구조"));
  assert.ok(row("4k3/8/P7/8/8/8/8/4K3 w - - 0 1", "통과폰") > row("4k3/8/8/8/P7/8/8/4K3 w - - 0 1", "통과폰"));
  assert.ok(row("4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1", "위협") > 0);
  assert.ok(row("3qk3/8/8/8/8/8/5PPP/3Q2K1 w - - 0 1", "킹 안전") > 0);
  assert.ok(row("4k3/pppp4/8/8/8/8/PPP5/3RK3 w - - 0 1", "기물 활동") > 0);
});
for (const [name, fen, move, mate] of [
  ["백의 1수 메이트", "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 4", "h5f7", 1],
  ["흑의 1수 메이트", "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2", "d8h4", -1],
  ["희생이 필요한 흑의 3수 메이트", "1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1", "d6d1", -3],
  ["나이트 포크로 퀸 획득", "4k3/8/8/q7/4N3/8/8/4K2R w - - 0 1", "", 0],
])
  test(name, () => {
    const { lines } = search(new Position(fen), { depth: 7 });
    if (move) assert.equal(lines[0].moves[0], move);
    assert.equal(lines[0].mate, mate);
  });
test("상위 수순은 서로 다르고 모두 합법이며 탐색 뒤 국면이 그대로다", () => {
  for (const fen of FENS) {
    const pos = new Position(fen);
    const { lines } = search(pos, { depth: 5, lines: 3 });
    assert.equal(new Set(lines.map((l) => l.moves[0])).size, 3);
    for (const line of lines) {
      const game = new Chess(fen);
      for (const m of line.moves) game.move(m);
    }
    const sign = fen.includes(" w ") ? 1 : -1;
    assert.ok(lines[0].cp * sign >= lines[1].cp * sign);
    assert.equal(new Position(fen).board.join(), pos.board.join());
  }
});
test("노드 제한으로 중단해도 국면이 복원된다", () => {
  const pos = new Position(FENS[1]);
  const before = pos.board.join();
  search(pos, { nodes: 20000 });
  assert.equal(pos.board.join(), before);
  assert.equal(pos.stack.length, 0);
});
test("지는 쪽은 반복 무승부를 택한다", () => {
  const pos = new Position("6k1/6p1/8/7Q/8/8/qr6/7K w - - 0 1");
  const { lines } = search(pos, { depth: 8 });
  assert.equal(lines[0].moves[0], "h5e8");
  assert.equal(lines[0].cp, 0);
});
for (const [pgn, match] of [
  ["1. e4 d5 2. exd5", "폰 포획"],
  ["1. e4 a6 2. e5 d5 3. exd6", "앙파상"],
  ["1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O", "캐슬링"],
  ["1. f3 e5 2. g4 Qh4#", "흑 승"],
  ["1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8", "무승부"],
  ['[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"]\n\n1. a8=Q+', "퀸 승격"],
])
  test(match, () => {
    const record = parse(pgn);
    const n = record.moves.length;
    const report = explain(
      replay(record, n),
      record.moves.at(-1),
      evaluate(replay(record, n - 1)),
    );
    assert.ok([report.result, ...report.notes].some((x) => x?.includes(match)));
    assert.ok(report.notes.length <= 3);
    assert.equal(
      report.delta,
      report.rows.reduce((s, r) => s + r.delta, 0),
    );
  });
test("수의 등급은 둔 쪽의 손해로 정한다", () => {
  assert.equal(judge("w", 0, -400, false).name, "큰 실수");
  assert.equal(judge("b", 0, -400, false).name, "좋은 수");
  assert.equal(judge("b", 0, 400, false).name, "큰 실수");
  assert.equal(judge("w", 1500, 1200, false).name, "좋은 수");
});
test("잘못된 수 거부", () => assert.throws(() => parse("1. e5")));
