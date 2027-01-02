import { shapeNames, materialNames, specialNames, fitMaterial } from "./pieces.js";

export const boardNames = {
  walnut: "월넛",
  marble: "대리석",
  midnight: "미드나이트",
  neon: "네온",
  emerald: "에메랄드",
  frost: "프로스트",
};
// 눈이 쌓이고 물이 흐르는 특수 보드
export const specialBoards = { snow: "눈", ice: "얼음", sea: "바다", glass: "유리" };
// 잡을 때와 체크메이트에 이름이 같은 짝이 있는 효과
const pairs = {
  shatter: "산산조각",
  fly: "날려버리기",
  slash: "두 동강",
  burn: "불태우기",
  sand: "모래로 흩날리기",
  stomp: "납작하게 찍기",
  ufo: "UFO에 납치",
  ice: "얼음물에 빠뜨리기",
  cards: "카드로 흩날리기",
  kraken: "크라켄 소환",
  auto: "자동 체스판",
};
export const moveNames = { none: "없음", auto: "자동 체스판", rainbow: "무지개 발자국" };
export const captureNames = { none: "없음", ...pairs };
export const mateNames = {
  none: "없음",
  ...pairs,
  topple: "모두 쓰러지기",
  spotlight: "승자만 비추기",
  tornado: "토네이도에 휩쓸리기",
  sniper: "스나이퍼 저격",
  wave: "파도에 휩쓸리기",
};
// 한 번에 고르는 보드와 기물 조합
export const presets = {
  royal: { name: "로열", board: "walnut", shape: "classic", material: "gold" },
  classic: { name: "클래식", board: "marble", shape: "classic", material: "ivory" },
  neon: { name: "네온", board: "neon", shape: "classic", material: "neon" },
  crystal: { name: "크리스털", board: "midnight", shape: "classic", material: "crystal" },
  minimal: { name: "미니멀", board: "emerald", shape: "modern", material: "flat" },
  snow: { name: "눈", board: "snow", shape: "classic", material: "snow" },
  ice: { name: "얼음", board: "ice", shape: "classic", material: "ice" },
  sea: { name: "바다", board: "sea", shape: "classic", material: "sea" },
  glass: { name: "유리", board: "glass", shape: "classic", material: "glass" },
};
// 만듦새의 등급. 꾸미기 단추의 색으로만 보여 주며, 아직 매기지 않은 것은 적지 않는다.
// 일반(common): 별다른 것 없음, 희귀(rare): 그럭저럭, 영웅(epic): 괜찮음, 전설(legend): 뛰어남, 신화(myth): 특수 효과까지 붙음
export const tiers = {
  board: { snow: "myth", sea: "legend" },
  capture: { cards: "epic" },
  mate: { cards: "epic" },
};
export const tierNames = { common: "일반", rare: "희귀", epic: "영웅", legend: "전설", myth: "신화" };
const choices = {
  board: { ...boardNames, ...specialBoards },
  shape: shapeNames,
  material: { ...materialNames, ...specialNames },
  move: moveNames,
  capture: captureNames,
  mate: mateNames,
};

const KEY = "chesstrial-style";
// 기기에서 '동작 줄이기'를 켰는지
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// 효과는 모두 꺼진 채로 시작하고, 쓰는 사람이 직접 고른다.
export const style = {
  board: "walnut",
  shape: "classic",
  material: "gold",
  move: "none",
  capture: "none",
  mate: "none",
  sound: true,
};
try {
  const saved = JSON.parse(localStorage.getItem(KEY)) || {};
  const renamed = { blast: "fly", cape: "cards" }; // 예전 이름
  for (const key of ["capture", "mate"]) saved[key] = renamed[saved[key]] ?? saved[key];
  // 예전에는 고르지 않아도 이 효과들이 저장되었다.
  if (!saved.picked) for (const [key, old] of [["capture", "shatter"], ["mate", "topple"]]) if (saved[key] === old) saved[key] = "none";
  for (const key in choices) if (Object.hasOwn(choices[key], saved[key])) style[key] = saved[key];
  style.material = fitMaterial(style.shape, style.material);
  if (typeof saved.sound === "boolean") style.sound = saved.sound;
} catch {
  // 저장소를 못 쓰는 브라우저에서는 기본값으로 시작한다.
}

const listeners = new Set();
export const onStyle = (listener) => listeners.add(listener);
export function setStyle(values) {
  Object.assign(style, values);
  style.material = fitMaterial(style.shape, style.material);
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...style, picked: true }));
  } catch {
    // 저장하지 못해도 이번 화면에는 적용한다.
  }
  document.documentElement.dataset.board = style.board;
  for (const listener of listeners) listener();
}
document.documentElement.dataset.board = style.board;
