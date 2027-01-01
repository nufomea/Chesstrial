import { Position } from "./position.js";
import { search } from "./search.js";

const SHOWN = 8; // 화면에 보이는 수순 길이
const BOOK_DEPTH = 20; // 이론 점수는 기준 엔진이 미리 깊게 읽은 값이므로 얕은 탐색으로 덮지 않는다.

// 반복 판정을 위해 현재 FEN이 아니라 시작 FEN과 진행 전체를 받는다.
// book은 오프닝 표의 추천 수순이다. 점수와 순서는 표를 따르고, 탐색은 모자란 수순만 채운다.
onmessage = ({ data: { start, moves, options, book } }) => {
  const pos = new Position(start);
  for (const move of moves) pos.play(move);
  if (!book.length) {
    const result = search(pos, { ...options, onDepth: (r) => postMessage({ ...r, done: false }) });
    postMessage({ ...result, done: true });
    return;
  }

  const known = book.slice(0, options.lines);
  const send = (extra, done) =>
    postMessage({ depth: BOOK_DEPTH, book: true, done, lines: [...known, ...extra] });
  send([], false);
  // 이론이 일찍 끝나는 수순은 짧은 탐색으로 이어 붙인다.
  for (const line of known) {
    if (line.moves.length >= SHOWN) continue;
    for (const move of line.moves) pos.play(move);
    line.moves.push(...(search(pos, { time: 100 }).lines[0]?.moves || []));
    while (pos.stack.length > moves.length) pos.undo();
  }
  const missing = options.lines - known.length;
  if (!missing) return send([], true);
  // 표의 점수가 이 국면의 최선이므로 다른 수가 그보다 좋을 수는 없다.
  const [limit, top] = pos.side ? [Math.max, Math.min] : [Math.min, Math.max];
  const best = top(...known.map((l) => l.cp));
  const cap = ({ lines }) => lines.map((l) => ({ ...l, mate: 0, cp: limit(l.cp, best) }));
  const rest = search(pos, {
    ...options,
    lines: missing,
    skip: known.map((l) => l.moves[0]),
    onDepth: (r) => send(cap(r), false),
  });
  send(cap(rest), true);
};
