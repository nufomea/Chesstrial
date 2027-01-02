import create from "./dolus.js";
import wasm from "./dolus.wasm?url";
import network from "./cmp3-h256.nnue?url";

// worker.js와 같은 메시지를 주고받는다. 결과는 최선 수순과 고른 수이며, 분석에서는 차선수도 덧붙인다.
const ready = (async () => {
  const [engine, data] = await Promise.all([
    create({ locateFile: () => wasm }),
    fetch(network).then((response) => {
      if (!response.ok) throw new Error("망을 내려받지 못했습니다.");
      return response.arrayBuffer();
    }),
  ]);
  const at = engine._malloc(data.byteLength);
  engine.HEAPU8.set(new Uint8Array(data), at);
  if (!engine.ccall("load", "number", ["number", "number"], [at, data.byteLength])) throw new Error("망을 읽지 못했습니다.");
  return engine;
})();

onmessage = async ({ data: { start, moves, options } }) => {
  let engine;
  try {
    engine = await ready;
  } catch (error) {
    return postMessage({ done: true, failed: String(error), depth: 0, lines: [] });
  }
  // 엔진은 둘 차례인 쪽 기준이므로 백 기준으로 바꾼다.
  const sign = (start.split(" ")[1] === "w") === (moves.length % 2 === 0) ? 1 : -1;
  let result = { depth: 0, lines: [] };
  const line = (cp, mate, pv) => {
    const value = mate ? Math.sign(mate) * 10000 : cp;
    return { cp: sign * value || 0, mate: sign * mate || 0, moves: pv.split(" ") };
  };
  // 한눈에 본 결과. 분석에서만 쓴다.
  let first = {};
  engine.onGlance = (cp, mate, move, instant) => (first = { glance: { ...line(cp, mate, move), instant } });
  engine.onSecond = (...second) => result.lines.push(line(...second));
  engine.onDepth = (depth, ...args) => {
    result = { depth, lines: [line(...args)], ...first };
    postMessage({ ...result, done: false });
  };
  const { time = 0, depth = 0, margin = 0, lines = 1 } = options;
  // 차선수는 유일수를 가리는 데 쓴다. 시간의 4분의 1을 떼어 읽는다.
  const second = lines > 1 ? Math.round(time / 4) : -1;
  const types = ["string", "string", "number", "number", "number", "number"];
  const best = engine.ccall("go", "string", types, [start, moves.join(" "), time - Math.max(0, second), depth, margin, second]);
  postMessage({ ...result, best, done: true });
};
