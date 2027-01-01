import { Chess } from "chess.js";

export function parse(pgn) {
  const game = new Chess();
  game.loadPgn(pgn.trim());
  const moves = game.history({ verbose: true });
  if (!moves.length) throw Error("Empty game");
  return { start: moves[0].before, moves };
}

export function replay(record, index) {
  const game = new Chess(record.start);
  for (const move of record.moves.slice(0, index)) game.move(move);
  return game;
}
