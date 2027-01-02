// 장면이 차례로 이어지는 효과. 단위와 조각의 형식은 effects.js와 같다.
import { clamp, smooth, mix, random, ring, pieceShards, sprite } from "./effects.js";

// 잡는 기물이 이만큼(초) 기다렸다가 들어간다.
export const STAGE = { ice: 1.3, cape: 1, kraken: 1.45 };

const BASE = 0.36; // 기물 밑동의 높이. 물과 마법진은 여기에 눕는다.
const span = (age, from, to) => smooth((age - from) / (to - from));
const scene = (x, y, life, draw) => ({ x, y, life, fade: 0.01, path() {}, draw });
const fill = (c, color, x, y, rx, ry = rx) => {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, 7);
  c.fill();
};
// 구멍 앞쪽 가장자리 아래를 가려 구멍 속으로 들어가는 것처럼 보이게 한다.
function within(c, rx, ry, draw) {
  c.save();
  c.beginPath();
  c.moveTo(-4, BASE);
  c.lineTo(-4, -4);
  c.lineTo(4, -4);
  c.lineTo(4, BASE);
  c.lineTo(rx, BASE);
  c.ellipse(0, BASE, rx, ry, 0, 0, Math.PI);
  c.closePath();
  c.clip();
  draw();
  c.restore();
}
const splash = (x, y, delay, n, colors) =>
  Array.from({ length: n }, (_, i) => ({
    color: colors[i % colors.length], delay: delay + random(0, 0.3), x: x + random(-0.3, 0.3), y: y + BASE,
    vx: random(-1.6, 1.6), vy: random(-4.2, -1.6), gravity: 11, size: random(0.05, 0.13), life: random(0.4, 0.7),
  }));

const ICE = [[-0.4, 0.43], [-0.49, 0.1], [-0.42, -0.34], [-0.16, -0.53], [0.2, -0.51], [0.44, -0.3], [0.48, 0.14], [0.39, 0.43]];
function ice(image, x, y) {
  const frozen = sprite(image, "#8fdcff70");
  const plain = sprite(image);
  const block = (c) => {
    c.beginPath();
    for (const p of ICE) c.lineTo(...p);
    c.closePath();
  };
  const draw = (c, age) => {
    const open = span(age, 0.42, 0.68) * (1 - span(age, 1.3, 1.6));
    const sink = clamp((age - 0.72) / 0.5) ** 1.6;
    const rx = 0.56 * open,
      ry = 0.2 * open;
    if (open) {
      fill(c, "#e9fbff", 0, BASE, rx * 1.1, ry * 1.16);
      fill(c, "#0a4f86", 0, BASE, rx, ry);
      fill(c, "#1e86c0", 0, BASE + ry * 0.25, rx * 0.86, ry * 0.7);
    }
    if (sink < 1)
      within(c, open ? rx : 4, open ? ry : 4, () => {
        c.translate(Math.sin(age * 60) * 0.012 * (age < 0.35), sink * 1.25);
        c.rotate(Math.sin(age * 9) * 0.1 * span(age, 0.6, 0.8));
        c.drawImage(plain, -0.5, -0.5, 1, 1);
        // 서리는 아래에서 위로 덮인다.
        const top = mix(0.5, -0.56, clamp(age / 0.32));
        c.beginPath();
        c.rect(-0.6, top, 1.2, 1.2);
        c.clip();
        c.drawImage(frozen, -0.5, -0.5, 1, 1);
        block(c);
        c.fillStyle = "#b9ecff66";
        c.fill();
        c.lineWidth = 0.035;
        c.strokeStyle = "#f4fdff";
        c.stroke();
        c.beginPath();
        c.moveTo(-0.34, 0.16);
        c.lineTo(-0.3, -0.24);
        c.lineTo(-0.14, -0.4);
        c.moveTo(0.32, 0.3);
        c.lineTo(0.37, 0.06);
        c.stroke();
      });
    if (open) {
      c.lineWidth = 0.025;
      c.strokeStyle = "#dff7ff";
      for (const k of [0, 0.5]) {
        const r = (age * 1.3 + k) % 1;
        c.globalAlpha = (1 - r) * open;
        c.beginPath();
        c.ellipse(0, BASE, rx * r, ry * r, 0, 0, 7);
        c.stroke();
      }
    }
  };
  return [scene(x, y, 1.65, draw), ...splash(x, y, 0.8, 16, ["#e9fbff", "#7fd0f5", "#3c9fd6"])];
}

const SUITS = ["♠", "♥", "♣", "♦"];
function cape(image, x, y) {
  const body = sprite(image);
  const cards = Array.from({ length: 22 }, (_, i) => {
    const from = { x: x + random(-0.25, 0.25), y: y + random(-0.4, 0.35) };
    const vx = random(-2.2, 3.2),
      vy = random(-4, -0.6),
      flip = random(5, 11),
      phase = random(0, 7);
    return {
      ...from, size: random(0.3, 0.38), life: random(1.6, 2.4), fade: 0.25,
      path(p, age) {
        const t = Math.max(0, age - 0.78);
        p.x = from.x + vx * t + Math.sin(t * 5 + phase) * 0.15 * t;
        p.y = from.y + vy * t + 1.9 * t * t;
        p.angle = phase + t * (vx < 0 ? -3 : 3);
      },
      draw(c, age) {
        if (age < 0.55) return;
        const turn = Math.cos(Math.max(0, age - 0.78) * flip);
        c.scale(Math.max(0.08, Math.abs(turn)), 1);
        c.fillStyle = turn > 0 ? "#fffdf6" : "#b3202c";
        c.strokeStyle = "#2b1a1a";
        c.lineWidth = 0.05;
        c.beginPath();
        c.rect(-0.36, -0.5, 0.72, 1);
        c.fill();
        c.stroke();
        if (turn > 0) {
          c.fillStyle = i % 2 ? "#d0202e" : "#1b1b22";
          // 글꼴 크기가 1보다 작으면 그려지지 않는 브라우저가 있어 크게 쓰고 줄인다.
          c.scale(0.01, 0.01);
          c.font = "64px serif";
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.fillText(SUITS[i % 4], 0, 4);
        } else {
          c.strokeStyle = "#ffd98a";
          c.strokeRect(-0.24, -0.38, 0.48, 0.76);
        }
      },
    };
  });
  const cloth = scene(x, y, 1.15, (c, age) => {
    const come = span(age, 0, 0.3),
      go = clamp((age - 0.72) / 0.4) ** 1.5;
    c.globalAlpha = 1 - go;
    c.translate(-2.2 * (1 - come) + 2.6 * go, -0.7 * (1 - come) - 1.1 * go);
    c.rotate(-0.5 * (1 - come) + 0.7 * go);
    const top = -0.68,
      wide = 0.68 * (1 - 0.35 * go),
      long = mix(0.55, 1.28, come);
    const hem = (u) => top + long + Math.sin(u * 14 + age * 16) * 0.05 + 0.05 * Math.cos(u * 3);
    const side = (u) => u * 1.14 + Math.sin(age * 14) * 0.04;
    const shape = () => {
      c.beginPath();
      c.moveTo(-wide, top);
      c.quadraticCurveTo(0, top + 0.12, wide, top);
      for (let i = 20; i >= 0; i--) c.lineTo(side((i / 10 - 1) * wide), hem((i / 10 - 1) * wide));
      c.closePath();
    };
    shape();
    const folds = c.createLinearGradient(-wide * 1.15, 0, wide * 1.15, 0);
    for (let i = 0; i <= 12; i++) folds.addColorStop(i / 12, (i + Math.floor(age * 5)) % 2 ? "#7c0f22" : "#d42a42");
    c.fillStyle = folds;
    c.fill();
    c.lineWidth = 0.045;
    c.strokeStyle = "#ffd46b";
    c.stroke();
    // 망토 위쪽을 쥔 흰 장갑
    for (const s of [-1, 1]) {
      fill(c, "#2a2230", s * wide, top + 0.01, 0.13);
      fill(c, "#ffffff", s * wide, top + 0.01, 0.1);
      fill(c, "#ffffff", s * (wide - 0.09), top + 0.06, 0.055);
    }
  });
  return [
    scene(x, y, 0.6, (c) => c.drawImage(body, -0.5, -0.5, 1, 1)),
    ...cards,
    cloth,
    ...Array.from({ length: 12 }, () => ({
      color: "#ffe9a0", glow: true, delay: 0.78, x, y, vx: random(-3, 3), vy: random(-3, 2), drag: 2,
      size: random(0.05, 0.12), life: random(0.3, 0.6),
    })),
  ];
}

// 점들을 부드럽게 잇는 곡선 위의 자리(0~1)
function along(points, u) {
  const at = Math.min(points.length - 1.0001, Math.max(0, u * (points.length - 1)));
  const i = Math.floor(at),
    t = at - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[Math.max(0, Math.min(points.length - 1, i + k))]);
  return [0, 1].map((k) =>
    b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
}
const ARMS = {
  back: [
    [[-0.34, 0.4], [-0.62, 0.1], [-0.74, -0.3], [-0.56, -0.6], [-0.4, -0.5]],
    [[0.34, 0.4], [0.62, 0.1], [0.76, -0.26], [0.6, -0.6], [0.42, -0.52]],
  ],
  front: [
    [[-0.42, 0.44], [-0.64, 0.16], [-0.46, -0.16], [-0.05, -0.08], [0.34, -0.14], [0.48, -0.32]],
    [[0.42, 0.44], [0.66, 0.26], [0.46, 0.08], [0.02, 0.2], [-0.36, 0.14], [-0.5, -0.02]],
  ],
};
function kraken(image, x, y) {
  const body = sprite(image);
  const arm = (c, points, grown, age, seed) => {
    if (!grown) return;
    const n = 30;
    const dots = Array.from({ length: n + 1 }, (_, i) => {
      const u = (i / n) * grown;
      const [px, py] = along(points, u);
      const sway = Math.sin(age * 8 + u * 5 + seed) * 0.035 * u;
      return [px + sway, py + sway * 0.6, mix(0.115, 0.03, i / n)];
    });
    for (const [px, py, r] of dots) fill(c, "#2a0d3d", px, py, r + 0.028);
    for (const [px, py, r] of dots) fill(c, "#8e44c4", px, py, r);
    for (let i = 3; i < n; i += 4) fill(c, "#ffc4ec", dots[i][0], dots[i][1] + dots[i][2] * 0.35, dots[i][2] * 0.42);
  };
  const draw = (c, age) => {
    const open = span(age, 0, 0.28) * (1 - span(age, 1.4, 1.68));
    const rise = span(age, 0.22, 0.52);
    const wrap = span(age, 0.42, 0.85);
    const sink = clamp((age - 1) / 0.4) ** 1.7;
    c.save();
    c.translate(0, BASE);
    c.scale(open, open * 0.36);
    fill(c, "#1a0433", 0, 0, 0.72);
    fill(c, "#5b1fb0", 0, 0, 0.5);
    fill(c, "#12021f", 0, 0, 0.4);
    c.rotate(age * 2.4);
    c.strokeStyle = "#d9a6ff";
    c.shadowColor = "#b35cff";
    c.shadowBlur = 12;
    c.lineWidth = 0.045;
    for (const r of [0.86, 0.7]) {
      c.beginPath();
      c.arc(0, 0, r, 0, 7);
      c.stroke();
    }
    for (const turn of [0, Math.PI]) {
      c.beginPath();
      for (let i = 0; i < 3; i++) c.lineTo(Math.cos(turn + i * 2.094) * 0.7, Math.sin(turn + i * 2.094) * 0.7);
      c.closePath();
      c.stroke();
    }
    for (let i = 0; i < 12; i++) fill(c, "#f3dcff", Math.cos(i * 0.5236) * 0.78, Math.sin(i * 0.5236) * 0.78, 0.035);
    c.restore();
    if (sink >= 1) return;
    within(c, 0.66, 0.24, () => {
      c.translate(0, sink * 1.5);
      // 기물 뒤로 솟아오르는 머리
      c.save();
      c.translate(0, mix(1.1, 0, rise));
      c.beginPath();
      c.moveTo(-0.46, 0.5);
      c.bezierCurveTo(-0.5, 0, -0.62, -0.5, -0.36, -0.82);
      c.bezierCurveTo(-0.2, -1.02, 0.2, -1.02, 0.36, -0.82);
      c.bezierCurveTo(0.62, -0.5, 0.5, 0, 0.46, 0.5);
      c.closePath();
      c.fillStyle = "#6c2ba3";
      c.fill();
      c.lineWidth = 0.05;
      c.strokeStyle = "#2a0d3d";
      c.stroke();
      fill(c, "#9b57d0", -0.14, -0.84, 0.1, 0.05);
      for (const s of [-1, 1]) {
        fill(c, "#2a0d3d", s * 0.24, -0.6, 0.15, 0.13);
        fill(c, "#ffe95c", s * 0.24, -0.6, 0.115, 0.095);
        fill(c, "#2a0d3d", s * 0.22, -0.59, 0.035, 0.085);
      }
      c.restore();
      ARMS.back.forEach((points, i) => arm(c, points, rise, age, i * 2));
      c.save();
      const squeeze = wrap * (1 + 0.3 * Math.sin(age * 30));
      c.translate(0, -0.06 * wrap);
      c.scale(1 - 0.07 * squeeze, 1 + 0.03 * squeeze);
      c.drawImage(body, -0.5, -0.5, 1, 1);
      c.restore();
      ARMS.front.forEach((points, i) => arm(c, points, wrap, age, 4 + i * 2));
    });
  };
  return [scene(x, y, 1.7, draw), ...splash(x, y, 1.15, 14, ["#d9a6ff", "#8e44c4", "#ffffff"])];
}

export const SCENES = { ice, cape, kraken };

/* ---- 체크메이트 ---- */

// 보드 바깥으로는 그리지 않게 한다.
const onBoard = (c, draw) => {
  c.save();
  c.beginPath();
  c.rect(0, 0, 8, 8);
  c.clip();
  draw();
  c.restore();
};
// MASS와 형식이 같다. alone이면 킹만 사라지고, cues는 [초, 효과음, 흔들림]이다.
export const FINALES = {
  sniper([{ image, x, y }]) {
    const SHOT = 2;
    const side = x < 4 ? 1 : -1;
    const scope = scene(0, 0, 3.1, (c, age) => {
      const loose = 1 - span(age, 0.2, 1.35);
      const kick = age > SHOT ? Math.exp(-(age - SHOT) * 7) : 0;
      const px = x + side * loose * 3.4 * Math.cos(age * 2.6) + Math.sin(age * 3) * 0.03,
        py = y + loose * (4 - y > 0 ? 2.6 : -2.6) * Math.cos(age * 3.4) - kick * 0.5;
      const r = mix(1.3, 2.1, loose) * (1 + kick * 0.2);
      const show = span(age, 0, 0.25) * (1 - span(age, 2.7, 3.1));
      const locked = age > 1.4;
      c.globalAlpha = show;
      onBoard(c, () => {
        c.beginPath();
        c.rect(-9, -9, 26, 26);
        c.arc(px, py, r, 0, 7);
        c.fillStyle = "#04060ae0";
        c.fill("evenodd");
      });
      c.translate(px, py);
      c.lineWidth = 0.13;
      c.strokeStyle = "#0b0e14";
      c.beginPath();
      c.arc(0, 0, r, 0, 7);
      c.stroke();
      c.lineWidth = 0.03;
      c.strokeStyle = "#7f8ea5";
      c.beginPath();
      c.arc(0, 0, r + 0.07, 0, 7);
      c.stroke();
      const color = locked ? "#ff2b2b" : "#10151d";
      c.strokeStyle = color;
      c.lineWidth = locked ? 0.045 : 0.035;
      c.beginPath();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        c.moveTo(a * 0.16, b * 0.16);
        c.lineTo(a * r, b * r);
        for (let k = 0.4; k < r - 0.1; k += 0.24) {
          c.moveTo(a * k - b * 0.07, b * k - a * 0.07);
          c.lineTo(a * k + b * 0.07, b * k + a * 0.07);
        }
      }
      c.stroke();
      if (locked && age < SHOT) {
        const pulse = 0.62 + 0.06 * Math.sin(age * 25);
        c.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + 0.45;
          c.moveTo(Math.cos(a) * pulse, Math.sin(a) * pulse);
          c.arc(0, 0, pulse, a, a + 0.67);
        }
        c.stroke();
        fill(c, "#ff5050", 0, 0, 0.055);
      }
    });
    const flash = scene(0, 0, SHOT + 0.16, (c, age) => {
      if (age < SHOT) return;
      c.globalAlpha = 0.35 * (1 - (age - SHOT) / 0.16);
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 8, 8);
    });
    const body = sprite(image);
    const shards = pieceShards(image, 6).map((s) => ({
      ...s, delay: SHOT, x: x + s.dx, y: y + s.dy,
      vx: s.dx * random(6, 13) + side * random(0, 3), vy: s.dy * random(6, 11) - random(1, 4.5),
      gravity: 11, spin: random(-14, 14), life: random(1, 1.6), grow: random(0, 1.3),
    }));
    const sparks = Array.from({ length: 26 }, (_, i) => ({
      color: i % 2 ? "#ffffff" : "#ffb347", glow: true, delay: SHOT, x, y,
      vx: random(-7, 7), vy: random(-7, 4), gravity: 9, size: random(0.04, 0.11), life: random(0.3, 0.8),
    }));
    return {
      alone: true,
      time: 3.3,
      cues: [[1.4, "lock"], [SHOT, "shot", 3]],
      list: [
        scene(x, y, SHOT, (c) => c.drawImage(body, -0.5, -0.5, 1, 1)),
        ...shards, scope, flash, ...sparks, { ...ring(x, y, "#ffffff"), delay: SHOT },
      ],
    };
  },

  // 왼쪽에서 들어온 파도가 오른쪽으로 쓸고 나간다. 이긴 쪽 기물은 물속에서 버틴다.
  wave(men) {
    const SPEED = 5,
      LIFE = 3;
    const front = (v, age) => -1 + SPEED * age + 0.34 * Math.sin(v * 1.7 + age * 3) + 0.14 * Math.sin(v * 4.1 - age * 5);
    const edge = (c, age, back) => {
      c.beginPath();
      c.moveTo(back, -0.5);
      for (let v = -0.5; v <= 8.5; v += 0.2) c.lineTo(front(v, age), v);
      c.lineTo(back, 8.5);
      c.closePath();
    };
    const water = scene(0, 0, LIFE, (c, age) => {
      const head = -1 + SPEED * age;
      onBoard(c, () => {
        // 앞에 드리운 그림자
        const shade = c.createLinearGradient(head, 0, head + 1.3, 0);
        shade.addColorStop(0, "#00142688");
        shade.addColorStop(1, "#00142600");
        c.fillStyle = shade;
        c.fillRect(head - 0.5, 0, 1.8, 8);
        edge(c, age, head - 5.5);
        const deep = c.createLinearGradient(head - 5.5, 0, head + 0.5, 0);
        deep.addColorStop(0, "#2aa7d800");
        deep.addColorStop(0.45, "#2aa7d8b0");
        deep.addColorStop(0.85, "#0d6aa8f0");
        deep.addColorStop(1, "#0a4d86");
        c.fillStyle = deep;
        c.fill();
        c.lineWidth = 0.05;
        c.strokeStyle = "#c9f1ff66";
        for (let k = 1; k < 5; k++) {
          c.beginPath();
          for (let v = -0.5; v <= 8.5; v += 0.25) c.lineTo(front(v + k * 0.9, age - k * 0.06) - k * 0.85, v);
          c.stroke();
        }
      });
    });
    const foam = scene(0, 0, LIFE, (c, age) =>
      onBoard(c, () => {
        const head = -1 + SPEED * age;
        edge(c, age, head - 2.4);
        const veil = c.createLinearGradient(head - 2.4, 0, head + 0.4, 0);
        veil.addColorStop(0, "#5cc8ee00");
        veil.addColorStop(1, "#5cc8ee99");
        c.fillStyle = veil;
        c.fill();
        for (const [lag, color, big] of [[0.34, "#a9def2", 0.3], [0, "#ffffff", 0.24]])
          for (let i = 0; i <= 46; i++) {
            const v = i * 0.18 - 0.1;
            fill(c, color, front(v, age) - lag + 0.08 * Math.sin(i * 2.3 + age * 9), v, big * (0.6 + 0.4 * Math.sin(i * 1.9 + age * 4) ** 2));
          }
      }),
    );
    const swept = men.map(({ image, x, y }) => {
      const body = sprite(image);
      const start = (x + 0.8) / SPEED,
        phase = random(0, 7),
        spin = random(-2.2, 2.2);
      return {
        image: body, x, y, life: LIFE, fade: 0.01,
        path(p, age) {
          const t = Math.max(0, age - start);
          p.x = x + SPEED * (t - 0.2 * (1 - Math.exp(-t / 0.2)));
          const out = Math.max(0, p.x - 7.8);
          p.y = y + Math.sin(t * 5 + phase) * 0.22 * clamp(t * 3) + out * out * 0.35;
          p.angle = spin * t + Math.sin(t * 6 + phase) * 0.35 * clamp(t * 3);
          p.alpha = clamp(1.6 - out);
        },
      };
    });
    const spray = Array.from({ length: 70 }, (_, i) => {
      const delay = random(0.2, 1.75);
      return {
        color: i % 3 ? "#ffffff" : "#9fe0fa", delay, x: -1 + SPEED * delay, y: random(0, 8),
        vx: random(3, 7), vy: random(-3, -0.5), gravity: 7, size: random(0.05, 0.14), life: random(0.35, 0.6),
      };
    });
    return { time: 2.7, list: [water, ...swept, foam, ...spray] };
  },
};
