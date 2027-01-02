// 보드 위 캔버스에 그리는 효과. 모든 효과는 조각(particle)의 목록이다.
// 길이 단위는 보드 한 칸, 시간 단위는 초이며 (0, 0)은 보드의 왼쪽 위다.
const MARGIN = 0.4; // 캔버스가 보드 밖으로 나가는 비율. board.css의 .effects와 같아야 한다.
const SPRITE = 200;
export const random = (from, to) => from + Math.random() * (to - from);

export class Effects {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.particles = [];
  }
  clear() {
    this.particles = [];
    if (this.running) return;
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  add(list) {
    this.particles.push(...list);
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame((now) => this.frame(now));
    }
  }
  frame(now) {
    const { canvas, context: c } = this;
    const dt = Math.min(0.04, Math.max(0, now - this.last) / 1000);
    this.last = now;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    if (canvas.width !== width) canvas.width = canvas.height = width;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, width, width);
    const unit = width / (8 * (1 + 2 * MARGIN));
    this.particles = this.particles.filter((p) => {
      p.age = (p.age ?? -(p.delay || 0)) + dt;
      if (p.age > p.life) return false;
      if (p.age < 0 && !p.hold) return true;
      if (p.path) p.path(p, Math.max(0, p.age));
      else if (p.age > 0) {
        p.vx *= 1 - (p.drag || 0) * dt;
        p.vy = p.vy * (1 - (p.drag || 0) * dt) + (p.gravity || 0) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle = (p.angle || 0) + (p.spin || 0) * dt;
        if (p.wind) {
          // 바람은 점점 세지고, 알갱이마다 다르게 일렁인다.
          p.vx += p.wind * dt;
          p.vy += Math.sin(p.age * 7 + p.phase) * 5 * dt;
        }
      }
      const t = p.life === Infinity ? 0 : Math.max(0, p.age / p.life);
      const size = (p.size ?? 1) * (1 + (p.grow || 0) * t);
      const s = unit * size;
      const cos = Math.cos(p.angle || 0) * s,
        sin = Math.sin(p.angle || 0) * s;
      c.setTransform(cos, sin, -sin, cos, (p.x + 8 * MARGIN) * unit, (p.y + 8 * MARGIN) * unit);
      if (p.flat) c.scale(1, p.flat);
      c.globalAlpha = (p.alpha ?? 1) * Math.min(1, (1 - t) / (p.fade ?? 0.4));
      c.globalCompositeOperation = p.glow ? "lighter" : "source-over";
      if (p.draw) p.draw(c, Math.max(0, p.age));
      else if (p.tile && p.age <= 0) c.drawImage(p.image, ...p.tile, -0.52, -0.52, 1.04, 1.04);
      else if (p.tile) {
        // 떨어져 나온 조각은 모래 알갱이로 줄어든다.
        const grain = Math.max(0.55, 1 - p.age * 3);
        c.fillStyle = p.color;
        c.fillRect(-grain / 2, -grain / 2, grain, grain);
      } else if (p.image) c.drawImage(p.image, p.left ?? -0.5, p.top ?? -0.5, p.width ?? 1, p.height ?? 1);
      else if (p.ring) {
        c.strokeStyle = p.color;
        c.lineWidth = 0.09 * (1 - t);
        c.beginPath();
        c.arc(0, 0, 0.5, 0, 7);
        c.stroke();
      } else {
        c.fillStyle = p.color;
        c.beginPath();
        if (p.streak) c.ellipse(0, 0, 0.9, 0.05 * (1 - t), 0, 0, 7);
        else c.arc(0, 0, 0.5, 0, 7);
        c.fill();
      }
      return true;
    });
    // 다 켜진 빛처럼 더는 변하지 않는 것만 남으면 그린 채로 멈춘다.
    if (this.particles.length && this.particles.every((p) => p.still && p.age > p.still)) this.running = false;
    else if (this.particles.length) requestAnimationFrame((next) => this.frame(next));
    else {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, width, width);
      this.running = false;
    }
  }
}

/* ---- 기물을 조각으로 자르기 ---- */

// 꼭짓점 목록 모양대로 오려 낸 조각. 좌표는 기물 그림 안의 0~1이다.
function cut(image, points) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * SPRITE);
  canvas.height = Math.ceil(height * SPRITE);
  const c = canvas.getContext("2d");
  c.translate(-left * SPRITE, -top * SPRITE);
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x * SPRITE, y * SPRITE);
  c.clip();
  c.drawImage(image, 0, 0, SPRITE, SPRITE);
  return {
    image: canvas,
    width,
    height,
    left: -width / 2,
    top: -height / 2,
    dx: left + width / 2 - 0.5,
    dy: top + height / 2 - 0.5,
  };
}
// 격자점을 흔들어 불규칙한 사각 조각으로 나눈다.
const pieces = new Map();
export function pieceShards(image, n) {
  const key = n + image.src;
  if (pieces.has(key)) return pieces.get(key);
  const point = (i, j) => [
    (i + (i % n ? random(-0.34, 0.34) : 0)) / n,
    (j + (j % n ? random(-0.34, 0.34) : 0)) / n,
  ];
  const grid = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => point(i, j)));
  const list = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      list.push(cut(image, [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]));
  const visible = list.filter(({ image: c }) =>
    c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, k) => k % 4 === 3 && v > 90),
  );
  if (pieces.size > 60) pieces.clear();
  pieces.set(key, visible);
  return visible;
}

// 매번 SVG를 다시 그리지 않도록 옮겨 그린 기물. tint가 있으면 그 색을 덧입힌다.
export function sprite(image, tint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE;
  const c = canvas.getContext("2d");
  c.drawImage(image, 0, 0, SPRITE, SPRITE);
  if (tint) {
    c.globalCompositeOperation = "source-atop";
    c.fillStyle = tint;
    c.fillRect(0, 0, SPRITE, SPRITE);
  }
  return canvas;
}

// 기물을 작은 네모 타일로 나누고, 타일마다 원래 색에 모래색을 섞은 알갱이 색을 구한다.
const sands = new Map();
function grains(image, n) {
  const key = n + image.src;
  if (sands.has(key)) return sands.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.drawImage(image, 0, 0, SPRITE, SPRITE);
  const { data } = c.getImageData(0, 0, SPRITE, SPRITE);
  const size = SPRITE / n;
  const list = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = 4 * (Math.floor((j + 0.5) * size) * SPRITE + Math.floor((i + 0.5) * size));
      if (data[k + 3] < 60) continue;
      const mix = (v, sand) => Math.round(v * 0.6 + sand * 0.4);
      list.push({
        image: canvas,
        tile: [i * size, j * size, size, size],
        color: `rgb(${mix(data[k], 226)} ${mix(data[k + 1], 190)} ${mix(data[k + 2], 128)})`,
        dx: (i + 0.5) / n - 0.5,
        dy: (j + 0.5) / n - 0.5,
        size: 1 / n,
      });
    }
  if (sands.size > 60) sands.clear();
  sands.set(key, list);
  return list;
}

/* ---- 정해진 길로 움직이는 것들 ---- */

// path가 있는 조각은 시간에 따른 자리를 스스로 정하고, draw가 있으면 그림도 직접 그린다.
export const clamp = (v) => Math.max(0, Math.min(1, v));
export const smooth = (v) => clamp(v) ** 2 * (3 - 2 * clamp(v));
export const mix = (a, b, t) => a + (b - a) * t;

// 폭이 1인 비행접시
function saucer(c, age) {
  const fill = (color, x, y, rx, ry, from = 0, to = 7) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, from, to);
    c.fill();
  };
  fill("#9fe8ffcc", 0, -0.07, 0.21, 0.2, Math.PI, 2 * Math.PI);
  fill("#ffffffaa", -0.08, -0.16, 0.04, 0.05);
  const metal = c.createLinearGradient(0, -0.14, 0, 0.14);
  metal.addColorStop(0, "#eef3fa");
  metal.addColorStop(0.5, "#8e9ab0");
  metal.addColorStop(1, "#3c4558");
  fill(metal, 0, 0, 0.5, 0.14);
  fill("#5a657b", 0, 0.08, 0.2, 0.06);
  for (let i = 0; i < 5; i++) {
    const on = Math.floor(age * 9 + i) % 2;
    fill(on ? "#8dff9f" : "#ffdf6b", -0.36 + i * 0.18, 0.02 + 0.035 * (1 - ((i - 2) / 2) ** 2), 0.028, 0.028);
  }
}
// 비행접시 하나와 빛기둥. 나타나 (x, y)에 머물다 leave초에 떠난다.
function ufo({ x, y, size, ground, reach, arrive, leave }) {
  const side = Math.random() < 0.5 ? -1 : 1;
  const life = leave + 0.45;
  const path = (p, age) => {
    const come = 1 - (1 - clamp(age / arrive)) ** 3;
    const go = clamp((age - leave) / 0.45) ** 2;
    p.x = x + side * (-5 * (1 - come) + 7 * go) + Math.sin(age * 5) * 0.05;
    p.y = y - 3 * (1 - come) - 4.5 * go + Math.sin(age * 7) * 0.05;
    p.angle = side * (0.3 * (1 - come) - 0.35 * go);
  };
  const beam = {
    life, fade: 0.01, glow: true, size: 1, x, y,
    path() {},
    draw(c, age) {
      const open = smooth((age - arrive) / 0.2) * (1 - smooth((age - leave + 0.15) / 0.15));
      if (!open) return;
      const light = c.createLinearGradient(0, 0, 0, ground - y);
      light.addColorStop(0, "#b6ffd0cc");
      light.addColorStop(1, "#7dffb01c");
      c.fillStyle = light;
      c.globalAlpha = open * (0.55 + 0.1 * Math.sin(age * 40));
      c.beginPath();
      c.moveTo(-size * 0.16, 0.06 * size);
      c.lineTo(size * 0.16, 0.06 * size);
      c.lineTo(reach, ground - y);
      c.ellipse(0, ground - y, reach, reach * 0.22, 0, 0, Math.PI);
      c.fill();
    },
  };
  return [beam, { life, fade: 0.01, size, x, y, path, draw: saucer }];
}
// 비행접시로 빨려 올라가는 기물
function lifted(image, x, y, to, delay, time) {
  const spin = random(-2.5, 2.5),
    sway = random(0, 7);
  return {
    image, x, y, life: delay + time, fade: 0.06,
    path(p, age) {
      const t = clamp((age - delay) / time);
      const up = t ** 1.8;
      p.x = mix(x, to.x, up) + Math.sin(age * 9 + sway) * 0.07 * (t > 0) * (1 - t);
      p.y = mix(y, to.y, up);
      p.angle = spin * t * t;
      p.size = 1 - 0.85 * up;
    },
  };
}

// 여러 기물을 한꺼번에 다루는 체크메이트 효과. men은 { image, x, y, distance, at }이고 킹이 맨 앞이다. at은 제 차례(초)다.
// time초 뒤에는 결과를 보여 줘도 된다.
export const MASS = {
  ufo(men) {
    const ship = { x: 4, y: -0.3 };
    const delay = ({ at }) => 0.65 + at;
    const leave = Math.max(...men.map(delay)) + 1;
    const [beam, body] = ufo({ ...ship, size: 5, ground: 7.9, reach: 4.6, arrive: 0.55, leave });
    // 머무는 동안 소리를 이어 간다.
    const cues = Array.from({ length: Math.floor(leave / 1.2) }, (_, i) => [(i + 1) * 1.2, "ufo"]);
    return { time: leave + 0.4, cues, list: [beam, ...men.map((m) => lifted(m.image, m.x, m.y, ship, delay(m), 0.95)), body] };
  },

  tornado(men) {
    const [{ x: kx, y: ky }] = men;
    const last = 3.5;
    // 왼쪽에서 들어와 킹을 덮치고 보드를 한 바퀴 돈 뒤 오른쪽으로 나간다.
    const center = (age) => {
      const come = smooth(age / 0.6),
        roam = smooth((age - 0.6) / 0.6),
        leave = clamp((age - 2.6) / 0.9) ** 2;
      const turn = age * 2.6;
      return [
        mix(mix(-3, kx, come), 4 + Math.cos(turn) * 2, roam) + leave * 8,
        mix(mix(ky + 1, ky, come), 4.6 + Math.sin(turn) * 1.6, roam) - leave,
      ];
    };
    const HEIGHT = 4.4;
    const width = (h) => 0.22 + (h / HEIGHT) ** 1.4 * 1.5;
    const bend = (h, age) => Math.sin(age * 4 + h * 1.1) * 0.12 * h;
    const life = last;
    const funnel = {
      life, fade: 0.12, size: 1, x: -3, y: ky,
      path: (p, age) => ([p.x, p.y] = center(age)),
      draw(c, age) {
        const base = c.globalAlpha;
        for (let i = 0; i < 26; i++) {
          const h = (i / 25) * HEIGHT,
            w = width(h);
          c.globalAlpha = base * 0.2;
          c.fillStyle = i % 2 ? "#aab4c4" : "#6e7889";
          c.beginPath();
          c.ellipse(bend(h, age), -h, w, w * 0.3, 0, 0, 7);
          c.fill();
          c.globalAlpha = base * 0.55;
          c.strokeStyle = "#e6ecf5";
          c.lineWidth = 0.035;
          c.beginPath();
          const a = age * 13 + i * 1.3;
          c.ellipse(bend(h, age), -h, w, w * 0.3, 0, a, a + 1.9);
          c.stroke();
        }
      },
    };
    // 기둥을 돌며 오르는 것. start초에 휩쓸려 위에서 튕겨 나간다.
    const swept = (item, x, y, start, time, scale) => {
      const phase = random(0, 7),
        spin = random(6, 12);
      return {
        ...item, x, y, life: Math.min(last, start + time), fade: 0.1,
        path(p, age) {
          const t = clamp((age - start) / time);
          if (!t) return;
          const [cx, cy] = center(age);
          const h = t * HEIGHT,
            a = phase + age * 9;
          const r = width(h) + 0.25 + clamp((t - 0.75) / 0.25) ** 2 * 5;
          const pull = smooth(t / 0.2);
          p.x = mix(x, cx + bend(h, age) + Math.cos(a) * r, pull);
          p.y = mix(y, cy - h + Math.sin(a) * r * 0.3, pull);
          p.angle = spin * (age - start);
          p.size = scale * (1 - 0.35 * t) * (1 + 0.15 * Math.sin(a) * pull);
        },
      };
    };
    const pieces = men.map((m) => swept({ image: m.image }, m.x, m.y, 0.5 + m.distance * 0.14, 1.5, 1));
    const debris = Array.from({ length: 46 }, () => {
      const start = random(0.2, 2.2);
      const size = random(0.04, 0.11);
      return { ...swept({ color: "#c9bda6" }, kx, ky, start, random(0.7, 1.3), size), delay: start, size };
    });
    // delay만큼 늦게 태어나는 먼지는 나이를 전체 시각으로 바꿔 준다.
    for (const d of debris) {
      const { path, delay } = d;
      d.life -= delay;
      d.path = (p, age) => path(p, age + delay);
    }
    return { time: last, list: [funnel, ...pieces, ...debris] };
  },
};
// 위에서 (x, y) 칸으로 떨어지는 조명
export const spotlight = (x, y) => [
  {
    // 보드를 새로 차릴 때까지 비춘다.
    life: Infinity, still: 0.25, glow: true, size: 1, x, y,
    path() {},
    draw(c, age) {
      c.globalAlpha = smooth(age / 0.2);
      const light = c.createLinearGradient(0, -3.4, 0, 0.4);
      light.addColorStop(0, "#fff4cf00");
      light.addColorStop(1, "#fff0bf70");
      c.fillStyle = light;
      c.beginPath();
      c.moveTo(-0.12, -3.4);
      c.lineTo(0.12, -3.4);
      c.lineTo(0.48, 0.32);
      c.ellipse(0, 0.32, 0.48, 0.16, 0, 0, Math.PI);
      c.fill();
    },
  },
];

// 좋은 수가 놓인 칸에서 퍼지는 파동
export const ripple = (x, y, color) =>
  [0, 0.2, 0.4].map((delay, i) => ({
    delay, x, y, life: 1.15, fade: 0.75, path() {},
    draw(c, age) {
      const t = 1 - (1 - age / 1.15) ** 3;
      const r = 0.45 + t * (2.3 - i * 0.35);
      if (!i) {
        const light = c.createRadialGradient(0, 0, 0, 0, 0, r);
        light.addColorStop(0, color + "00");
        light.addColorStop(0.75, color + "30");
        light.addColorStop(1, color + "70");
        c.fillStyle = light;
        c.beginPath();
        c.arc(0, 0, r, 0, 7);
        c.fill();
      }
      for (const [width, ink] of [[0.14, color + "60"], [0.06, color], [0.02, "#ffffff"]]) {
        c.lineWidth = width * (1 - 0.6 * t);
        c.strokeStyle = ink;
        c.beginPath();
        c.arc(0, 0, r, 0, 7);
        c.stroke();
      }
    },
  }));

/* ---- 효과 ---- */

// (x, y)는 기물 중심, (dx, dy)는 맞은 방향의 단위 벡터다.
export const EFFECTS = {
  none: () => [],

  shatter(image, x, y, dx, dy) {
    const list = pieceShards(image, 5).map((s) => ({
      ...s,
      x: x + s.dx,
      y: y + s.dy,
      vx: s.dx * random(4, 9) + dx * random(1, 4),
      vy: s.dy * random(4, 8) + dy * random(1, 3) - random(1, 3.5),
      gravity: 13,
      spin: random(-11, 11),
      life: random(0.75, 1.25),
      grow: random(0, 1.1),
    }));
    for (let i = 0; i < 14; i++) list.push(dust(x, y + 0.2, dx, dy));
    for (let i = 0; i < 12; i++)
      list.push({
        color: i % 2 ? "#ffffff" : "#ffd27a", glow: true, x, y,
        vx: random(-5, 5) + dx * 2, vy: random(-5, 2) + dy * 2, gravity: 8,
        size: random(0.04, 0.1), life: random(0.3, 0.7),
      });
    list.push(ring(x, y, "#ffffff"));
    return list;
  },

  fly(image, x, y, dx, dy) {
    const side = Math.sign(dx) || (Math.random() < 0.5 ? -1 : 1);
    const list = [
      {
        image, x, y,
        vx: dx * 7 + side * 1.2,
        vy: dy * 4 - 6.5,
        gravity: 13,
        spin: side * random(11, 16),
        grow: 1.1,
        life: 1.15,
        fade: 0.25,
      },
      ring(x, y, "#ffe9a8"),
    ];
    for (let i = 0; i < 12; i++) list.push(dust(x, y + 0.3, dx, dy));
    for (let i = 0; i < 6; i++)
      list.push({
        color: "#fff3c4", streak: true, glow: true, x, y,
        angle: Math.atan2(dy, dx) + random(-0.5, 0.5),
        vx: dx * random(3, 8), vy: dy * random(3, 8) - 1,
        size: random(0.3, 0.8), life: random(0.2, 0.4),
      });
    return list;
  },

  slash(image, x, y) {
    const lean = Math.random() < 0.5 ? 1 : -1;
    const [a, b] = lean > 0 ? [0.72, 0.3] : [0.3, 0.72];
    const halves = [cut(image, [[0, 0], [1, 0], [1, b], [0, a]]), cut(image, [[0, a], [1, b], [1, 1], [0, 1]])];
    const list = halves.map((s, i) => ({
      ...s,
      x: x + s.dx,
      y: y + s.dy,
      hold: true,
      delay: 0.12,
      vx: (i ? -lean : lean) * 1.3,
      vy: i ? 0.5 : -1.6,
      gravity: i ? 1.5 : 6.5,
      spin: (i ? -0.5 : 1.6) * lean,
      life: 0.95,
      fade: 0.5,
    }));
    const angle = Math.atan2(b - a, 1);
    for (const [size, color] of [[1.5, "#8fe3ff"], [1.25, "#ffffff"]])
      list.push({ color, streak: true, glow: true, x, y, vx: 0, vy: 0, angle, size, grow: 0.6, life: 0.34, fade: 0.6 });
    for (let i = 0; i < 16; i++) {
      const along = random(-0.45, 0.45);
      list.push({
        color: i % 2 ? "#ffffff" : "#ffd27a", glow: true, delay: 0.06,
        x: x + along, y: y + along * (b - a),
        vx: random(-3, 3), vy: random(-4, 1), gravity: 9,
        size: random(0.03, 0.08), life: random(0.3, 0.6),
      });
    }
    return list;
  },

  burn(image, x, y) {
    const list = [];
    for (const s of pieceShards(image, 7)) {
      const delay = (0.5 - s.dy) * 0.55 + random(0, 0.16);
      const at = { x: x + s.dx, y: y + s.dy };
      list.push({
        ...s, ...at, hold: true, delay,
        vx: random(-0.5, 0.5), vy: random(-1.6, -0.5), gravity: -1.5,
        spin: random(-3, 3), grow: -0.85, life: random(0.45, 0.8), fade: 0.9,
      });
      for (let i = 0; i < 2; i++)
        list.push({
          color: ["#ff5a1f", "#ff9d2e", "#ffd76a"][Math.floor(Math.random() * 3)], glow: true, delay: Math.max(0, delay - 0.05),
          ...at, vx: random(-0.6, 0.6), vy: random(-2.4, -0.7), drag: 0.8,
          size: random(0.05, 0.2), grow: -0.8, alpha: 0.75, life: random(0.35, 0.8), fade: 0.8,
        });
    }
    return list;
  },

  ufo(image, x, y) {
    const ship = { x, y: y - 1.9 };
    const [beam, body] = ufo({ ...ship, size: 1.7, ground: y + 0.35, reach: 0.55, arrive: 0.32, leave: 1.2 });
    return [beam, lifted(image, x, y, ship, 0.4, 0.72), body];
  },

  // 납작해지는 기물은 보드가 그리고, 여기서는 충격만 그린다.
  stomp(image, x, y) {
    const list = [ring(x, y + 0.35, "#ffffff")];
    list[0].flat = 0.35;
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const puff = dust(x + side * 0.2, y + 0.36, 0, 0);
      list.push({ ...puff, vx: side * random(1, 5), vy: random(-1.1, 0) });
    }
    return list;
  },

  // 바람을 맞는 쪽부터 깎여 나가며 흩날린다.
  sand(image, x, y, dx) {
    const side = dx < 0 ? -1 : 1;
    return grains(image, 20).map((g) => ({
      ...g,
      x: x + g.dx,
      y: y + g.dy,
      hold: true,
      delay: (0.5 + g.dx * side) * 0.27 + (0.5 + g.dy) * 0.2 + random(0, 0.1),
      vx: side * random(0.2, 0.9),
      vy: random(-0.9, 0.1),
      wind: side * random(1.5, 5),
      phase: random(0, 7),
      spin: random(-6, 6),
      life: random(0.9, 1.7),
      fade: 0.45,
    }));
  },
};
const dust = (x, y, dx, dy) => ({
  color: "#cfc6b8", x, y,
  vx: random(-2.4, 2.4) + dx, vy: random(-1.6, 0.6) + dy, drag: 3,
  size: random(0.08, 0.26), grow: 1.8, alpha: 0.4, life: random(0.35, 0.7), fade: 1,
});
export const ring = (x, y, color) => ({ ring: true, color, glow: true, x, y, vx: 0, vy: 0, size: 0.5, grow: 3.2, alpha: 0.8, life: 0.35, fade: 1 });
