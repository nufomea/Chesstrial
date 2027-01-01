import { evaluate, score } from "./evaluate.js";

const names = { p: "폰", n: "나이트", b: "비숍", r: "룩", q: "퀸", k: "킹" };

export function explain(game, move, previous) {
  const current = evaluate(game);
  const notes = [];
  if (move) {
    const actor = move.color === "w" ? "백" : "흑";
    notes.push(
      actor + " " + names[move.piece] + " · " + move.from + " → " + move.to,
    );
    if (move.captured)
      notes.push(
        "상대 " +
          names[move.captured] +
          " 포획" +
          (move.isEnPassant() ? " (앙파상)" : ""),
      );
    if (move.promotion) notes.push(names[move.promotion] + " 승격");
    if (move.isKingsideCastle() || move.isQueensideCastle())
      notes.push("캐슬링으로 킹과 룩을 함께 옮겼습니다.");
    for (const [i, row] of current.rows.entries()) {
      row.delta = row.cp - previous.rows[i].cp;
      if (!i) continue;
      const old = previous.rows[i].terms;
      for (const [a, b, verb] of [
        [row.terms, old, "추가"],
        [old, row.terms, "해제"],
      ]) {
        for (const term of a) {
          if (!b.some((t) => t.label === term.label && t.cp === term.cp)) {
            notes.push(
              (term.cp > 0 ? "백 " : "흑 ") +
                row.name +
                " " +
                verb +
                " · " +
                term.label +
                " (" +
                score(term.cp * (a === old ? -1 : 1)) +
                ")",
            );
          }
        }
      }
    }
    if (!current.result) {
      if (game.inCheck())
        notes.push("체크입니다. 다음 수로 체크를 풀어야 합니다.");
      const threats = game
        .board()
        .flat()
        .filter(
          (p) =>
            p &&
            p.color !== move.color &&
            p.type !== "k" &&
            game.attackers(p.square, move.color).includes(move.to),
        );
      if (threats.length)
        notes.push(
          "이동한 기물의 공격 대상 · " +
            threats.map((p) => p.square + " " + names[p.type]).join(", "),
        );
      const captures = game
        .moves({ verbose: true })
        .filter((m) => (m.to === move.to || m.isEnPassant()) && m.captured);
      if (captures.length)
        notes.push(
          "상대가 방금 움직인 기물을 잡을 수 있습니다. " +
            captures.map((m) => m.san).join(", "),
        );
    }
    current.delta = current.raw - previous.raw;
    if (!current.delta) notes.push("세 항목의 합계는 그대로입니다.");
  }
  return { ...current, notes };
}
