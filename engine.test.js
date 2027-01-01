import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { evaluate } from "./src/evaluate.js";
import { explain } from "./src/explain.js";
import { parse, replay } from "./src/record.js";

test("중앙 점유 및 통제와 백 기준 부호", () => {
  const g = new Chess();
  assert.equal(evaluate(g).raw, 0);
  g.move("e4");
  assert.deepEqual(
    evaluate(g).rows.map((r) => r.cp),
    [0, 20, 5],
  );
  g.move("e5");
  assert.equal(evaluate(g).raw, 0);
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
    assert.equal(
      report.delta,
      report.rows.reduce((s, r) => s + r.delta, 0),
    );
  });
test("잘못된 수 거부", () => assert.throws(() => parse("1. e5")));
