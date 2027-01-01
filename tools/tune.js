// 사용법: node tools/tune.js <sample.js 출력 파일...>
// 정적 평가의 예상 승률을 기준 엔진에 맞춘 가중치와, 학습에 쓰지 않은 대국의 오차를 출력한다.
import { readFileSync } from "node:fs";
import { Position } from "../src/position.js";
import { evaluatePosition, setWeights } from "../src/evaluate.js";
import { weights, WIN_SLOPE } from "../src/weights.js";

const data = process.argv
  .slice(2)
  .flatMap((f) => readFileSync(f, "utf8").trim().split("\n"))
  .map((line) => {
    const [game, fen, cp] = line.split("|");
    return { test: +game.split("-")[1] % 5 === 0, pos: new Position(fen), goal: win(+cp, 0.00368) };
  });
function win(cp, slope = WIN_SLOPE) {
  return 1 / (1 + Math.exp(-slope * cp));
}
const white = (pos) => (pos.side ? -1 : 1) * evaluatePosition(pos);

// 평가가 가중치의 1차식이므로 각 가중치를 바꿔 본 차이가 곧 계수다.
const base = data.map((d) => white(d.pos));
const params = Object.keys(weights).flatMap((key) => [0, 1].map((i) => ({ key, i })));
for (const p of params) {
  const w = structuredClone(weights);
  w[p.key][p.i] += 1;
  setWeights(w);
  p.x = Float64Array.from(data, (d, n) => white(d.pos) - base[n]);
  p.scale = Math.max(Math.abs(weights[p.key][p.i]), 3) * 0.5;
  if (p.key.endsWith("Square")) p.scale = 0.5;
  if (p.key === "kingAttack") p.scale = 0.2;
  p.d = p.m = p.v = 0;
}
const train = data.flatMap((d, i) => (d.test ? [] : i)),
  test = data.flatMap((d, i) => (d.test ? i : []));
const out = Float64Array.from(base);
const rmse = (set) =>
  Math.sqrt(set.reduce((s, i) => s + (win(out[i]) - data[i].goal) ** 2, 0) / set.length);
console.log("국면", data.length, "| 조정 전 오차 학습", rmse(train), "검증", rmse(test));
for (let step = 1; step <= 400; step++) {
  const slope = new Float64Array(data.length);
  for (const i of train) {
    const q = win(out[i]);
    slope[i] = (q - data[i].goal) * q * (1 - q);
  }
  for (const p of params) {
    let g = 0;
    for (const i of train) g += slope[i] * p.x[i];
    g = (g / train.length) * p.scale * 2 * WIN_SLOPE + 2e-6 * p.d; // 초기값에서 멀어질수록 벌점
    p.m = 0.9 * p.m + 0.1 * g;
    p.v = 0.99 * p.v + 0.01 * g * g;
    const change = (-0.02 * (p.m / (1 - 0.9 ** step))) / (Math.sqrt(p.v / (1 - 0.99 ** step)) + 1e-9);
    p.d += change;
    for (let i = 0; i < out.length; i++) out[i] += change * p.scale * p.x[i];
  }
}
console.log("조정 후 오차 학습", rmse(train), "검증", rmse(test));
const tuned = structuredClone(weights);
for (const p of params) tuned[p.key][p.i] += p.d * p.scale;
for (const key in tuned)
  console.log(
    "  " + key + ": [" +
      tuned[key].map((v) => +v.toFixed(Math.abs(v) < 3 ? 2 : 0)).join(", ") + "],",
  );
