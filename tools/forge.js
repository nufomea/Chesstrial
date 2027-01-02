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

const N = 1024, U = N / 100, K = N / 512; // 기물은 100칸 좌표를 1024화소로 계산한다.
const FINE = 400; // 구운 기물 그림의 크기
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
  return { height, mask, inner: depth(mask, N), edge: blur(mask, N, K) };
}
// 높이는 512화소(보드는 1024화소)일 때를 기준으로 하므로 기울기에 배율을 곱한다.
const slope = (h, k, size, base, gain = base * (size === N ? K : 1)) => norm((h[k - 1] - h[k + 1]) * gain, (h[k - size] - h[k + size]) * gain, 1);
const inked = (shape) => blur(stencil((c) => {
  c.lineWidth = 2.1;
  for (const d of shape.line) c.stroke(new Path2D(d));
  for (const [x, y, r] of shape.dot || []) c.beginPath(), c.arc(x, y, r, 0, 7), c.fill();
}), N, K);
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
          const u = x / U, thick = (9.5 + 3.2 * noise(u * 0.2, y * 0.02, 5) + 1.2 * noise(u * 0.5, 1, 6)) * U;
          const side = Math.min(1, Math.min(body.inner[clamp(y + 12 * K, 0, N - 1) * N + x] / 9 / K, 1));
          for (let j = -Math.round(thick * 0.42); j < thick * 0.75 * (0.35 + 0.65 * side); j++) if (y + j >= 0 && y + j < N) cap[(y + j) * N + x] = 1;
        }
      }
    }
    const pile = blur(cap, N, 5 * K);
    const mound = (u, v) => v - (88.5 - 6.5 * Math.sqrt(Math.max(0, 1 - ((u - 50) / 41) ** 2)) * (0.75 + 0.5 * noise(u * 0.16, 2, 8)));
    const h = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = x / U, v = y / U;
      rough[k] = fbm(u * 0.1, v * 0.1, 11, 2) * 2.2 + noise(u * 0.9, v * 0.9, 2) * 0.07 + noise(u * 2.1, v * 2.1, 3) * 0.05;
      const m = clamp(mound(u, v) / 3);
      const c = step(0.35, 0.75, pile[k]);
      h[k] = Math.max(body.height[k] + c * 8 - ink[k] * 2 * (1 - c), c * 5, m * 7) + rough[k];
    }
    const soft = blur(h, N, 8), low = blur(h, N, 14 * K);
    return paint(N, FINE, (x, y, k) => {
      const u = x / U, v = y / U;
      if (x < 1 || y < 1 || x > N - 2 || y > N - 2) return [0, 0, 0, 0];
      const c = step(0.42, 0.58, pile[k]);
      const m = step(0, 0.5, mound(u, v)) * step(97, 95, v + 0.02 * (u - 50) ** 2 * 0.9) ;
      const a = Math.max(body.edge[k], c, m);
      const n = slope(soft, k, N, 2.6);
      const sun = clamp(dot(n, LIGHT) * 0.85 + 0.3);
      const shut = clamp(1 - (low[k] - h[k]) * 0.13, 0.45, 1); // 움푹한 곳은 어둡다.
      const fresh = Math.max(c, m);
      const grain = (hash(x >> 1, y >> 1, 1) - 0.5) * 0.1;
      const dark = white ? [0.5, 0.65, 0.88] : blend([0.04, 0.09, 0.22], [0.5, 0.64, 0.86], fresh);
      const lit = white ? [1, 0.992, 0.975] : blend([0.36, 0.47, 0.64], [1, 1, 1], fresh);
      let tone = blend(dark, lit, clamp(sun * shut + grain));
      if (hash(x >> 2, y >> 2, 4) > 0.9965 && sun > 0.5) tone = [1, 1, 1];
      // 밝은 칸에서도 윤곽이 보이게 가장자리에 푸른 그늘을 둔다.
      const rim = 1 - step(0, white ? 3 : 2, body.inner[k] / U);
      if (body.mask[k] && !m) tone = blend(tone, white ? [0.2, 0.36, 0.62] : [0.02, 0.05, 0.12], rim * (white ? 0.8 : 0.5) * (1 - c * (white ? 0.2 : 0.5)));
      return over([...tone, a], [0.08, 0.16, 0.32, shadow(u, v, 0.75)]);
    });
  },
  // 맑은 얼음을 깎아 만든 조각. 속은 비치고 가운데에 흰 안개가 얼어 있다.
  ice(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 10 });
    const ink = inked(shape), h = new Float32Array(N * N);
    // 칼로 깎은 면처럼 높이를 몇 단으로 꺾는다.
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const t = body.height[k] / 10, low = clamp(t / 0.72), top = clamp((t - 0.72) / 0.28);
      h[k] = low * 6.2 + top * 2.2 + fbm(x / U * 0.06, y / U * 0.06, 6, 2) * 2.2 - ink[k] * 1.2;
    }
    const soft = blur(h, N, 2 * K);
    return paint(N, FINE, (x, y, k) => {
      const u = x / U, v = y / U;
      // 얼음을 지난 푸른빛이 그림자에 섞인다.
      const glow = Math.exp(-(((u - 58) / 20) ** 2 + ((v - 91) / 2.6) ** 2) * 2);
      const under = over([...(white ? [0.75, 0.95, 1] : [0.2, 0.6, 0.9]), glow * 0.5], [0.02, 0.16, 0.32, shadow(u, v, 0.55)]);
      if (!body.edge[k] || x < 1 || y < 1 || x > N - 2 || y > N - 2) return under;
      const n = slope(soft, k, N, 2.4), d = body.inner[k] / U, side = 1 - n[2];
      const light = clamp(dot(n, LIGHT));
      const [deep, clear, mist] = white
        ? [[0.25, 0.64, 0.88], [0.66, 0.9, 0.99], [0.95, 1, 1]]
        : [[0.0, 0.05, 0.16], [0.03, 0.2, 0.42], [0.16, 0.45, 0.7]];
      // 아래로 갈수록 짙고, 빛을 받는 면일수록 맑다.
      let tone = blend(deep, clear, clamp(0.25 + light * 0.85 - (v - 50) / 260));
      const fog = step(3, 9, d) * clamp(0.5 + fbm(u * 0.07, v * 0.05, 8, 3) * 1.5);
      tone = blend(tone, mist, fog * (white ? 0.75 : 0.45));
      let a = (white ? 0.8 : 0.88) + 0.15 * side;
      // 속에 비스듬히 난 깨끗한 금 두 줄. 한쪽만 부옇게 번진다.
      for (const [p, q, r, w] of [[0.5, 1, 92, 11], [-0.8, 1, 24, 8]]) {
        const t = (p * u + q * v - r + noise(u * 0.1, v * 0.1, 7) * 2) / 1.2;
        tone = blend(tone, white ? [1, 1, 1] : [0.45, 0.78, 0.95], t > 0 ? 0.4 * step(w, 0, t) * step(0, 0.25, t) * step(2, 4, d) : 0);
      }
      // 반대쪽 가장자리로 새어 나오는 빛
      tone = blend(tone, white ? [1, 1, 1] : [0.3, 0.72, 0.98], clamp(n[0] * 0.8 + n[1] * 0.7) ** 1.5 * (white ? 0.75 : 0.7));
      const shine = Math.max(room(n, true) * 0.75, clamp(dot(n, norm(-0.42, -0.52, 0.74))) ** 70);
      tone = blend(tone, [1, 1, 1], shine * (white ? 1 : 0.85)), (a = Math.max(a, shine));
      // 윤곽과 바로 안쪽의 밝은 테
      tone = blend(tone, white ? [0.02, 0.24, 0.45] : [0, 0.02, 0.08], step(2, 0.6, d) * 0.96);
      tone = blend(tone, white ? [1, 1, 1] : [0.35, 0.75, 1], step(1.3, 1.9, d) * step(3, 2.1, d) * (0.3 + 0.6 * light));
      tone = blend(tone, white ? [0.14, 0.5, 0.72] : [0.5, 0.85, 1], ink[k] * 0.65);
      // 밑동에 내려앉은 서리
      const rime = step(80, 91, v) * clamp(0.55 + noise(u * 0.8, v * 0.8, 9) * 0.5) * step(1.5, 3, d);
      tone = blend(tone, [0.95, 1, 1], rime * (white ? 0.6 : 0.3));
      return over([...tone, Math.max(a, step(2, 0, d)) * body.edge[k]], under);
    });
  },
  // 기물 모양으로 솟은 바닷물
  sea(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 14, rough: 1.3, scale: 0.06, soft: 0.7, grow: 1.1, seed: white ? 3 : 40 });
    const ink = inked(shape), h = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      const u = x / U, v = y / U;
      h[k] = body.height[k] + Math.sin(v * 0.24 + Math.sin(u * 0.1) * 1.6 + fbm(u * 0.05, v * 0.05, 2, 2) * 4) * 1.1 + fbm(u * 0.06, v * 0.06, 4, 2) * 2.6 - ink[k] * 1.5;
    }
    const soft = blur(h, N, 5 * K), kind = shape.body.join("").length;
    // 튀어 오른 물방울 [x, y, 반지름]
    const drops = [[13, 72, 2.4], [18, 64, 1.5], [86, 70, 2.1], [81, 61, 1.4], [9, 80, 1.6], [91, 79, 1.5]];
    return paint(N, FINE, (x, y, k) => {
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
      const deep = white ? [0.3, 0.82, 0.86] : [0.0, 0.07, 0.2], shallow = white ? [0.93, 1, 0.98] : [0.03, 0.4, 0.56];
      const px = u + n[0] * 16, py = v + n[1] * 16; // 굴절
      const sink = clamp(0.62 - py / 190 + fbm(px * 0.05, py * 0.05, 3, 3) * 0.7 + clamp(-n[1]) * 0.2);
      let tone = blend(deep, shallow, sink);
      // 물속에서 일렁이는 빛줄기
      const sway = noise(px * 0.06 + kind * 0.1, py * 0.075, 12) + 0.25 * noise(px * 0.13, py * 0.16, 13), web = step(0.16, 0, Math.abs(sway)) ** 2 * step(2, 6, d);
      tone = blend(tone, white ? [1, 1, 1] : [0.25, 0.85, 0.9], web * (white ? 0.6 : 0.38));
      let a = (white ? 0.84 : 0.88) + 0.2 * (1 - n[2]);
      for (let i = 0; i < 6; i++) {
        const r = 0.8 + hash(i, 1, kind) * 1.3, e = Math.hypot(u - 36 - hash(i, 2, kind) * 28, v - 24 - hash(i, 3, kind) * 56) / r;
        if (e < 1) tone = blend(tone, [1, 1, 1], 0.2 + 0.7 * step(0.55, 0.95, e));
      }
      // 아래에서 비쳐 올라오는 빛
      tone = blend(tone, white ? [0.85, 1, 0.97] : [0.05, 0.62, 0.72], step(4, 13, d) * step(30, 92, v) * (white ? 0.3 : 0.4));
      tone = blend(tone, white ? [0, 0.2, 0.32] : [0, 0.01, 0.05], step(3, 0.5, d) * 0.92);
      tone = blend(tone, white ? [1, 1, 1] : [0.2, 0.72, 0.78], step(1.7, 2.6, d) * step(5, 3, d) * clamp(0.25 - n[1] * 0.3 + n[0] * 0.5) * 0.9);
      const shine = Math.max(clamp(dot(n, norm(-0.42, -0.5, 0.78))) ** 46, 0.85 * clamp(dot(n, norm(0.55, 0.25, 0.75))) ** 70);
      tone = blend(tone, [1, 1, 1], clamp(shine * 1.25));
      tone = blend(tone, white ? [0, 0.45, 0.52] : [0.45, 0.95, 0.92], ink[k] * 0.5);
      // 밑동의 거품
      const crest = v + noise(u * 0.22, 3, 9) * 3.4 + Math.sin(u * 0.55) * 0.9, foam = step(84, 86, crest);
      const bubble = clamp(cells(u / 3 + noise(v * 0.4, 1, 4) * 0.4, v / 2.6, 17) * 1.5);
      tone = blend(tone, blend(white ? [0.72, 0.95, 0.97] : [0.5, 0.85, 0.92], [1, 1, 1], clamp(bubble * 1.2 + step(88, 85, crest) * 0.6)), foam * 0.96);
      return over([...tone, Math.max(a, shine, foam) * body.edge[k]], under);
    });
  },
  // 바닥이 그대로 비치는 유리
  glass(color, shape) {
    const white = color === "w";
    const body = sculpt(shape, { round: 11 });
    const ink = inked(shape), soft = blur(body.height.map((v, k) => v - ink[k] * 1.2), N, 3 * K);
    return paint(N, FINE, (x, y, k) => {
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

const B = 2048, C = B / 8, Q = B / 1024;
// 경계가 구불거리는 칸. 밝은 칸이면 lit이 1, edge는 칸 가장자리까지의 거리(칸 단위)다.
const square = (x, y, wave, scale, seed) => {
  const u = x / C + fbm((x / C) * scale, (y / C) * scale, seed, 3) * wave, v = y / C + fbm((x / C) * scale, (y / C) * scale, seed + 5, 3) * wave;
  const i = clamp(Math.floor(u), 0, 7), j = clamp(Math.floor(v), 0, 7);
  const rise = (t) => step(-0.1, 0.42, Math.min(t, 1 - t));
  return { lit: (i + j + 1) % 2, edge: Math.min(u - i, i + 1 - u, v - j, j + 1 - v), heap: rise(u - i) * rise(v - j) };
};
const boards = {
  // 밝은 칸은 소복이 쌓인 눈, 어두운 칸은 눌러 다진 눈
  snow() {
    const h = new Float32Array(B * B), lit = new Float32Array(B * B);
    for (let y = 0, k = 0; y < B; y++) for (let x = 0; x < B; x++, k++) {
      const u = x / C, v = y / C, s = square(x, y, 0.1, 2.6, 3);
      const p = s.heap;
      lit[k] = 0.5 + (s.lit - 0.5) * step(0, 0.05, s.edge);
      h[k] = s.lit ? 2 + 17 * p + fbm(u * 1.1, v * 1.1, 4, 2) * 9 : 2 - 11 * p + fbm(u * 1.1, v * 1.1, 4, 2) * 9;
      h[k] += noise(u * 27, v * 27, 2) * 0.14 + noise(u * 60, v * 60, 5) * 0.16;
    }
    const soft = blur(h, B, 3), low = blur(h, B, 16 * Q);
    return paint(B, B, (x, y, k) => {
      if (!x || !y || x === B - 1 || y === B - 1) return [0.8, 0.87, 0.95];
      const sun = clamp(dot(slope(soft, k, B, 0.95 * Q), LIGHT) * 0.95 + 0.2);
      const shut = clamp(1 - (low[k] - h[k]) * 0.035, 0.5, 1);
      let tone = blend(blend([0.27, 0.41, 0.64], [0.56, 0.69, 0.89], lit[k]), blend([0.66, 0.77, 0.91], [1, 0.992, 0.975], lit[k]), clamp(sun * shut + (hash(x, y, 1) - 0.5) * 0.05 + (hash(x >> 1, y >> 1, 2) - 0.5) * 0.09));
      if (hash(x >> 1, y >> 1, 4) > 0.9985) tone = [1, 1, 1];
      return tone;
    });
  },
  // 맞붙인 얼음 벽돌. 밝은 칸은 흰 안개가 언 얼음, 어두운 칸은 속이 깊고 맑은 얼음이다.
  ice() {
    return paint(B, B, (x, y) => {
      const u = x / C, v = y / C, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, lit = (i + j + 1) % 2;
      // 모서리가 둥근 칸의 가장자리까지의 거리
      const R = 0.09, qx = Math.abs(fu - 0.5) - 0.5 + R + 0.012, qy = Math.abs(fv - 0.5) - 0.5 + R + 0.012;
      const edge = R - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
      const cloud = fbm(u * 1.3 + hash(i, j, 1) * 20, v * 1.3 + hash(i, j, 2) * 20, 5, 4);
      const core = step(0.02, 0.42, edge);
      let tone = lit
        ? blend([0.62, 0.86, 0.95], [0.93, 0.985, 1], clamp(0.3 + core * 0.5 + cloud * 0.9))
        : blend([0.2, 0.55, 0.74], [0.06, 0.33, 0.55], clamp(0.25 + core * 0.7 + cloud * 0.9));
      // 칸마다 한두 줄, 속에서 얇게 갈라진 면
      for (let n = 0; n < 2; n++) {
        if (hash(i, j, 10 + n) < 0.45) continue;
        const a = hash(i, j, 12 + n) * 6.3, t = (fu - 0.3 - hash(i, j, 14 + n) * 0.4) * Math.cos(a) + (fv - 0.3 - hash(i, j, 16 + n) * 0.4) * Math.sin(a) + fbm(u * 2, v * 2, 20 + n, 3) * 0.1;
        const along = Math.abs((fv - 0.5) * Math.cos(a) - (fu - 0.5) * Math.sin(a));
        const reach = step(0.5, 0.15, along) * step(0.02, 0.1, edge);
        if (t > 0) tone = blend(tone, [1, 1, 1], (step(0.16, 0, t) * 0.24 + step(0.008, 0, t) * 0.5) * reach * (lit ? 0.9 : 0.7));
      }
      // 아주 작은 기포 몇 개
      const p = Math.floor(u * 9), q = Math.floor(v * 9);
      if (hash(p, q, 30) > 0.93) {
        const r = Math.hypot(u * 9 - p - 0.5, v * 9 - q - 0.5) / (0.07 + hash(p, q, 31) * 0.12);
        tone = blend(tone, [1, 1, 1], step(1, 0.7, r) * 0.45);
      }
      // 모서리의 경사면: 왼쪽 위는 빛나고 오른쪽 아래는 그늘진다.
      const bevel = step(0.07, 0.03, edge), near = (fu + fv < 1) === true;
      const facing = clamp(Math.abs(fu + fv - 1) * 2.2);
      tone = blend(tone, near ? [1, 1, 1] : [0.03, 0.27, 0.46], bevel * facing * (near ? 0.75 : 0.5));
      tone = blend(tone, [0.02, 0.24, 0.42], step(0.014, 0, edge) * 0.8);
      // 반들거리는 면에 비친 빛
      const w = fu + fv * 0.6, gleam = step(0.34, 0.37, w) * step(0.56, 0.53, w) + step(0.61, 0.63, w) * step(0.68, 0.66, w);
      tone = blend(tone, [1, 1, 1], gleam * step(0.07, 0.1, edge) * (lit ? 0.3 : 0.13));
      return blend(tone, [1, 1, 1], (hash(x >> 1, y >> 1, 9) - 0.5) * 0.02 + 0.01);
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
const border = (shade) => paint(B, B, (x, y, k) => shade(x / Q, y / Q, k, x, y));
const M = B / Q;
const rims = {
  snow() {
    const lump = (x, y) => { const e = Math.min(x, y, M - x, M - y); return e + fbm(x / 70, y / 70, 4, 2) * 34 - 15; };
    const h = new Float32Array(B * B);
    for (let y = 0, k = 0; y < B; y++) for (let x = 0; x < B; x++, k++) h[k] = 30 * Math.sqrt(clamp(lump(x / Q, y / Q) / 24)) + fbm(x / Q / 50, y / Q / 50, 8, 2) * 14 + noise(x / Q / 4, y / Q / 4, 2) * 0.16;
    const soft = blur(h, B, 3);
    return border((x, y, k, p, q) => {
      if (!p || !q || p === B - 1 || q === B - 1) return [1, 1, 1, 0];
      const sun = clamp(dot(slope(soft, k, B, Q), LIGHT) * 0.95 + 0.26 + (hash(p, q, 1) - 0.5) * 0.08);
      return [...blend([0.42, 0.55, 0.75], [1, 1, 1], sun), step(0, 2.5, lump(x, y))];
    });
  },
  ice() {
    // 길쭉한 얼음 벽돌을 이어 붙인 틀
    return border((x, y) => {
      const e = Math.min(x, y, M - x, M - y), flat = Math.min(y, M - y) < Math.min(x, M - x), run = (flat ? x : y) / 128;
      const f = run - Math.floor(run), seam = Math.min(f, 1 - f) * 128;
      const d = Math.min(e - 3, seam) + fbm(x / 30, y / 30, 4, 2) * 3;
      let tone = blend([0.36, 0.72, 0.88], [0.9, 0.98, 1], clamp(0.55 + fbm(x / 60, y / 60, 6, 3) * 1.1));
      tone = blend(tone, [1, 1, 1], step(9, 3, d) * (x + y < M ? 0.8 : 0.35));
      tone = blend(tone, [0.05, 0.35, 0.55], step(2.5, 0.5, d) * 0.65);
      return [...tone, step(0, 2, e - 3 + fbm(x / 30, y / 30, 4, 2) * 3) * 0.95];
    });
  },
  sea() {
    return border((x, y) => {
      const e = Math.min(x, y, M - x, M - y) + fbm(x / 80, y / 80, 9, 3) * 18 - 9;
      const f = fbm(x / 50, y / 50, 6, 4), grit = hash(x * 2, y * 2, 2) - 0.5;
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
  const S = 512, h = new Float32Array(S * S), far = new Float32Array(S * S);
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k++) {
    const u = (x / S - 0.5) * 2, v = (y / S - 0.54) * 2;
    const r = Math.hypot(u, v * 1.08) + fbm(u * 2.4, v * 2.4, 5, 3) * 0.16;
    far[k] = r;
    h[k] = -26 * step(0.66, 0.42, r) + 9 * Math.exp(-(((r - 0.76) / 0.09) ** 2)) + fbm(u * 5, v * 5, 8, 3) * 5 + noise(u * 9, v * 9, 3) * 0.7 + noise(u * 24, v * 24, 2) * 0.45;
  }
  const soft = blur(h, S, 2);
  return paint(S, S, (x, y, k) => {
    if (!x || !y || x === S - 1 || y === S - 1) return [1, 1, 1, 0];
    const sun = clamp(dot(slope(soft, k, S, 1.7), LIGHT) * 0.9 + 0.3 + (hash(x, y, 1) - 0.5) * 0.08);
    const pit = step(0.68, 0.45, far[k]);
    return [...blend(blend([0.42, 0.55, 0.75], [0.16, 0.28, 0.48], pit), blend([1, 1, 1], [0.58, 0.71, 0.88], pit), sun), step(0.94, 0.8, far[k])];
  });
}
// 꾸미기 창의 견본에 쓰는 왼쪽 위 두 칸
async function chip(matter) {
  const image = new Image();
  image.src = boards[matter]();
  await image.decode();
  const node = document.createElement("canvas");
  (node.width = 400), (node.height = 200);
  const c = node.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(image, 0, 0, C * 2, C, 0, 0, 400, 200);
  return node.toDataURL("image/webp", 0.85);
}
const forge = {
  chip,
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
