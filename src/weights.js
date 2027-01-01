// [중반, 종반] 가중치(cp). 기준 엔진의 판정에 맞춰 tools/tune.js로 조정한 뒤 다듬은 값이다.
export const weights = {
  pawn: [80, 80], knight: [355, 310], bishop: [400, 320], rook: [495, 540], queen: [1050, 1080],
  // 칸별 점수표에 곱하는 배율
  pawnSquare: [0.35, 0], knightSquare: [0.6, 0.8], bishopSquare: [1, 0.9],
  rookSquare: [1.8, 0.7], queenSquare: [0.25, 1.4], kingSquare: [2, 0.75],
  centerPawn: [13, 0], centerPiece: [6, 0], centerControl: [4, 1.5],
  // 기준 칸 수보다 한 칸 많을 때마다
  knightMobility: [7, 2], bishopMobility: [9, 5], rookMobility: [6, 6], queenMobility: [4, 2],
  doubled: [-15, -3], isolated: [-14, -8], backward: [-12, -7], supported: [5, 3],
  passed2: [2, 8], passed3: [5, 10], passed4: [16, 35], passed5: [20, 60], passed6: [70, 130], passed7: [95, 200],
  passedBlocked: [-7, -22], passedKing: [0, 11],
  shield: [7, 0], kingFile: [-11, 0], kingAttack: [0.9, 0],
  bishopPair: [16, 27], rookOpen: [26, 3], rookHalfOpen: [24, 10], rookSeventh: [8, 10], outpost: [35, 9],
  pawnThreat: [68, 32], hanging: [50, 32], hangingPawn: [13, 10], minorThreat: [56, 23],
  tempo: [40, 13],
};

// 평가치를 예상 승률로 바꾸는 기울기
export const WIN_SLOPE = 0.0049;
