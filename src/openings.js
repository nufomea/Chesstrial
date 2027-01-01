import openings from "./openings.json" with { type: "json" };
import { Position, uci } from "./position.js";
import { TABLE_SIZE } from "./search.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FAMILIES = {
  "Sicilian Defense": "시실리안 디펜스", "Ruy Lopez": "루이 로페즈", "French Defense": "프렌치 디펜스",
  "Queen's Gambit Declined": "퀸즈 갬빗 거절", "Queen's Gambit Accepted": "퀸즈 갬빗 수락", "Queen's Gambit": "퀸즈 갬빗",
  "Italian Game": "이탈리안 게임", "English Opening": "잉글리시 오프닝", "King's Gambit": "킹스 갬빗",
  "King's Gambit Accepted": "킹스 갬빗 수락", "King's Gambit Declined": "킹스 갬빗 거절",
  "King's Indian Defense": "킹스 인디언 디펜스", "King's Indian Attack": "킹스 인디언 어택",
  "Caro-Kann Defense": "카로칸 디펜스", "Nimzo-Indian Defense": "님조 인디언 디펜스", "Queen's Pawn Game": "퀸즈 폰 게임",
  "Semi-Slav Defense": "세미 슬라브 디펜스", "Slav Defense": "슬라브 디펜스", "Dutch Defense": "더치 디펜스",
  "Benoni Defense": "베노니 디펜스", "Grünfeld Defense": "그륀펠트 디펜스", "Neo-Grünfeld Defense": "네오 그륀펠트 디펜스",
  "Queen's Indian Defense": "퀸즈 인디언 디펜스", "Alekhine Defense": "알레힌 디펜스", "Scotch Game": "스카치 게임",
  "Indian Defense": "인디언 디펜스", "Petrov's Defense": "페트로프 디펜스", "Four Knights Game": "포 나이츠 게임",
  "Three Knights Opening": "스리 나이츠 오프닝", "Zukertort Opening": "주커토르트 오프닝", "Scandinavian Defense": "스칸디나비안 디펜스",
  "Philidor Defense": "필리도르 디펜스", "Réti Opening": "레티 오프닝", "Nimzowitsch Defense": "님조비치 디펜스",
  "Vienna Game": "비엔나 게임", "Bishop's Opening": "비숍 오프닝", "Modern Defense": "모던 디펜스",
  "King's Pawn Game": "킹스 폰 게임", "King's Pawn Opening": "킹스 폰 오프닝", "King's Knight Opening": "킹스 나이트 오프닝",
  "Catalan Opening": "카탈란 오프닝", "Pirc Defense": "피르츠 디펜스", "Bird Opening": "버드 오프닝",
  "Tarrasch Defense": "타라시 디펜스", "Polish Opening": "폴리시 오프닝", "Bogo-Indian Defense": "보고 인디언 디펜스",
  "Old Indian Defense": "올드 인디언 디펜스", "Center Game": "센터 게임", "Ponziani Opening": "폰치아니 오프닝",
  "Latvian Gambit": "라트비안 갬빗", "Trompowsky Attack": "트롬포프스키 어택", "London System": "런던 시스템",
  "Benko Gambit": "벤코 갬빗", "Benko Gambit Accepted": "벤코 갬빗 수락", "Englund Gambit": "엥글룬드 갬빗",
  "Blackmar-Diemer Gambit": "블랙마르 디머 갬빗", "Danish Gambit": "데니시 갬빗", "Colle System": "콜레 시스템",
  "Torre Attack": "토레 어택", "Nimzo-Larsen Attack": "님조 라르센 어택", "Van Geet Opening": "반 헤이트 오프닝",
  "Hungarian Opening": "헝가리안 오프닝", "Grob Opening": "그롭 오프닝", "Owen Defense": "오언 디펜스",
  "Elephant Gambit": "엘리펀트 갬빗", "Barnes Opening": "반스 오프닝", "English Defense": "잉글리시 디펜스",
};
const WORDS = {
  Variation: "변화", Gambit: "갬빗", Attack: "어택", Defense: "디펜스", System: "시스템", Opening: "오프닝",
  Countergambit: "카운터 갬빗", Accepted: "수락", Declined: "거절", Line: "라인", "Main Line": "메인 라인",
};

// 첫 계열 이름은 한국어로, 세부 변화는 고유명사를 남기고 공통 용어만 옮긴다.
export function koreanName(full) {
  const [family, ...rest] = full.split(": ");
  const words = (s) =>
    s.replace(/Main Line|Countergambit|Variation|Gambit|Attack|Defense|System|Opening|Accepted|Declined|Line/g, (w) => WORDS[w]);
  return [FAMILIES[family] || words(family), ...rest.map(words)].join(" · ");
}

const keyOf = (pos) => pos.h1 + "," + pos.h2;

// 수순이 아니라 국면으로 찾으므로 수 순서가 바뀌어도 이론수로 인식한다.
// 항목: { name, eco, h1, h2, cp, best, moves: 수 → 그 수를 지나는 이름 있는 수순의 수 }  cp는 둘 차례인 쪽 기준
export function buildBook(tree = openings) {
  const book = new Map();
  const pos = new Position(START);
  const walk = (node) => {
    const list = pos.moves();
    const find = (text) => list.find((m) => uci(m) === text);
    const key = keyOf(pos);
    let entry = book.get(key);
    if (!entry) {
      const [cp, best] = (node.$ || "0 ").split(" ");
      entry = { name: "", eco: "", h1: pos.h1, h2: pos.h2, cp: pos.side ? -cp : +cp, best: find(best), moves: new Map() };
      book.set(key, entry);
    }
    if (node._) {
      entry.eco = node._.slice(0, 3);
      entry.name = koreanName(node._.slice(4));
    }
    let total = node._ ? 1 : 0;
    for (const text in node) {
      if (text === "_" || text === "$") continue;
      pos.make(find(text));
      const below = walk(node[text]);
      if (find(text) === entry.best) entry.next = book.get(keyOf(pos));
      pos.undo();
      entry.moves.set(text, (entry.moves.get(text) || 0) + below);
      total += below;
    }
    return total;
  };
  walk(tree);
  return book;
}

export const lookup = (book, fen) => book?.get(keyOf(new Position(fen)));

// 기준 엔진은 둘 차례인 쪽을 조금 높게 친다. 최선 수순을 따라 양쪽 차례의 점수를 평균 내 상쇄한다.
function settled(entry) {
  const scores = [];
  for (let e = entry; e?.best && scores.length < 6; e = e.next) scores.push(scores.length % 2 ? -e.cp : e.cp);
  if (scores.length % 2 && scores.length > 1) scores.pop();
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

// 탐색이 바로 찾을 수 있도록 평가가 있는 국면을 정수 배열로 만든다. 한 칸은 [해시1, 해시2, 점수, 최선수]다.
export function searchTable(book) {
  const table = new Int32Array(TABLE_SIZE * 4);
  for (const entry of book.values()) {
    const { h1, h2, cp, best } = entry;
    if (!best || Math.abs(cp) >= 10000) continue;
    let slot = h1 & (TABLE_SIZE - 1);
    while (table[slot * 4 + 3]) slot = (slot + 1) & (TABLE_SIZE - 1);
    table.set([h1, h2, settled(entry), best], slot * 4);
  }
  return table;
}
