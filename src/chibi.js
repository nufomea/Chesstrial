// SD 캐릭터 기물 그림. 옷과 장식은 재질 색을, 얼굴과 머리는 진영 고유의 색을 쓴다. 좌표는 100×100이다.
const LOOKS = {
  w: { hair: ["#fff3cf", "#f2c879"], hairLine: "#8a5a2b", skin: "#ffe9dc", eye: ["#2f6fd0", "#8fd6ff"], blush: "#ff9d9d", ink: "#5a3a2a" },
  b: { hair: ["#6b5b9a", "#2b2350"], hairLine: "#140e2b", skin: "#fbe0d3", eye: ["#a3174f", "#ff8fb0"], blush: "#f58a94", ink: "#2a1a2c" },
};

const FACE = "M28.5 40C28 54 39 62.5 50 62.5S72 54 71.5 40C71 24 29 24 28.5 40Z";
const eye = (x, side) => `<ellipse cx="${x}" cy="47" rx="4.5" ry="6.2" fill="url(#e)"/>
<path d="M${x - 5.6 * side} 43.6Q${x - side} 38.4 ${x + 6 * side} 44.4" class="lash"/>
<circle cx="${x - 1.5}" cy="44.4" r="1.9" fill="#fff"/><circle cx="${x + 1.7}" cy="50" r="1" fill="#fff" opacity=".85"/>`;
const face = (c, mouth) => `<path d="${FACE}" fill="${c.skin}" class="ink"/>
<ellipse cx="34.8" cy="54" rx="3.6" ry="1.9" fill="${c.blush}" opacity=".6"/><ellipse cx="65.2" cy="54" rx="3.6" ry="1.9" fill="${c.blush}" opacity=".6"/>
${eye(40.5, -1)}${eye(59.5, 1)}${mouth}`;
const shine = `<path d="M34 27Q50 19 66 27" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".5"/>`;

const FIGURES = {
  q: (c) => `
<g class="hair"><path d="M50 16C27 15 22 33 23 49C24 63 12 70 15 84C22 88 29 84 33 77H67C71 84 78 88 85 84C88 70 76 63 77 49C78 33 73 15 50 16Z"/></g>
<g class="hairline"><path d="M20 80C19 72 26 67 27 57M80 80C81 72 74 67 73 57"/></g>
<g class="cloth"><path d="M43 61H57C59 70 68 77 75 90Q69 95 62.5 91.5Q56 96 50 92Q44 96 37.5 91.5Q31 95 25 90C32 77 41 70 43 61Z"/></g>
<g class="trim"><path d="M45.5 71L50 74L54.5 71L60 92Q55 95 50 92Q45 95 40 92Z" opacity=".55"/></g>
<g class="detail"><path d="M28 86.5Q39 91 50 87.5Q61 91 72 86.5M42 71Q50 75 58 71"/></g>
<path d="M39 70Q42 78 48 78M61 70Q58 78 52 78" fill="none" stroke="${c.ink}" stroke-width="6.6" stroke-linecap="round"/><path d="M39 70Q42 78 48 78M61 70Q58 78 52 78" fill="none" stroke="${c.skin}" stroke-width="4" stroke-linecap="round"/>
<g class="cloth"><path d="M43 62C36 60 32 66 34.5 72Q39 75 43 71Z"/><path d="M57 62C64 60 68 66 65.5 72Q61 75 57 71Z"/></g>
${face(c, `<path d="M47 55.5Q50 58.4 53 55.5" class="mouth"/>`)}
<g class="hair"><path d="M50 17C32 16 25 29 26 46C26 54 24 58 27 63C32 58 32 48 33 41C38 39 41 35 43 30C44 35 48 39 53 40C52 37 52 34 53 31C56 37 62 40 67 41C68 48 68 58 73 63C76 58 74 54 74 46C75 29 68 16 50 17Z"/></g>${shine}
<g class="cloth"><path d="M31 25L26 9L37.5 15L42 4.5L50 13L58 4.5L62.5 15L74 9L69 25Q50 16 31 25Z"/><circle cx="26" cy="8.5" r="2.4"/><circle cx="42" cy="4.6" r="2.4"/><circle cx="58" cy="4.6" r="2.4"/><circle cx="74" cy="8.5" r="2.4"/></g>
<path d="M50 13.6L53.4 17.6L50 21.6L46.6 17.6Z" fill="${c.eye[1]}" stroke="${c.ink}" stroke-width="1.2"/>`,

  n: (c) => `
<g class="hair"><path d="M62 17C82 10 96 26 90 44C87 54 92 60 88 70C78 68 74 58 75 46C76 36 72 29 63 27Z"/></g>
<g class="hairline"><path d="M72 22C85 24 84 38 82 47C81 54 83 60 85 65"/></g>
<path d="M17 92V22" stroke="${c.ink}" stroke-width="5.4" stroke-linecap="round"/><path d="M17 92V22" stroke="${c.hair[1]}" stroke-width="2.6" stroke-linecap="round"/>
<g class="cloth"><path d="M17 3L23 21Q17 26 11 21Z"/></g>
<g class="boot"><path d="M38 82H48V93H34Q34 88 38 87ZM52 82H62V87Q66 88 66 93H52Z"/></g>
<g class="trim"><path d="M41 72H59L69 85Q60 89 50 86Q40 89 31 85Z"/></g>
<g class="cloth"><path d="M41 61H59L62 74Q50 80 38 74Z"/><path d="M38 74L32 83L42 86L46 77ZM62 74L68 83L58 86L54 77Z"/></g>
<g class="detail"><path d="M50 64V77M43 68Q50 73 57 68"/></g>
<path d="M36 69Q27 76 18 71M64 69Q71 74 66 79" fill="none" stroke="${c.ink}" stroke-width="7" stroke-linecap="round"/><path d="M36 69Q27 76 18 71M64 69Q71 74 66 79" fill="none" stroke="${c.skin}" stroke-width="4.2" stroke-linecap="round"/>
<g class="cloth"><path d="M43 61C34 59 30 66 33 73Q40 74 44 69ZM57 61C66 59 70 66 67 73Q60 74 56 69Z"/></g>
${face(c, `<path d="M46.5 55Q50 60.5 53.5 55Z" fill="#b8434c" stroke="${c.ink}" stroke-width="1.1" stroke-linejoin="round"/>`)}
<g class="hair"><path d="M50 20C32 20 26 30 27 44C27 50 25 54 27 58C32 55 32 48 33 42C38 41 42 38 45 33C47 38 51 41 56 41C55 39 55 36 56 34C59 38 63 41 67 42C68 48 68 55 73 58C75 54 73 50 73 44C74 30 68 20 50 20Z"/></g>
<g class="cloth"><path d="M31 21C23 15 24 5 28 1C36 4 41 10 41 17ZM69 21C77 15 76 5 72 1C64 4 59 10 59 17Z"/></g>
<g class="trim"><path d="M31.5 16C28.5 12 28.5 8 29.5 6C33 8 35.5 11 36 14ZM68.5 16C71.5 12 71.5 8 70.5 6C67 8 64.5 11 64 14Z"/></g>
<g class="cloth"><path d="M25 37C23 20 35 11 50 11S77 20 75 37Q71 31 64 29L50 36L36 29Q29 31 25 37Z"/></g>
<g class="hair"><path d="M45 31C42 22 43 11 50 5C57 11 58 22 55 31Q50 35 45 31Z"/></g>
<g class="hairline"><path d="M50 10V29"/></g>`,
};
export const chibiTypes = Object.keys(FIGURES);

// 재질 m은 pieces.js의 MATERIALS 한 진영이다.
export function chibiSvg(color, type, m) {
  const c = LOOKS[color];
  const art = FIGURES[type](c);
  const glow = m.glow ? `<filter id="n" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="0" stdDeviation="2" flood-color="${m.glow}"/></filter>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200">
<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="24" x2="76" y1="0" y2="0"><stop stop-color="${m.fill[0]}"/><stop offset=".4" stop-color="${m.fill[1]}"/><stop offset="1" stop-color="${m.fill[2]}"/></linearGradient>
<linearGradient id="h" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${c.hair[0]}"/><stop offset="1" stop-color="${c.hair[1]}"/></linearGradient>
<linearGradient id="e" x1="0" x2="0" y1="0" y2="1"><stop offset=".15" stop-color="${c.eye[0]}"/><stop offset="1" stop-color="${c.eye[1]}"/></linearGradient>${glow}
<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>
<style>.hair{fill:url(#h);stroke:${c.hairLine};stroke-width:1.7;stroke-linejoin:round}.hairline{fill:none;stroke:${c.hairLine};stroke-width:1.2;stroke-linecap:round;opacity:.55}
.cloth{fill:url(#g);stroke:${m.stroke};stroke-width:${Math.min(m.width, 2.2)};stroke-linejoin:round}.trim{fill:${m.line};stroke:${m.stroke};stroke-width:1.2;stroke-linejoin:round}
.detail{fill:none;stroke:${m.line};stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.boot{fill:${m.fill[0]};stroke:${m.stroke};stroke-width:1.7;stroke-linejoin:round}
.ink{stroke:${c.ink};stroke-width:1.5}.lash{fill:none;stroke:${c.ink};stroke-width:2.3;stroke-linecap:round}.mouth{fill:none;stroke:${c.ink};stroke-width:1.5;stroke-linecap:round}</style></defs>
<ellipse cx="51" cy="92" rx="31" ry="5" fill="#000" opacity=".3" filter="url(#b)"/><g${glow && ' filter="url(#n)"'}>${art}</g></svg>`;
}
