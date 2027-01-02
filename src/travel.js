// 기물이 지나가는 길과 그 위에 남는 것들. 좌표는 화면에서의 칸 [열, 행]이다.
import { clamp, mix } from "./effects.js";

const length = (points) => points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0);

// 나이트는 다른 기물과 부딪히지 않게 칸의 경계를 따라간다.
export function route([x1, y1], [x2, y2]) {
  const dx = x2 - x1,
    dy = y2 - y1;
  if (!dx || !dy || Math.abs(dx) === Math.abs(dy)) return [[x1, y1], [x2, y2]];
  return Math.abs(dx) < Math.abs(dy)
    ? [[x1, y1], [x1 + dx / 2, y1], [x1 + dx / 2, y2], [x2, y2]]
    : [[x1, y1], [x1, y1 + dy / 2], [x2, y1 + dy / 2], [x2, y2]];
}
// 캐슬링하는 룩은 킹과 부딪히지 않게 보드 안쪽으로 돌아간다.
export function around([x1, y], [x2]) {
  const lane = y + (y < 4 ? 0.5 : -0.5);
  return [[x1, y], [x1, lane], [x2, lane], [x2, y]];
}
// 가까운 변으로 보드를 떠난다. [dx, dy]는 잡는 기물이 다가오는 방향이며 그쪽으로는 가지 않는다.
export function leave([x, y], [dx, dy] = [0, 0]) {
  const OUT = 1.05;
  const [side] = [
    { away: x, go: [-1, 0] },
    { away: 7 - x, go: [1, 0] },
    { away: y, go: [0, -1] },
    { away: 7 - y, go: [0, 1] },
  ]
    .map((s) => ({ ...s, cost: s.away + (s.go[0] * dx + s.go[1] * dy < -0.1 ? 8 : 0) }))
    .sort((a, b) => a.cost - b.cost);
  const [gx, gy] = side.go;
  const far = side.away + OUT;
  if (!side.away) return [[x, y], [x + gx * far, y + gy * far]];
  const shift = (v, d) => 0.5 * (Math.sign(Math.round(d * 10)) || (v < 4 ? 1 : -1));
  const lane = gx ? [x, y + shift(y, dy)] : [x + shift(x, dx), y];
  return [[x, y], lane, [lane[0] + gx * far, lane[1] + gy * far]];
}

// 이동 효과별로 걸리는 시간(ms)
export const pace = {
  none: () => 190,
  rainbow: (points) => Math.min(520, 240 + 45 * length(points)),
  // 가까우면 짧게 끝내고, 멀어도 0.6초를 넘기지 않는다.
  auto: (points) => Math.min(600, 230 + 95 * length(points)),
};

// 0~1의 시간에 대한 [간 거리, 가속(+1)·감속(-1)의 세기]. 천천히 출발해 가운데에서 가장 빠르고 다시 천천히 멈춘다.
function motor(t) {
  const P = 2.7;
  return [t < 0.5 ? (2 * t) ** P / 2 : 1 - (2 - 2 * t) ** P / 2, Math.sin(t * Math.PI * 2)];
}
const glide = (t) => [t * t * (3 - 2 * t), 0];

// 길을 따라가는 시간표. wait(ms) 동안 처음 자리에 있다가 time(ms) 동안 움직인다.
// driven이면 꺾이는 곳마다 멈췄다가 다시 달리고, 가속할 때 뒤로, 멈출 때 앞으로 기운다.
export function schedule(points, wait, time, driven = false) {
  const total = wait + time;
  const rest = driven ? 0.15 : 0; // 멈춘 뒤 차체가 출렁이는 시간의 몫
  const legs = driven ? points.slice(1).map((p, i) => [points[i], p]) : [points];
  const share = legs.map((leg) => Math.sqrt(length(leg)));
  const whole = share.reduce((a, b) => a + b);
  const frames = [{ offset: 0, x: points[0][0], y: points[0][1], gone: 0, angle: 0, force: 0 }];
  if (wait) frames.push({ ...frames[0], offset: wait / total });
  let begun = 0,
    before = 0;
  legs.forEach((leg, n) => {
    const size = length(leg);
    const steps = Math.max(10, Math.round((40 * share[n]) / whole));
    for (let i = 1; i <= steps; i++) {
      const [done, force] = (driven ? motor : glide)(i / steps);
      let left = size * done,
        k = 0,
        part;
      while (left > (part = length(leg.slice(k, k + 2))) && k < leg.length - 2) left -= part, k++;
      const [a, b] = [leg[k], leg[k + 1]];
      const u = part ? Math.min(1, left / part) : 1;
      const side = Math.sign(Math.round((b[0] - a[0]) * 10));
      frames.push({
        offset: Math.min(1, (wait + ((begun + (share[n] * i) / steps) / whole) * time * (1 - rest)) / total),
        x: mix(a[0], b[0], u), y: mix(a[1], b[1], u), gone: before + size * done,
        angle: Math.atan2(b[1] - a[1], b[0] - a[0]), force,
        lean: -side * force * Math.min(15, 6 + size * 2.5),
        shake: driven && i < steps ? (i % 2 ? 0.9 : -0.9) : 0,
      });
    }
    begun += share[n];
    before += size;
  });
  if (driven) {
    const end = frames.at(-1);
    const side = Math.sign(Math.round((points.at(-1)[0] - points.at(-2)[0]) * 10));
    const from = end.offset;
    for (let i = 1; i <= 8; i++) frames.push({ ...end, offset: mix(from, 1, i / 8), force: 0, shake: 0, lean: -side * 5 * Math.sin((i / 8) * Math.PI * 2) * (1 - i / 8) });
  }
  return frames;
}
function between(frames, key, value) {
  const i = Math.max(1, frames.findIndex((f) => f[key] >= value && f !== frames[0]));
  const a = frames[i - 1],
    b = frames[i];
  const t = clamp((value - a[key]) / (b[key] - a[key] || 1));
  return { offset: mix(a.offset, b.offset, t), x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), gone: mix(a.gone, b.gone, t), angle: b.angle, force: b.force };
}

// 기물 밑의 바퀴. 화면의 움직임과 어긋나지 않도록 animation의 진행을 그대로 따른다.
export function wheels(animation, frames) {
  const R = 0.085;
  return {
    x: 0, y: 0, life: 60, fade: 0.001,
    path(p) {
      const { progress } = animation.effect.getComputedTiming();
      if (progress === null || animation.playState !== "running") return void (p.life = 0);
      const now = between(frames, "offset", progress);
      p.x = now.x + 0.5;
      p.y = now.y + 0.5;
      p.roll = (now.gone / R) * (Math.cos(now.angle) < -0.1 ? -1 : 1);
      p.moving = now.gone > 0;
      p.force = now.force;
      const clock = performance.now();
      if (p.clock) p.speed = ((now.gone - p.gone) / Math.max(4, clock - p.clock)) * 1000;
      p.clock = clock;
      p.gone = now.gone;
      p.heading = now.angle;
      // 보드를 벗어나는 기물과 함께 옅어진다.
      p.alpha = clamp(Math.min(p.x + 1, 9 - p.x, p.y + 1, 9 - p.y) / 0.4);
    },
    draw(c) {
      if (!this.moving || !this.life) return;
      // 빠를수록 길어지는 바람 자국
      const dash = Math.min(1.5, ((this.speed || 0) - 3) * 0.12);
      if (dash > 0) {
        c.save();
        c.rotate(this.heading);
        c.lineWidth = 0.035;
        c.lineCap = "round";
        for (const [lane, reach] of [[-0.26, 0.7], [0, 1], [0.26, 0.8]]) {
          const streak = c.createLinearGradient(-0.35, 0, -0.35 - dash * reach, 0);
          streak.addColorStop(0, "#ffffffb0");
          streak.addColorStop(1, "#ffffff00");
          c.strokeStyle = streak;
          c.beginPath();
          c.moveTo(-0.35, lane);
          c.lineTo(-0.35 - dash * reach, lane);
          c.stroke();
        }
        c.restore();
      }
      c.fillStyle = "#232a36";
      c.fillRect(-0.3, 0.345, 0.6, 0.075);
      // 달릴 때는 초록, 멈출 때는 빨간 등
      c.fillStyle = this.force < -0.05 ? "#ff4d4d" : "#5df2a0";
      c.fillRect(-0.05, 0.362, 0.1, 0.036);
      for (const x of [-0.22, 0.22]) {
        c.fillStyle = "#11151c";
        c.beginPath();
        c.arc(x, 0.43, R, 0, 7);
        c.fill();
        c.fillStyle = "#c9d2e0";
        c.beginPath();
        c.arc(x, 0.43, R * 0.58, 0, 7);
        c.fill();
        c.strokeStyle = "#11151c";
        c.lineWidth = 0.022;
        c.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = this.roll + (i * Math.PI) / 3;
          c.moveTo(x - Math.cos(a) * R * 0.58, 0.43 - Math.sin(a) * R * 0.58);
          c.lineTo(x + Math.cos(a) * R * 0.58, 0.43 + Math.sin(a) * R * 0.58);
        }
        c.stroke();
      }
    },
  };
}

// 지나간 자리에 차례로 찍히는 무지개색 발자국. time은 시간표 전체의 길이(ms)다.
export function footprints(frames, time) {
  const whole = frames.at(-1).gone;
  const list = [];
  for (let gone = 0.1, i = 0; gone < whole - 0.1; gone += 0.24, i++) {
    const at = between(frames, "gone", gone);
    const side = i % 2 ? 1 : -1;
    const hue = (gone / whole) * 300;
    list.push({
      delay: (at.offset * time) / 1000, life: 1.5, fade: 0.6, path() {},
      x: at.x + 0.5 - Math.sin(at.angle) * 0.11 * side,
      y: at.y + 0.62 + Math.cos(at.angle) * 0.11 * side,
      angle: at.angle + Math.PI / 2 + side * 0.15,
      draw(c, age) {
        const pop = 1 + 0.5 * Math.exp(-age * 14);
        c.scale(pop, pop);
        for (const [color, edge] of [["#ffffff", 0.022], [`hsl(${hue} 95% 56%)`, 0]]) {
          c.fillStyle = color;
          c.beginPath();
          c.ellipse(0, -0.045, 0.058 + edge, 0.085 + edge, 0, 0, 7);
          c.fill();
          c.beginPath();
          c.ellipse(0, 0.095, 0.042 + edge, 0.042 + edge, 0, 0, 7);
          c.fill();
        }
      },
    });
  }
  return list;
}
