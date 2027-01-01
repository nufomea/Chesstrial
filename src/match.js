import { Chess } from "chess.js";

const REASONS = ["checkmate", "resign", "time", "agreement", "draw"];
const other = (color) => (color === "w" ? "b" : "w");

// 한 판의 수순, 시계, 결과. 화면과 통신은 모르며 시각은 모두 밀리초다.
// control: { time, increment } 또는 시간 제한이 없으면 null
export class Match {
  constructor({ number = 1, control = null, white = "host", now = Date.now() } = {}) {
    Object.assign(this, { number, control, white, since: now, result: null });
    this.chess = new Chess();
    this.moves = [];
    this.clock = control ? { w: control.time, b: control.time } : null;
  }
  get turn() {
    return this.chess.turn();
  }
  // 시계는 양쪽이 한 수씩 둔 뒤부터 흐른다.
  get running() {
    return !!this.clock && !this.result && this.moves.length >= 2;
  }
  left(color, now = Date.now()) {
    const spent = this.running && color === this.turn ? now - this.since : 0;
    return Math.max(0, this.clock[color] - spent);
  }
  play(lan, now = Date.now()) {
    const color = this.turn;
    if (this.running) this.clock[color] = this.left(color, now) + this.control.increment;
    const move = this.chess.move(lan);
    this.moves.push(move);
    this.since = now;
    if (this.chess.isGameOver()) {
      const mate = this.chess.isCheckmate();
      this.finish(mate ? color : null, mate ? "checkmate" : "draw", now);
    }
    return move;
  }
  finish(winner, reason, now = Date.now()) {
    if (this.result) return;
    if (this.clock) this.clock = { w: this.left("w", now), b: this.left("b", now) };
    this.result = { winner, reason };
  }
  // color의 시간이 다 됐을 때. 상대에게 킹만 남았으면 이길 수 없으므로 무승부다.
  timeout(color, now = Date.now()) {
    const rival = other(color);
    const men = this.chess.board().flat().filter((p) => p?.color === rival);
    if (men.length === 1) this.finish(null, "time", now);
    else this.finish(rival, "time", now);
  }

  // 통신과 저장에 쓰는 전체 상태. 늘 전체를 보내므로 메시지가 빠져도 다음 것으로 따라잡는다.
  pack(now = Date.now()) {
    const { number, control, white, clock, result } = this;
    return { number, control, white, clock, result, spent: now - this.since, moves: this.moves.map((m) => m.lan) };
  }
  // 상대가 보낸 상태이므로 모든 값을 확인한다. 잘못된 값이면 예외를 던진다.
  static unpack(data, now = Date.now()) {
    const { number, white } = data;
    if (!Number.isInteger(number) || !["host", "guest"].includes(white)) throw new Error("잘못된 대국");
    const control = data.control && { time: amount(data.control.time), increment: amount(data.control.increment) };
    const match = new Match({ number, control, white, now });
    for (const lan of movesOf(data)) match.play(lan, now);
    if (control) match.clock = clockOf(data);
    match.since = now - Math.min(amount(data.spent), 864e5);
    match.adopt(data, now);
    return match;
  }
  adopt({ result }, now) {
    if (!result || this.result) return;
    const { winner, reason } = result;
    if (!REASONS.includes(reason) || !["w", "b", null].includes(winner)) throw new Error("잘못된 결과");
    if (reason === "checkmate" || reason === "draw") throw new Error("수순과 다른 결과");
    this.finish(winner, reason, now);
  }
  // 같은 판의 상대 상태를 합친다. 새로 둔 수들을 돌려주며, behind는 상대가 뒤처졌다는 뜻이다.
  merge(data, now = Date.now()) {
    const theirs = movesOf(data),
      mine = this.moves.map((m) => m.lan);
    const shared = Math.min(theirs.length, mine.length);
    if (theirs.slice(0, shared).join() !== mine.slice(0, shared).join()) throw new Error("수순이 다름");
    const played = [];
    if (!this.result)
      for (const lan of theirs.slice(shared)) played.push(this.play(lan, now));
    if (played.length && this.clock) this.clock = clockOf(data);
    this.adopt(data, now);
    return { played, behind: theirs.length < mine.length || (!!this.result && !data.result) };
  }
}

function amount(value) {
  if (!Number.isFinite(value) || value < 0) throw new Error("잘못된 숫자");
  return value;
}
const clockOf = ({ clock }) => ({ w: amount(clock?.w), b: amount(clock?.b) });
function movesOf({ moves }) {
  if (!Array.isArray(moves) || moves.length > 2000 || moves.some((m) => typeof m !== "string")) throw new Error("잘못된 수순");
  return moves;
}
