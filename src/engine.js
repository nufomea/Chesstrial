// Worker 하나를 감싼다. 새 요청이 오면 진행 중인 탐색을 버리고 다시 시작한다.
export class Engine {
  stop() {
    if (!this.busy) return;
    this.worker.terminate();
    this.worker = null;
    this.busy = false;
  }
  analyze({ start, moves, options, book }, onResult) {
    this.stop();
    this.worker ??= new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    this.busy = true;
    this.worker.onmessage = ({ data }) => {
      if (data.done) this.busy = false;
      onResult(data);
    };
    this.worker.postMessage({ start, moves, options, book });
  }
}
