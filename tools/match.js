// 사용법: node tools/match.js <비교할 src 폴더 절대 경로> <초> [수당 밀리초]
// 같은 무작위 시작 국면을 색을 바꿔 두 번씩 두게 해 현재 엔진의 득점률을 잰다.
import { Chess } from "chess.js";

const [path, seconds, time = 20] = process.argv.slice(2);
const load = async (base) => ({
  ...(await import(base + "/position.js")),
  ...(await import(base + "/search.js")),
});
const ours = await load(import.meta.dirname + "/../src");
const other = await load(path);
const end = Date.now() + seconds * 1000;
const count = { win: 0, draw: 0, loss: 0 };
let depth = [0, 0],
  moves = [0, 0];

function play(opening, color) {
  const game = new Chess(opening);
  const a = new ours.Position(opening),
    b = new other.Position(opening);
  ours.clearTable();
  other.clearTable();
  for (let ply = 0; !game.isGameOver() && ply < 240; ply++) {
    const mine = game.turn() === color;
    const result = mine ? ours.search(a, { time: +time }) : other.search(b, { time: +time });
    depth[+mine] += result.depth;
    moves[+mine]++;
    const move = result.lines[0]?.moves[0] ?? game.moves({ verbose: true })[0].lan;
    if (Math.abs(result.lines[0]?.cp) > 1500)
      return result.lines[0].cp > 0 === (color === "w") ? "win" : "loss";
    game.move(move);
    a.play(move);
    b.play(move);
  }
  if (!game.isCheckmate()) return "draw";
  return game.turn() === color ? "loss" : "win";
}
while (Date.now() < end) {
  const game = new Chess();
  for (let i = 0; i < 6; i++) {
    const list = game.moves();
    game.move(list[Math.floor(Math.random() * list.length)]);
  }
  if (game.isGameOver()) continue;
  for (const color of ["w", "b"]) count[play(game.fen(), color)]++;
}
console.log(JSON.stringify({ ...count, depth: (depth[1] / moves[1]).toFixed(1), otherDepth: (depth[0] / moves[0]).toFixed(1) }));
