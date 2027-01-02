// 화소마다 높이, 법선, 빛을 계산해 재질을 그린다. tools/matter.mjs가 브라우저 안에서 부른다.
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const norm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hash = (x, y, s = 0) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y, s = 0) => {
  const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v) * 2 - 1;
};
const fbm = (x, y, s = 0, n = 4) => { let v = 0, a = 0.5; for (let i = 0; i < n; i++, a /= 2, x *= 2.03, y *= 2.03) v += a * noise(x, y, s + i); return v; };
// 가장 가까운 점 둘의 거리 차. 0이면 경계이며, 금과 물결 그물에 쓴다. period가 있으면 이어 붙는 무늬가 된다.
const cells = (x, y, s = 0, period = 0) => {
  const i = Math.floor(x), j = Math.floor(y);
  let a = 9, b = 9;
  const w = (n) => (period ? ((n % period) + period) % period : n);
  for (let p = i - 1; p <= i + 1; p++) for (let q = j - 1; q <= j + 1; q++) {
    const d = Math.hypot(p + hash(w(p), w(q), s) - x, q + hash(w(p), w(q), s + 7) - y);
    if (d < a) (b = a), (a = d); else if (d < b) b = d;
  }
  return b - a;
};
const LIGHT = norm(-0.5, -0.68, 0.62);

function paint(size, out, shade) {
  const big = new OffscreenCanvas(size, size), c = big.getContext("2d"), image = c.createImageData(size, size);
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k += 4) {
    const [r, g, b, a = 1] = shade(x, y, y * size + x);
    image.data[k] = clamp(r) * 255, image.data[k + 1] = clamp(g) * 255, image.data[k + 2] = clamp(b) * 255, image.data[k + 3] = clamp(a) * 255;
  }
  c.putImageData(image, 0, 0);
  const node = document.createElement("canvas");
  node.width = node.height = out;
  const d = node.getContext("2d");
  d.imageSmoothingQuality = "high";
  d.drawImage(big, 0, 0, out, out);
  return node.toDataURL("image/webp", 0.86);
}
function blur(src, size, r) {
  let a = Float32Array.from(src), b = new Float32Array(a.length);
  for (let pass = 0; pass < 6; pass++) {
    const [u, v] = pass % 2 ? [size, 1] : [1, size];
    for (let j = 0; j < size; j++) {
      let sum = 0;
      const at = (i) => a[clamp(i, 0, size - 1) * u + j * v];
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < size; i++) (b[i * u + j * v] = sum / (2 * r + 1)), (sum += at(i + r + 1) - at(i - r));
    }
    [a, b] = [b, a];
  }
  return a;
}
// 안쪽 화소에서 바깥까지의 거리
function depth(inside, size) {
  const d = new Float32Array(size * size), R = Math.SQRT2;
  for (let k = 0; k < d.length; k++) d[k] = inside[k] ? 1e6 : 0;
  const pass = (from, to, by, s) => {
    for (let y = from; y !== to; y += by) for (let x = from; x !== to; x += by) {
      const k = y * size + x;
      if (!d[k] || x < 1 || y < 1 || x > size - 2 || y > size - 2) continue;
      d[k] = Math.min(d[k], d[k - s] + 1, d[k - s * size] + 1, d[k - s * size - 1] + R, d[k - s * size + 1] + R);
    }
  };
  pass(0, size, 1, 1), pass(size - 1, -1, -1, -1);
  return d;
}

const N = 512, U = N / 100; // 기물은 100칸 좌표를 512화소로 계산한다.
function stencil(draw) {
  const c = new OffscreenCanvas(N, N).getContext("2d");
  c.scale(U, U), (c.lineJoin = c.lineCap = "round");
  draw(c);
  const data = c.getImageData(0, 0, N, N).data, out = new Float32Array(N * N);
  for (let k = 0; k < out.length; k++) out[k] = data[k * 4 + 3] / 255;
  return out;
}
// 부품마다 둥글게 부풀린 높이. rough는 윤곽을 흐트러뜨리는 정도, soft는 부품이 녹아 붙는 정도다.
function sculpt(shape, { round = 12, rough = 0, scale = 0.1, soft = 0, grow = 0, seed = 3 }) {
  const height = new Float32Array(N * N), mask = new Float32Array(N * N);
  const parts = soft ? [shape.body.join("")] : shape.body;
  for (const d of parts) {
    let m = stencil((c) => { const p = new Path2D(d); c.fill(p, "nonzero"); if (grow) (c.lineWidth = grow * 2), c.stroke(p); });
    if (soft) m = blur(m, N, Math.round(soft * U));
    const moved = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = x / U, v = y / U;
      const p = Math.round(x + fbm(u * scale, v * scale, seed, 3) * rough * U * 2), q = Math.round(y + fbm(u * scale, v * scale, seed + 9, 3) * rough * U * 2);
      moved[k] = p < 0 || q < 0 || p >= N || q >= N ? 0 : +(m[q * N + p] > 0.5);
    }
    const inner = depth(moved, N);
    for (let k = 0; k < height.length; k++) if (moved[k]) {
      const t = clamp(inner[k] / U / round);
      height[k] = Math.max(height[k], round * Math.sqrt(1 - (1 - t) ** 2));
      mask[k] = 1;
    }
  }
  return { height, mask, inner: depth(mask, N), edge: blur(mask, N, 1) };
}
const slope = (h, k, size, gain) => norm((h[k - 1] - h[k + 1]) * gain, (h[k - size] - h[k + size]) * gain, 1);
const inked = (shape) => blur(stencil((c) => {
  c.lineWidth = 2.1;
  for (const d of shape.line) c.stroke(new Path2D(d));
  for (const [x, y, r] of shape.dot || []) c.beginPath(), c.arc(x, y, r, 0, 7), c.fill();
}), N, 1);
// 바닥 그림자
const shadow = (u, v, power) => power * Math.exp(-(((u - 54) / 27) ** 2 + ((v - 90) / 4.6) ** 2) * 1.5);
// 위에 놓은 색을 아래 색과 합친다. 색은 [r, g, b, 불투명도]
const over = (top, under) => {
  const a = top[3] + under[3] * (1 - top[3]);
  return a ? [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) : [0, 0, 0, 0];
};
// 밝은 창문과 하늘이 있는 방이 비친 모습
const room = ([x, y, z], sharp) => {
  const s = sharp ? 0.03 : 0.12;
  const pane = step(-0.72, -0.72 + s, x) * step(-0.3, -0.3 - s, x) * step(-0.82, -0.82 + s, y) * step(0.25, 0.25 - s, y);
  const strip = step(0.62, 0.62 + s, x) * step(0.86, 0.86 - s, x) * step(-0.5, -0.5 + s, y) * step(0.65, 0.65 - s, y);
  return clamp(pane + strip * 0.55);
};

const pieces = {
  // 뭉쳐 깎은 눈 위에 새 눈이 쌓인 모습
  snow(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 15, rough: 1.3, scale: 0.13, grow: 1.5, soft: 0.5 });
    const ink = inked(shape), rough = new Float32Array(N * N), cap = new Float32Array(N * N);
    // 위를 보는 면마다 쌓이는 두께
    for (let x = 0; x < N; x++) {
      let run = 0;
      for (let y = 0; y < N; y++) {
        const k = y * N + x;
        if (!body.mask[k]) { run = 0; continue; }
        if (!run++) {
          const u = x / U, thick = (8 + 3.4 * noise(u * 0.2, y * 0.02, 5) + 1.2 * noise(u * 0.5, 1, 6)) * U;
          const side = Math.min(1, Math.min(body.inner[clamp(y + 12, 0, N - 1) * N + x] / 9, 1));
          for (let j = -Math.round(thick * 0.42); j < thick * 0.75 * (0.35 + 0.65 * side); j++) if (y + j >= 0 && y + j < N) cap[(y + j) * N + x] = 1;
        }
      }
    }
    const pile = blur(cap, N, 5);
    const mound = (u, v) => v - (88.5 - 6.5 * Math.sqrt(Math.max(0, 1 - ((u - 50) / 41) ** 2)) * (0.75 + 0.5 * noise(u * 0.16, 2, 8)));
    const h = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = x / U, v = y / U;
      rough[k] = fbm(u * 0.14, v * 0.14, 11, 2) * 3 + noise(u * 0.9, v * 0.9, 2) * 0.16;
      const m = clamp(mound(u, v) / 3);
      const c = step(0.35, 0.75, pile[k]);
      h[k] = Math.max(body.height[k] + c * 6 - ink[k] * 2.4 * (1 - c), c * 5, m * 7) + rough[k];
    }
    const soft = blur(h, N, 4), low = blur(h, N, 14);
    return paint(N, 256, (x, y, k) => {
      const u = x / U, v = y / U;
      if (x < 1 || y < 1 || x > N - 2 || y > N - 2) return [0, 0, 0, 0];
      const c = step(0.42, 0.58, pile[k]);
      const m = step(0, 0.5, mound(u, v)) * step(97, 95, v + 0.02 * (u - 50) ** 2 * 0.9) ;
      const a = Math.max(body.edge[k], c, m);
      const n = slope(soft, k, N, 2.6);
      const sun = clamp(dot(n, LIGHT) * 0.85 + 0.3);
      const shut = clamp(1 - (low[k] - h[k]) * 0.13, 0.45, 1); // 움푹한 곳은 어둡다.
      const fresh = Math.max(c, m);
      const grain = (hash(x, y, 1) - 0.5) * 0.05;
      const dark = white ? [0.46, 0.58, 0.76] : blend([0.035, 0.075, 0.16], [0.44, 0.56, 0.75], fresh);
      const lit = white ? [1, 1, 1] : blend([0.36, 0.47, 0.64], [1, 1, 1], fresh);
      let tone = blend(dark, lit, clamp(sun * shut + grain));
      if (hash(x >> 1, y >> 1, 4) > 0.9965 && sun > 0.5) tone = [1, 1, 1];
      // 밝은 칸에서도 윤곽이 보이게 가장자리에 푸른 그늘을 둔다.
      const rim = 1 - step(0, white ? 4 : 2, body.inner[k] / U);
      if (body.mask[k] && !m) tone = blend(tone, white ? [0.13, 0.25, 0.45] : [0.02, 0.05, 0.12], rim * (white ? 0.95 : 0.5) * (1 - c * (white ? 0.2 : 0.5)));
      return over([...tone, a], [0.08, 0.16, 0.32, shadow(u, v, 0.75)]);
    });
  },
  // 깎은 면, 속의 금과 기포가 보이는 얼음
  ice(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 10, rough: 0.5, scale: 0.3 });
    const ink = inked(shape), h = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = x / U, v = y / U;
      // 면마다 다른 기울기를 더해 깎인 느낌을 낸다.
      const i = Math.floor(u / 9 + noise(v * 0.09, 1, 2)), j = Math.floor(v / 12 + noise(u * 0.09, 4, 2));
      h[k] = body.height[k] + ((hash(i, j, 3) - 0.5) * (u % 9) + (hash(i, j, 4) - 0.5) * (v % 12)) * 0.32 + fbm(u * 0.12, v * 0.12, 6, 3) * 2.4 - ink[k] * 1.5;
    }
    const soft = blur(h, N, 2);
    return paint(N, 256, (x, y, k) => {
      const u = x / U, v = y / U;
      const floor = [0.02, 0.2, 0.36, shadow(u, v, 0.45)];
      // 바닥에 고인 녹은 물과 서리
      const pool = ((u - 50) / (38 + 3 * noise(u * 0.2, v * 0.2, 3))) ** 2 + ((v - 90) / 5.2) ** 2;
      const wet = over([0.8, 0.95, 1, 0.5 * step(1, 0.97, pool) * step(0.72, 0.99, pool) + 0.16 * step(1, 0.9, pool)], floor);
      if (!body.edge[k] || x < 1 || y < 1 || x > N - 2 || y > N - 2) return wet;
      const n = slope(soft, k, N, 2), face = n[2], d = body.inner[k] / U;
      const deep = white ? [0.5, 0.84, 0.97] : [0.0, 0.03, 0.12], thin = white ? [0.95, 1, 1] : [0.03, 0.2, 0.4];
      // 얼음을 지나며 꺾인 빛
      const bent = 0.5 + 0.5 * Math.sin((u + n[0] * 26) * 0.16 + (v + n[1] * 26) * 0.11 + fbm(u * 0.05, v * 0.05, 8, 2) * 4);
      let tone = blend(deep, thin, clamp(0.16 + bent * 0.55 + clamp(-n[1]) * 0.45));
      let a = white ? 0.76 + 0.2 * (1 - face) : 0.84 + 0.14 * (1 - face);
      const wx = u + fbm(u * 0.08, v * 0.08, 20, 3) * 9, wy = v + fbm(u * 0.08, v * 0.08, 25, 3) * 9;
      const split = step(0.05, 0, cells(wx / 17, wy / 21, 31)) * step(-0.25, 0.25, noise(u * 0.06, v * 0.06, 33));
      const veil = step(0.24, 0, cells(wx / 17 + 0.07, wy / 21 + 0.05, 31)) * 0.28;
      tone = blend(tone, white ? [1, 1, 1] : [0.3, 0.68, 0.88], clamp(split * 0.8 + veil * (white ? 1 : 0.5))), (a = Math.max(a, split * 0.95));
      const bi = Math.floor(u / 4), bj = Math.floor(v / 4), size = hash(bi, bj, 50);
      if (size > 0.8) {
        const r = Math.hypot(u - (bi + 0.3 + hash(bi, bj, 51) * 0.4) * 4, v - (bj + 0.3 + hash(bi, bj, 52) * 0.4) * 4) / (0.35 + (size - 0.8) * 4);
        tone = blend(tone, [1, 1, 1], step(1, 0.8, r) * (0.3 + 0.6 * step(0.45, 0.95, r)));
      }
      const frost = clamp(step(80, 90, v + noise(u * 0.5, v * 0.5, 9) * 3) * 0.5 + step(0.3, 0.9, noise(u * 1.4, v * 1.4, 14)) * 0.12);
      tone = blend(tone, [0.94, 0.99, 1], frost * (white ? 1 : 0.3));
      const shine = Math.max(room(n, true) * 0.8, clamp(dot(n, norm(-0.4, -0.55, 0.75))) ** 60);
      tone = blend(tone, [1, 1, 1], shine * (white ? 0.95 : 0.8)), (a = Math.max(a, shine));
      tone = blend(tone, white ? [0.03, 0.3, 0.5] : [0, 0.02, 0.07], step(2, 0.4, d) * 0.95);
      tone = blend(tone, white ? [1, 1, 1] : [0.35, 0.72, 0.92], step(1.2, 2, d) * step(3.4, 2.2, d) * (0.35 + 0.5 * clamp(dot(n, LIGHT))));
      tone = blend(tone, white ? [0.07, 0.42, 0.63] : [0.6, 0.9, 1], ink[k] * 0.6);
      return over([...tone, Math.max(a, step(2, 0, d)) * body.edge[k]], wet);
    });
  },
  // 기물 모양으로 솟은 바닷물
  sea(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 13, rough: 1.7, scale: 0.07, soft: 0.45, grow: 0.9, seed: white ? 3 : 40 });
    const ink = inked(shape), h = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = x / U, v = y / U;
      h[k] = body.height[k] + Math.sin(v * 0.42 + Math.sin(u * 0.13) * 2 + fbm(u * 0.07, v * 0.07, 2, 2) * 5) * 0.9 + fbm(u * 0.11, v * 0.11, 4, 2) * 2 - ink[k] * 1.3;
    }
    const soft = blur(h, N, 4);
    // 튀어 오른 물방울 [x, y, 반지름]
    const drops = [[13, 72, 2.4], [18, 64, 1.5], [86, 70, 2.1], [81, 61, 1.4], [9, 80, 1.6], [91, 79, 1.5]];
    return paint(N, 256, (x, y, k) => {
      const u = x / U, v = y / U;
      // 밑동 둘레에 퍼지는 물결
      const pool = Math.hypot((u - 50) / 46, (v - 89) / 8.6) + noise(u * 0.12, v * 0.3, 6) * 0.06;
      const ring = step(1, 0.94, pool) * (0.3 + 0.7 * step(0.7, 0.94, pool)) + 0.6 * step(0.74, 0.7, pool) * step(0.6, 0.68, pool);
      let under = over([...(white ? [0.75, 1, 0.97] : [0.05, 0.42, 0.56]), clamp(ring) * 0.72], [0, 0.12, 0.2, shadow(u, v, 0.5)]);
      for (const [p, q, r] of drops) {
        const e = Math.hypot(u - p, v - q) / r;
        if (e < 1) under = over([...blend(white ? [0.5, 0.92, 0.92] : [0.02, 0.3, 0.45], [1, 1, 1], step(0.5, 0.15, Math.hypot(u - p + r * 0.3, v - q + r * 0.35) / r) + step(0.75, 1, e) * (white ? 0.1 : 0.25)), 0.92 * step(1, 0.85, e)], under);
      }
      if (!body.edge[k] || x < 1 || y < 1 || x > N - 2 || y > N - 2) return under;
      const n = slope(soft, k, N, 2.3), d = body.inner[k] / U;
      const deep = white ? [0.42, 0.87, 0.88] : [0.0, 0.04, 0.12], shallow = white ? [0.95, 1, 0.99] : [0.01, 0.27, 0.42];
      const px = u + n[0] * 16, py = v + n[1] * 16; // 굴절
      const sink = clamp(0.62 - py / 190 + fbm(px * 0.05, py * 0.05, 3, 3) * 0.7 + clamp(-n[1]) * 0.2);
      let tone = blend(deep, shallow, sink);
      const wx = px + fbm(px * 0.07, py * 0.07, 12, 2) * 9, wy = py + fbm(px * 0.07, py * 0.07, 15, 2) * 9;
      const web = step(0.17, 0, cells(wx / 13, wy / 10, 21));
      tone = blend(tone, white ? [1, 1, 1] : [0.15, 0.7, 0.78], web * (white ? 0.7 : 0.4));
      let a = (white ? 0.84 : 0.88) + 0.2 * (1 - n[2]);
      for (let i = 0; i < 9; i++) {
        const r = 0.6 + hash(i, 1, 60) * 1.3, e = Math.hypot(u - 33 - hash(i, 2, 60) * 34, v - 24 - hash(i, 3, 60) * 60) / r;
        if (e < 1) tone = blend(tone, [1, 1, 1], 0.2 + 0.7 * step(0.55, 0.95, e));
      }
      tone = blend(tone, white ? [0, 0.2, 0.32] : [0, 0.01, 0.05], step(3, 0.5, d) * 0.92);
      tone = blend(tone, white ? [1, 1, 1] : [0.2, 0.72, 0.78], step(1.7, 2.6, d) * step(5, 3, d) * clamp(0.25 - n[1] * 0.3 + n[0] * 0.5) * 0.9);
      const shine = Math.max(clamp(dot(n, norm(-0.42, -0.5, 0.78))) ** 46, 0.85 * clamp(dot(n, norm(0.55, 0.25, 0.75))) ** 70);
      tone = blend(tone, [1, 1, 1], clamp(shine * 1.25));
      tone = blend(tone, white ? [0, 0.45, 0.52] : [0.45, 0.95, 0.92], ink[k] * 0.5);
      // 밑동의 거품
      const foam = step(84, 90, v + noise(u * 0.35, 3, 9) * 3) * step(0.05, 0.22, cells(u / 3.4, v / 3, 17));
      tone = blend(tone, [1, 1, 1], (1 - foam) * step(84, 90, v + noise(u * 0.35, 3, 9) * 3) * 0.7 + foam * 0.15);
      return over([...tone, Math.max(a, shine, foam) * body.edge[k]], under);
    });
  },
  // 바닥이 그대로 비치는 유리
  glass(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 11 });
    const ink = inked(shape), soft = blur(body.height.map((v, k) => v - ink[k] * 1.2), N, 3);
    return paint(N, 256, (x, y, k) => {
      const u = x / U, v = y / U;
      // 유리를 지난 빛이 그림자 속에 모인다.
      const spot = Math.exp(-(((u - 62) / 12) ** 2 + ((v - 91) / 2) ** 2) * 2);
      const under = over([...(white ? [1, 1, 1] : [0.75, 0.8, 1]), spot * (white ? 0.75 : 0.3)], [0.03, 0.06, 0.12, shadow(u, v, 0.42)]);
      if (!body.edge[k] || x < 1 || y < 1 || x > N - 2 || y > N - 2) return under;
      const n = slope(soft, k, N, 2.2), d = body.inner[k] / U, bent = 1 - n[2];
      let tone = white ? blend([0.95, 0.99, 1], [0.5, 0.66, 0.78], step(0.3, 0.8, bent)) : blend([0.03, 0.04, 0.07], [0.0, 0.0, 0.01], bent);
      let a = white ? 0.56 + 0.3 * step(0.15, 0.85, bent) : 0.68 + 0.35 * step(0.1, 0.7, bent);
      // 뒤집혀 비친 바닥
      const flip = step(0.15, 0.55, n[1]) * step(0.95, 0.7, n[1]);
      tone = blend(tone, white ? [1, 1, 1] : [0.4, 0.47, 0.6], flip * 0.6), (a = Math.max(a, flip * (white ? 0.55 : 0.7)));
      // 가장자리에서 갈라진 빛
      const split = step(0.45, 0.62, n[0]) * step(0.8, 0.66, n[0]);
      tone = blend(tone, blend([1, 0.72, 0.5], [0.5, 0.75, 1], step(0.5, 0.75, n[0])), split * 0.55), (a = Math.max(a, split * 0.6));
      const line = step(2, 0.5, d), inner = step(1.3, 1.9, d) * step(3, 2.1, d);
      tone = blend(tone, white ? [0.1, 0.2, 0.3] : [0, 0, 0], line * 0.9), (a = Math.max(a, line * 0.9));
      tone = blend(tone, [1, 1, 1], inner * (white ? 0.85 : 0.5)), (a = Math.max(a, inner * 0.75));
      tone = blend(tone, white ? [0.15, 0.27, 0.38] : [0.75, 0.82, 0.95], ink[k] * 0.55), (a = Math.max(a, ink[k] * 0.6));
      const shine = Math.max(room(n, true) * 0.92, clamp(dot(n, norm(-0.4, -0.5, 0.78))) ** 90);
      tone = blend(tone, [1, 1, 1], shine * (white ? 1 : 0.85)), (a = Math.max(a, shine * 0.95));
      return over([...tone, a * body.edge[k]], under);
    });
  },
};

const B = 1024, C = B / 8;
// 경계가 구불거리는 칸. 밝은 칸이면 lit이 1, edge는 칸 가장자리까지의 거리(칸 단위)다.
const square = (x, y, wave, scale, seed) => {
  const u = x / C + fbm((x / C) * scale, (y / C) * scale, seed, 3) * wave, v = y / C + fbm((x / C) * scale, (y / C) * scale, seed + 5, 3) * wave;
  const i = clamp(Math.floor(u), 0, 7), j = clamp(Math.floor(v), 0, 7);
  return { lit: (i + j + 1) % 2, edge: Math.min(u - i, i + 1 - u, v - j, j + 1 - v) };
};
const boards = {
  // 밝은 칸은 소복이 쌓인 눈, 어두운 칸은 눌러 다진 눈
  snow() {
    const h = new Float32Array(B * B), lit = new Float32Array(B * B);
    for (let y = 0, k = 0; y < B; y++) for (let x = 0; x < B; x++, k++) {
      const u = x / C, v = y / C, s = square(x, y, 0.1, 2.6, 3);
      const p = step(-0.05, 0.3, s.edge);
      lit[k] = 0.5 + (s.lit - 0.5) * step(0, 0.05, s.edge);
      h[k] = s.lit ? 9 + 13 * p + fbm(u * 1.1, v * 1.1, 4, 2) * 13 : 9 - 9 * p + fbm(u * 1.6, v * 1.6, 9, 2) * 8;
      h[k] += noise(u * 26, v * 26, 2) * 0.5 + noise(u * 11, v * 11, 3) * 0.5;
    }
    const soft = blur(h, B, 4), low = blur(h, B, 16);
    return paint(B, B, (x, y, k) => {
      if (!x || !y || x === B - 1 || y === B - 1) return [0.8, 0.87, 0.95];
      const sun = clamp(dot(slope(soft, k, B, 0.95), LIGHT) * 0.95 + 0.2);
      const shut = clamp(1 - (low[k] - h[k]) * 0.035, 0.5, 1);
      let tone = blend(blend([0.25, 0.38, 0.58], [0.5, 0.63, 0.82], lit[k]), blend([0.62, 0.74, 0.89], [1, 1, 1], lit[k]), clamp(sun * shut + (hash(x, y, 1) - 0.5) * 0.09 + (hash(x >> 1, y >> 1, 2) - 0.5) * 0.07));
      if (hash(x >> 1, y >> 1, 4) > 0.998) tone = [1, 1, 1];
      return tone;
    });
  },
  // 얼어붙은 호수. 어두운 칸은 속이 비치는 맑은 얼음, 밝은 칸은 서리가 낀 얼음
  ice() {
    const crack = (u, v, s, f) => cells(u / f + fbm(u * 0.9, v * 0.9, s, 3) * 0.35, v / f + fbm(u * 0.9, v * 0.9, s + 4, 3) * 0.35, s);
    return paint(B, B, (x, y) => {
      const u = x / C, v = y / C, s = square(x, y, 0.012, 3, 3);
      const cloud = fbm(u * 0.8, v * 0.8, 5, 5);
      let tone = blend([0.01, 0.13, 0.27], [0.08, 0.45, 0.62], clamp(0.42 + cloud * 1.1));
      // 얼음 속으로 비스듬히 내려가는 금
      let sheet = 0;
      for (let i = 1; i < 10; i++) sheet += step(0.035, 0, crack(u + i * 0.016, v - i * 0.022, 31, 2.3)) * (1 - i / 10) * 0.16;
      tone = blend(tone, [0.6, 0.92, 1], clamp(sheet));
      // 층층이 갇힌 기포
      for (let layer = 0; layer < 3; layer++) {
        const f = 3.2 + layer * 1.6, i = Math.floor(u * f), j = Math.floor(v * f), q = hash(i, j, 70 + layer);
        if (q < 0.8 || noise(u * 0.5, v * 0.5, 77) < -0.1) continue;
        const r = Math.hypot(u * f - i - 0.5, v * f - j - 0.5) / (0.1 + (q - 0.8) * 1.3);
        tone = blend(tone, [0.85, 0.98, 1], step(1, 0.85, r) * (0.22 + 0.5 * step(0.55, 0.95, r)));
      }
      const streak = fbm(u * 1.2 + v * 9, v * 1.2 - u * 1.5, 41, 4), rime = fbm(u * 7, v * 7, 45, 4);
      const frost = clamp(0.9 + streak * 0.2 + rime * 0.16) * step(0, 0.035, s.edge);
      if (s.lit) tone = blend(tone, blend([0.68, 0.87, 0.95], [0.97, 1, 1], clamp(0.6 + rime * 0.6 + streak * 0.4)), clamp(frost, 0, 0.94));
      const line = crack(u, v, 31, 2.3), hair = crack(u, v, 61, 1.1);
      tone = blend(tone, [1, 1, 1], step(0.022, 0.002, line) * 0.95);
      tone = blend(tone, [0.02, 0.25, 0.42], step(0.02, 0.03, line) * step(0.05, 0.03, line) * (s.lit ? 0.35 : 0));
      tone = blend(tone, [0.95, 1, 1], step(0.014, 0, hair) * step(0, 0.4, noise(u * 0.7, v * 0.7, 66)) * 0.7);
      // 칸 사이에 새긴 홈
      tone = blend(tone, [0, 0.16, 0.3], step(0.028, 0.008, s.edge) * 0.6);
      // 매끈한 면에 비친 하늘
      const glare = step(0.1, 0.5, Math.sin((u + v) * 0.62 + 0.4 + fbm(u * 0.4, v * 0.4, 80, 2) * 0.7));
      return blend(tone, [0.9, 0.98, 1], glare * (s.lit ? 0.1 : 0.17));
    });
  },
  // 물속에 잠긴 산호 모래(밝은 칸)와 깊은 바다(어두운 칸)
  sea() {
    return paint(B, B, (x, y) => {
      const u = x / C, v = y / C;
      const gx = fbm(u * 1.3, v * 1.3, 8, 3), gy = fbm(u * 1.3, v * 1.3, 12, 3);
      const s = square(x, y, 0.13, 1.7, 3), ripple = Math.sin(v * 9 + gx * 9 + Math.sin(u * 2) * 1.4);
      const t = 0.5 + (s.lit - 0.5) * step(0, 0.09, s.edge);
      const deep = blend([0.0, 0.17, 0.33], [0.02, 0.38, 0.55], clamp(0.5 + gx * 0.9 + gy * 0.4));
      const sand = blend([0.2, 0.68, 0.7], [0.62, 0.93, 0.84], clamp(0.5 + gy * 0.9 + ripple * 0.1));
      let tone = blend(deep, sand, t);
      const web = cells(u * 1.7 + gx * 0.9, v * 1.7 + gy * 0.9, 21);
      tone = blend(tone, [0.85, 1, 0.97], step(0.16, 0, web) * (0.18 + 0.2 * t));
      // 수면의 잔물결에 부서지는 빛
      const a = fbm(u * 2.2, v * 5, 30, 4);
      tone = blend(tone, [0.75, 0.97, 1], step(0.22, 0.42, a) * 0.3);
      tone = blend(tone, [0, 0.1, 0.22], step(-0.2, -0.42, a) * 0.22);
      // 해변에 닿는 거품
      const shore = Math.min(u, v, 8 - u, 8 - v) + fbm(u * 1.6, v * 1.6, 50, 4) * 0.16;
      const lace = step(0.05, 0.16, cells(u * 7, v * 7, 55));
      return blend(tone, [1, 1, 1], clamp(step(0.06, 0, shore) + step(0.2, 0.04, shore) * (1 - lace) * 0.7));
    });
  },
  // 맑은 유리(어두운 칸)와 뿌옇게 간 유리(밝은 칸). 뒤가 비치도록 불투명도를 함께 굽는다.
  glass() {
    return paint(B, B, (x, y) => {
      const u = x / C, v = y / C, fu = u % 1, fv = v % 1, lit = (Math.floor(u) + Math.floor(v) + 1) % 2;
      const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
      let tone = lit ? [0.93, 0.97, 1] : [0.05, 0.13, 0.2], a = lit ? 0.58 : 0.2;
      // 비스듬히 깎은 모서리: 왼쪽 위는 밝고 오른쪽 아래는 어둡다.
      const bevel = step(0.055, 0.045, edge), near = Math.min(fu, fv) === edge;
      const glow = near ? [1, 1, 1] : [0.03, 0.2, 0.24];
      tone = blend(tone, glow, bevel * (lit ? 0.6 : 0.75)), (a = mix(a, near ? 0.62 : 0.5, bevel));
      const line = step(0.012, 0.004, edge);
      tone = blend(tone, [0.75, 1, 0.95], line), (a = mix(a, 0.8, line));
      // 판 전체를 가로지르는 창문 빛
      const w = u + v * 0.55, band = step(2.2, 2.25, w) * step(4.4, 4.35, w) + step(4.75, 4.8, w) * step(5.25, 5.2, w) + step(9.2, 9.25, w) * step(10.3, 10.25, w) * 0.7;
      const gleam = band * (0.2 - v * 0.012) * (lit ? 0.9 : 1);
      tone = blend(tone, [1, 1, 1], gleam * 2.2);
      return [...tone, a + gleam * 0.5];
    });
  },
};
// 보드를 감싸는 테두리. 안쪽 4.5%부터는 보드에 가린다.
const rims = {
  snow() {
    const lump = (x, y) => { const e = Math.min(x, y, B - x, B - y); return e + fbm(x / 70, y / 70, 4, 2) * 34 - 15; };
    const h = new Float32Array(B * B);
    for (let y = 0, k = 0; y < B; y++) for (let x = 0; x < B; x++, k++) h[k] = 30 * Math.sqrt(clamp(lump(x, y) / 24)) + fbm(x / 50, y / 50, 8, 2) * 14;
    const soft = blur(h, B, 3);
    return paint(B, B, (x, y, k) => {
      if (!x || !y || x === B - 1 || y === B - 1) return [1, 1, 1, 0];
      const sun = clamp(dot(slope(soft, k, B, 1.1), LIGHT) * 0.95 + 0.26 + (hash(x, y, 1) - 0.5) * 0.05);
      return [...blend([0.42, 0.55, 0.75], [1, 1, 1], sun), step(0, 2.5, lump(x, y))];
    });
  },
  ice() {
    return paint(B, B, (x, y) => {
      const e = Math.min(x, y, B - x, B - y) + (cells(x / 46, y / 46, 9) - 0.5) * 22 - 7;
      const c = cells(x / 70, y / 70, 3), f = fbm(x / 40, y / 40, 6, 4);
      let tone = blend([0.06, 0.4, 0.6], [0.72, 0.94, 1], clamp(0.5 + f * 1.1));
      tone = blend(tone, [1, 1, 1], step(0.05, 0, c) * 0.9);
      tone = blend(tone, [1, 1, 1], step(9, 1, e) * 0.75);
      return [...tone, step(0, 2, e) * 0.92];
    });
  },
  sea() {
    return paint(B, B, (x, y) => {
      const e = Math.min(x, y, B - x, B - y) + fbm(x / 80, y / 80, 9, 3) * 18 - 9;
      const f = fbm(x / 50, y / 50, 6, 4), grit = hash(x, y, 2) - 0.5;
      let tone = blend([0.74, 0.58, 0.36], [0.98, 0.9, 0.7], clamp(0.6 + f * 0.8 + grit * 0.45 + Math.sin((x + y) / 9 + f * 12) * 0.06));
      const tide = e - 27 + fbm(x / 34, y / 34, 12, 4) * 16;
      tone = blend(tone, [0.5, 0.38, 0.24], step(-9, 0, tide) * 0.55);
      tone = blend(tone, [1, 1, 1], step(-1, 2, tide));
      return [...tone, step(0, 2, e)];
    });
  },
};
// 기물이 떠난 자리에 남는 구덩이
function dent() {
  const S = 256, h = new Float32Array(S * S), far = new Float32Array(S * S);
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k++) {
    const u = (x / S - 0.5) * 2, v = (y / S - 0.54) * 2;
    const r = Math.hypot(u, v * 1.08) + fbm(u * 2.4, v * 2.4, 5, 3) * 0.16;
    far[k] = r;
    h[k] = -26 * step(0.66, 0.42, r) + 9 * Math.exp(-(((r - 0.76) / 0.09) ** 2)) + fbm(u * 5, v * 5, 8, 3) * 5 + noise(u * 22, v * 22, 2) * 0.5;
  }
  const soft = blur(h, S, 1);
  return paint(S, S, (x, y, k) => {
    if (!x || !y || x === S - 1 || y === S - 1) return [1, 1, 1, 0];
    const sun = clamp(dot(slope(soft, k, S, 0.9), LIGHT) * 0.9 + 0.3 + (hash(x, y, 1) - 0.5) * 0.08);
    const pit = step(0.68, 0.45, far[k]);
    return [...blend(blend([0.42, 0.55, 0.75], [0.16, 0.28, 0.48], pit), blend([1, 1, 1], [0.58, 0.71, 0.88], pit), sun), step(0.94, 0.8, far[k])];
  });
}
const forge = {
  dent,
  piece: (matter, color, shape) => pieces[matter](color, shape),
  board: (matter) => boards[matter](),
  rim: (matter) => rims[matter](),
  // 이어 붙일 수 있는 물그림자
  caustic: () => paint(512, 512, (x, y) => {
    const u = (x / 512) * 6, v = (y / 512) * 6, t = (Math.PI * 2) / 6;
    const p = u + 0.28 * Math.sin(v * t * 2) + 0.16 * Math.sin(u * t * 3 + v * t), q = v + 0.28 * Math.sin(u * t * 2 + 1) + 0.16 * Math.sin(v * t * 3 - u * t);
    return [0.9, 1, 0.98, step(0.2, 0, cells(p, q, 5, 6)) ** 1.6 * 0.75];
  }),
};
