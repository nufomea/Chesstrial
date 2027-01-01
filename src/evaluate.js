const values = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const center = ["d4", "e4", "d5", "e5"];

export function evaluate(game) {
  const rows = [
    { name: "기물 가치", terms: [] },
    { name: "중앙 점유", terms: [] },
    { name: "중앙 통제", terms: [] },
  ];
  function add(index, color, label, value) {
    rows[index].terms.push({ label, cp: color === "w" ? value : -value });
  }
  for (const { square, color, type } of game.board().flat().filter(Boolean)) {
    if (values[type]) add(0, color, square, values[type]);
    if (center.includes(square)) add(1, color, square, 20);
  }
  for (const target of center) {
    for (const color of ["w", "b"]) {
      for (const from of game.attackers(target, color)) {
        add(2, color, from + "→" + target, 5);
      }
    }
  }
  for (const row of rows) row.cp = row.terms.reduce((sum, t) => sum + t.cp, 0);
  const raw = rows.reduce((sum, row) => sum + row.cp, 0);
  const result = game.isCheckmate()
    ? (game.turn() === "w" ? "흑 승" : "백 승") + " · 체크메이트"
    : game.isDraw()
      ? "무승부"
      : null;
  return { rows, raw, result };
}

export function score(cp) {
  return (cp > 0 ? "+" : "") + (cp / 100).toFixed(2);
}
