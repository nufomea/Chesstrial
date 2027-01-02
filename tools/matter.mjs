// 특수 재질 기물과 특수 보드의 그림(src/matter/*.webp)을 굽는다. 그림을 바꿀 때만 실행한다.
// 실행: node tools/matter.mjs (Playwright의 Chromium 필요)
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { SHAPES } from "../src/pieces.js";
const { chromium } = createRequire(import.meta.url)("playwright");

const only = process.argv[2];
const browser = await chromium.launch();
const jobs = [];
for (const matter of ["snow", "ice", "sea", "glass"]) {
  for (const color of "wb") for (const type of "pnbrqk") jobs.push(["piece", matter, color, type]);
  jobs.push(["board", matter], ["chip", matter]);
  if (matter !== "glass") jobs.push(["rim", matter]);
}
jobs.push(["caustic", "sea"], ["dent", "snow"]);
const queue = jobs.filter((job) => !only || job.includes(only));
await Promise.all([0, 1, 2, 3].map(async () => {
  const page = await browser.newPage();
  await page.addScriptTag({ path: new URL("./forge.js", import.meta.url).pathname });
  for (let job; (job = queue.shift()); ) {
    const [kind, matter, color, type] = job;
    const url = await page.evaluate(([k, m, c, s]) => forge[k](m, c, s), [kind, matter, color, SHAPES.classic[type]]);
    const name = kind === "piece" ? `${matter}-${color}${type}` : `${matter}-${kind}`;
    writeFileSync(new URL(`../src/matter/${name}.webp`, import.meta.url), Buffer.from(url.split(",")[1], "base64"));
  }
}));
await browser.close();
