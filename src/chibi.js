// 미소녀 SD 기물 그림. 작은 칸에서 알아보도록 얼굴을 크게, 모자를 체스 기물 모양으로 그린다.
// 모자와 옷은 재질 색을, 머리와 눈은 기물 고유의 색을 쓴다. 좌표는 100×100이다.
const SIDES = {
  w: { ink: "#3d2a35", rim: "#ffffff", skin: "#fff0e6", blush: "#ff8f9c" },
  b: { ink: "#1a1020", rim: "#1a1020", skin: "#ffe3d6", blush: "#f5707f" },
};
// [머리, 눈]. 백은 밝게, 흑은 짙게 한다.
const COLORS = {
  w: { k: ["#ffd24d", "#d8452f"], q: ["#ff9cc8", "#c42a86"], r: ["#7fdcc6", "#0f8a78"], b: ["#c3a8ff", "#6a3fd0"], n: ["#ff9f5a", "#2d7d3a"], p: ["#a9d8ff", "#2468c8"] },
  b: { k: ["#a3202c", "#e08a00"], q: ["#8e1c6b", "#e0358f"], r: ["#0f6b62", "#12a88c"], b: ["#4a2c9c", "#8a5cf0"], n: ["#8a3f12", "#3f9a3a"], p: ["#2c4f8c", "#3d8ae8"] },
};
const BODY = "M39 69H61C71 71 77 81 79 95H21C23 81 29 71 39 69Z";
const SIDE_LOCKS = "C24 60 22 65 26 69C30 65 30 56 30 48";
const FRINGE = {
  sweep: `M50 23C29 23 23 36 24 52${SIDE_LOCKS}C38 45 44 40 46 34C49 41 59 46 70 48C70 56 70 65 74 69C78 65 76 60 76 52C77 36 71 23 50 23Z`,
  part: `M50 23C29 23 23 36 24 52${SIDE_LOCKS}C40 45 47 39 50 31C53 39 60 45 70 48C70 56 70 65 74 69C78 65 76 60 76 52C77 36 71 23 50 23Z`,
  blunt: "M50 23C29 23 23 36 23 52V71H30V45Q50 42 70 45V71H77V52C77 36 71 23 50 23Z",
  spiky: `M50 23C29 23 23 36 24 52${SIDE_LOCKS}L38 37L43 47L50 36L57 47L62 37L70 48C70 56 70 65 74 69C78 65 76 60 76 52C77 36 71 23 50 23Z`,
};
const balls = (list, r) => list.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("");

// back: 얼굴 뒤, body: 옷, fringe: 앞머리, hat: 모자
const FIGURES = {
  k: {
    back: `<g class="cape"><path d="M34 66C18 68 9 80 7 95H93C91 80 82 68 66 66Z"/></g><g class="hair"><path d="M50 24C24 22 17 42 21 56L14 62L24 64L21 72L50 70L79 72L76 64L86 62L79 56C83 42 76 22 50 24Z"/></g>`,
    body: `<g class="fur"><path d="M31 71Q50 84 69 71L74 80Q50 96 26 80Z"/></g>`,
    fringe: "spiky",
    hat: `<path d="M29 35C14 24 20 11 33 12C41 12 47 16 50 20C53 16 59 12 67 12C80 11 86 24 71 35Q50 26 29 35Z"/><path d="M46 -2H54V4H61V11H54V20H46V11H39V4H46Z"/>`,
    band: "M29 35L27 28Q50 18 73 28L71 35Q50 26 29 35Z",
  },
  q: {
    back: `<g class="hair"><path d="M50 22C22 20 15 38 17 54C18 64 5 68 6 82C7 92 18 94 28 90H72C82 94 93 92 94 82C95 68 82 64 83 54C85 38 78 20 50 22Z"/></g>`,
    body: `<g class="trim"><path d="M50 75L57 82L50 89L43 82Z"/></g>`,
    fringe: "part",
    hat: `<path d="M28 34L13 13L33 20L37 5L50 18L63 5L67 20L87 13L72 34Q50 25 28 34Z"/>${balls([[13, 11], [37, 5], [63, 5], [87, 11]], 4)}`,
  },
  r: {
    back: `<g class="hair"><path d="M27 40C12 40 6 50 9 58C5 64 7 70 11 72C9 79 13 86 20 90C27 84 29 77 27 71C31 66 31 60 28 56ZM73 40C88 40 94 50 91 58C95 64 93 70 89 72C91 79 87 86 80 90C73 84 71 77 73 71C69 66 69 60 72 56Z"/></g><g class="crease"><path d="M10 58Q20 62 28 57M12 72Q20 75 27 71M90 58Q80 62 72 57M88 72Q80 75 73 71"/></g>`,
    body: `<g class="trim"><path d="M39 76H61V85Q58 92 50 95Q42 92 39 85Z"/></g>`,
    fringe: "blunt",
    hat: `<path d="M27 35V23L18 18V3H33V11H42V3H58V11H67V3H82V18L73 23V35Q50 28 27 35Z"/>`,
    seam: "M28 23H72",
  },
  b: {
    back: `<g class="hair"><path d="M50 24C26 24 19 42 22 62H78C81 42 74 24 50 24Z"/>${balls([[18, 64], [82, 64]], 8)}${balls([[15, 75], [85, 75]], 7)}${balls([[14, 86], [86, 86]], 6)}</g>`,
    body: `<g class="trim"><path d="M46 74H54V80H60V87H54V95H46V87H40V80H46Z"/></g>`,
    fringe: "blunt",
    hat: `<path d="M50 4C32 11 23 23 29 35Q50 27 71 35C77 23 68 11 50 4Z"/>${balls([[50, 4]], 4)}`,
    seam: "M59 12L46 24",
  },
  n: {
    back: `<g class="hair"><path d="M66 20C90 12 99 34 92 50C88 62 97 70 90 88C76 84 69 70 72 54Z"/></g>`,
    body: `<g class="trim"><path d="M36 73L50 82L64 73L68 80L50 91L32 80Z"/></g>`,
    fringe: "sweep",
    mane: "M52 2C72 0 88 16 84 38Q76 36 70 32C72 20 64 10 52 9Z",
    hat: `<path d="M34 35Q41 30 42 24C36 25 33 31 26 31C17 31 13 24 18 18C24 11 32 7 42 7L45 -1L55 6C69 9 76 21 74 36Q54 28 34 35Z"/>`,
    dot: [39, 15, 2.6],
  },
  p: {
    back: `<g class="hair"><path d="M50 24C22 22 14 44 17 62C18 70 26 74 34 72H66C74 74 82 70 83 62C86 44 78 22 50 24Z"/></g>`,
    body: `<g class="trim"><path d="M50 79L37 72V88ZM50 79L63 72V88Z"/></g>`,
    fringe: "sweep",
    hat: `<path d="M25 36C23 18 77 18 75 36Q50 27 25 36Z"/>${balls([[50, 12]], 11)}`,
    scale: 0.88,
  },
};

// side는 눈꼬리 쪽 방향이다. 눈꼬리를 살짝 내려 순한 인상을 준다.
const eye = (x, side, c, iris) => `<ellipse cx="${x}" cy="56" rx="6.4" ry="8.6" fill="${iris}"/><ellipse cx="${x}" cy="54" rx="3.4" ry="4.8" fill="${c.ink}"/><ellipse cx="${x}" cy="61.4" rx="3.6" ry="2" fill="#fff" opacity=".45"/>
<path d="M${x - 6 * side} 47Q${x + 2 * side} 43 ${x + 7.4 * side} 51L${x + 9 * side} 54" fill="none" stroke="${c.ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x - 2}" cy="52" r="2.9" fill="#fff"/>`;

// 재질 m은 pieces.js의 MATERIALS 한 진영이다.
export function chibiSvg(color, type, m) {
  const c = SIDES[color];
  const [hair, iris] = COLORS[color][type];
  const f = FIGURES[type];
  const mane = f.mane ? `<g class="hair"><path d="${f.mane}"/></g>` : "";
  const outline = `${f.back}<path d="${BODY}"/>${mane}${f.hat}<path d="${FRINGE[f.fringe]}"/>`;
  const art = `${f.back}<g class="cloth"><path d="${BODY}"/></g>${f.body}
<path d="M26 48C25 65 38 73 50 73S75 65 74 48C73 30 27 30 26 48Z" fill="${c.skin}" stroke="${c.ink}" stroke-width="2"/>
<ellipse cx="32.5" cy="65" rx="4" ry="2.3" fill="${c.blush}" opacity=".75"/><ellipse cx="67.5" cy="65" rx="4" ry="2.3" fill="${c.blush}" opacity=".75"/>
${eye(39.5, -1, c, iris)}${eye(60.5, 1, c, iris)}<path d="M47 66Q50 69.5 53 66" fill="none" stroke="${c.ink}" stroke-width="2" stroke-linecap="round"/>
<g class="hair"><path d="${FRINGE[f.fringe]}"/></g>${mane}<g class="cloth">${f.hat}</g>
${f.band ? `<g class="trim"><path d="${f.band}"/></g>` : ""}${f.seam ? `<path d="${f.seam}" fill="none" stroke="${m.stroke}" stroke-width="3" stroke-linecap="round"/>` : ""}${f.dot ? `<circle cx="${f.dot[0]}" cy="${f.dot[1]}" r="${f.dot[2]}" fill="${m.glow ? m.line : c.ink}"/>` : ""}`;
  const s = (f.scale || 1) * 0.94;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200">
<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="20" x2="80" y1="0" y2="0"><stop stop-color="${m.fill[0]}"/><stop offset=".3" stop-color="${m.fill[1]}"/><stop offset=".7" stop-color="${m.fill[1]}"/><stop offset="1" stop-color="${m.fill[2]}"/></linearGradient>
<style>path,circle{stroke-linejoin:round}.hair{fill:${hair};stroke:${c.ink};stroke-width:2.2}.crease{fill:none;stroke:${c.ink};stroke-width:2}.cloth{fill:url(#g);stroke:${m.glow ? m.stroke : c.ink};stroke-width:2.4}
.trim{fill:${hair};stroke:${c.ink};stroke-width:2}.cape{fill:${hair};stroke:${c.ink};stroke-width:2.2}.fur{fill:#fff;stroke:${c.ink};stroke-width:2}
.rim *{fill:${m.glow || c.rim};stroke:${m.glow || c.rim};stroke-width:7}</style></defs>
<g transform="translate(${50 - 50 * s} ${97 - 95 * s}) scale(${s})"><g class="rim">${outline}</g>${art}</g></svg>`;
}
