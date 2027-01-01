import { Position } from "./position.js";
import { search, setTable } from "./search.js";

const SHOWN = 8; // 화면에 보이는 수순 길이

// 반복 판정을 위해 현재 FEN이 아니라 시작 FEN과 진행 전체를 받는다.
onmessage = ({ data: { table, start, moves, options } }) => {
  if (table) return setTable(table);
  const pos = new Position(start);
  for (const move of moves) pos.play(move);
  const result = search(pos, { ...options, onDepth: (r) => postMessage({ ...r, done: false }) });
  // 오프닝 표를 따라가다 짧게 끝난 수순은 잠깐 더 읽어 이어 붙인다.
  for (const line of result.lines) {
    if (line.mate || line.moves.length >= SHOWN) continue;
    for (const move of line.moves) pos.play(move);
    line.moves.push(...(search(pos, { time: 50 }).lines[0]?.moves || []));
    while (pos.stack.length > moves.length) pos.undo();
  }
  postMessage({ ...result, done: true });
};
