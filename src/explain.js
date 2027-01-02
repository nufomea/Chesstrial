import { evaluate, score, KOREAN } from "./evaluate.js";
import { WIN_SLOPE } from "./weights.js";

const names = Object.fromEntries([..."pnbrqk"].map((c, i) => [c, KOREAN[i + 1]]));

export const winChance = (cp) => 100 / (1 + Math.exp(-WIN_SLOPE * cp));

// 등급 기준. 승률(%p)이나 평가치(cp) 중 하나라도 이만큼 떨어지면 해당한다.
// 승률만 보면 이미 지는 국면에서 퀸을 거저 줘도 몇 %p밖에 떨어지지 않아 평가치도 함께 본다.
const ERRORS = [
  { name: "큰 실수", kind: "blunder", mark: "??", chance: 20, cp: 500 },
  { name: "실수", kind: "mistake", mark: "?", chance: 10, cp: 300 },
  { name: "부정확한 수", kind: "slip", mark: "?!", chance: 5, cp: 150 },
];
const MATE_CP = 1500; // 메이트는 최소한 이 정도 평가치로 본다.

// 아래 등급은 이기고 있는지와 상관없이 수 자체가 얼마나 좋고 찾기 어려웠는지만 본다.
// 뚜렷한 차이: 승률이나 평가치 중 하나라도 이만큼 벌어졌을 때.
// 이미 기운 국면에서는 승률이 거의 움직이지 않고 평가치는 크게 출렁이므로, 평가치 기준은 점수 크기(share)에 맞춰 커진다.
const CLEAR = { chance: 10, cp: 300, share: 0.4 };
// 이보다 짧은 메이트를 놓치면 큰 실수, 이만큼 길면 보기 매우 힘들다고 보아 실수로 본다.
const LONG_MATE = 8;
// 이보다 짧은 메이트는 찾아도 탁월수로 보지 않는다.
const DEEP_MATE = 6;
// 희생이 최선수에 가깝다고 볼 차이. 부정확한 수의 기준과 같다.
const CLOSE = { chance: 5, cp: 150 };
// 아쉬운 수가 한눈에 두기 전보다 좋아 보였어야 하는 승률(%p)
const HOPE = 5;

// 수의 등급을 정한다. lines는 두기 전 국면의 상위 수순, after는 둔 뒤의 점수이며 모두 백 기준이다.
// mate: 체크메이트한 수, book: 이론에 있는 수, forced: 합법수가 하나뿐, exchange: 기물 교환 중의 당연한 포획
// sacrifice: 기물을 내주는 수인지 알려 주는 함수, settled: 두 점수를 충분히 깊게 읽었는지
// found, instant: 3수나 1수만 읽어도 이 수가 가장 먼저 보이는지, replies: 둔 뒤 국면의 상위 수순, glance: 둔 뒤 국면을 한눈에 본 수순, obvious: 최선의 응수가 당연한 포획인지 알려 주는 함수
// sight: 두기 전 국면을 한눈에 본 수순, chasing: 바로 앞 차례에도 이미 메이트 수순이 있었는지
export function judge(
  color, lan, lines, after,
  { mate, book, forced, exchange, sacrifice, settled, found, instant, replies = [], glance, obvious, sight, chasing } = {},
) {
  if (mate) return { name: "체크메이트", kind: "mate", mark: "#" };
  if (book) return { name: "이론수", kind: "book", mark: "/" };
  if (forced) return { name: "강제수", kind: "forced", mark: ">" };
  const sign = color === "w" ? 1 : -1;
  const chance = (cp) => winChance(cp * sign);
  const [first, second] = lines;
  const fell = chance(first.cp) - chance(after);
  const dropped = cpDrop(first.cp * sign, after * sign);
  // high가 low보다 뚜렷하게 좋은지
  const clear = (high, low) => {
    const size = Math.max(...[high, low].map((cp) => Math.min(MATE_CP, Math.abs(cp))));
    return chance(high) - chance(low) >= CLEAR.chance ||
      cpDrop(high * sign, low * sign) >= Math.max(CLEAR.cp, size * CLEAR.share);
  };
  const best = first.moves[0] === lan;
  const mates = (cp) => cp * sign >= 10000;
  if (settled && !best && mates(first.cp) && !mates(after)) {
    const { name, kind, mark } = ERRORS[Math.abs(first.mate) >= LONG_MATE ? 1 : 0];
    return { name, kind, mark, bad: true, why: "missed" };
  }
  if (settled) {
    // 3수만 읽어서는 메이트도 이 수도 보이지 않았다. 이어지는 수순마다 되풀이하지 않고 처음 찾은 수에만 준다.
    const length = Math.min(mates(first.cp) ? Math.abs(first.mate) : Infinity, Math.abs(replies[0]?.mate ?? 0) + 1);
    const mating = length >= DEEP_MATE && !exchange && !found && !chasing && mates(after) && sight && !mates(sight.cp);
    // 짧은 메이트를 뒤늦게 본 것은 크게 올린 수로도 치지 않는다.
    const rose = !mates(after) && !exchange && !found && clear(after, first.cp);
    // 한눈에 보이는 희생은 차선수보다 뚜렷하게 나을 때만 인정한다. 어차피 메이트당하는 수는 희생이어도 좋은 수가 아니다.
    const hard = !found || (best && second && clear(first.cp, second.cp));
    const near = hard && fell < CLOSE.chance && (best || dropped < CLOSE.cp) && after * sign > -10000;
    const given = near && sacrifice?.();
    if (mating || rose || given)
      return { name: "탁월수", kind: "brilliant", mark: "!!", why: given ? "sacrifice" : mating ? "mate" : "rise" };
  }
  // 1수만 읽어도 보이고 더 읽어도 그대로인 수는 쉬운 수다.
  if (best && second && !exchange && !(found && instant) && clear(first.cp, second.cp)) return { name: "유일수", kind: "only", mark: "!" };
  // 나도 상대도 찾기 어려운 수여야 한다. 상대가 최선의 응수를 놓치면 두기 전보다 뚜렷하게 좋아진다.
  const [reply, other] = replies;
  if (
    settled && other && glance && !exchange && !found && fell < CLEAR.chance && dropped < CLEAR.cp &&
    clear(other.cp, first.cp) && clear(other.cp, after) && glance.moves[0] !== reply.moves[0] && !obvious?.()
  )
    return { name: "흥미로운 수", kind: "interesting", mark: "!?", why: "trap" };
  if (best) return { name: "최선수", kind: "best", mark: "+" };
  for (const { name, kind, mark, chance: limit, cp } of ERRORS) {
    if (fell < limit && dropped < cp) continue;
    if (kind === "slip" && settled && glance && chance(glance.cp) - chance(first.cp) >= HOPE && clear(glance.cp, after))
      return { name: "아쉬운 수", kind: "regret", mark: "−", bad: true, why: "tempting" };
    return { name, kind, mark, bad: true };
  }
  return { name: "좋은 수", kind: "good", mark: "=" };
}

// 둔 쪽 기준 평가치 하락폭. 메이트는 비교할 수 있는 크기로 줄인다.
function cpDrop(before, after) {
  const mate = (cp) => Math.abs(cp) >= 10000;
  if (mate(before) && mate(after)) return before > 0 && after < 0 ? 2 * MATE_CP : 0;
  if (mate(before)) return before > 0 ? Math.max(MATE_CP, after) - after : 0;
  if (mate(after)) return after < 0 ? before - Math.min(-MATE_CP, before) : 0;
  return before - after;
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
