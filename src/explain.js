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
const SAFE = 90; // 두고 나서도 승률이 이 이상이면 평가치가 떨어져도 아쉬운 수까지만 준다.

// 유일수: 이 수는 버틸 만한 국면(HOLD 이상)을 만들고, 차선수는 실수(GAP%p 이상 손해)이며 승세(WINNING)도 아니다.
const GAP = 10,
  HOLD = 35,
  WINNING = 70;

// 탁월수: 실수의 반대로 크게 올렸거나(RISE), 기물을 내주고도 최선에 가깝고(CLOSE%p 이내) 나쁘지 않은(EVEN 이상) 수.
// 이미 이긴 국면(SAFE)에서는 그 수만 만드는 메이트 희생만 인정한다.
const RISE = { chance: 10, cp: 300 },
  CLOSE = 3,
  EVEN = 45;

// 아쉬운 수: 부정확한 수 가운데, 한눈에는 두기 전보다 좋아 보였고(hope%p) 깊이 읽은 값보다도 이만큼 좋아 보였던 수
const TEMPT = { chance: 10, cp: 300, hope: 5 };
// 흥미로운 수: 상대가 최선으로 받으면 동등하거나 조금 나쁘지만(LEVEL), 그 밖의 응수에는 좋아지는(PAYOFF 이상) 수.
const LEVEL = [40, 55],
  PAYOFF = 60;

// 수의 등급을 정한다. lines는 두기 전 국면의 상위 수순, after는 둔 뒤의 점수이며 모두 백 기준이다.
// book: 이론에 있는 수, forced: 합법수가 하나뿐, exchange: 기물 교환 중의 당연한 포획
// sacrifice: 기물을 내주는 수인지 알려 주는 함수, settled: 두 점수를 충분히 깊게 읽었는지
// replies: 둔 뒤 국면의 상위 수순, glance: 둔 뒤 국면을 한눈에 본 수순, obvious: 최선의 응수가 당연한 포획인지 알려 주는 함수
export function judge(
  color, lan, lines, after,
  { book, forced, exchange, sacrifice, settled, replies = [], glance, obvious } = {},
) {
  if (book) return { name: "이론수", kind: "book", mark: "/" };
  if (forced) return { name: "강제수", kind: "forced", mark: ">" };
  const sign = color === "w" ? 1 : -1;
  const chance = (cp) => winChance(cp * sign);
  const [first, second] = lines;
  const fell = chance(first.cp) - chance(after);
  const dropped = cpDrop(first.cp * sign, after * sign);
  const reached = (limit, from, to) =>
    chance(from) - chance(to) >= limit.chance || cpDrop(from * sign, to * sign) >= limit.cp;
  if (settled) {
    const rose = !exchange && chance(first.cp) < SAFE && chance(after) >= HOLD && reached(RISE, after, first.cp);
    const mates = (cp) => cp * sign >= 10000;
    const needed = second ? chance(second.cp) < SAFE || (mates(after) && !mates(second.cp)) : chance(first.cp) < SAFE;
    const given = needed && fell < CLOSE && chance(after) >= EVEN && sacrifice?.();
    if (rose || given) return { name: "탁월수", kind: "brilliant", mark: "!!", why: given ? "sacrifice" : "rise" };
  }
  const best = first.moves[0] === lan;
  if (
    best && second && !exchange && chance(first.cp) - chance(second.cp) >= GAP &&
    chance(first.cp) >= HOLD && chance(second.cp) < WINNING
  )
    return { name: "유일수", kind: "only", mark: "!" };
  const [reply, other] = replies;
  if (
    settled && other && glance && !exchange && fell < GAP && chance(after) >= LEVEL[0] && chance(after) <= LEVEL[1] &&
    chance(other.cp) >= PAYOFF && chance(other.cp) - chance(after) >= GAP &&
    glance.moves[0] !== reply.moves[0] && !obvious?.()
  )
    return { name: "흥미로운 수", kind: "interesting", mark: "!?", why: "trap" };
  if (best) return { name: "최선수", kind: "best", mark: "+" };
  for (const { name, kind, mark, chance: limit, cp } of ERRORS) {
    if (fell < limit && !(dropped >= cp && (kind === "slip" || chance(after) < SAFE))) continue;
    if (kind === "slip" && settled && glance && chance(glance.cp) - chance(first.cp) >= TEMPT.hope && reached(TEMPT, glance.cp, after))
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
