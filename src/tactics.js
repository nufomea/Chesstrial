import { Position, N, B, Q, K, P, R, BLACK, VALUE, STEPS, from, to, promo, name, uci, isEnPassant } from "./position.js";

const KOREAN = ["", "폰", "나이트", "비숍", "룩", "퀸", "킹"];
export const MEANING = {
  포크: "한 기물로 둘 이상을 동시에 공격해 하나를 얻는다",
  핀: "움직이면 뒤의 더 중요한 기물이 드러나 묶인다",
  스큐어: "앞의 중요한 기물이 비키면 뒤의 기물을 잡는다",
  "디스커버드 어택": "한 기물이 비키면서 뒤에 있던 기물의 공격을 연다",
  "디스커버드 체크": "한 기물이 비키면서 뒤에 있던 기물이 체크한다",
  "더블 체크": "두 기물이 동시에 체크해 킹이 움직여야만 한다",
  디코이: "희생으로 상대 기물을 불리한 칸에 끌어들인다",
  디플렉션: "희생으로 지키던 기물을 다른 곳으로 떼어 낸다",
  "방어 제거": "지키는 기물을 먼저 없애 무방비로 만든다",
  "공짜 기물": "지켜지지 않은 기물을 잡는다",
  "백랭크 메이트": "자기 폰에 막힌 끝줄의 킹을 룩이나 퀸으로 잡는다",
  "질식 메이트": "자기 기물에 둘러싸인 킹을 나이트로 잡는다",
};

const typeAt = (b, s) => b[s] & 7;
const label = (b, s) => name(s) + " " + KOREAN[typeAt(b, s)];
// 받침이 없는 기물 이름은 나이트뿐이다.
const josa = (word, closed, open) => word + (word.endsWith("나이트") ? open : closed);

function attacks(b, s) {
  const type = typeAt(b, s),
    out = [];
  if (type === P) {
    const up = b[s] & BLACK ? -16 : 16;
    return [s + up - 1, s + up + 1].filter((t) => !(t & 0x88));
  }
  for (const d of STEPS[type])
    for (let t = s + d; !(t & 0x88); t += d) {
      out.push(t);
      if (b[t] || type === N || type === K) break;
    }
  return out;
}
function guards(b, target, side) {
  const out = [];
  for (let s = 0; s < 120; s++)
    if (!(s & 0x88) && b[s] && (b[s] & BLACK) === side && s !== target && attacks(b, s).includes(target))
      out.push(s);
  return out;
}
// 한 방향에서 만나는 첫 두 기물의 칸
function ray(b, s, d) {
  const out = [];
  for (let t = s + d; !(t & 0x88) && out.length < 2; t += d) if (b[t]) out.push(t);
  return out;
}
const slides = (type) => type >= B && type <= Q;
const material = (b, side) =>
  b.reduce((sum, p) => sum + (!p || (p & 7) === K ? 0 : (p & BLACK) === side ? 1 : -1) * VALUE[p & 7], 0);

// 수순을 한 번 재생해 각 시점의 보드를 기록한다.
function replayLine(fen, texts) {
  const pos = new Position(fen);
  const boards = [pos.board.slice()],
    moves = [];
  for (const text of texts) {
    const m = pos.legal().find((m) => uci(m) === text);
    if (m === undefined) break;
    pos.make(m);
    moves.push(m);
    boards.push(pos.board.slice());
  }
  const mate = moves.length > 0 && pos.inCheck() && !pos.legal().length;
  return { pos, boards, moves, mate, first: new Position(fen).side };
}

// i번째 수부터 수순이 끝날 때까지 둔 쪽이 얻는 기물(cp). 상대가 응수한 시점에서 잰다.
function gain(line, i) {
  const { boards, moves, mate } = line;
  if (mate) return (moves.length - 1 - i) % 2 ? -Infinity : Infinity;
  const side = i % 2 ? line.first ^ BLACK : line.first;
  const settled = moves.length - ((moves.length - i) % 2);
  if (settled <= i) return 0;
  let extra = 0;
  const { pos } = line;
  const undone = settled < moves.length;
  if (undone) pos.undo();
  for (const m of pos.moves(true)) if (pos.board[to(m)]) extra = Math.max(extra, pos.see(m));
  if (undone) pos.make(moves.at(-1));
  return material(boards[settled], side) - material(boards[i], side) + extra;
}

// 그 사이 움직이지 않은 상대 기물을 이후 수순에서 잡는 수의 번호
function takenLater(line, i, target, by) {
  const { boards, moves } = line;
  for (let k = i + 1; k < Math.min(moves.length, i + 8); k++) {
    const mover = (k - i) % 2 === 0;
    if (mover && to(moves[k]) === target && (by === undefined || from(moves[k]) === by)) return k;
    if (from(moves[k]) === target || to(moves[k]) === target) return -1;
    if (by !== undefined && (from(moves[k]) === by || to(moves[k]) === by)) return -1;
    if (!boards[k + 1][target]) return -1;
  }
  return -1;
}

function forkTargets(b, t, enemy) {
  return attacks(b, t).filter((s) => {
    if (!b[s] || (b[s] & BLACK) !== enemy) return false;
    const type = typeAt(b, s);
    if (type === K || VALUE[type] > VALUE[typeAt(b, t)] + 50) return true;
    return type !== P && !guards(b, s, enemy).length;
  });
}

function detect(line, i, recapture) {
  const { boards, moves } = line;
  const A = boards[i],
    after = boards[i + 1];
  const m = moves[i],
    f = from(m),
    t = to(m);
  const side = i % 2 ? line.first ^ BLACK : line.first,
    enemy = side ^ BLACK;
  const type = typeAt(after, t),
    me = label(after, t);
  const castled = type === K && Math.abs(f - t) === 2;
  const profit = gain(line, i) >= 90;
  const reply = moves[i + 1],
    next = moves[i + 2];
  const captured = isEnPassant(m) ? P : typeAt(A, t);
  const retaken = reply !== undefined && to(reply) === t;
  const found = [];
  const add = (kind, text) => found.push({ ply: i, kind, text });

  // 희생: 준 기물보다 싼 것을 얻고 되잡힌다.
  if (profit && type !== P && retaken && next !== undefined && VALUE[type] > VALUE[captured] + 50) {
    const x = from(reply),
      q = to(next),
      lured = typeAt(A, x);
    const settled = boards[i + 2],
      last = boards[i + 3];
    const guarded = attacks(A, x).includes(q) || (lured === P && from(next) === q);
    const mates = line.mate && moves.length === i + 3;
    if (q !== t && guarded && !attacks(settled, t).includes(q) && (settled[q] || mates))
      add("디플렉션", `${josa(me, "을", "를")} 내주고 ${name(x)} ${josa(KOREAN[lured], "을", "를")} ${name(q)} 수비에서 떼어 냄`);
    else {
      const hits = forkTargets(last, q, enemy);
      const exposed =
        (q === t && VALUE[lured] > VALUE[type] + 50) ||
        (hits.includes(t) && (lured === K || hits.length > 1)) ||
        (lured === K && guards(last, t, side).length > 0);
      if (exposed)
        add("디코이", `${josa(me, "을", "를")} 내주고 ${name(x)} ${josa(KOREAN[lured], "을", "를")} ${name(t)}로 끌어들임`);
    }
  }

  // 막고 있던 기물이 비키며 열린 공격
  const king = after.indexOf(K | enemy);
  if (!castled)
    for (let s = 0; s < 120; s++) {
      if (s & 0x88 || s === t || !after[s] || (after[s] & BLACK) !== side || !slides(typeAt(after, s))) continue;
      for (const d of STEPS[typeAt(after, s)]) {
        const x = ray(after, s, d)[0];
        if (x === undefined || (after[x] & BLACK) !== enemy || ray(A, s, d)[0] !== f) continue;
        if (x === king) {
          if (attacks(after, t).includes(king)) add("더블 체크", `${josa(me, "과", "와")} ${josa(label(after, s), "이", "가")} 동시에 체크`);
          else add("디스커버드 체크", `${josa(KOREAN[type], "이", "가")} 비켜 ${josa(label(after, s), "이", "가")} 체크`);
        } else if (profit && takenLater(line, i, x, s) > 0)
          add("디스커버드 어택", `${josa(KOREAN[type], "이", "가")} 비켜 ${josa(label(after, s), "이", "가")} ${josa(label(after, x), "을", "를")} 공격`);
      }
    }

  const targets = forkTargets(after, t, enemy);
  // 기물 하나와 무방비 폰을 함께 노리는 것도 이중 공격이다.
  if (targets.length === 1)
    targets.push(
      ...attacks(after, t).filter((s) => after[s] === (P | enemy) && !guards(after, s, enemy).length).slice(0, 1),
    );
  if (profit && type !== K && targets.length > 1 && !retaken && targets.some((s) => takenLater(line, i, s, t) > 0))
    add("포크", `${josa(me, "이", "가")} ${targets.map((s) => label(after, s)).join("·")} 동시 공격`);

  if (slides(type) && !retaken)
    for (const d of STEPS[type]) {
      const [x, y] = ray(after, t, d);
      if (y === undefined || (after[x] & BLACK) !== enemy || (after[y] & BLACK) !== enemy) continue;
      // 같은 줄에서 움직였다면 전부터 있던 핀이다.
      if (slides(typeAt(A, f)) && STEPS[typeAt(A, f)].some((e) => ray(A, f, e).join() === [x, y].join())) continue;
      const front = typeAt(after, x),
        back = typeAt(after, y);
      if (front !== K && front !== P && (back === K || (VALUE[back] > VALUE[front] + 50 && VALUE[back] > VALUE[type] + 50)))
        add("핀", `${josa(me, "이", "가")} ${josa(label(after, x), "을", "를")} ${name(y)} ${KOREAN[back]}에 묶음`);
      else if (
        profit && back !== P && back !== K && (front === K || VALUE[front] > VALUE[type] + 50) &&
        VALUE[front] >= VALUE[back] && takenLater(line, i, y, t) > 0
      )
        add("스큐어", `${josa(me, "이", "가")} ${josa(label(after, x), "을", "를")} 공격, 뒤의 ${josa(label(after, y), "을", "를")} 노림`);
    }

  // 지키던 기물을 잡고 다음 수에 지켜지던 기물을 잡는다.
  if (captured && profit && next !== undefined && to(next) !== t && !isEnPassant(m)) {
    const q = to(next);
    if (A[q] && A[q] === boards[i + 2][q] && from(reply) !== q && typeAt(A, q) !== P &&
      attacks(A, t).includes(q) && guards(A, q, enemy).length === 1)
      add("방어 제거", `${josa(label(A, q), "을", "를")} 지키던 ${josa(label(A, t), "을", "를")} 잡음`);
  }
  const before = i ? typeAt(boards[i - 1], to(moves[i - 1])) && to(moves[i - 1]) === t : recapture === name(t);
  if (VALUE[captured] >= 300 && !before && profit && !retaken && !guards(after, t, enemy).length)
    add("공짜 기물", `지켜지지 않은 ${josa(label(A, t), "을", "를")} 잡음`);

  // 메이트 모양
  if (line.mate && i === moves.length - 1) {
    const checkers = guards(after, king, side);
    const around = STEPS[K].map((d) => king + d).filter((s) => !(s & 0x88));
    const own = (s) => after[s] && (after[s] & BLACK) === enemy;
    const home = enemy ? 7 : 0;
    if (checkers.length === 1 && typeAt(after, checkers[0]) === N && around.every(own))
      add("질식 메이트", `${josa(label(after, checkers[0]), "이", "가")} 갇힌 ${josa(label(after, king), "을", "를")} 메이트`);
    else if (
      king >> 4 === home &&
      checkers.some((s) => s >> 4 === home && [R, Q].includes(typeAt(after, s))) &&
      around.filter((s) => s >> 4 !== home).some((s) => own(s) && typeAt(after, s) === P)
    )
      add("백랭크 메이트", `${josa(me, "이", "가")} 끝줄에 갇힌 ${josa(label(after, king), "을", "를")} 메이트`);
  }
  return found;
}

// 첫 수를 둔 쪽의 전술을 찾는다. plies를 늘리면 같은 쪽의 다음 수들까지 본다.
// 기물을 얻는 전술은 수순에서 실제로 이득이 확인될 때만 인정한다.
// recapture는 상대가 직전에 기물을 잡은 칸이다. 그 칸을 되잡는 수는 공짜가 아니다.
export function findTactics(fen, moves, { plies = 1, recapture } = {}) {
  const line = replayLine(fen, moves);
  const found = [];
  for (let i = 0; i < Math.min(plies, line.moves.length); i += 2)
    for (const tactic of detect(line, i, recapture))
      if (!found.some((t) => t.kind === tactic.kind)) found.push({ ...tactic, move: moves[i] });
  return found;
}

// 둘 차례인 쪽이 포획만 이어 가서 얻는 기물(cp). 손해면 멈춘다.
const taking = (pos, m) => VALUE[isEnPassant(m) ? P : pos.board[to(m)] & 7] + (promo(m) ? VALUE[promo(m)] - VALUE[P] : 0);
function harvest(pos, depth, least = 0) {
  let most = least;
  if (!depth) return most;
  const captures = pos.moves(true).map((m) => [taking(pos, m), m]).sort((a, b) => b[0] - a[0]);
  for (const [value, m] of captures) {
    if (value <= most) break;
    if (!pos.make(m)) continue;
    most = Math.max(most, value - harvest(pos, depth - 1));
    pos.undo();
  }
  return most;
}
// 둔 수로 내주는 기물(cp). 폰은 세지 않는다. 상대의 가장 큰 포획에서 이어지는 교환으로 되찾을 몫과 이 수로 잡은 기물을 뺀다.
function offered(pos, m) {
  const taken = taking(pos, m);
  pos.make(m);
  let worst = 0;
  for (const reply of pos.legal()) {
    const lost = VALUE[pos.board[to(reply)] & 7];
    if (lost <= VALUE[P] || lost <= worst) continue;
    pos.make(reply);
    worst = Math.max(worst, lost - harvest(pos, 6));
    pos.undo();
  }
  pos.undo();
  return worst - taken;
}
// 기물을 limit보다 덜 내주고 넘어갈 수 있는 수인지. 체크는 잃을 기물을 한 수 미룰 뿐일 때가 많으므로,
// 상대가 어떻게 막아도 그다음에 덜 내주는 수가 있어야 인정한다.
function spares(pos, m, limit, deep = true) {
  if (offered(pos, m) > limit) return false;
  pos.make(m);
  let fine = true;
  if (pos.inCheck())
    for (const reply of deep ? pos.legal() : []) {
      pos.make(reply);
      fine = pos.legal().some((next) => spares(pos, next, limit, false));
      pos.undo();
      if (!fine) break;
    }
  if (!deep && pos.inCheck() && pos.legal().length) fine = false;
  pos.undo();
  return fine;
}
// 폰 하나보다 분명히 큰 기물을 스스로 내주었는지. 무엇을 두어도 잃을 기물이면 희생이 아니다.
const SACRIFICE = 150;
export function isSacrifice(fen, lan) {
  const pos = new Position(fen);
  const legal = pos.legal();
  const played = legal.find((m) => uci(m) === lan);
  const given = offered(pos, played);
  return given >= SACRIFICE && legal.some((m) => m !== played && spares(pos, m, given - SACRIFICE));
}
