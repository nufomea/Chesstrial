import { evaluate, score, KOREAN } from "./evaluate.js";
import { WIN_SLOPE } from "./weights.js";

const names = Object.fromEntries([..."pnbrqk"].map((c, i) => [c, KOREAN[i + 1]]));

export const winChance = (cp) => 100 / (1 + Math.exp(-WIN_SLOPE * cp));

// 둔 쪽이 잃은 예상 승률로 수의 등급을 정한다. lines는 두기 전 국면의 상위 수순, after는 둔 뒤의 점수다.
// book: 이론에 있는 수, forced: 합법수가 하나뿐
export function judge(color, lan, lines, after, { book, forced } = {}) {
  const sign = color === "w" ? 1 : -1;
  const lost = (cp) => (winChance(lines[0].cp) - winChance(cp)) * sign;
  const loss = lost(after);
  const best = lines[0].moves[0] === lan;
  if (forced) return { name: "강제수", kind: "forced", mark: "→", loss: 0 };
  if (book && (best || loss < 15)) return { name: "이론수", kind: "book", mark: "📖", loss: 0 };
  if (best) return { name: "최선수", kind: "best", mark: "★", loss: 0 };
  if (loss >= 15) return { name: "큰 실수", kind: "blunder", mark: "??", loss };
  if (loss >= 10) return { name: "실수", kind: "mistake", mark: "?", loss };
  if (loss >= 5) return { name: "아쉬운 수", kind: "slip", mark: "?!", loss };
  return { name: "좋은 수", kind: "good", mark: "✓", loss };
}

// 항목 점수를 가장 크게 바꾼 근거 하나를 고른다.
function reason(row, old) {
  const id = (t) => t.side + t.square + t.piece + t.why.replace(/\d+칸/, "");
  const changes = new Map(old.terms.map((t) => [id(t), { t, cp: -t.cp, gone: true }]));
  for (const t of row.terms)
    changes.set(id(t), { t, cp: t.cp + (changes.get(id(t))?.cp || 0), gone: false });
  const top = [...changes.values()]
    .filter((c) => c.cp * row.delta > 0)
    .sort((a, b) => Math.abs(b.cp) - Math.abs(a.cp))[0];
  if (!top) return "";
  const { t, gone } = top;
  return ` · ${t.side} ${t.square} ${t.why || t.piece}${gone && t.why ? " 해소" : ""}`;
}

// 둔 수의 사실 한 줄과 가장 크게 변한 평가 기준 두 개만 남긴다.
export function explain(game, move, previous) {
  const current = evaluate(game);
  const notes = [];
  if (!move) return { ...current, notes };
  current.delta = current.raw - previous.raw;
  current.rows.forEach((row, i) => (row.delta = row.cp - previous.rows[i].cp));

  const facts = [];
  if (move.captured)
    facts.push(names[move.captured] + " 포획" + (move.isEnPassant() ? "(앙파상)" : ""));
  if (move.promotion) facts.push(names[move.promotion] + " 승격");
  if (move.isKingsideCastle() || move.isQueensideCastle()) facts.push("캐슬링");
  if (game.inCheck() && !current.result) facts.push("체크");
  if (facts.length) notes.push(facts.join(" · "));
  if (!current.result)
    current.rows
      .map((row, i) => ({ row, old: previous.rows[i] }))
      .filter(({ row }, i) => Math.abs(row.delta) >= 10 && !(i === 0 && move.captured))
      .sort((a, b) => Math.abs(b.row.delta) - Math.abs(a.row.delta))
      .slice(0, 2)
      .forEach(({ row, old }) =>
        notes.push(`${row.name} ${score(row.delta)}${reason(row, old)}`),
      );
  return { ...current, notes };
}
