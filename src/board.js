import { pieceSrc } from "./pieces.js";
import { style, onStyle } from "./settings.js";
import { Effects, EFFECTS, MASS, spotlight, ripple } from "./effects.js";
import { SCENES, FINALES, STAGE, ALONG, PRESS, press } from "./scenes.js";
import { route, around, leave, pace, schedule, wheels, footprints } from "./travel.js";
import { sound } from "./sound.js";

const STRIKES = { ...EFFECTS, ...SCENES };
const ENDINGS = { ...MASS, ...FINALES };
const SLIDE = 190; // 기물이 미끄러지는 시간(ms)
const GLIDE = 500; // 효과와 함께 움직일 때 미끄러지는 시간
const LEAP = 1000; // 뛰어올라 찍어 누르고 내려설 때까지의 시간(ms)
const SLAM = 0.34; // 그 가운데 부딪히는 순간
// 체크메이트에서 기물 하나의 연출이 끝나기를 기다리는 시간(ms)
const LASTING = { sand: 1500, ice: 1650, cards: 1600, kraken: 1700, stomp: 1000, auto: 600 };
// 잡을 때와 짝이 같은 체크메이트 효과는 킹부터 하나씩 사라진다. i번째 기물의 차례(ms)
// 남은 기물이 많으면 간격을 좁혀, 마지막 기물의 연출(lasting)까지 ALL 안에 끝낸다.
const ALL = 3600;
const turns = (count, lasting) => {
  const gap = Math.min(240, (ALL - lasting - 300) / count);
  return (i) => (i ? 300 + i * gap : 0);
};
const WORTH = { p: 0.5, n: 0.8, b: 0.8, r: 1, q: 1.3 }; // 잡은 기물에 따른 보드 흔들림
const PIECE = { p: "폰", n: "나이트", b: "비숍", r: "룩", q: "퀸", k: "킹" };
const at = (square) => [square.charCodeAt(0) - 97, 8 - square[1]];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function askPromotion(color) {
  const dialog = document.querySelector("#promotion");
  for (const button of dialog.querySelectorAll("button"))
    button.querySelector("img").src = pieceSrc(style.shape, style.material, color, button.value);
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true }),
  );
}

// 보드 하나. 규칙은 모르고, 둘 수 있는 수는 movesFrom(칸)으로 물어 onMove(수)로 알린다.
// 수는 chess.js의 자세한(verbose) 형식이다.
export class Board {
  constructor(root, { movesFrom, onMove, drag, mute } = {}) {
    Object.assign(this, { root, movesFrom, onMove, mute });
    root.classList.add("board");
    root.innerHTML =
      '<div class="squares"></div><div class="ground"></div><canvas class="effects floor" aria-hidden="true"></canvas><div class="pieces"></div><canvas class="effects" aria-hidden="true"></canvas>';
    const [, ground, floor, layer, effects] = root.children;
    this.ground = ground; // 떠난 자리의 파인 자국. 눈 보드에서만 보인다.
    this.floor = new Effects(floor); // 기물 아래 바닥에 남는 자국
    this.layer = layer;
    this.effects = new Effects(effects);
    this.men = new Map(); // 칸 → { node, color, type }
    this.pending = []; // 아직 실행하지 않은 충돌 순간
    this.round = 0; // 새로 그릴 때마다 늘어나 지난 연출을 무효로 만든다.
    this.squares = new Map();
    for (let i = 0; i < 64; i++) {
      const name = "abcdefgh"[i % 8] + (8 - (i >> 3));
      const square = document.createElement(movesFrom ? "button" : "div");
      square.className = (i + (i >> 3)) % 2 ? "dark" : "light";
      square.dataset.square = name;
      this.squares.set(name, square);
    }
    this.flip(false);
    if (movesFrom) this.listen(drag);
    onStyle(() => {
      for (const man of this.men.values()) man.node.src = this.source(man);
    });
  }
  source = ({ color, type }) => pieceSrc(style.shape, style.material, color, type);

  flip(flipped = !this.flipped) {
    this.flipped = flipped;
    const order = [...this.squares.values()];
    const names = [...this.squares.keys()];
    if (flipped) order.reverse(), names.reverse();
    order.forEach((node, i) => {
      node.dataset.rank = i % 8 ? "" : names[i][1];
      node.dataset.file = i < 56 ? "" : names[i][0];
    });
    this.root.children[0].replaceChildren(...order);
    for (const [square, man] of this.men) this.put(man.node, square);
    for (const node of [this.note, ...this.ground.children]) if (node) this.put(node, node.dataset.at);
    this.select(null);
  }
  // 화면에서의 [열, 행]
  spot(square) {
    const [x, y] = at(square);
    return this.flipped ? [7 - x, 7 - y] : [x, y];
  }
  put(node, square) {
    const [x, y] = this.spot(square);
    node.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  // 연출 없이 국면을 그린다. last는 마지막 수, check는 체크당한 킹의 칸이다.
  set(chess, last) {
    this.round++;
    this.pending = [];
    this.driving = null;
    this.effects.clear();
    this.floor.clear();
    this.layer.replaceChildren();
    this.men.clear();
    this.note = null;
    this.root.classList.remove("over", "lights");
    for (const square of this.squares.values()) square.classList.remove("lit");
    for (const piece of chess.board().flat()) if (piece) this.add(piece.square, piece);
    this.select(null);
    this.highlight(chess, last);
  }
  add(square, { color, type }) {
    const man = { color, type, node: new Image() };
    man.node.alt = "";
    man.node.draggable = false;
    man.node.src = this.source(man);
    this.put(man.node, square);
    this.men.set(square, man);
    this.layer.append(man.node);
  }
  highlight(chess, last) {
    this.press(last);
    const king = chess.isCheck() && [...this.men].find(([, m]) => m.type === "k" && m.color === chess.turn())?.[0];
    for (const [name, node] of this.squares) {
      const man = this.men.get(name);
      node.classList.toggle("recent", !!last && (name === last.from || name === last.to));
      node.classList.toggle("check", name === king);
      node.ariaLabel = name + (man ? ` ${man.color === "w" ? "백" : "흑"} ${PIECE[man.type]}` : "");
    }
  }
  // 기물이 떠난 자리를 파고, 앞선 수의 자국은 메운다.
  press(last) {
    for (const old of this.ground.children) {
      if (old.classList.contains("filling")) continue;
      old.classList.add("filling");
      old.animate([{ opacity: 1, transform: old.style.transform }, { opacity: 0, transform: old.style.transform + " scale(.55)" }], 700)
        .finished.then(() => old.remove(), () => {});
    }
    if (!last) return;
    const left = [last.from];
    if (last.isKingsideCastle()) left.push("h" + last.from[1]);
    if (last.isQueensideCastle()) left.push("a" + last.from[1]);
    for (const square of left) {
      const node = document.createElement("i");
      node.dataset.at = square;
      this.put(node, square);
      this.ground.append(node);
    }
  }
  // 칸에서 파동을 일으켜 좋은 수를 강조한다. 기물을 가리지 않게 바닥에 그린다.
  pulse(square, color) {
    const [x, y] = this.spot(square);
    this.floor.add(ripple(x + 0.5, y + 0.5, color));
  }
  // 칸의 오른쪽 위에 표시를 붙인다.
  mark(square, node) {
    this.note?.remove();
    this.note = null;
    if (!node) return;
    this.note = document.createElement("div");
    this.note.className = "note";
    this.note.dataset.at = square;
    this.note.append(node);
    this.put(this.note, square);
    this.layer.append(this.note);
  }

  // 수를 연출과 함께 둔다. chess는 이미 수를 둔 뒤의 상태다. 충돌이 끝나면 이행된다.
  async play(chess, move, { effect = style.capture, walk = style.move, from } = {}) {
    for (const finish of this.pending.splice(0)) finish();
    this.select(null);
    this.mark();
    const { men } = this;
    const mover = men.get(move.from);
    const victimAt = move.isEnPassant() ? move.to[0] + move.from[1] : move.to;
    const victim = move.captured && men.get(victimAt);
    men.delete(move.from);
    if (victim) men.delete(victimAt);
    men.set(move.to, mover);
    let rook, end;
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const [a, b] = move.isKingsideCastle() ? "hf" : "ad";
      const start = a + move.from[1];
      end = b + move.from[1];
      rook = { ...men.get(start), start };
      men.set(end, men.get(start));
      men.delete(start);
    }
    if (move.promotion) mover.type = move.promotion; // 그림은 도착할 때 바꾼다.
    const stomp = victim && effect === "stomp";
    // 연출이 먼저 나오고 잡는 기물은 그 뒤에 들어가는 효과
    const stage = victim && STAGE[effect] * 1000;
    const early = stage || (victim && ALONG.includes(effect)); // 도착하기 전에 연출을 시작한다.
    const driven = victim && effect === "auto"; // 잡힌 기물이 비켜 나가는 동안 잡는 기물이 들어온다.
    if (driven) walk = "auto";
    else if (from) walk = "none"; // 끌어다 놓은 수에는 이동 효과를 쓰지 않는다.
    // 바퀴로 가는 기물이 있으면 도착할 때까지 기다린다.
    const round = this.round;
    if (this.driving && from) mover.node.style.transform = from;
    while (this.driving) await this.driving;
    if (this.round !== round) return false;
    const path = walk === "none" ? [this.spot(move.from), this.spot(move.to)] : route(this.spot(move.from), this.spot(move.to));
    const way = rook && (walk === "none" ? [this.spot(rook.start), this.spot(end)] : around(this.spot(rook.start), this.spot(end)));
    const pair = way ? Math.max(pace[walk](path), pace[walk](way)) : 0; // 캐슬링하는 두 기물은 함께 도착한다.
    let entry,
      arrival = LEAP * SLAM;
    if (driven) this.depart(victim.node, this.spot(victimAt), this.toward(move));
    else if (early) {
      victim.node.remove();
      this.strike(victim, victimAt, move, effect);
      if (!this.mute) sound(effect);
    }
    if (stomp) this.leap(mover.node, victimAt, move.to, from);
    else if (from && !stage && !driven) {
      // 끌어다 놓은 기물은 이미 그 칸에 있으므로 바로 부딪힌다.
      this.slide(mover.node, move.to, from);
      arrival = 40;
    } else {
      const time = Math.max(pace[walk](path), pair, early && !stage ? GLIDE : 0);
      const wait = stage || (from ? 170 : 0);
      entry = this.travel(mover.node, move.to, path, { walk, wait, time, from });
      arrival = wait + time - 30;
      if (!this.mute && walk !== "none") sound(walk, time / 1000, wait / 1000);
    }
    if (rook) {
      this.travel(rook.node, end, way, { walk, time: pair });
    }
    this.highlight(chess, move);
    const arrived = new Promise((resolve) => {
      const hit = () => {
        if (this.round !== round) return resolve();
        if (move.promotion) mover.node.src = this.source(mover);
        // 연출 도중에 다음 수를 두면 바로 들어간다.
        entry?.finish();
        if (victim && !early && !driven) {
          if (stomp) this.flatten(victim.node);
          else victim.node.remove();
          this.strike(victim, victimAt, move, effect);
          if (effect !== "none") this.shake(WORTH[victim.type] * (stomp ? 1.5 : 1));
        }
        if (!this.mute) sound(victim && !early && !driven ? effect : "move");
        resolve();
      };
      if (entry && walk === "auto") return setTimeout(hit, arrival);
      this.pending.push(hit);
      setTimeout(() => {
        const i = this.pending.indexOf(hit);
        if (i >= 0) this.pending.splice(i, 1)[0]();
      }, arrival);
    });
    if (entry && walk === "auto") {
      this.driving = arrived;
      arrived.then(() => this.driving === arrived && (this.driving = null));
    }
    await arrived;
    return this.round === round;
  }
  // from은 끌어다 놓은 자리의 변환값이다.
  slide(node, square, from = node.style.transform) {
    this.put(node, square);
    this.layer.append(node);
    node.animate([{ transform: from }, { transform: node.style.transform }], {
      duration: SLIDE,
      easing: "cubic-bezier(.5,0,.3,1)",
    });
  }
  // path를 따라 square로 간다. wait(ms) 동안 기다리며, 끌어다 놓았으면(from) 그 사이 제자리로 돌아온다.
  travel(node, square, path, { walk, wait = 0, time, from }) {
    this.put(node, square);
    this.layer.append(node);
    return this.follow(node, schedule(path, wait, time, walk === "auto"), wait + time, walk, from);
  }
  follow(node, frames, duration, walk, from, fading = false) {
    const keys = frames.map(({ x, y, offset, lean = 0, shake = 0 }) => ({
      transform: `translate(${x * 100 + shake}%, ${y * 100}%) rotate(${lean}deg)`, offset, opacity: fading ? Math.min(1, (1 - offset) * 6) : 1,
    }));
    if (from) keys.splice(0, 1, { transform: from, offset: 0 }, { ...keys[0], offset: 150 / duration });
    const animation = node.animate(keys, { duration });
    if (walk === "auto") this.effects.add([wheels(animation, frames)]);
    if (walk === "rainbow") this.floor.add(footprints(frames, duration));
    return animation;
  }
  // 바퀴로 굴러 보드를 떠난다.
  depart(node, spot, toward) {
    const path = leave(spot, toward);
    const time = pace.auto(path);
    return this.follow(node, schedule(path, 0, time, true), time, "auto", undefined, true).finished.then(() => node.remove(), () => {});
  }
  // 수가 움직이는 방향의 단위 벡터
  toward(move) {
    const [x1, y1] = this.spot(move.from),
      [x2, y2] = this.spot(move.to);
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    return [(x2 - x1) / length, (y2 - y1) / length];
  }
  // victim의 칸 위로 뛰어올라 내리찍고 square에 선다. 둘이 다른 것은 앙파상뿐이다.
  leap(node, victimAt, square, from = node.style.transform) {
    this.put(node, victimAt);
    const at = node.style.transform;
    this.put(node, square);
    this.layer.append(node);
    node.animate(
      [
        { transform: from, easing: "cubic-bezier(.2,.7,.4,1)" },
        { transform: `${at} translateY(-130%) scale(1.3)`, offset: 0.2, easing: "cubic-bezier(.7,0,1,.6)" },
        { transform: `${at} scale(1.18, .8)`, offset: SLAM },
        { transform: `${at} translateY(-13%) scale(.96, 1.06)`, offset: 0.42 },
        { transform: `${at} translateY(-13%)`, offset: 0.8 },
        { transform: node.style.transform },
      ],
      { duration: LEAP },
    );
  }
  flatten(node) {
    this.layer.append(node); // 찍은 기물의 앞에 보이게 한다.
    const base = node.style.transform;
    node.animate(
      [
        { transform: base },
        { transform: `${base} scale(1.55, .22)`, offset: 0.1 },
        { transform: `${base} scale(1.6, .2)`, offset: 0.65, opacity: 1 },
        { transform: `${base} scale(1.75, .06)`, opacity: 0 },
      ],
      { duration: LEAP * (1 - SLAM) },
    ).finished.then(() => node.remove(), () => {});
  }
  // move를 무른다. chess는 무른 뒤의 상태, last는 그 앞의 수다.
  back(chess, move, last) {
    this.set(chess, last);
    const pairs = [[move.to, move.from]];
    const rank = move.from[1];
    if (move.isKingsideCastle()) pairs.push(["f" + rank, "h" + rank]);
    if (move.isQueensideCastle()) pairs.push(["d" + rank, "a" + rank]);
    for (const [from, to] of pairs) {
      const { node } = this.men.get(to);
      this.put(node, from);
      this.slide(node, to);
    }
  }
  strike(man, square, move, effect) {
    const [x, y] = this.spot(square);
    this.effects.add(STRIKES[effect](man.node, x + 0.5, y + 0.5, ...this.toward(move)));
  }
  shake(power) {
    const step = (x, y) => ({ transform: `translate(${x * power}px, ${y * power}px)` });
    this.root.animate([step(0, 0), step(-5, 3), step(4, -4), step(-3, -2), step(2, 2), step(0, 0)], 260);
  }

  // 진 쪽의 기물을 무너뜨린다. 킹부터 시작해 가까운 기물로 번진다.
  // last는 마지막 수이며, 메이트가 아니면(기권 등) 킹만 쓰러진다.
  async defeat(color, last, mate = true) {
    const round = this.round;
    const effect = !mate && style.mate !== "none" ? "topple" : style.mate;
    if (effect === "none") return true;
    await wait(mate ? 420 : 150);
    if (this.round !== round) return false;
    const losers = [...this.men].filter(([, m]) => m.color === color && (mate || m.type === "k"));
    const king = this.spot(losers.find(([, m]) => m.type === "k")[0]);
    const source = last ? this.spot(last.to) : king;
    const order = losers
      .map(([square, man]) => {
        const [x, y] = this.spot(square);
        return { square, man, x, y, distance: Math.hypot(x - king[0], y - king[1]) };
      })
      .sort((a, b) => a.distance - b.distance);
    if (!this.mute) sound(mate ? "mate" : "topple");
    if (effect === "spotlight") {
      this.shake(1.6);
      return this.lightUp(color, king, round);
    }
    if (mate) this.root.classList.add("over"), this.shake(1.6);
    const turn = turns(order.length, effect === "ufo" ? 2050 : effect === "stomp" ? LASTING.stomp + PRESS * 1000 : LASTING[effect] ?? 900);
    if (ENDINGS[effect]) {
      const { list, time, alone, cues = [] } = ENDINGS[effect](
        order.map(({ man, x, y, distance }, i) => ({ image: man.node, x: x + 0.5, y: y + 0.5, distance, at: turn(i) / 1000 })),
      );
      for (const { man, square } of alone ? order.slice(0, 1) : order) man.node.remove(), this.men.delete(square);
      this.effects.add(list);
      if (!this.mute) sound(effect);
      for (const [at, name, power] of cues)
        wait(at * 1000).then(() => {
          if (this.round !== round) return;
          if (!this.mute) sound(name);
          if (power) this.shake(power);
        });
      await wait(time * 1000);
      return this.round === round;
    }
    // 긴 소리가 겹쳐 커지지 않도록 비슷한 때에 시작하는 것은 한 번만 낸다.
    let heard = 0;
    const play = (name) => {
      if (this.mute || ((STAGE[name] || name === "auto") && performance.now() - heard < 300)) return;
      heard = performance.now();
      sound(name);
    };
    const stamp = last && this.men.get(last.to)?.node;
    const run = order.map(async ({ square, man, x, y, distance }, i) => {
      await wait(effect !== "topple" ? turn(i) : distance ? 260 + distance * 130 : 0);
      if (this.round !== round) return;
      // 메이트한 기물에서 멀어지는 방향으로 무너진다.
      let dx = x - source[0],
        dy = y - source[1];
      const length = Math.hypot(dx, dy) || 1;
      dx /= length;
      dy /= length;
      if (effect === "topple") {
        const angle = (dx < 0 ? -1 : 1) * (84 + Math.random() * 10);
        // 쓰러진 기물이 옆 칸을 너무 덮지 않도록 밑동을 축으로 돌리며 조금 당긴다.
        const base = man.node.style.transform;
        const pose = (a) => `${base} translate(${(-a / 90) * 22}%, 0) rotate(${a}deg)`;
        if (!this.mute && distance) sound("topple");
        await man.node.animate(
          [
            { transform: pose(0), easing: "ease-in" },
            { transform: pose(-angle * 0.07), offset: 0.2, easing: "cubic-bezier(.5,0,.9,.5)" },
            { transform: pose(angle), offset: 0.65, easing: "ease-out" },
            { transform: pose(angle * 0.9), offset: 0.8, easing: "ease-in" },
            { transform: pose(angle) },
          ],
          { duration: man.type === "k" ? 900 : 620, fill: "forwards" },
        ).finished.catch(() => {});
        return;
      }
      this.men.delete(square);
      if (effect === "auto") {
        play("auto");
        return this.depart(man.node, [x, y]);
      }
      if (effect === "stomp") {
        // 메이트한 기물의 분신이 떨어져 찍는다.
        this.effects.add(press(stamp ?? man.node, x + 0.5, y + 0.5));
        await wait(PRESS * 1000);
        if (this.round !== round) return;
        this.flatten(man.node);
      } else man.node.remove();
      play(effect);
      this.effects.add(STRIKES[effect](man.node, x + 0.5, y + 0.5, dx, dy));
      await wait(LASTING[effect] ?? 900);
    });
    await Promise.all(run);
    return this.round === round;
  }

  // 보드의 불을 끄고 이긴 쪽 기물만 하나씩 비춘다.
  async lightUp(loser, king, round) {
    this.root.classList.add("lights");
    await wait(450);
    const winners = [...this.men]
      .filter(([, m]) => m.color !== loser)
      .map(([square, man]) => ({ square, man, spot: this.spot(square) }))
      .sort((a, b) => (b.man.type === "k") - (a.man.type === "k") ||
        Math.hypot(a.spot[0] - king[0], a.spot[1] - king[1]) - Math.hypot(b.spot[0] - king[0], b.spot[1] - king[1]));
    for (const { square, man, spot: [x, y] } of winners) {
      if (this.round !== round) return false;
      man.node.classList.add("lit");
      this.squares.get(square).classList.add("lit");
      this.effects.add(spotlight(x + 0.5, y + 0.5));
      if (!this.mute) sound("light");
      await wait(man.type === "k" ? 400 : 95);
    }
    await wait(750);
    return this.round === round;
  }

  /* ---- 입력 ---- */

  select(square) {
    this.selected = square;
    this.targets = square ? this.movesFrom(square) : [];
    for (const [name, node] of this.squares) {
      node.classList.toggle("selected", name === square);
      node.classList.toggle("target", this.targets.some((m) => m.to === name));
      node.classList.toggle("taking", this.targets.some((m) => m.to === name && m.captured));
    }
  }
  async choose(square, from) {
    const options = this.targets.filter((m) => m.to === square);
    if (!options.length) return false;
    let move = options[0];
    if (move.promotion) {
      const type = await askPromotion(move.color);
      // 승격을 고르는 사이 대국이 끝났을 수 있으므로 다시 확인한다.
      move = this.movesFrom(move.from).find((m) => m.to === square && m.promotion === type);
      if (!move) {
        this.select(null);
        return true;
      }
    }
    this.onMove(move, from);
    return true;
  }
  listen(drag) {
    const squareOf = (e) => document.elementsFromPoint(e.clientX, e.clientY)
      .find((n) => n.dataset?.square && this.root.contains(n))?.dataset.square;
    const press = async (square) => {
      if (await this.choose(square)) return;
      this.select(this.selected !== square && this.movesFrom(square).length ? square : null);
    };
    if (!drag) {
      this.root.addEventListener("click", (e) => e.target.dataset.square && press(e.target.dataset.square));
      return;
    }
    this.root.classList.add("draggable");
    let held = null;
    const drop = () => {
      if (!held) return;
      const { node, square, moved } = held;
      node.classList.remove("held");
      // 누르기만 했으면 그대로 둔다. 움직일 차례를 기다리는 기물일 수 있다.
      if (moved && this.men.get(square)?.node === node) this.put(node, square);
      held = null;
    };
    this.root.addEventListener("pointerdown", (e) => {
      if (e.button || held) return;
      const square = e.target.dataset.square;
      if (!square) return;
      const again = this.selected === square;
      if (!this.targets.some((m) => m.to === square) && this.movesFrom(square).length) {
        this.select(square);
        held = { square, node: this.men.get(square).node, again, id: e.pointerId, x: e.clientX, y: e.clientY };
        this.root.setPointerCapture(e.pointerId);
      } else press(square);
    });
    this.root.addEventListener("pointermove", (e) => {
      if (held?.id !== e.pointerId) return;
      if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6) return;
      held.moved = true;
      held.node.classList.add("held");
      const box = this.root.getBoundingClientRect();
      const size = box.width / 8;
      const x = (e.clientX - box.left) / size - 0.5,
        // 손가락에 가리지 않도록 터치에서는 조금 위에 띄운다.
        y = (e.clientY - box.top) / size - (e.pointerType === "touch" ? 1 : 0.5);
      held.node.style.transform = `translate(${x * 100}%, ${y * 100}%) scale(1.15)`;
    });
    this.root.addEventListener("pointerup", async (e) => {
      if (held?.id !== e.pointerId) return;
      const { moved, again, square, node } = held;
      const from = node.style.transform;
      const target = squareOf(e);
      drop();
      if (!moved) return again && this.select(null);
      if (target && target !== square && (await this.choose(target, from))) return;
      this.select(null);
    });
    this.root.addEventListener("pointercancel", drop);
    // 키보드로 누른 칸
    this.root.addEventListener("click", (e) => !e.detail && e.target.dataset.square && press(e.target.dataset.square));
  }
}
