// 사용법: node tools/openings.js <lichess-org/chess-openings(CC0)의 a~e.tsv 폴더>
// 오프닝 수순을 접두사 트리로 압축해 src/openings.json으로 저장한다.
import { readFileSync, writeFileSync } from "node:fs";
import { Chess } from "chess.js";

const tree = {}; // { "e2e4": { "e7e5": {...}, _: "B00 King's Pawn Game" } }
for (const volume of "abcde")
  for (const line of readFileSync(`${process.argv[2]}/${volume}.tsv`, "utf8").trim().split("\n").slice(1)) {
    const [eco, name, pgn] = line.split("\t");
    const game = new Chess();
    game.loadPgn(pgn);
    let node = tree;
    for (const { lan } of game.history({ verbose: true })) node = node[lan] ??= {};
    node._ = eco + " " + name;
  }
writeFileSync(import.meta.dirname + "/../src/openings.json", JSON.stringify(tree) + "\n");
