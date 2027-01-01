import { P, K, Q, VALUE, from, to, promo, isEnPassant, uci } from "./position.js";
import { evaluatePosition } from "./evaluate.js";

export const MATE = 30000;
const NEAR_MATE = MATE - 500;
const MAX_PLY = 100;
const EXACT = 1,
  LOWER = 2,
  UPPER = 3;
const STOP = Symbol("stop");

// 전치표(TT): 이미 계산한 국면의 점수와 좋은 수를 기억한다.
// 두 칸을 한 묶음으로 써서 앞 칸에는 깊은 결과, 뒤 칸에는 최근 결과를 남긴다.
const SIZE = 1 << 20;
const ttKey = new Int32Array(SIZE),
  ttMove = new Int32Array(SIZE),
  ttScore = new Int16Array(SIZE),
  ttDepth = new Int8Array(SIZE),
  ttFlag = new Uint8Array(SIZE),
  ttAge = new Uint8Array(SIZE);
let age = 0;

function probe() {
  const slot = (pos.h1 & (SIZE - 2)) >>> 0;
  if (ttFlag[slot] && ttKey[slot] === pos.h2) return slot;
  if (ttFlag[slot + 1] && ttKey[slot + 1] === pos.h2) return slot + 1;
  return -1;
}
function store(move, value, depth, flag, ply) {
  let slot = (pos.h1 & (SIZE - 2)) >>> 0;
  const same = ttKey[slot] === pos.h2;
  if (!same && ttFlag[slot] && ttAge[slot] === age && ttDepth[slot] > depth) slot++;
  if (!move && ttKey[slot] === pos.h2) move = ttMove[slot];
  ttKey[slot] = pos.h2;
  ttMove[slot] = move;
  ttDepth[slot] = depth;
  ttFlag[slot] = flag;
  ttAge[slot] = age;
  ttScore[slot] = value > NEAR_MATE ? value + ply : value < -NEAR_MATE ? value - ply : value;
}
// 저장된 점수로 지금 창을 바로 끝낼 수 있으면 그 점수를, 아니면 null을 반환한다.
function cutoff(slot, alpha, beta, ply) {
  let v = ttScore[slot];
  if (v > NEAR_MATE) v -= ply;
  else if (v < -NEAR_MATE) v += ply;
  const flag = ttFlag[slot];
  return flag === EXACT || (flag === LOWER ? v >= beta : v <= alpha) ? v : null;
}

// 오프닝 표: 기준 엔진으로 미리 읽어 둔 이론 국면의 점수와 최선수. openings.js의 searchTable이 만든다.
// 시작 국면에만 쓴다. 탐색 도중에 쓰면 우리 평가와 잣대가 섞여 표에 없는 수를 과대평가한다.
export const TABLE_SIZE = 1 << 14;
const TABLE_DEPTH = 14;
let table = null;
export const setTable = (value) => (table = value);

function probeTable() {
  if (!table) return -1;
  let slot = pos.h1 & (TABLE_SIZE - 1);
  for (; table[slot * 4 + 3]; slot = (slot + 1) & (TABLE_SIZE - 1))
    if (table[slot * 4] === pos.h1 && table[slot * 4 + 1] === pos.h2) return slot * 4;
  return -1;
}
// 표의 최선수를 이론이 끝날 때까지 따라간다.
function tableLine() {
  const line = [];
  for (let at = probeTable(); at >= 0 && line.length < 12 && pos.make(table[at + 3]); at = probeTable())
    line.push(table[at + 3]);
  for (let i = 0; i < line.length; i++) pos.undo();
  return line;
}

// 평가는 가장 비싼 계산이므로 따로 기억한다.
const EVALS = 1 << 17;
const evalKey1 = new Int32Array(EVALS),
  evalKey2 = new Int32Array(EVALS),
  evalScore = new Int16Array(EVALS);

const history = new Int32Array(16 * 128);
const counters = new Int32Array(16 * 128); // 상대의 직전 수에 잘 통했던 응수
const stands = new Int32Array(MAX_PLY + 2);
const killers = new Int32Array(MAX_PLY * 2 + 4);
const pv = Array.from({ length: MAX_PLY + 2 }, () => []);
let pos, nodes, deadline, nodeLimit;

export function clearTable() {
  ttFlag.fill(0);
  evalKey1.fill(0);
  evalKey2.fill(0);
}

function evaluation() {
  const slot = pos.h2 & (EVALS - 1);
  if (evalKey1[slot] !== pos.h1 || evalKey2[slot] !== pos.h2) {
    evalKey1[slot] = pos.h1;
    evalKey2[slot] = pos.h2;
    evalScore[slot] = Math.round(evaluatePosition(pos));
  }
  return evalScore[slot];
}

function tick() {
  nodes++;
  if (nodes > nodeLimit || (!(nodes & 1023) && Date.now() > deadline)) throw STOP;
}

function learn(slot, bonus) {
  history[slot] += bonus - Math.trunc((history[slot] * Math.abs(bonus)) / 16384);
}

// 직전 수의 기물과 도착 칸
function previous() {
  const last = pos.stack.at(-1);
  return last?.m === undefined ? 0 : last.piece * 128 + to(last.m);
}

// 좋은 포획 → 킬러 → 응수표 → 이력 순으로 보고, 손해 보는 포획은 마지막에 본다.
function ordered(list, best, ply) {
  const b = pos.board;
  const counter = counters[previous()];
  const scores = list.map((m) => {
    if (m === best) return 1e9;
    const taken = isEnPassant(m) ? P : b[to(m)] & 7;
    if (taken || promo(m)) {
      const piece = b[from(m)] & 7;
      const rank = (VALUE[taken] + VALUE[promo(m)]) * 16 - piece;
      return VALUE[piece] > VALUE[taken] && pos.see(m) < 0 ? rank - 1e8 : rank + 1e8;
    }
    if (m === killers[ply * 2]) return 9e7;
    if (m === killers[ply * 2 + 1]) return 8e7;
    if (m === counter) return 7e7;
    return history[b[from(m)] * 128 + to(m)];
  });
  // 가지치기로 뒤쪽은 안 볼 때가 많아 필요한 만큼만 고른다.
  return (i) => {
    let k = i;
    for (let j = i + 1; j < list.length; j++) if (scores[j] > scores[k]) k = j;
    [scores[i], scores[k]] = [scores[k], scores[i]];
    [list[i], list[k]] = [list[k], list[i]];
    return list[i];
  };
}

function insufficient() {
  let minor = 0;
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) s += 8;
    const type = pos.board[s] & 7;
    if (type === 2 || type === 3) minor++;
    else if (type && type !== K) return false;
  }
  return minor < 2;
}

// 정지 탐색: 포획이 끝날 때까지 더 읽어 교환 도중의 점수를 믿는 실수를 막는다.
function quiesce(alpha, beta, ply) {
  tick();
  if (ply >= MAX_PLY) return evaluation();
  const slot = probe();
  if (slot >= 0) {
    const v = cutoff(slot, alpha, beta, ply);
    if (v !== null) return v;
  }
  const check = pos.inCheck();
  const start = alpha;
  let best = -MATE + ply,
    bestMove = 0,
    stand = 0;
  if (!check) {
    best = stand = evaluation();
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  }
  const list = pos.moves(!check);
  const pick = ordered(list, slot >= 0 ? ttMove[slot] : 0, ply);
  for (let i = 0; i < list.length; i++) {
    const m = pick(i);
    if (!check) {
      const victim = isEnPassant(m) ? P : pos.board[to(m)] & 7;
      if (stand + VALUE[victim] + VALUE[promo(m)] + 150 <= alpha) continue;
      if (VALUE[pos.board[from(m)] & 7] > VALUE[victim] && pos.see(m) < 0) continue;
    }
    if (!pos.make(m)) continue;
    const value = -quiesce(-beta, -alpha, ply + 1);
    pos.undo();
    if (value > best) {
      best = value;
      bestMove = m;
    }
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
  store(bestMove, best, 0, best >= beta ? LOWER : best > start ? EXACT : UPPER, ply);
  return best;
}

// 상대의 최선은 나의 최악이므로, 부호를 뒤집어 한 함수로 양쪽을 읽는다.
function negamax(depth, alpha, beta, ply, canPass, excluded) {
  pv[ply].length = 0;
  if (ply && (pos.half >= 100 || pos.repeated() || insufficient())) {
    if (pos.half < 100 || !pos.inCheck() || pos.legal().length) return 0;
  }
  const check = pos.inCheck();
  if (check) depth++;
  if (depth <= 0) return quiesce(alpha, beta, ply);
  if (ply >= MAX_PLY) return evaluation();
  tick();
  if (ply) {
    alpha = Math.max(alpha, -MATE + ply);
    beta = Math.min(beta, MATE - ply - 1);
    if (alpha >= beta) return alpha;
  }

  const wide = beta - alpha > 1;
  const slot = probe();
  const ttBest = slot >= 0 ? ttMove[slot] : 0;
  if (slot >= 0 && !wide && ttDepth[slot] >= depth) {
    const v = cutoff(slot, alpha, beta, ply);
    if (v !== null) return v;
  }
  // 참고할 수가 없는 국면은 먼저 얕게 읽어 수 순서를 마련한다.
  if (!ttBest && depth >= 4 && ply) depth--;

  const stand = check ? -MATE : evaluation();
  stands[ply] = stand;
  const improving = !check && (ply < 2 || stand > stands[ply - 2]);
  if (!check && !wide) {
    if (depth <= 6 && Math.abs(beta) < NEAR_MATE && stand - 85 * (depth - improving) >= beta)
      return stand;
    // 한 번 쉬어도 좋다면 이 국면은 이미 충분히 좋다. 추크추방이 흔한 폰 종반은 제외한다.
    if (canPass && depth >= 3 && stand >= beta && hasPieces()) {
      pos.pass();
      const cut = 3 + Math.floor(depth / 4) + Math.min(2, Math.floor((stand - beta) / 200));
      const v = -negamax(depth - cut, -beta, -beta + 1, ply + 1, false);
      pos.unpass();
      if (v >= beta) return v > NEAR_MATE ? beta : v;
    }
  }

  const list = pos.moves();
  const pick = ordered(list, ttBest, ply);
  const start = alpha;
  const tried = [];
  let best = -MATE + ply,
    bestMove = 0,
    played = 0;
  for (let i = 0; i < list.length; i++) {
    const m = pick(i);
    if (excluded?.includes(m)) continue;
    const quiet = !pos.board[to(m)] && !promo(m) && !isEnPassant(m);
    const moved = pos.board[from(m)] * 128 + to(m);
    const prunable = ply && !check && best > -NEAR_MATE;
    if (prunable && !quiet && depth <= 5 && played && pos.see(m) < -90 * depth) continue;
    if (!pos.make(m)) continue;
    played++;
    const gives = pos.inCheck();
    if (prunable && !wide && !gives && quiet && played > 1 &&
      ((depth <= 5 && stand + 100 * depth + 50 <= alpha) ||
        (depth <= 5 && played > (4 + depth * depth) / (improving ? 1 : 2)))) {
      pos.undo();
      continue;
    }
    let value;
    if (played === 1) value = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
    else {
      let cut = 0;
      if (depth >= 3 && played > 2 && quiet && !check) {
        cut = Math.floor(0.7 + (Math.log(depth) * Math.log(played)) / 2);
        if (wide) cut--;
        if (gives) cut--;
        if (!improving) cut++;
        cut -= Math.trunc(history[moved] / 6000);
        cut = Math.max(0, Math.min(cut, depth - 2));
      }
      value = -negamax(depth - 1 - cut, -alpha - 1, -alpha, ply + 1, true);
      if (cut && value > alpha)
        value = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
      if (value > alpha && value < beta)
        value = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
    }
    pos.undo();
    if (value > best) {
      best = value;
      bestMove = m;
    }
    if (value > alpha) {
      alpha = value;
      pv[ply] = [m, ...pv[ply + 1]];
      if (alpha >= beta) {
        if (quiet) {
          if (killers[ply * 2] !== m) {
            killers[ply * 2 + 1] = killers[ply * 2];
            killers[ply * 2] = m;
          }
          counters[previous()] = m;
          const bonus = Math.min(1600, 16 * depth * depth);
          learn(moved, bonus);
          for (const slot of tried) learn(slot, -bonus);
        }
        break;
      }
    }
    if (quiet) tried.push(moved);
  }
  if (!played) return excluded?.length ? -MATE : check ? -MATE + ply : 0;
  if (!excluded?.length)
    store(bestMove, best, depth, best >= beta ? LOWER : best > start ? EXACT : UPPER, ply);
  return best;
}

function hasPieces() {
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) s += 8;
    const p = pos.board[s];
    if (p && (p & 8) === pos.side && (p & 7) > P && (p & 7) <= Q) return true;
  }
  return false;
}

// 직전 깊이의 점수 근처만 좁게 읽고, 벗어나면 창을 넓혀 다시 읽는다.
function aspire(depth, guess, excluded) {
  let margin = 30;
  let low = -MATE,
    high = MATE;
  if (depth >= 5 && guess !== undefined && Math.abs(guess) < 2000) {
    low = guess - margin;
    high = guess + margin;
  }
  for (;;) {
    const value = negamax(depth, low, high, 0, false, excluded);
    margin *= 4;
    if (value <= low && low > -MATE) low = margin > 500 ? -MATE : value - margin;
    else if (value >= high && high < MATE) high = margin > 500 ? MATE : value + margin;
    else return value;
  }
}

// 깊이를 1씩 늘리며 상위 수순을 찾는다. 점수는 백 기준이며 mate는 남은 수(음수면 흑의 메이트)다.
export function search(position, options = {}) {
  const { depth = 30, time = Infinity, nodes: limit = Infinity, lines = 1, onDepth } = options;
  pos = position;
  nodes = 0;
  deadline = Date.now() + time;
  nodeLimit = limit;
  age = (age + 1) & 255;
  history.fill(0);
  counters.fill(0);
  killers.fill(0);
  const sign = pos.side ? -1 : 1;
  const saved = pos.stack.length;
  const count = Math.min(lines, pos.legal().length);
  let result = { depth: 0, nodes: 0, lines: [] };
  if (!count) return result;

  // 이론 국면이면 최선수를 이미 안다. 나머지 순위만 짧게 읽고, 최선수보다 높은 점수는 오차로 보고 낮춘다.
  const at = probeTable();
  const known = [];
  if (at >= 0) {
    const moves = tableLine();
    known.push({ value: table[at + 2], cp: sign * table[at + 2] || 0, mate: 0, moves: moves.map(uci) });
    result = { depth: TABLE_DEPTH, nodes: 0, lines: known };
    onDepth?.(result);
    if (count === 1) return result;
    deadline = Date.now() + time * 0.4;
  }
  let searched = [];
  try {
    for (let d = 1; d <= depth; d++) {
      const found = [];
      const excluded = known.length ? [table[at + 3]] : [];
      for (let i = 0; i < count - known.length; i++) {
        let value = aspire(d, searched[i]?.raw, excluded);
        const raw = value;
        if (known.length) value = Math.min(value, known[0].value);
        const moves = [...pv[0]];
        excluded.push(moves[0]);
        const near = Math.abs(value) > NEAR_MATE;
        found.push({
          raw,
          value,
          cp: near ? sign * Math.sign(value) * 10000 : sign * value || 0,
          mate: near ? sign * Math.sign(value) * Math.ceil((MATE - Math.abs(value)) / 2) : 0,
          moves: moves.map(uci),
        });
      }
      found.sort((a, b) => sign * (rank(b) - rank(a)));
      searched = found;
      result = { depth: known.length ? TABLE_DEPTH : d, nodes, lines: [...known, ...found] };
      onDepth?.(result);
      if (found.every((l) => l.mate && Math.abs(l.mate) * 2 <= d)) break;
    }
  } catch (error) {
    while (pos.stack.length > saved) {
      if (pos.stack.at(-1).m === undefined) pos.unpass();
      else pos.undo();
    }
    if (error !== STOP) throw error;
  }
  return result;
}

const rank = ({ cp, mate }) => (mate ? cp - Math.sign(mate) * Math.abs(mate) : cp);
