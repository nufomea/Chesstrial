import { score } from "./evaluate.js";

const LIMIT = 500;
const HEIGHT = 150;
const PAD = { left: 30, right: 10, top: 10, bottom: 20 };
const NS = "http://www.w3.org/2000/svg";

function make(tag, attributes, parent) {
  const node = document.createElementNS(NS, tag);
  for (const key in attributes) node.setAttribute(key, attributes[key]);
  parent.append(node);
  return node;
}

// 수순별 평가 그래프. points[i]는 i번째 반수 뒤의 { cp, text, label, mark } 또는 분석 전이면 null.
export class Graph {
  constructor(svg, tip, onSelect) {
    Object.assign(this, { svg, tip, points: [null], base: [], index: 0 });
    svg.onpointermove = (e) => this.hover(this.nearest(e));
    svg.onpointerleave = () => this.hover(-1);
    svg.onclick = (e) => onSelect(this.nearest(e));
    new ResizeObserver(() => this.draw()).observe(svg.parentElement);
  }
  // base는 만약의 수순을 볼 때 견줄 본 수순의 점이다.
  update(points, index, base = []) {
    this.points = points;
    this.base = base;
    this.index = index;
    this.draw();
  }
  nearest(e) {
    const ratio =
      (e.clientX - this.svg.getBoundingClientRect().left - PAD.left) /
      (this.width - PAD.left - PAD.right);
    const last = this.points.length - 1;
    return Math.max(0, Math.min(last, Math.round(ratio * this.span)));
  }
  get span() {
    return Math.max(1, this.points.length - 1, this.base.length - 1);
  }
  x(i) {
    const span = this.width - PAD.left - PAD.right;
    return PAD.left + (span * i) / this.span;
  }
  y(cp) {
    const v = Math.max(-LIMIT, Math.min(LIMIT, cp));
    return PAD.top + ((LIMIT - v) / (2 * LIMIT)) * (HEIGHT - PAD.top - PAD.bottom);
  }
  hover(i) {
    const p = this.points[i];
    this.cross?.setAttribute("visibility", i < 0 ? "hidden" : "visible");
    this.tip.hidden = !p;
    if (i < 0) return;
    this.cross?.setAttribute("x1", this.x(i));
    this.cross?.setAttribute("x2", this.x(i));
    if (!p) return;
    const value = document.createElement("b");
    value.textContent = p.text;
    this.tip.replaceChildren(value, " " + p.label);
    const half = this.tip.offsetWidth / 2;
    this.tip.style.left =
      Math.max(half, Math.min(this.width - half, this.x(i))) + "px";
  }
  draw() {
    const { svg, points } = this;
    this.width = svg.parentElement.clientWidth;
    if (!this.width) return;
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${this.width} ${HEIGHT}`);
    for (const cp of [LIMIT, 0, -LIMIT]) {
      const y = this.y(cp);
      make("line", { x1: PAD.left, x2: this.width - PAD.right, y1: y, y2: y, class: cp ? "grid" : "axis" }, svg);
      make("text", { x: PAD.left - 6, y: y + 4, "text-anchor": "end" }, svg).textContent =
        cp ? score(cp).slice(0, 2) : "0";
    }
    // 분석이 끝난 연속 구간마다 선과 면을 그린다.
    const runs = [];
    points.forEach((p, i) => {
      if (!p) return;
      if (i && points[i - 1]) runs.at(-1).push(i);
      else runs.push([i]);
    });
    const zero = this.y(0);
    const base = this.base.flatMap((p, i) => (p ? [[this.x(i), this.y(p.cp)].join(" ")] : []));
    if (base.length > 1) make("path", { d: "M" + base.join("L"), class: "base" }, svg);
    for (const run of runs) {
      const at = run.map((i) => [this.x(i), this.y(points[i].cp)]);
      for (const [side, name] of [[-1, "white"], [1, "black"]]) {
        let d = `M${at[0][0]} ${zero}`;
        at.forEach(([x, y], k) => {
          if (k) {
            const [px, py] = at[k - 1];
            if ((py - zero) * (y - zero) < 0)
              d += `L${px + ((x - px) * (zero - py)) / (y - py)} ${zero}`;
          }
          d += `L${x} ${(y - zero) * side > 0 ? y : zero}`;
        });
        make("path", { d: d + `L${at.at(-1)[0]} ${zero}Z`, class: "area " + name }, svg);
      }
      make("path", { d: "M" + at.map((p) => p.join(" ")).join("L"), class: "curve" }, svg);
    }
    this.cross = make("line", { y1: PAD.top, y2: HEIGHT - PAD.bottom, class: "cross", visibility: "hidden" }, svg);
    points.forEach((p, i) => {
      if (!p?.mark) return;
      const [x, y] = [this.x(i), this.y(p.cp)];
      // 잘 둔 수는 마름모, 실수는 동그라미로 찍어 색을 구별하지 못해도 알 수 있다.
      const good = p.mark === "brilliant" || p.mark === "only";
      const r = { brilliant: 8, only: 6.5, blunder: 6, mistake: 4.5 }[p.mark];
      if (good) make("path", { d: `M${x} ${y - r}l${r} ${r}l${-r} ${r}l${-r} ${-r}Z`, class: "mark " + p.mark }, svg);
      else make("circle", { cx: x, cy: y, r, class: p.mark }, svg);
    });
    const now = points[this.index];
    if (now) make("circle", { cx: this.x(this.index), cy: this.y(now.cp), r: 9, class: "now" }, svg);
    for (const [i, anchor] of [[0, "start"], [points.length - 1, "end"]])
      if (i || !anchor.startsWith("e"))
        make("text", { x: this.x(i), y: HEIGHT - 4, "text-anchor": anchor }, svg).textContent =
          i ? Math.ceil(i / 2) + "수" : "시작";
  }
}
