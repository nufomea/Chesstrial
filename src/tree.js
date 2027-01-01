// 본 수순과 거기서 갈라지는 만약의 수순을 나무로 보관한다. 본 수순의 수는 바뀌거나 지워지지 않는다.
// 마디: { move, parent, children, main, ply, key }  뿌리는 시작 국면이며 move가 없다.
export class Tree {
  // moves가 있으면 그 기록이 본 수순으로 굳는다. 없으면 끝에 이어 두는 수가 본 수순이 된다.
  constructor(start, moves = []) {
    this.start = start;
    this.root = { move: null, parent: null, children: [], main: true, ply: 0, key: start + "|" };
    let node = this.root;
    for (const move of moves) node = this.add(node, move);
    this.fixed = moves.length > 0;
  }
  // 수를 잇는다. 이미 있는 수면 그 마디를 돌려준다.
  add(parent, move) {
    const old = parent.children.find((c) => c.move.lan === move.lan);
    if (old) return old;
    const node = {
      move,
      parent,
      children: [],
      main: !this.fixed && parent.main && !parent.children.length,
      ply: parent.ply + 1,
      key: parent.key + (parent.move ? " " : "") + move.lan,
    };
    parent.children.push(node);
    return node;
  }
  // 만약의 수와 그 뒤를 지운다.
  remove(node) {
    if (node.main) return;
    node.parent.children.splice(node.parent.children.indexOf(node), 1);
  }
  // 뿌리에서 node를 지나 끝까지 이어지는 마디들. 본 수순은 본 수순으로만 이어진다.
  line(node = this.root) {
    const list = [];
    for (let n = node; n; n = n.parent) list.unshift(n);
    for (let n = node; (n = n.main ? n.children.find((c) => c.main) : n.children[0]); ) list.push(n);
    return list;
  }
  all(node = this.root) {
    return [node, ...node.children.flatMap((c) => this.all(c))];
  }
}
export const movesTo = (node) => {
  const list = [];
  for (let n = node; n.parent; n = n.parent) list.unshift(n.move);
  return list;
};
