// 외부 UCI 엔진을 기준으로 쓰기 위한 최소 연결. 앱에는 포함되지 않는다.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export function connect(path) {
  const js = path.endsWith(".js");
  const child = spawn(js ? process.execPath : path, js ? [path] : [], {
    stdio: ["pipe", "pipe", "ignore"],
  });
  let score, done;
  createInterface({ input: child.stdout }).on("line", (line) => {
    const m = line.match(/score (cp|mate) (-?\d+)/);
    if (m) score = m[1] === "cp" ? +m[2] : Math.sign(+m[2]) * 10000;
    if (line.startsWith("bestmove")) done({ move: line.split(" ")[1], score });
  });
  return {
    // 점수는 둘 차례인 쪽 기준이다.
    go: (fen, limit) =>
      new Promise((resolve) => {
        done = resolve;
        child.stdin.write("position fen " + fen + "\ngo " + limit + "\n");
      }),
    send: (text) => child.stdin.write(text + "\n"),
    close: () => child.kill(),
  };
}
