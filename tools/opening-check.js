// 사용법: node tools/opening-check.js <UCI 엔진> <국면 수> [몇 번째 묶음]
// 이론 국면에서 오프닝 표를 쓴 탐색과 쓰지 않은 탐색(각 1초)의 추천수를, 표를 만들 때보다 깊은 기준 엔진의 판정으로 비교한다.
import { Chess } from "chess.js";
import { connect } from "./uci.js";
import { Position } from "../src/position.js";
import { search, clearTable, setTable } from "../src/search.js";
import { buildBook, searchTable } from "../src/openings.js";
import tree from "../src/openings.json" with { type: "json" };

const [path, amount, part = 0] = process.argv.slice(2);
const DEPTH = 18;
const engine = connect(path);
const book = searchTable(buildBook());

// 이름 있는 수순을 지나는 국면을 4~10번째 반수에서 고르게 뽑는다.
const fens = [];
const visit = (node, game, ply) => {
  if (ply >= 4) fens.push(game.fen());
  if (ply < 10)
    for (const lan in node) {
      if (lan === "_" || lan === "$") continue;
      game.move(lan);
      visit(node[lan], game, ply + 1);
      game.undo();
    }
};
visit(tree, new Chess(), 0);
const clamp = (v) => Math.max(-1000, Math.min(1000, v));
const loss = { on: [], off: [] },
  depth = { on: 0, off: 0 };
for (let i = 0; i < amount; i++) {
  const fen = fens[Math.floor(((i + (+part + 0.5) / 4) * fens.length) / amount)];
  const moves = {};
  for (const key of ["on", "off"]) {
    clearTable();
    setTable(key === "on" ? book : null);
    const result = search(new Position(fen), { time: 1000 });
    moves[key] = result.lines[0].moves[0];
    depth[key] += result.depth / amount;
  }
  const scores = {};
  for (const lan of new Set(Object.values(moves))) {
    const game = new Chess(fen);
    game.move(lan);
    scores[lan] = -clamp((await engine.go(game.fen(), "depth " + DEPTH)).score);
  }
  const best = await engine.go(fen, "depth " + DEPTH);
  const top = Math.max(clamp(best.score), ...Object.values(scores));
  for (const key in moves) loss[key].push(moves[key] === best.move ? 0 : top - scores[moves[key]]);
}
const report = (key, list = loss[key]) => ({
  평균: +(list.reduce((a, b) => a + b, 0) / list.length).toFixed(1),
  깊이: +depth[key].toFixed(1),
  "50cp 이상": list.filter((l) => l >= 50).length,
});
console.log(JSON.stringify({ 국면: +amount, 사용: report("on"), 미사용: report("off") }));
engine.close();
