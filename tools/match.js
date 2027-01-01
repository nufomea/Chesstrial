// 사용법: node tools/match.js <비교할 weights.js 절대 경로> <초>
// 같은 무작위 시작 국면을 색을 바꿔 두 번씩 두게 해 현재 가중치의 득점률을 잰다.
import { Chess } from "chess.js";
import { Position } from "../src/position.js";
import { setWeights } from "../src/evaluate.js";
import { search, clearTable } from "../src/search.js";
import { weights } from "../src/weights.js";

const [path, seconds] = process.argv.slice(2);
const other = (await import(path)).weights;
const end = Date.now() + seconds * 1000;
const count = { win: 0, draw: 0, loss: 0 };

function play(opening, ours) {
  const game = new Chess(opening);
  const pos = new Position(opening);
  for (let ply = 0; !game.isGameOver() && ply < 240; ply++) {
    setWeights(game.turn() === ours ? weights : other);
    clearTable();
    const line = search(pos, { nodes: 4000 }).lines[0];
    if (Math.abs(line.cp) > 1500) return (line.cp > 0) === (ours === "w") ? "win" : "loss";
    game.move(line.moves[0]);
    pos.play(line.moves[0]);
  }
  if (!game.isCheckmate()) return "draw";
  return game.turn() === ours ? "loss" : "win";
}
while (Date.now() < end) {
  const game = new Chess();
  for (let i = 0; i < 6; i++) {
    const moves = game.moves();
    game.move(moves[Math.floor(Math.random() * moves.length)]);
  }
  if (game.isGameOver()) continue;
  for (const ours of ["w", "b"]) count[play(game.fen(), ours)]++;
}
console.log(JSON.stringify(count));
