// 사용법: node tools/accuracy.js <UCI 엔진> <sample.js 출력> <국면 수> [수당 초]
// 추천수를 두었을 때 기준 엔진의 점수가 얼마나 떨어지는지 잰다.
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { connect } from "./uci.js";
import { Position } from "../src/position.js";
import { search, clearTable } from "../src/search.js";

const [path, file, amount, seconds = 1] = process.argv.slice(2);
const engine = connect(path);
const lines = readFileSync(file, "utf8").trim().split("\n");
const clamp = (v) => Math.max(-1000, Math.min(1000, v));
const losses = [];
for (let i = 0; i < amount; i++) {
  const fen = lines[Math.floor(((i + 0.5) * lines.length) / amount)].split("|")[1];
  clearTable();
  const ours = search(new Position(fen), { time: seconds * 1000 }).lines[0].moves[0];
  const best = await engine.go(fen, "depth 14");
  const game = new Chess(fen);
  game.move(ours);
  if (best.move === ours || game.isGameOver()) losses.push(0);
  else losses.push(Math.max(0, clamp(best.score) + clamp((await engine.go(game.fen(), "depth 13")).score)));
}
losses.sort((a, b) => a - b);
console.log(JSON.stringify({
  n: losses.length,
  mean: losses.reduce((a, b) => a + b, 0) / losses.length,
  median: losses[losses.length >> 1],
  over100: losses.filter((l) => l >= 100).length,
  top: losses.slice(-5),
}));
engine.close();
