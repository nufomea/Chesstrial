import { Chess } from "chess.js";
import { Board } from "./board.js";

// 모피의 오페라 대국(1858). 포획이 많고 메이트로 끝나 효과를 보여 주기 좋다.
const OPERA =
  "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#".split(" ");

// 구경용 보드. 첫 화면에서는 대국을 되풀이하고, 설정 창에서는 고른 효과를 한 번 보여 준다.
export class Demo {
  constructor(root) {
    this.board = new Board(root, { mute: true });
    this.run = 0;
    this.show(OPERA.length);
  }
  show(n) {
    this.chess = new Chess();
    let last;
    for (const san of OPERA.slice(0, n)) last = this.chess.move(san);
    this.board.set(this.chess, last);
  }
  stop() {
    this.run++;
  }
  // n번째 수부터 count수를 둔다. 도중에 멈췄으면 false
  async play(n, count, pause) {
    const run = ++this.run;
    this.show(n);
    for (const san of OPERA.slice(n, n + count)) {
      await new Promise((resolve) => setTimeout(resolve, pause));
      if (this.run !== run) return false;
      const move = this.chess.move(san);
      if (!(await this.board.play(this.chess, move))) return false;
      if (this.chess.isCheckmate()) await this.board.defeat("b", move);
    }
    return this.run === run;
  }
  async loop() {
    while (await this.play(0, OPERA.length, 900)) {
      const run = this.run;
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (this.run !== run) return;
    }
  }
  // 나이트가 뛰고, 백이 캐슬링하고, 룩이 움직인다.
  move = () => this.play(21, 3, 350);
  // 24번째 수까지 둔 국면에서 룩이 나이트를 잡는다.
  capture = () => this.play(24, 1, 350);
  mate = () => this.play(OPERA.length - 1, 1, 350);
}
