// 탐색 전용 0x88 보드. 칸 번호는 랭크*16+파일, 기물은 종류(1~6)에 흑이면 8을 더한다.
export const [P, N, B, R, Q, K] = [1, 2, 3, 4, 5, 6];
export const BLACK = 8;
export const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33];
export const DIAG = [-17, -15, 15, 17];
export const LINE = [-16, -1, 1, 16];
export const ALL = [...DIAG, ...LINE];
export const STEPS = [[], [], KNIGHT, DIAG, LINE, ALL, ALL];
// 교환 계산용 기물 가치
export const VALUE = [0, 100, 320, 330, 500, 950, 20000];
const LETTERS = ".pnbrqk";
const EP = 1,
  CASTLE = 2,
  DOUBLE = 3;

// 수 = 출발(7비트) | 도착(7비트) | 승격(3비트) | 특수(2비트)
export const from = (m) => m & 127;
export const to = (m) => (m >> 7) & 127;
export const promo = (m) => (m >> 14) & 7;
export const isEnPassant = (m) => m >> 17 === EP;
const encode = (a, b, p = 0, flag = 0) => a | (b << 7) | (p << 14) | (flag << 17);

export const name = (s) => "abcdefgh"[s & 7] + ((s >> 4) + 1);
export const square = (n) => n.charCodeAt(0) - 97 + (n[1] - 1) * 16;
export const uci = (m) =>
  name(from(m)) + name(to(m)) + (promo(m) ? LETTERS[promo(m)] : "");

// 해시 난수는 고정 시드로 만들어 같은 입력이 같은 탐색 결과를 내게 한다.
let seed = 20240229;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) | 0;
}
const keys = (n) => Int32Array.from({ length: n }, random);
const Z1 = keys(2048),
  Z2 = keys(2048),
  C1 = keys(16),
  C2 = keys(16),
  E1 = keys(128),
  E2 = keys(128);
const SIDE1 = random(),
  SIDE2 = random();

// 이 칸에서 기물이 움직이거나 잡히면 사라지는 캐슬링 권리
const RIGHTS = new Uint8Array(128).fill(15);
RIGHTS[0] = 13;
RIGHTS[4] = 12;
RIGHTS[7] = 14;
RIGHTS[112] = 7;
RIGHTS[116] = 3;
RIGHTS[119] = 11;

export class Position {
  constructor(fen) {
    this.board = new Uint8Array(128);
    this.kings = [0, 0];
    this.h1 = this.h2 = 0;
    this.stack = [];
    const [rows, turn, rights, ep, half] = fen.split(" ");
    rows.split("/").forEach((row, i) => {
      let s = (7 - i) * 16;
      for (const c of row) {
        if (c > "0" && c < "9") s += +c;
        else {
          const type = LETTERS.indexOf(c.toLowerCase());
          this.put(s++, type | (c === c.toLowerCase() ? BLACK : 0));
        }
      }
    });
    this.side = turn === "b" ? BLACK : 0;
    this.castling = [..."KQkq"].reduce(
      (v, c, i) => v | (rights.includes(c) ? 1 << i : 0),
      0,
    );
    this.ep = ep && ep !== "-" ? square(ep) : -1;
    if (this.ep >= 0 && !this.epPossible(this.ep)) this.ep = -1;
    this.half = +half || 0;
    if (this.side) this.flip();
    this.hashState();
  }
  flip() {
    this.h1 ^= SIDE1;
    this.h2 ^= SIDE2;
  }
  hashState() {
    this.h1 ^= C1[this.castling];
    this.h2 ^= C2[this.castling];
    if (this.ep >= 0) {
      this.h1 ^= E1[this.ep];
      this.h2 ^= E2[this.ep];
    }
  }
  put(s, p) {
    this.board[s] = p;
    this.h1 ^= Z1[p * 128 + s];
    this.h2 ^= Z2[p * 128 + s];
    if ((p & 7) === K) this.kings[p >> 3] = s;
  }
  lift(s) {
    const p = this.board[s];
    this.h1 ^= Z1[p * 128 + s];
    this.h2 ^= Z2[p * 128 + s];
    this.board[s] = 0;
  }
  // 둘 차례인 쪽의 폰이 앙파상 칸을 공격할 때만 상태로 인정한다.
  epPossible(ep) {
    const back = this.side ? 16 : -16;
    const pawn = P | this.side;
    return [back - 1, back + 1].some(
      (d) => !((ep + d) & 0x88) && this.board[ep + d] === pawn,
    );
  }
  attacked(s, by) {
    const b = this.board;
    const down = by ? 16 : -16;
    for (let d = down - 1; d <= down + 1; d += 2)
      if (!((s + d) & 0x88) && b[s + d] === (P | by)) return true;
    for (const d of KNIGHT)
      if (!((s + d) & 0x88) && b[s + d] === (N | by)) return true;
    for (let i = 0; i < 8; i++) {
      const d = ALL[i];
      let t = s + d;
      if (!(t & 0x88) && b[t] === (K | by)) return true;
      while (!(t & 0x88) && !b[t]) t += d;
      if (t & 0x88) continue;
      const p = b[t];
      if (p === (Q | by) || p === ((i < 4 ? B : R) | by)) return true;
    }
    return false;
  }
  // 칸 s를 공격하는 by의 기물 중 가장 싼 기물의 칸. 없으면 -1.
  cheapestAttacker(s, by) {
    const b = this.board;
    const down = by ? 16 : -16;
    for (let d = down - 1; d <= down + 1; d += 2)
      if (!((s + d) & 0x88) && b[s + d] === (P | by)) return s + d;
    for (const d of KNIGHT)
      if (!((s + d) & 0x88) && b[s + d] === (N | by)) return s + d;
    let best = -1,
      type = 7;
    for (let i = 0; i < 8; i++) {
      const d = ALL[i];
      let t = s + d;
      if (!(t & 0x88) && b[t] === (K | by) && type > K) [best, type] = [t, K];
      while (!(t & 0x88) && !b[t]) t += d;
      if (t & 0x88 || (b[t] & 8) !== by) continue;
      const k = b[t] & 7;
      if (k < type && (k === Q || k === (i < 4 ? B : R))) [best, type] = [t, k];
    }
    return best;
  }
  // 정적 교환 평가(SEE): 도착 칸에서 서로 싼 기물부터 잡을 때 두는 쪽의 손익(cp).
  see(m) {
    const b = this.board;
    const a = from(m),
      t = to(m);
    const saved = [a, b[a], t, b[t]];
    const gain = [isEnPassant(m) ? VALUE[P] : VALUE[b[t] & 7]];
    let side = this.side,
      onSquare = b[a] & 7;
    if (isEnPassant(m)) {
      const s = t + (side ? 16 : -16);
      saved.push(s, b[s]);
      b[s] = 0;
    }
    if (promo(m)) {
      onSquare = promo(m);
      gain[0] += VALUE[onSquare] - VALUE[P];
    }
    b[a] = 0;
    b[t] = onSquare | side;
    for (let n = 1; ; n++) {
      side ^= BLACK;
      const s = this.cheapestAttacker(t, side);
      if (s < 0) break;
      const type = b[s] & 7;
      saved.push(s, b[s]);
      b[s] = 0;
      if (type === K && this.cheapestAttacker(t, side ^ BLACK) >= 0) break;
      gain[n] = VALUE[onSquare] - gain[n - 1];
      onSquare = type;
      b[t] = type | side;
    }
    for (let i = saved.length - 2; i >= 0; i -= 2) b[saved[i]] = saved[i + 1];
    for (let n = gain.length - 1; n > 0; n--) gain[n - 1] = -Math.max(-gain[n - 1], gain[n]);
    return gain[0];
  }
  inCheck() {
    return this.attacked(this.kings[this.side >> 3], this.side ^ BLACK);
  }
  // 의사 합법수. captures가 참이면 포획과 승격만 만든다.
  moves(captures = false) {
    const list = [];
    const { board: b, side } = this;
    const up = side ? -16 : 16;
    const last = side ? 0 : 7;
    const pawn = (a, t, flag) => {
      if (t >> 4 === last) for (const p of [Q, N, R, B]) list.push(encode(a, t, p));
      else list.push(encode(a, t, 0, flag));
    };
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) {
        s += 7;
        continue;
      }
      const p = b[s];
      if (!p || (p & 8) !== side) continue;
      const type = p & 7;
      if (type === P) {
        for (let d = up - 1; d <= up + 1; d += 2) {
          const t = s + d;
          if (t & 0x88) continue;
          if (b[t] ? (b[t] & 8) !== side : t === this.ep)
            pawn(s, t, b[t] ? 0 : EP);
        }
        const t = s + up;
        if (!b[t] && (!captures || t >> 4 === last)) {
          pawn(s, t);
          if (!captures && s >> 4 === (side ? 6 : 1) && !b[t + up])
            list.push(encode(s, t + up, 0, DOUBLE));
        }
        continue;
      }
      const slide = type >= B && type <= Q;
      for (const d of STEPS[type]) {
        for (let t = s + d; !(t & 0x88); t += d) {
          if (b[t]) {
            if ((b[t] & 8) !== side) list.push(encode(s, t));
            break;
          }
          if (!captures) list.push(encode(s, t));
          if (!slide) break;
        }
      }
      if (type === K && !captures) {
        const rights = side ? this.castling >> 2 : this.castling & 3;
        const enemy = side ^ BLACK;
        if (!rights || this.attacked(s, enemy)) continue;
        if (rights & 1 && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, enemy))
          list.push(encode(s, s + 2, 0, CASTLE));
        if (
          rights & 2 &&
          !b[s - 1] &&
          !b[s - 2] &&
          !b[s - 3] &&
          !this.attacked(s - 1, enemy)
        )
          list.push(encode(s, s - 2, 0, CASTLE));
      }
    }
    return list;
  }
  // 수를 적용한다. 자기 킹이 잡히는 수면 되돌리고 false를 반환한다.
  make(m) {
    const a = from(m),
      t = to(m),
      flag = m >> 17,
      side = this.side;
    const piece = this.board[a];
    const victim = flag === EP ? t + (side ? 16 : -16) : t;
    const taken = this.board[victim];
    this.stack.push({
      m, piece, taken, victim,
      castling: this.castling, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2,
    });
    this.hashState();
    if (taken) this.lift(victim);
    this.lift(a);
    this.put(t, promo(m) ? promo(m) | side : piece);
    if (flag === CASTLE) {
      const [r, f] = t > a ? [a + 3, a + 1] : [a - 4, a - 1];
      this.lift(r);
      this.put(f, R | side);
    }
    this.castling &= RIGHTS[a] & RIGHTS[t];
    this.half = taken || (piece & 7) === P ? 0 : this.half + 1;
    this.side ^= BLACK;
    this.flip();
    this.ep = flag === DOUBLE && this.epPossible((a + t) >> 1) ? (a + t) >> 1 : -1;
    this.hashState();
    if (this.attacked(this.kings[side >> 3], this.side)) {
      this.undo();
      return false;
    }
    return true;
  }
  undo() {
    const u = this.stack.pop();
    const a = from(u.m),
      t = to(u.m),
      b = this.board;
    this.side ^= BLACK;
    b[t] = 0;
    b[a] = u.piece;
    if (u.taken) b[u.victim] = u.taken;
    if (u.m >> 17 === CASTLE) {
      const [r, f] = t > a ? [a + 3, a + 1] : [a - 4, a - 1];
      b[f] = 0;
      b[r] = R | this.side;
    }
    if ((u.piece & 7) === K) this.kings[this.side >> 3] = a;
    this.castling = u.castling;
    this.ep = u.ep;
    this.half = u.half;
    this.h1 = u.h1;
    this.h2 = u.h2;
  }
  // 차례만 넘긴다. 널 무브 가지치기에서 쓴다.
  pass() {
    this.stack.push({ ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
    this.hashState();
    this.ep = -1;
    this.half = 0;
    this.side ^= BLACK;
    this.flip();
    this.hashState();
  }
  unpass() {
    const u = this.stack.pop();
    this.side ^= BLACK;
    this.ep = u.ep;
    this.half = u.half;
    this.h1 = u.h1;
    this.h2 = u.h2;
  }
  repeated() {
    const n = this.stack.length;
    for (let i = 4; i <= this.half && i <= n; i += 2) {
      const u = this.stack[n - i];
      if (u.h1 === this.h1 && u.h2 === this.h2) return true;
    }
    return false;
  }
  legal() {
    return this.moves().filter((m) => this.make(m) && (this.undo(), true));
  }
  play(text) {
    const m = this.legal().find((m) => uci(m) === text);
    if (m === undefined) throw Error("Illegal move: " + text);
    this.make(m);
  }
}
