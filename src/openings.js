import openings from "./openings.json" with { type: "json" };
import { Position, uci } from "./position.js";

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
// 항목: { name, eco, side, cp, best, moves: 수 → { entry, lines } }  lines는 그 수를 지나는 이름 있는 수순의 수
export function buildBook(tree = openings) {
  const book = new Map();
  const pos = new Position(START);
  const walk = (node) => {
    const key = keyOf(pos);
    let entry = book.get(key);
    if (!entry) {
      const [cp, best] = (node.$ || "").split(" ");
      entry = { name: "", eco: "", side: pos.side, cp: best ? +cp : null, best, moves: new Map() };
      book.set(key, entry);
    }
    if (node._) {
      entry.eco = node._.slice(0, 3);
      entry.name = koreanName(node._.slice(4));
    }
    let total = node._ ? 1 : 0;
    const list = pos.moves();
    for (const text in node) {
      if (text === "_" || text === "$") continue;
      pos.make(list.find((m) => uci(m) === text));
      const child = walk(node[text]);
      pos.undo();
      const lines = (entry.moves.get(text)?.lines || 0) + child.total;
      entry.moves.set(text, { entry: child.entry, lines });
      total += child.total;
    }
    return { entry, total };
  };
  walk(tree);
  return book;
}

export const lookup = (book, fen) => book?.get(keyOf(new Position(fen)));

const MAINLINE = 8; // 이어지는 이론 수순이 두 배일 때마다 더하는 선호도(cp)
const PLAYABLE = 80; // 가장 좋은 점수보다 이 이상 나쁜 이론수는 추천하지 않는다.

// 추천할 순서로 정렬한 후보. 점수는 백 기준이며 이론 끝에서부터 거슬러 올린 값이다.
// 점수 차가 작으면 오차일 수 있으므로 많이 연구된 수를 앞세운다.
function candidates(entry) {
  const sign = entry.side ? -1 : 1;
  const list = [...entry.moves]
    .map(([lan, child]) => ({ lan, entry: child.entry, cp: value(child.entry), lines: child.lines }))
    .filter((c) => c.cp !== null);
  if (entry.best && !entry.moves.has(entry.best))
    list.push({ lan: entry.best, entry: null, cp: entry.cp, lines: 0 });
  const top = Math.max(...list.map((c) => sign * c.cp));
  const rank = (c) => sign * c.cp + MAINLINE * Math.log2(c.lines + 1);
  return list.filter((c) => top - sign * c.cp <= PLAYABLE).sort((a, b) => rank(b) - rank(a));
}
function value(entry) {
  if (entry.value === undefined) {
    entry.value = entry.cp; // 수순이 되돌아오는 경우를 대비한 임시값
    entry.value = candidates(entry)[0]?.cp ?? entry.cp;
  }
  return entry.value;
}

// 이론 국면이면 엔진이 쓸 추천 수순을, 표에 없으면 빈 배열을 반환한다.
export function bookLines(book, fen, count) {
  const root = lookup(book, fen);
  if (!root) return [];
  return candidates(root)
    .slice(0, count)
    .map(({ lan, entry, cp }) => {
      const moves = [lan];
      while (entry && moves.length < 12) {
        const top = candidates(entry)[0];
        if (!top) break;
        moves.push(top.lan);
        entry = top.entry;
      }
      return { cp: Math.abs(cp) >= 10000 ? Math.sign(cp) * 3000 : cp, mate: 0, moves };
    });
}
