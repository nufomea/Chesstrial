import { readFileSync } from "node:fs";
import createDolus from "./src/dolus/dolus.js";
import { Tree, movesTo } from "./src/tree.js";
import { pick } from "./src/engine.js";
import { Match } from "./src/match.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { Position, uci } from "./src/position.js";
import { evaluate, evaluatePosition } from "./src/evaluate.js";
import { weights } from "./src/weights.js";
import { glance, search } from "./src/search.js";
import { explain, judge } from "./src/explain.js";
import { buildBook, lookup } from "./src/openings.js";
import { findTactics, isSacrifice, MEANING } from "./src/tactics.js";
import { parse, replay } from "./src/record.js";

const START = new Chess().fen();
const FENS = [
  START,
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
  "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
  "4k3/P4ppp/8/3pP3/8/2b5/1P3PPP/R3K2R w KQ d6 0 1",
];
const pvFen = (fen, moves) => {
  const game = new Chess(fen);
  for (const move of moves.split(" ").filter(Boolean)) game.move(move);
  return game.fen();
};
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
const lines = (...cps) => cps.map((cp, i) => ({ cp, moves: [["a", "b", "c"][i]] }));
const grade = (...args) => judge(...args).name;
test("수의 등급은 둔 쪽의 손해로 정한다", () => {
  assert.equal(grade("w", "x", lines(0), -400), "큰 실수");
  assert.equal(grade("b", "x", lines(0), -400), "좋은 수");
  assert.equal(grade("b", "x", lines(0), 400), "큰 실수");
  assert.equal(grade("w", "x", lines(0), -140), "실수");
  assert.equal(grade("w", "x", lines(0), -50), "부정확한 수");
  assert.equal(grade("w", "x", lines(0), -30), "좋은 수");
});
test("지는 국면에서도 평가치가 크게 떨어지면 실수다", () => {
  assert.equal(grade("w", "x", lines(-500), -1400), "큰 실수");
  assert.equal(grade("b", "x", lines(900), 1900), "큰 실수");
  assert.equal(grade("w", "x", lines(-600), -950), "실수");
  assert.equal(grade("w", "x", lines(-500), -10000), "큰 실수");
  assert.equal(grade("w", "x", lines(-2000), -10000), "좋은 수");
});
test("여전히 이기고 있어도 평가치가 크게 떨어지면 실수다", () => {
  assert.equal(grade("w", "x", lines(2000), 1100), "큰 실수");
  assert.equal(grade("b", "x", lines(-2000), -1650), "실수");
  assert.equal(grade("w", "x", lines(2000), 1800), "부정확한 수");
  assert.equal(grade("w", "x", lines(2000), 1900), "좋은 수");
  assert.equal(grade("w", "x", lines(10000), 0), "큰 실수");
});
test("바로 보이는 수는 차선수와 차이가 커도 유일수가 아니다", () => {
  const easy = (found, instant) => grade("w", "a", lines(50, -200), 50, { found, instant });
  assert.equal(easy(true, true), "최선수");
  assert.equal(easy(true, false), "유일수");
  assert.equal(easy(false, true), "유일수");
});
test("유일수는 강제수와 교환이 아니면서 차선수가 크게 나쁠 때만 준다", () => {
  assert.equal(grade("w", "a", lines(50, -200), 50), "유일수");
  assert.equal(grade("b", "a", lines(-50, 200), -50), "유일수");
  assert.equal(grade("w", "a", lines(50, 30), 50), "최선수");
  assert.equal(grade("w", "a", lines(50), 50), "최선수");
  assert.equal(grade("w", "a", lines(600, 500), 600), "최선수");
  assert.equal(grade("w", "a", lines(-400, -450), -400), "최선수");
  assert.equal(grade("w", "a", lines(50, -200), 50, { exchange: true }), "최선수");
  assert.equal(grade("w", "a", lines(50, -200), 50, { forced: true }), "강제수");
});
test("체크메이트한 수는 다른 기준보다 먼저 체크메이트로 표시한다", () => {
  const first = [{ cp: 10000, mate: 1, moves: ["a"] }];
  for (const other of [{}, { forced: true }, { book: true }, { settled: true, sacrifice: () => true }])
    assert.equal(grade("w", "a", first, 10000, { mate: true, ...other }), "체크메이트");
  assert.equal(grade("b", "x", undefined, undefined, { mate: true }), "체크메이트");
});
test("이론에 있는 수는 손해와 상관없이 이론수다", () => {
  assert.equal(grade("w", "x", lines(50), -400, { book: true }), "이론수");
  assert.equal(grade("w", "x", undefined, undefined, { book: true, forced: true }), "이론수");
});
const book = buildBook();
const fenOf = (pgn) => replay(parse(pgn), parse(pgn).moves.length).fen();
test("오프닝 표는 수 순서가 달라도 같은 국면을 찾는다", () => {
  const at = (pgn) => lookup(book, fenOf(pgn));
  assert.match(at("1. e4 e5 2. Nf3 Nc6 3. Bb5").name, /루이 로페즈/);
  assert.ok(at("1. e4 c5").moves.has("g1f3"));
  assert.equal(at("1. d4 Nf6 2. c4 e6 3. Nc3 Bb4").name, at("1. c4 e6 2. Nc3 Nf6 3. d4 Bb4").name);
  assert.equal(at("1. a4 h5 2. h4 a5 3. Ra3"), undefined);
});
test("교환 평가(SEE)", () => {
  const see = (fen, text) => {
    const pos = new Position(fen);
    const before = pos.board.join();
    const value = pos.see(pos.legal().find((m) => uci(m) === text));
    assert.equal(pos.board.join(), before);
    return value;
  };
  assert.equal(see("4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1", "f3e5"), 100 - 320);
  assert.equal(see("4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1", "f3e5"), 100);
  assert.equal(see("4k3/4r3/8/4p3/8/8/4R3/4RK2 w - - 0 1", "e2e5"), 100);
  assert.equal(see("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "e5d6"), 100);
  assert.equal(see("3rk3/2P5/8/8/8/8/8/4K3 w - - 0 1", "c7d8q"), 500 + 850 - 950);
});
for (const [kind, fen, moves, options] of [
  ["포크", "r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", "d5c7 e8d7 c7a8 d7c6"],
  ["핀", "4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1", "f1b5 e8d7"],
  ["스큐어", "4q3/8/4k3/8/8/8/8/R5K1 w - - 0 1", "a1e1 e6d7 e1e8 d7e8"],
  ["디스커버드 체크", "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4c5 e8f7"],
  ["더블 체크", "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4d6 e8d7"],
  ["방어 제거", "4k3/8/2n5/4b3/8/8/8/2R1RK2 w - - 0 1", "c1c6 e8d7 e1e5 d7c6"],
  ["디코이", "2k2b2/8/8/2N5/5q2/8/8/3RK3 w - - 0 1", "d1d8 c8d8 c5e6 d8e7 e6f4 e7f6"],
  ["디플렉션", "3qk3/8/8/8/2B5/8/8/3QK3 w - - 0 1", "c4f7 e8f7 d1d8 f7g6"],
  ["백랭크 메이트", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8"],
  ["질식 메이트", "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", "g5f7"],
  ["공짜 기물", "4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1", "d1d5 e8e7"],
])
  test("전술 · " + kind, () => {
    const found = findTactics(fen, moves.split(" "), options);
    assert.ok(found.some((t) => t.kind === kind), JSON.stringify(found));
    assert.ok(found.every((t) => MEANING[t.kind]));
  });
test("전술이 아닌 수에는 붙이지 않는다", () => {
  // 지켜진 두 기물을 건드리지만 얻는 것이 없다.
  assert.deepEqual(findTactics("4k3/1r6/8/8/8/8/8/4K1N1 w - - 0 1", ["g1f3", "b7b1"]), []);
  // 퀸을 잡아도 다음 수에 메이트당한다.
  assert.deepEqual(
    findTactics("1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 b k - 1 16", ["d7b8", "d1d8"]),
    [],
  );
  // 되잡기와 퀸 맞교환
  assert.deepEqual(findTactics("4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1", ["d1d5", "e8e7"], { recapture: "d5" }), []);
  assert.deepEqual(findTactics("3qk3/8/8/8/8/8/8/3QK3 w - - 0 1", ["d1d8", "e8d8"]), []);
});
test("잘못된 수 거부", () => assert.throws(() => parse("1. e5")));

test("대국 시계는 양쪽이 한 수씩 둔 뒤부터 흐르고 둔 쪽에 시간을 더한다", () => {
  const match = new Match({ control: { time: 60000, increment: 2000 }, now: 0 });
  match.play("e2e4", 5000);
  match.play("e7e5", 9000);
  assert.deepEqual(match.clock, { w: 60000, b: 60000 });
  match.play("g1f3", 19000);
  assert.deepEqual(match.clock, { w: 52000, b: 60000 });
  assert.equal(match.left("b", 29000), 50000);
  match.timeout("b", 79000);
  assert.deepEqual(match.result, { winner: "w", reason: "time" });
  assert.equal(match.left("b", 99000), 0);
});
test("받은 대국 상태를 복원하고 빠진 수를 합친다", () => {
  const a = new Match({ control: { time: 60000, increment: 0 }, now: 0 });
  for (const m of ["f2f3", "e7e5"]) a.play(m, 0);
  const wire = (m) => JSON.parse(JSON.stringify(m.pack(0)));
  const b = Match.unpack(wire(a), 0);
  assert.deepEqual(wire(b), wire(a));
  a.play("g2g4", 1000);
  a.play("d8h4", 2000);
  assert.deepEqual(a.result, { winner: "b", reason: "checkmate" });
  const old = wire(b);
  assert.deepEqual(b.merge(wire(a), 2000).played.map((m) => m.san), ["g4", "Qh4#"]);
  assert.deepEqual(b.result, a.result);
  assert.equal(a.merge(old).behind, true);
  assert.equal(a.merge(wire(b)).behind, false);
});
test("잘못된 대국 메시지는 거절한다", () => {
  const good = new Match().pack();
  for (const bad of [{ moves: ["e2e5"] }, { moves: "e2e4" }, { number: "1" }, { white: "x" }, { control: { time: -1, increment: 0 } }, { result: { winner: "w", reason: "checkmate" } }])
    assert.throws(() => Match.unpack({ ...good, ...bad }));
  const match = new Match();
  match.play("e2e4");
  assert.throws(() => match.merge({ ...good, moves: ["d2d4"] }));
});

test("빈틈은 허용한 폭 안의 수만 섞고 메이트는 놓치지 않는다", () => {
  const list = [[40, "a"], [10, "b"], [-90, "c"]].map(([cp, m]) => ({ cp, mate: 0, moves: [m] }));
  const last = () => 0.999;
  assert.equal(pick(list, 0, last), "a");
  assert.equal(pick(list, 50, last), "b");
  assert.equal(pick(list, 150, last), "c");
  assert.equal(pick([{ cp: 10000, mate: 2, moves: ["m"] }, { cp: 10000, mate: 5, moves: ["n"] }], 150, last), "m");
});
// 기대값은 같은 망을 쓴 원본 Dolus 3.2.0(리눅스 빌드, 1쓰레드)의 결과다.
test("Dolus 3 WebAssembly가 원본과 같은 수와 점수를 낸다", async () => {
  const file = (name) => readFileSync(new URL("./src/dolus/" + name, import.meta.url));
  const net = file("cmp3-h256.nnue");
  for (const [fen, moves, expected] of [
    [new Chess().fen(), "", ["d2d4", 12, 4, 0]],
    ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", "", ["d5e6", 12, -121, 0]],
    [new Chess().fen(), "e2e4 e7e5 g1f3 b8c6 f1c4 c6d4", ["d2d3", 12, 43, 0]],
  ]) {
    let last, second, first;
    const engine = await createDolus({ wasmBinary: file("dolus.wasm"), onDepth: (...args) => (last = args), onSecond: (...args) => (second = args), onGlance: (...args) => (first = args) });
    const at = engine._malloc(net.length);
    engine.HEAPU8.set(net, at);
    assert.equal(engine.ccall("load", "number", ["number", "number"], [at, net.length]), 1);
    const best = engine.ccall("go", "string", ["string", "string", "number", "number", "number", "number"], [fen, moves, 0, 12, 0, 0]);
    const pv = last.pop().split(" ");
    assert.deepEqual([best, ...last], expected);
    assert.equal(pv[0], best);
    assert.ok(new Chess(pvFen(fen, moves)).moves({ verbose: true }).some((m) => m.lan === first[2]));
    assert.match(first[3], /^[a-h][1-8][a-h][1-8]/);
    assert.notEqual(second[2], best);
    assert.ok(second[0] <= last[1]);
    const game = new Chess(fen);
    for (const move of [...moves.split(" ").filter(Boolean), ...pv]) game.move(move);
  }
});

test("만약의 수순은 본 수순을 바꾸지 않고 갈라진다", () => {
  const game = new Chess();
  for (const m of ["e4", "e5", "Nf3", "Nc6"]) game.move(m);
  const moves = game.history({ verbose: true });
  const tree = new Tree(moves[0].before, moves);
  const main = () => tree.line().slice(1).map((n) => n.move.san).join(" ");
  const e4 = tree.root.children[0];
  const play = (node, san) => tree.add(node, new Chess(node.move.after).move(san));
  assert.equal(play(e4, "e5"), e4.children[0]);
  const c5 = play(e4, "c5");
  const nf3 = play(c5, "Nf3");
  const nc3 = play(c5, "Nc3");
  const end = play(tree.line().at(-1), "Bb5"); // 끝난 기보 뒤에 둔 수도 본 수순이 아니다.
  assert.ok(![c5, nf3, nc3, end].some((n) => n.main));
  assert.equal(main(), "e4 e5 Nf3 Nc6");
  assert.deepEqual(tree.line(c5).slice(1).map((n) => n.move.san), ["e4", "c5", "Nf3"]);
  assert.deepEqual(movesTo(nc3).map((m) => m.san), ["e4", "c5", "Nc3"]);
  assert.equal(nc3.key, moves[0].before + "|e2e4 c7c5 b1c3");
  tree.remove(c5);
  assert.equal(main(), "e4 e5 Nf3 Nc6");
  assert.equal(tree.all().length, 6);
  const free = new Tree(moves[0].before);
  let node = free.root;
  for (const m of moves) node = free.add(node, m);
  assert.equal(free.line().length, 5);
  assert.ok(free.line().every((n) => n.main));
});

test("본 수순의 수를 지우면 그 자리부터 다시 이어 간다", () => {
  const game = new Chess();
  for (const m of ["e4", "e5", "Nf3", "Nc6"]) game.move(m);
  const tree = new Tree(START, game.history({ verbose: true }));
  const main = () => tree.line().slice(1).map((n) => n.move.san).join(" ");
  const play = (node, san) => tree.add(node, new Chess(node.move.after).move(san));
  const e5 = tree.line()[2];
  const nc3 = play(e5, "Nc3");
  tree.remove(tree.line()[3]);
  assert.equal(main(), "e4 e5");
  assert.equal(play(e5, "Nc3"), nc3);
  play(nc3, "Nf6");
  assert.equal(main(), "e4 e5 Nc3 Nf6");
  assert.ok(!play(e5, "d4").main);
});
test("기물을 스스로 내준 수만 희생이다", () => {
  const at = (pgn, lan) => isSacrifice(fenOf(pgn), lan);
  const legal = "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6";
  assert.ok(at(legal, "f3e5")); // 레갈: 퀸을 내준다.
  assert.ok(!at(legal, "d2d3"));
  assert.ok(at("1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5", "g5f7")); // 프라이드 리버
  assert.ok(!at("1. e4 d5 2. exd5", "d8d5"));
  assert.ok(!at("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6", "b5c6")); // 교환
  assert.ok(at("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6", "b5a6"));
});
test("무엇을 두어도 잃을 기물을 주는 것은 희생이 아니다", () => {
  const at = (pgn, lan) => isSacrifice(fenOf(pgn), lan);
  // 나이트는 어디로 가도 잡히고, 체크는 한 수 미룰 뿐이다.
  for (const lan of ["h4f5", "h4g6"]) assert.ok(!at("1. e4 d5 2. Nf3 dxe4 3. Nh4 g5", lan));
  // 나이트를 잃을 국면이어도 퀸을 내주면 희생이다.
  assert.ok(at("1. e4 d5 2. Nf3 dxe4 3. Nh4 g5", "d1g4"));
});
test("크게 올린 수와 희생이면서 좋은 수는 탁월수다", () => {
  const on = { settled: true, sacrifice: () => false };
  const gift = { settled: true, sacrifice: () => true };
  assert.equal(grade("w", "x", lines(0), 200, on), "탁월수");
  assert.equal(grade("b", "x", lines(0), -200, on), "탁월수");
  assert.equal(grade("w", "x", lines(0), 200), "좋은 수");
  assert.equal(grade("w", "x", lines(0), 200, { ...on, exchange: true }), "좋은 수");
  assert.equal(grade("w", "x", lines(0), 200, { ...on, found: true }), "좋은 수");
  assert.equal(grade("w", "x", lines(1000), 1200, on), "좋은 수");
  assert.equal(grade("w", "x", lines(-900), -800, on), "좋은 수");
  assert.equal(grade("w", "a", lines(100, 50), 100, gift), "탁월수");
  assert.equal(grade("w", "a", lines(100, 50), 100, on), "최선수");
  assert.equal(grade("w", "x", lines(100), -50, gift), "실수");
  assert.equal(grade("w", "a", lines(-300, -400), -300, gift), "탁월수");
  assert.equal(grade("w", "a", lines(1500, 1400), 1500, { ...gift, found: true }), "최선수");
  assert.equal(grade("w", "a", lines(10000, 800), 10000, { ...gift, found: true }), "탁월수");
  assert.equal(grade("w", "x", lines(0), 300, { ...gift, book: true }), "이론수");
});

test("폰만 내주는 수는 희생이 아니다", () => {
  assert.ok(!isSacrifice(fenOf("1. e4 e5"), "f2f4"));
  assert.ok(!isSacrifice(fenOf("1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5"), "b2b4"));
  assert.ok(!isSacrifice(START, "e2e4"));
});
test("얼핏 좋아 보였던 부정확한 수는 아쉬운 수다", () => {
  const seen = (cp) => ({ settled: true, glance: { cp, moves: ["r"] } });
  assert.equal(grade("w", "x", lines(0), -50, seen(250)), "아쉬운 수");
  assert.equal(grade("b", "x", lines(0), 50, seen(-250)), "아쉬운 수");
  assert.equal(grade("w", "x", lines(0), -50, seen(-40)), "부정확한 수");
  assert.equal(grade("w", "x", lines(0), -100, seen(250)), "실수");
  assert.equal(grade("w", "x", lines(0), -400, seen(10000)), "큰 실수");
  assert.equal(grade("w", "x", lines(0), -10, seen(250)), "좋은 수");
});
test("상대가 찾기 어려운 응수 하나로만 버티는 수는 흥미로운 수다", () => {
  const trap = (best, next, seen = "b") => ({
    settled: true, replies: [{ cp: best, moves: ["a"] }, { cp: next, moves: ["b"] }], glance: { cp: 0, moves: [seen] },
  });
  assert.equal(grade("w", "x", lines(30), 0, trap(0, 200)), "흥미로운 수");
  assert.equal(grade("b", "x", lines(-30), 0, trap(0, -200)), "흥미로운 수");
  assert.equal(grade("w", "x", lines(30), -40, trap(-40, 200)), "흥미로운 수");
  assert.equal(grade("w", "x", lines(30), 0, trap(0, 200, "a")), "좋은 수");
  assert.equal(grade("w", "x", lines(30), 0, { ...trap(0, 200), obvious: () => true }), "좋은 수");
  assert.equal(grade("w", "x", lines(30), 0, trap(0, 40)), "좋은 수");
  assert.equal(grade("w", "x", lines(30), -90, trap(-90, 200)), "실수");
  assert.equal(grade("w", "x", lines(30), 0, { ...trap(0, 200), found: true }), "좋은 수");
});
test("한눈에 보는 탐색은 국면과 이후 탐색을 바꾸지 않는다", () => {
  const pos = new Position(FENS[1]);
  const before = [pos.h1, pos.h2, ...pos.board].join();
  const line = glance(pos);
  assert.equal([pos.h1, pos.h2, ...pos.board].join(), before);
  for (const lan of [line.moves[0], line.instant]) assert.ok(pos.legal().some((m) => uci(m) === lan));
});

test("이기고 있든 지고 있든 뛰어난 수를 같은 기준으로 가린다", () => {
  const on = { settled: true, sacrifice: () => false };
  const gift = { settled: true, sacrifice: () => true };
  const trap = (best, next) => ({
    settled: true, replies: [{ cp: best, moves: ["a"] }, { cp: next, moves: ["b"] }], glance: { cp: 0, moves: ["b"] },
  });
  for (const side of [1, -1]) {
    for (const color of ["w", "b"]) {
      // 백이면 그대로, 흑이면 뒤집어 둔 쪽 기준으로 본다.
      const s = color === "w" ? 1 : -1;
      const mine = (...cps) => lines(...cps.map((v) => v * s));
      const base = 900 * side;
      assert.equal(grade(color, "x", mine(base), (base + 600) * s, on), "탁월수");
      assert.equal(grade(color, "x", mine(base), (base + 200) * s, on), "좋은 수");
      assert.equal(grade(color, "a", mine(base, base - 100), base * s, gift), "탁월수");
      assert.equal(grade(color, "a", mine(base, base - 600), base * s), "유일수");
      assert.equal(grade(color, "a", mine(base, base - 200), base * s), "최선수");
      assert.equal(grade(color, "x", mine(base), (base - 100) * s, trap((base - 100) * s, (base + 600) * s)), "흥미로운 수");
    }
  }
  assert.equal(grade("w", "a", lines(-10000, -10000), -10000, gift), "최선수");
});
test("교환으로 되찾는 기물은 희생이 아니다", () => {
  // 나이트끼리 맞바꾸고 남은 기물도 서로 잡는 국면
  assert.ok(!isSacrifice(fenOf("1. e4 e5 2. Nf3 Nc6 3. d4 exd4"), "f3d4"));
  assert.ok(!isSacrifice(fenOf("1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7"), "g5f6"));
});

test("메이트를 놓치면 길이에 따라 큰 실수나 실수다", () => {
  const mate = (n, sign = 1) => [{ cp: 10000 * sign, mate: n * sign, moves: ["a"] }];
  const on = { settled: true, sacrifice: () => true };
  assert.equal(grade("w", "x", mate(1), 2500, on), "큰 실수");
  assert.equal(grade("w", "x", mate(7), 2500, on), "큰 실수");
  assert.equal(grade("w", "x", mate(8), 2500, on), "실수");
  assert.equal(grade("w", "x", mate(12), 0, on), "실수");
  assert.equal(grade("b", "x", mate(3, -1), -2500, on), "큰 실수");
  // 더 긴 메이트라도 놓친 것은 아니다.
  assert.equal(grade("w", "x", mate(3), 10000, { settled: true }), "좋은 수");
  // 상대의 메이트 수순은 내가 놓친 것이 아니다.
  assert.equal(grade("b", "x", mate(3), 2500, { settled: true }), "좋은 수");
});
test("한눈에 안 보이는 메이트를 처음 찾은 수는 탁월수다", () => {
  const mate = [{ cp: 10000, mate: 6, moves: ["a"] }, { cp: 1800, mate: 0, moves: ["b"] }];
  const after = (n) => [{ cp: 10000, mate: n, moves: ["r"] }];
  const on = { settled: true, sight: { cp: 1700, moves: ["b"] }, replies: after(5) };
  assert.equal(grade("w", "a", mate, 10000, on), "탁월수");
  assert.equal(grade("w", "a", lines(1900, 1800), 10000, on), "탁월수");
  assert.notEqual(grade("w", "a", mate, 10000, { ...on, replies: after(4) }), "탁월수");
  assert.notEqual(grade("w", "a", [{ ...mate[0], mate: 5 }], 10000, { ...on, replies: after(7) }), "탁월수");
  assert.notEqual(grade("w", "x", lines(0), 10000, { ...on, replies: after(3) }), "탁월수");
  assert.equal(grade("w", "a", mate, 10000, { ...on, replies: after(1), sacrifice: () => true }), "탁월수");
  assert.notEqual(grade("w", "a", mate, 10000, { ...on, chasing: true }), "탁월수");
  assert.notEqual(grade("w", "a", mate, 10000, { ...on, found: true }), "탁월수");
  assert.notEqual(grade("w", "a", mate, 10000, { ...on, sight: { cp: 10000, moves: ["b"] } }), "탁월수");
});
