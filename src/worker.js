import { Position } from "./position.js";
import { glance, search } from "./search.js";

// 반복 판정을 위해 현재 FEN이 아니라 시작 FEN과 진행 전체를 받는다.
onmessage = ({ data: { start, moves, options } }) => {
  const pos = new Position(start);
  for (const move of moves) pos.play(move);
  const first = options.lines > 1 ? { glance: glance(pos) } : {};
  const result = search(pos, { ...options, onDepth: (r) => postMessage({ ...r, ...first, done: false }) });
  postMessage({ ...result, ...first, done: true });
};
