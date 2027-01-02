// 기물 그림. 모양(윤곽)과 재질(색과 질감)을 조합해 SVG로 만든다. 좌표는 100×100이다.
import { chibiSvg } from "./chibi.js";

const BASE = "M27 77H73Q79 78 79 84V87Q79 91 75 91H25Q21 91 21 87V84Q21 78 27 77Z";
const SHAPES = {
  classic: {
    name: "클래식",
    p: {
      body: ["M42 46C43 59 36 68 31 78H69C64 68 57 59 58 46Z", "M36 42H64Q67 45 64 48H36Q33 45 36 42Z", "M50 16A14 14 0 1 1 49.9 16Z", BASE],
      line: ["M31 78H69"],
    },
    r: {
      body: ["M36 38L33 78H67L64 38Z", "M28 14H38V21H45V14H55V21H62V14H72V31Q72 36 66 38H34Q28 36 28 31Z", BASE],
      line: ["M30 31H70", "M31 78H69"],
    },
    n: {
      body: [
        "M31 78C31 66 44 60 47 49C42 53 37 53 33 57C29 61 22 60 20 55C18 51 20 47 23 43C27 37 28 31 33 25C36 21 39 19 42 17L42 8L51 15C67 17 78 31 78 51C78 62 73 70 71 78Z",
        BASE,
      ],
      line: ["M54 19C66 25 71 38 69 54C68 62 65 70 64 77", "M47 49C51 45 52 41 51 37", "M25 53L28 51"],
      dot: [[40, 31, 2.6]],
    },
    b: {
      body: [
        "M42 52C43 62 36 70 32 78H68C64 70 57 62 58 52Z", "M36 48H64Q67 51 64 54H36Q33 51 36 48Z",
        "M50 15C37 25 32 36 39 47H61C68 36 63 25 50 15Z", "M50 7A4.5 4.5 0 1 1 49.9 7Z", BASE,
      ],
      line: ["M54 24L47 35", "M32 78H68"],
    },
    q: {
      body: [
        "M39 48C41 61 35 69 30 78H70C65 69 59 61 61 48Z", "M34 44H66Q69 47 66 50H34Q31 47 34 44Z",
        "M34 43L22 20L36 30L39 14L50 28L61 14L64 30L78 20L66 43Z",
        "M22 14A4 4 0 1 1 21.9 14Z", "M39 8A4 4 0 1 1 38.9 8Z", "M61 8A4 4 0 1 1 60.9 8Z", "M78 14A4 4 0 1 1 77.9 14Z", BASE,
      ],
      line: ["M36 38H64", "M30 78H70"],
    },
    k: {
      body: [
        "M39 50C41 62 35 69 30 78H70C65 69 59 62 61 50Z", "M34 46H66Q69 49 66 52H34Q31 49 34 46Z",
        "M36 45L28 27Q39 20 50 24Q61 20 72 27L64 45Z", "M47 4H53V9H58V15H53V23H47V15H42V9H47Z", BASE,
      ],
      line: ["M50 25V44", "M35 40H65", "M30 78H70"],
    },
  },
  modern: {
    name: "모던",
    p: { body: ["M50 24A15 15 0 1 1 49.9 24Z", "M34 60H66L74 90H26Z"], line: [] },
    r: { body: ["M28 16H40V26H46V16H54V26H60V16H72V44H28Z", "M33 49H67L74 90H26Z"], line: [] },
    n: { body: ["M26 46L46 12L74 30V58H52V46L34 56Z", "M36 63H74V90H26Z"], line: [], dot: [[50, 30, 3.4]] },
    b: { body: ["M50 8L70 38L58 55H42L30 38Z", "M38 60H62L74 90H26Z"], line: ["M50 24V42"] },
    q: { body: ["M20 18L37 32L50 10L63 32L80 18L70 52H30Z", "M33 57H67L74 90H26Z"], line: [] },
    k: { body: ["M45 4H55V12H63V22H55V30H45V22H37V12H45Z", "M28 34H72L66 54H34Z", "M33 59H67L74 90H26Z"], line: [] },
  },
};

// side마다 [왼쪽, 밝은 면, 오른쪽] 음영, 윤곽선, 안쪽 선을 정한다.
const MATERIALS = {
  ivory: {
    name: "아이보리",
    w: { fill: ["#d9c49a", "#fffaf0", "#c9ae7c"], stroke: "#5b4526", line: "#9a7d4c", width: 2 },
    b: { fill: ["#2b211d", "#6f5a50", "#1a1311"], stroke: "#0c0807", line: "#a58c7c", width: 2 },
  },
  gold: {
    name: "골드",
    w: { fill: ["#b97a1c", "#ffeaa6", "#a5640f"], stroke: "#553104", line: "#8a5410", width: 2 },
    b: { fill: ["#15171d", "#566070", "#0b0c10"], stroke: "#000000", line: "#d6a545", width: 2 },
  },
  crystal: {
    name: "크리스털",
    w: { fill: ["#8fd3ff", "#ffffff", "#6bb7ee"], stroke: "#2c6ea6", line: "#ffffff", width: 1.8, opacity: 0.86 },
    b: { fill: ["#5b2b8f", "#c79bff", "#3c1766"], stroke: "#1f0838", line: "#ecd9ff", width: 1.8, opacity: 0.9 },
  },
  neon: {
    name: "네온",
    w: { fill: ["#062b33", "#0b4450", "#062b33"], stroke: "#5df2ff", line: "#5df2ff", width: 3, glow: "#00d9ff" },
    b: { fill: ["#36062a", "#560d43", "#36062a"], stroke: "#ff6bd5", line: "#ff6bd5", width: 3, glow: "#ff1fb4" },
  },
  flat: {
    name: "플랫",
    w: { fill: ["#ffffff", "#ffffff", "#ffffff"], stroke: "#20242e", line: "#20242e", width: 3.6 },
    b: { fill: ["#2d3340", "#2d3340", "#2d3340"], stroke: "#0f1218", line: "#e9ecf3", width: 3.6 },
  },
  snow: {
    name: "눈",
    w: { fill: ["#cfdded", "#ffffff", "#b9cce0"], stroke: "#5f7a99", line: "#8ba6c4", width: 2, texture: "snow" },
    b: { fill: ["#1e3350", "#587699", "#14253d"], stroke: "#0a1526", line: "#e6f1ff", width: 2, texture: "snow" },
  },
  ice: {
    name: "얼음",
    w: { fill: ["#8edcf5", "#f2fdff", "#63bfe3"], stroke: "#1f6d94", line: "#ffffff", width: 1.8, opacity: 0.9, texture: "ice" },
    b: { fill: ["#0d4674", "#3c9fd0", "#07294a"], stroke: "#031726", line: "#c9f2ff", width: 1.8, opacity: 0.94, texture: "ice" },
  },
  sea: {
    name: "바다",
    w: { fill: ["#9fe6dc", "#f6fffb", "#67cdc6"], stroke: "#0e6570", line: "#2aa7ad", width: 2, texture: "sea" },
    b: { fill: ["#05304d", "#17789b", "#031a2e"], stroke: "#010d18", line: "#7df3e2", width: 2, texture: "sea" },
  },
  glass: {
    name: "유리",
    w: { fill: ["#dbe9f5", "#ffffff", "#c4d8e8"], stroke: "#3b5268", line: "#ffffff", width: 2, opacity: 0.62, texture: "glass" },
    b: { fill: ["#0a0f18", "#46546a", "#05080d"], stroke: "#020306", line: "#dce8f5", width: 2, opacity: 0.74, texture: "glass" },
  },
};
export const shapeNames = { ...Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, v.name])), chibi: "캐릭터" };
export const materialNames = Object.fromEntries(Object.entries(MATERIALS).map(([k, v]) => [k, v.name]));

// 재질의 무늬. 기물 모양 안에만 겹쳐 그린다.
const TEXTURES = {
  snow: '<pattern id="t" width="17" height="15" patternUnits="userSpaceOnUse"><g fill="#fff"><circle cx="3" cy="4" r="1.7" opacity=".9"/><circle cx="11" cy="2" r="1" opacity=".7"/><circle cx="8" cy="10" r="1.3" opacity=".85"/><circle cx="15" cy="12" r="1.8" opacity=".75"/></g></pattern>',
  ice: '<pattern id="t" width="34" height="30" patternUnits="userSpaceOnUse"><path d="M0 9L10 15L8 30M10 15L24 6L34 12M24 6L20 0M8 30L22 21L34 27M22 21L24 6" fill="none" stroke="#fff" stroke-width="1" opacity=".75"/></pattern>',
  sea: '<pattern id="t" width="22" height="11" patternUnits="userSpaceOnUse"><path d="M0 6Q5.5 0 11 6T22 6" fill="none" stroke="#eafffb" stroke-width="1.5" opacity=".6"/></pattern>',
  glass: '<pattern id="t" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path d="M8 0H17V46H8ZM22 0H25V46H22Z" fill="#fff" opacity=".42"/></pattern>',
};
const cache = new Map();
// 기물 하나의 SVG 데이터 주소
export function pieceSrc(shape, material, color, type) {
  const key = [shape, material, color, type].join();
  if (cache.has(key)) return cache.get(key);
  const m = MATERIALS[material][color];
  const svg = shape === "chibi" ? chibiSvg(color, type, m) : plainSvg(SHAPES[shape][type], material, m);
  const src = "data:image/svg+xml," + encodeURIComponent(svg.replace(/\n/g, ""));
  cache.set(key, src);
  return src;
}

function plainSvg({ body, line, dot = [] }, material, m) {
  const paths = body.map((d) => `<path d="${d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200">
<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="22" x2="78" y1="0" y2="0"><stop stop-color="${m.fill[0]}"/><stop offset=".36" stop-color="${m.fill[1]}"/><stop offset="1" stop-color="${m.fill[2]}"/></linearGradient>
<linearGradient id="s" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>${TEXTURES[m.texture] || ""}</defs>
<ellipse cx="53" cy="90" rx="33" ry="6" fill="#000" opacity=".3" filter="url(#b)"/>
${m.glow ? `<g fill="none" stroke="${m.glow}" stroke-width="6" opacity=".75" filter="url(#b)">${paths}</g>` : ""}
<g fill="url(#g)" stroke="${m.stroke}" stroke-width="${m.width}" stroke-linejoin="round" fill-opacity="${m.opacity || 1}">${paths}</g>
${m.texture ? `<g fill="url(#t)">${paths}</g>` : ""}
${material === "flat" || m.glow ? "" : `<g fill="url(#s)">${paths}</g>`}
<g fill="none" stroke="${m.line}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${line.map((d) => `<path d="${d}"/>`).join("")}</g>
${dot.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${m.line}"/>`).join("")}
</svg>`;
}
