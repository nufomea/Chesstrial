import { P, K, Q, BLACK, from, to, promo, isEnPassant, uci } from "./position.js";
import { evaluatePosition } from "./evaluate.js";

export const MATE = 30000;
const NEAR_MATE = MATE - 500;
const MAX_PLY = 100;
const VALUE = [0, 100, 320, 330, 500, 950, 0];
const EXACT = 1,
  LOWER = 2,
  UPPER = 3;
const STOP = Symbol("stop");

// 전치표: 이미 계산한 국면의 점수와 좋은 수를 기억한다.
const SIZE = 1 << 19;
const ttKey = new Int32Array(SIZE),
  ttMove = new Int32Array(SIZE),
  ttScore = new Int16Array(SIZE),
  ttDepth = new Int8Array(SIZE),
  ttFlag = new Uint8Array(SIZE);

// 평가는 가장 비싼 계산이므로 따로 기억한다.
const EVALS = 1 << 17;
const evalKey1 = new Int32Array(EVALS),
  evalKey2 = new Int32Array(EVALS),
  evalScore = new Int16Array(EVALS);

const history = new Int32Array(16 * 128);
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

function ordered(list, best, ply) {
  const b = pos.board;
  const scores = list.map((m) => {
    if (m === best) return 1e9;
    const taken = isEnPassant(m) ? P : b[to(m)] & 7;
    if (taken || promo(m))
      return 1e8 + (VALUE[taken] + VALUE[promo(m)]) * 16 - (b[from(m)] & 7);
    if (m === killers[ply * 2]) return 9e7;
    if (m === killers[ply * 2 + 1]) return 8e7;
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

// 포획이 끝날 때까지 더 읽어 교환 도중의 점수를 믿는 실수를 막는다.
function quiesce(alpha, beta, ply) {
  tick();
  const check = pos.inCheck();
  let best = -MATE + ply,
    stand = 0;
  if (ply >= MAX_PLY) return evaluation();
  if (!check) {
    best = stand = evaluation();
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  }
  const list = pos.moves(!check);
  const pick = ordered(list, 0, ply);
  for (let i = 0; i < list.length; i++) {
    const m = pick(i);
    if (!check) {
      const gain = (isEnPassant(m) ? 100 : VALUE[pos.board[to(m)] & 7]) + VALUE[promo(m)];
      if (stand + gain + 150 <= alpha) continue;
      // 더 비싼 기물로 지켜진 기물을 잡는 손해 교환은 건너뛴다.
      if (
        !promo(m) &&
        VALUE[pos.board[from(m)] & 7] > gain + 50 &&
        pos.attacked(to(m), pos.side ^ BLACK)
      )
        continue;
    }
    if (!pos.make(m)) continue;
    const value = -quiesce(-beta, -alpha, ply + 1);
    pos.undo();
    if (value > best) best = value;
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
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
  const slot = pos.h1 & (SIZE - 1);
  const found = ttFlag[slot] && ttKey[slot] === pos.h2;
  const ttBest = found ? ttMove[slot] : 0;
  if (found && !wide && ttDepth[slot] >= depth) {
    let v = ttScore[slot];
    if (v > NEAR_MATE) v -= ply;
    else if (v < -NEAR_MATE) v += ply;
    const flag = ttFlag[slot];
    if (flag === EXACT || (flag === LOWER ? v >= beta : v <= alpha)) return v;
  }

  let stand = 0;
  if (!check && !wide) {
    stand = evaluation();
    if (depth <= 4 && Math.abs(beta) < NEAR_MATE && stand - 90 * depth >= beta) return stand;
    // 한 번 쉬어도 좋다면 이 국면은 이미 충분히 좋다. 추크추방이 흔한 폰 종반은 제외한다.
    if (canPass && depth >= 3 && stand >= beta && hasPieces()) {
      pos.pass();
      const v = -negamax(depth - 3 - (depth >> 2), -beta, -beta + 1, ply + 1, false);
      pos.unpass();
      if (v >= beta) return v > NEAR_MATE ? beta : v;
    }
  }

  const list = pos.moves();
  const pick = ordered(list, ttBest, ply);
  const start = alpha;
  let best = -MATE + ply,
    bestMove = 0,
    played = 0;
  for (let i = 0; i < list.length; i++) {
    const m = pick(i);
    if (excluded?.includes(m)) continue;
    const quiet = !pos.board[to(m)] && !promo(m) && !isEnPassant(m);
    const moved = pos.board[from(m)] * 128 + to(m);
    if (!pos.make(m)) continue;
    played++;
    const gives = pos.inCheck();
    if (!wide && !check && !gives && quiet && played > 1 && best > -NEAR_MATE &&
      ((depth <= 3 && stand + 110 * depth <= alpha) || (depth <= 3 && played > 6 + depth * depth * 2))) {
      pos.undo();
      continue;
    }
    let value;
    if (played === 1) value = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
    else {
      let cut = 0;
      if (depth >= 3 && played > 3 && quiet && !check && !gives) {
        cut = Math.floor(0.6 + (Math.log(depth) * Math.log(played)) / 2.2);
        if (wide) cut--;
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
          history[moved] = Math.min(7e7, history[moved] + depth * depth);
        }
        break;
      }
    }
  }
  if (!played) return excluded ? -MATE : check ? -MATE + ply : 0;
  if (!excluded?.length) {
    ttKey[slot] = pos.h2;
    ttMove[slot] = bestMove;
    ttDepth[slot] = depth;
    ttFlag[slot] = best >= beta ? LOWER : best > start ? EXACT : UPPER;
    ttScore[slot] = best > NEAR_MATE ? best + ply : best < -NEAR_MATE ? best - ply : best;
  }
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

// 깊이를 1씩 늘리며 상위 수순을 찾는다. 점수는 백 기준이며 mate는 남은 수(음수면 흑의 메이트)다.
export function search(position, options = {}) {
  const { depth = 30, time = Infinity, nodes: limit = Infinity, lines = 1, onDepth } = options;
  pos = position;
  nodes = 0;
  deadline = Date.now() + time;
  nodeLimit = limit;
  history.fill(0);
  killers.fill(0);
  const sign = pos.side ? -1 : 1;
  const saved = pos.stack.length;
  const count = Math.min(lines, pos.legal().length);
  let result = { depth: 0, nodes: 0, lines: [] };
  if (!count) return result;
  try {
    for (let d = 1; d <= depth; d++) {
      const found = [];
      const excluded = [];
      for (let i = 0; i < count; i++) {
        const value = negamax(d, -MATE, MATE, 0, false, excluded);
        const moves = [...pv[0]];
        excluded.push(moves[0]);
        const near = Math.abs(value) > NEAR_MATE;
        found.push({
          cp: near ? sign * Math.sign(value) * 10000 : sign * value || 0,
          mate: near ? sign * Math.sign(value) * Math.ceil((MATE - Math.abs(value)) / 2) : 0,
          moves: moves.map(uci),
        });
      }
      found.sort((a, b) => sign * (rank(b) - rank(a)));
      result = { depth: d, nodes, lines: found };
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
