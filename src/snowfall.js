import { style, onStyle, calm } from "./settings.js";

// 눈 보드를 쓰는 동안 화면에 내리는 눈. 꾸미기 창은 다른 것들보다 위에 뜨므로 그 안에도 따로 내린다.
const dialog = document.querySelector("#studio");
const flake = document.createElement("canvas");
flake.width = flake.height = 32;
{
  const c = flake.getContext("2d");
  const soft = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  // 흰 칸 위에서도 보이도록 옅은 푸른 그늘을 두른다.
  for (const [at, color] of [[0, "#fff"], [0.5, "#fff"], [0.72, "#c3d8f2b0"], [1, "#8fb0d800"]]) soft.addColorStop(at, color);
  c.fillStyle = soft;
  c.fillRect(0, 0, 32, 32);
}
const sheets = [document.body, dialog].map((parent) => {
  const canvas = document.createElement("canvas");
  canvas.className = "snowfall";
  canvas.ariaHidden = "true";
  canvas.hidden = true;
  parent.append(canvas);
  return { canvas, context: canvas.getContext("2d"), flakes: [] };
});
// 가까운 눈일수록(near가 1에 가까울수록) 크고 빠르다.
const born = (y) => {
  const near = Math.random() ** 2;
  return { x: Math.random(), y, near, size: 3 + near * 7, speed: 32 + near * 62, phase: Math.random() * 7, sway: 6 + Math.random() * 16 };
};
let running = false,
  last = 0;
function frame(now) {
  const falling = style.board === "snow" && !calm;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const sheet of sheets) {
    const { canvas, context: c, flakes } = sheet;
    const show = falling && (canvas.parentNode === dialog ? dialog.open : !dialog.open);
    if (canvas.hidden === show) canvas.hidden = !show;
    if (!show) continue;
    const ratio = Math.min(devicePixelRatio || 1, 2),
      { clientWidth: w, clientHeight: h } = canvas;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) (canvas.width = Math.round(w * ratio)), (canvas.height = Math.round(h * ratio));
    const count = Math.min(150, Math.round((w * h) / 6500));
    while (flakes.length < count) flakes.push(born(Math.random()));
    flakes.length = count;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, w, h);
    const wind = Math.sin(now / 5200) * 14;
    for (const f of flakes) {
      f.y += (f.speed * dt) / h;
      f.x += (wind * (0.4 + f.near) * dt) / w;
      if (f.y * h > h + 12) Object.assign(f, born(-12 / h));
      const x = (((f.x % 1) + 1) % 1) * (w + 40) - 20 + Math.sin(now / 1100 + f.phase) * f.sway;
      c.globalAlpha = 0.55 + 0.4 * f.near;
      c.drawImage(flake, x - f.size / 2, f.y * h - f.size / 2, f.size, f.size);
    }
  }
  running = falling;
  if (running) requestAnimationFrame(frame);
}
function start() {
  if (running || style.board !== "snow") return;
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}
onStyle(start);
start();
