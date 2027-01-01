// 사용법: node tools/sample.js <UCI 엔진> <초> <출력 파일>
// 무작위가 섞인 대국에서 조용한 국면을 모으고 기준 엔진의 점수를 붙인다.
import { writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { connect } from "./uci.js";

const [path, seconds, output] = process.argv.slice(2);
const engine = connect(path);
const end = Date.now() + seconds * 1000;
const lines = [];
for (let id = 0; Date.now() < end; id++) {
  const game = new Chess();
  const key = process.pid + "-" + id;
  for (let ply = 0; ply < 160 && !game.isGameOver(); ply++) {
    const moves = game.moves({ verbose: true });
    if (ply < 8 || Math.random() < 0.12) {
      game.move(moves[Math.floor(Math.random() * moves.length)]);
      continue;
    }
    const fen = game.fen();
    const { move, score } = await engine.go(fen, "depth 8");
    if (Math.abs(score) > 1200) break;
    const best = moves.find((m) => m.lan === move);
    if (!game.inCheck() && !best.captured && !best.promotion)
      lines.push(key + "|" + fen + "|" + (game.turn() === "w" ? score : -score));
    game.move(best);
  }
}
writeFileSync(output, lines.join("\n"));
engine.close();
