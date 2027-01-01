// 사용법: node tools/openings.js <lichess-org/chess-openings(CC0)의 a~e.tsv 폴더> <UCI 엔진> [깊이]
// 오프닝 수순을 접두사 트리로 압축하고, 국면마다 기준 엔진의 점수와 최선수를 붙여 src/openings.json으로 저장한다.
import { readFileSync, writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { connect } from "./uci.js";

const [folder, path, depth = 15] = process.argv.slice(2);
const SCALE = 0.75; // 기준 엔진의 cp를 이 앱의 가중치 단위로 바꾼다(tune.js의 승률 기울기 비율).
const WORKERS = 4;

// { "e2e4": { "e7e5": {...}, _: "B00 King's Pawn Game", $: "25 e7e5" } }  $는 백 기준 cp와 최선수
const tree = {};
const nodes = new Map(); // 수 순서만 다른 같은 국면은 한 번만 평가한다.
const visit = (node, fen) => {
  const key = fen.split(" ").slice(0, 4).join(" ");
  if (!nodes.has(key)) nodes.set(key, { fen, list: new Set() });
  nodes.get(key).list.add(node);
};
visit(tree, new Chess().fen());
for (const volume of "abcde")
  for (const line of readFileSync(`${folder}/${volume}.tsv`, "utf8").trim().split("\n").slice(1)) {
    const [eco, name, pgn] = line.split("\t");
    const game = new Chess();
    game.loadPgn(pgn);
    let node = tree;
    for (const { lan, after } of game.history({ verbose: true })) {
      node = node[lan] ??= {};
      visit(node, after);
    }
    node._ = eco + " " + name;
  }

const jobs = [...nodes.values()];
let next = 0;
await Promise.all(
  Array.from({ length: WORKERS }, async () => {
    const engine = connect(path);
    while (next < jobs.length) {
      const { fen, list } = jobs[next++];
      if (next % 500 === 0) console.log(next + "/" + jobs.length);
      if (!new Chess(fen).moves().length) continue;
      const { move, score } = await engine.go(fen, "depth " + depth);
      const cp = Math.abs(score) >= 10000 ? score : Math.round(score * SCALE);
      for (const node of list) node.$ = (fen.includes(" w ") ? cp : -cp) + " " + move;
    }
    engine.close();
  }),
);
writeFileSync(import.meta.dirname + "/../src/openings.json", JSON.stringify(tree) + "\n");
console.log("완료", jobs.length);
