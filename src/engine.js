// scale: 승률로 바꾸기 전에 평가치에 곱하는 값. 기본 엔진의 점수는 일반적인 cp의 약 0.75배다.
// explains: 등급, 전술, 평가 기준 같은 해석을 보여 줄 수 있는지
export const MODELS = {
  chesstrial: {
    name: "Chesstrial 기본",
    explains: true,
    scale: 1,
    start: () => new Worker(new URL("./worker.js", import.meta.url), { type: "module" }),
  },
  dolus: {
    name: "Dolus 3 · cmp3-h256",
    explains: false,
    scale: 0.75,
    start: () => new Worker(new URL("./dolus/worker.js", import.meta.url), { type: "module" }),
  },
};

// Worker 하나를 감싼다. 새 요청이 오면 진행 중인 탐색을 버리고 다시 시작한다.
export class Engine {
  constructor(model = "chesstrial") {
    this.model = model;
  }
  stop() {
    if (!this.busy) return;
    this.close();
  }
  close() {
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
  }
  analyze(start, moves, options, onResult) {
    this.stop();
    this.worker ??= MODELS[this.model].start();
    this.busy = true;
    this.worker.onmessage = ({ data }) => {
      if (data.done) this.busy = false;
      onResult(data);
    };
    this.worker.onerror = () => {
      this.close();
      onResult({ done: true, failed: "엔진을 시작하지 못했습니다.", depth: 0, lines: [] });
    };
    this.worker.postMessage({ start, moves, options });
  }
  // 둘 수 하나를 고른다. margin은 최선수보다 이만큼(cp) 못한 수까지 섞어 둔다는 뜻이다.
  async choose(start, moves, { time, depth, margin }) {
    const options = { time, depth: depth || undefined };
    if (this.model === "dolus") options.margin = margin;
    else if (margin) options.lines = 6;
    const result = await new Promise((resolve) => this.analyze(start, moves, options, (r) => r.done && resolve(r)));
    if (result.failed) throw new Error(result.failed);
    if (result.best) return result.best;
    return pick(result.lines, margin);
  }
}

export function pick(lines, margin, random = Math.random) {
  const close = lines.filter((l) => Math.abs(l.cp - lines[0].cp) <= margin);
  // 메이트를 찾았으면 놓치지 않는다.
  return (lines[0].mate ? lines[0] : close[Math.floor(random() * close.length)]).moves[0];
}
