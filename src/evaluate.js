import { Position, P, N, B, R, Q, K, BLACK, STEPS, name } from "./position.js";
import { weights } from "./weights.js";

const TYPES = ["", "pawn", "knight", "bishop", "rook", "queen", "king"];
export const KOREAN = ["", "폰", "나이트", "비숍", "룩", "퀸", "킹"];
export const CRITERIA = [
  ["기물", "남은 기물의 가치"],
  ["배치", "기물이 좋은 칸에 있는 정도"],
  ["중앙", "d4·e4·d5·e5의 점유와 통제"],
  ["기동성", "기물이 안전하게 갈 수 있는 칸 수"],
  ["폰 구조", "연결은 강점, 고립·겹침·뒤처짐은 약점"],
  ["통과폰", "막을 상대 폰이 없는 폰과 전진도"],
  ["킹 안전", "폰 방패, 열린 파일, 킹 주변 공격"],
  ["기물 활동", "비숍 쌍, 열린 파일의 룩, 나이트 전초"],
  ["위협", "공격받는 약한 기물"],
];
const [MATERIAL, SQUARE, CENTER, MOBILITY, PAWNS, PASSED, KING, ACTIVITY, THREAT] =
  CRITERIA.keys();

// 칸별 점수(8랭크부터, 백 기준). Michniewski의 Simplified Evaluation Function.
const SQUARES = {
  pawn: [0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
  knight: [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
  bishop: [-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
  rook: [0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
  queen: [-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
  king: [-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
};
const KING_END = [-50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,0,0,-10,-20,-30,-30,-10,20,30,30,20,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,20,30,30,20,-10,-30,-30,-30,0,0,0,0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50];

const MATING = 500;
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const ATTACK_UNIT = [0, 0, 2, 2, 3, 5, 0];
const BASE_MOBILITY = [0, 0, 4, 6, 7, 13, 0];
const CENTER_SQUARES = [51, 52, 67, 68];

// 단계(0 종반 ~ 24 중반)별로 섞은 가중치를 미리 만든다.
let blended = [];
export function setWeights(w) {
  blended = Array.from({ length: 25 }, (_, phase) => {
    const mix = (m, e) => (m * phase + e * (24 - phase)) / 24;
    // 키를 하나씩 추가하면 V8이 느린 사전 객체로 바꾸므로 구조를 통째로 복제한다.
    const out = { ...w, value: null, mobility: null, passed: null, squares: null };
    for (const key in w) out[key] = mix(...w[key]);
    out.value = TYPES.map((t) => out[t] || 0);
    out.mobility = TYPES.map((t) => out[t + "Mobility"] || 0);
    out.passed = Array.from({ length: 8 }, (_, r) => out["passed" + (r + 1)] || 0);
    out.squares = new Float64Array(7 * 128);
    for (let type = P; type <= K; type++) {
      const key = TYPES[type],
        [sm, se] = w[key + "Square"];
      for (let i = 0; i < 64; i++) {
        const s = (7 - (i >> 3)) * 16 + (i & 7);
        const end = type === K ? KING_END[i] : SQUARES[key][i];
        out.squares[type * 128 + s] = mix(SQUARES[key][i] * sm, end * se);
      }
    }
    return out;
  });
}
setWeights(weights);

const distance = (a, b) =>
  Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)));
const sq = new Uint8Array(32);
const att = new Uint8Array(256); // 색*128+칸 → 공격하는 기물 종류의 비트
const count = new Uint8Array(20); // 색*10+파일+1 → 폰 수
const low = new Uint8Array(20);
const high = new Uint8Array(20);

// 둘 차례인 쪽 기준 점수. trace(항목, 부호, 점수, 칸, 이유)를 주면 모든 가감을 알려 준다.
export function evaluatePosition(pos, trace) {
  const b = pos.board;
  let n = 0,
    phase = 0,
    pawns = 0;
  att.fill(0);
  count.fill(0);
  low.fill(9);
  high.fill(0);
  const force = [0, 0];
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) s += 8;
    const p = b[s];
    if (!p) continue;
    sq[n++] = s;
    const type = p & 7,
      c = p >> 3;
    phase += PHASE[type];
    if (type === P) {
      pawns++;
      const f = c * 10 + (s & 7) + 1,
        r = s >> 4;
      count[f]++;
      if (r < low[f]) low[f] = r;
      if (r > high[f]) high[f] = r;
      const t = s + (c ? -16 : 16);
      if (!((t - 1) & 0x88)) att[c * 128 + t - 1] = 2;
      if (!((t + 1) & 0x88)) att[c * 128 + t + 1] = 2;
      force[c] += 1000;
    } else if (type !== K) force[c] += type >= R ? MATING : 200;
  }
  const w = blended[Math.min(phase, 24)];
  let total = 0;
  const add = (row, sign, cp, s, why) => {
    total += sign * cp;
    if (trace && cp) trace(row, sign, sign * cp, s, why);
  };
  const attackers = [0, 0],
    units = [0, 0],
    bishops = [0, 0];

  for (let i = 0; i < n; i++) {
    const s = sq[i],
      type = b[s] & 7,
      c = b[s] >> 3;
    const sign = c ? -1 : 1,
      enemy = c ^ 1;
    const mine = c * 128,
      theirs = enemy * 128;
    const f = (s & 7) + 1,
      own = c * 10 + f,
      opp = enemy * 10 + f;
    const rank = c ? 7 - (s >> 4) : s >> 4;
    if (type !== K) add(MATERIAL, sign, w.value[type], s, "");
    add(SQUARE, sign, w.squares[type * 128 + (c ? s ^ 112 : s)], s, "");
    const central = s === 51 || s === 52 || s === 67 || s === 68;
    if (central && type !== K)
      add(CENTER, sign, type === P ? w.centerPawn : w.centerPiece, s, "점유");

    if (type === P) {
      const r = s >> 4;
      const neighbors = count[own - 1] + count[own + 1];
      if (att[mine + s] & 2) add(PAWNS, sign, w.supported, s, "연결");
      if (!neighbors) add(PAWNS, sign, w.isolated, s, "고립");
      else if (
        att[theirs + s + (c ? -16 : 16)] & 2 &&
        (c
          ? Math.max(high[own - 1], high[own + 1]) < r
          : Math.min(low[own - 1], low[own + 1]) > r)
      )
        add(PAWNS, sign, w.backward, s, "뒤처짐");
      if (count[own] > 1 && r !== (c ? low[own] : high[own]))
        add(PAWNS, sign, w.doubled, s, "겹침");
      const passed = c
        ? Math.min(low[opp - 1], low[opp], low[opp + 1]) >= r && r === low[own]
        : Math.max(high[opp - 1], high[opp], high[opp + 1]) <= r && r === high[own];
      if (passed) {
        const stop = s + (c ? -16 : 16);
        let cp = w.passed[rank];
        if (b[stop]) cp += w.passedBlocked;
        if (rank >= 3)
          cp += w.passedKing * (distance(pos.kings[enemy], stop) - distance(pos.kings[c], stop));
        add(PASSED, sign, cp, s, b[stop] ? "막힌 통과폰" : "통과폰");
      }
      continue;
    }

    // 공격 칸과 기동성
    let free = 0,
      hits = 0;
    const slide = type >= B && type <= Q;
    const steps = STEPS[type],
      king = pos.kings[enemy];
    for (let j = 0; j < steps.length; j++) {
      const d = steps[j];
      for (let t = s + d; !(t & 0x88); t += d) {
        att[mine + t] |= 1 << type;
        const p = b[t];
        if ((!p || p >> 3 !== c) && !(att[theirs + t] & 2)) free++;
        const df = (t & 7) - (king & 7),
          dr = (t >> 4) - (king >> 4);
        if (df * df <= 1 && dr * dr <= 1) hits++;
        if (p || !slide) break;
      }
    }
    if (type === K) continue;
    add(MOBILITY, sign, w.mobility[type] * (free - BASE_MOBILITY[type]), s, free + "칸");
    if (hits) {
      attackers[c]++;
      units[c] += ATTACK_UNIT[type] + hits - 1;
    }
    if (type === B && ++bishops[c] === 2) add(ACTIVITY, sign, w.bishopPair, s, "비숍 쌍");
    else if (type === R) {
      if (!count[own])
        add(ACTIVITY, sign, count[opp] ? w.rookHalfOpen : w.rookOpen, s, count[opp] ? "반열린 파일" : "열린 파일");
      if (rank === 6) add(ACTIVITY, sign, w.rookSeventh, s, "7랭크 침투");
    } else if (
      type === N && rank >= 3 && rank <= 5 && att[mine + s] & 2 &&
      (c
        ? Math.min(low[opp - 1], low[opp + 1]) >= s >> 4
        : Math.max(high[opp - 1], high[opp + 1]) <= s >> 4)
    )
      add(ACTIVITY, sign, w.outpost, s, "전초");
  }

  for (const s of CENTER_SQUARES)
    for (let c = 0; c < 2; c++) {
      let bits = att[c * 128 + s],
        k = 0;
      for (; bits; bits &= bits - 1) k++;
      if (k) add(CENTER, c ? -1 : 1, w.centerControl * k, s, "통제");
    }

  for (let c = 0; c < 2; c++) {
    const s = pos.kings[c],
      sign = c ? -1 : 1,
      up = c ? -16 : 16;
    const middle = Math.min(6, Math.max(1, s & 7));
    for (let f = middle - 1; f <= middle + 1; f++) {
      const t = (s & 0x70) + f;
      const pawn = P | (c * BLACK);
      if (!((t + up) & 0x88) && b[t + up] === pawn) add(KING, sign, w.shield, t + up, "폰 방패");
      else if (!((t + 2 * up) & 0x88) && b[t + 2 * up] === pawn)
        add(KING, sign, w.shield / 2, t + 2 * up, "폰 방패");
      if (!count[c * 10 + f + 1]) add(KING, sign, w.kingFile, t, "방패 없는 파일");
    }
    const e = c ^ 1;
    if (attackers[e] > 1)
      add(KING, -sign, w.kingAttack * Math.min(units[e] * units[e], 400), s, "킹 주변 공격받음");
    // 상대가 킹만 남으면 구석으로 몰고 아군 킹을 붙인다.
    if (!force[e] && force[c] >= 400) {
      const k = pos.kings[e];
      const edge = Math.abs(2 * (k & 7) - 7) + Math.abs(2 * (k >> 4) - 7);
      add(KING, sign, edge * 8 + (8 - distance(s, k)) * 12, k, "킹 몰이");
    }
  }

  for (let i = 0; i < n; i++) {
    const s = sq[i],
      type = b[s] & 7,
      c = b[s] >> 3;
    const hit = att[(c ^ 1) * 128 + s];
    if (!hit || type === K) continue;
    const sign = c ? 1 : -1;
    const safe = att[c * 128 + s];
    if (type === P) {
      if (!safe) add(THREAT, sign, w.hangingPawn, s, "무방비로 공격받음");
    } else if (hit & 2) add(THREAT, sign, w.pawnThreat, s, "폰에 공격받음");
    else if (!safe) add(THREAT, sign, w.hanging, s, "무방비로 공격받음");
    else if (type >= R && hit & (type === Q ? 28 : 12))
      add(THREAT, sign, w.minorThreat, s, "약한 기물에 공격받음");
  }
  if (!pawns && force[0] < MATING && force[1] < MATING && force[0] + force[1] <= 200)
    total = 0;
  return (pos.side ? -total : total) + w.tempo;
}

// 화면용 평가. 탐색과 같은 계산을 쓰고 백 기준 항목별 합계와 근거를 반환한다.
export function evaluate(game) {
  const rows = CRITERIA.map(([name, hint]) => ({ name, hint, cp: 0, terms: [] }));
  const pos = new Position(game.fen());
  evaluatePosition(pos, (row, sign, cp, s, why) => {
    const piece = KOREAN[pos.board[s] & 7];
    // 공격받는 기물은 이득을 보는 쪽이 아니라 기물 주인의 이름으로 적는다.
    const owner = why.endsWith("받음") ? !(pos.board[s] & BLACK) : sign > 0;
    rows[row].terms.push({
      side: owner ? "백" : "흑",
      square: name(s),
      piece,
      why: row === MOBILITY || row === THREAT ? piece + " " + why : why,
      cp,
    });
  });
  for (const row of rows)
    row.cp = Math.round(row.terms.reduce((sum, t) => sum + t.cp, 0)) || 0;
  const raw = rows.reduce((sum, row) => sum + row.cp, 0);
  const result = game.isCheckmate()
    ? (game.turn() === "w" ? "흑 승" : "백 승") + " · 체크메이트"
    : game.isDraw()
      ? "무승부"
      : null;
  return { rows, raw, result };
}

export function score(cp) {
  return (cp > 0 ? "+" : cp < 0 ? "−" : "") + (Math.abs(cp) / 100).toFixed(2);
}
