# 소스 구조

app.js가 입력을 받고 record.js로 위치를 복원합니다. 엔진은 Worker에서 position.js와 evaluate.js로 수를 읽고, explain.js가 결과를 짧은 설명으로 바꿉니다.

### src/app.js

record와 index가 진행의 기준이다. go가 위치를 복원하고 화면을 갱신하며, showEngine은 분석 결과가 올 때마다 다시 그린다. 분석은 시작 FEN과 수순을 키로 cache에 남는다. 입력 방식을 바꿀 때 합법수는 game.moves에서만 가져온다.

### src/position.js

탐색 전용 0x88 보드다. chess.js보다 빠르며 make와 undo로 수를 적용하고 되돌린다. 규칙을 고치면 perft 테스트로 확인한다.

### src/evaluate.js

evaluatePosition은 탐색과 화면이 함께 쓰는 유일한 계산이며 둘 차례인 쪽 기준이다. trace를 주면 모든 가감을 알려 준다. evaluate는 이를 백 기준 rows, raw, result로 정리한다. 항목을 추가하면 CRITERIA와 루트 표를 갱신하고, 색 반전 대칭 테스트를 통과해야 한다.

### src/weights.js

[중반, 종반] 가중치와 승률 기울기다. 평가는 가중치의 1차식이어야 tools/tune.js로 조정할 수 있다.

### src/search.js

negamax 탐색이다. 점수는 내부에서 둘 차례인 쪽 기준이고 결과는 백 기준이다. 시간이 끝나면 마지막으로 완료한 깊이의 결과를 반환하고 국면을 복원한다. 시작 국면이 오프닝 표에 있으면 첫 수순은 표에서 가져온다.

### src/engine.js, src/worker.js

탐색을 Worker에서 실행한다. 새 요청이 오면 진행 중인 Worker를 종료한다. 반복 판정을 위해 시작 FEN과 진행 전체를 전달한다. Worker를 만들 때 오프닝 표를 한 번 넘긴다.

### src/explain.js

explain은 둔 수의 사실 한 줄과 가장 크게 변한 평가 기준 두 개만 반환한다. judge는 잃은 승률과 이론 여부로 수의 등급을 정한다.

### src/tactics.js

findTactics는 수순을 재생해 전술 이름과 근거를 반환한다. 전술을 추가하면 detect와 MEANING을 함께 고치고, 맞는 예와 아닌 예를 모두 테스트한다.

### src/openings.js, src/openings.json

json은 tools/openings.js가 만든 수순 트리이므로 직접 고치지 않는다. buildBook이 국면 해시 표로 바꾸고 한국어 이름을 붙인다. searchTable은 탐색이 쓸 점수와 최선수를 정수 배열로 만든다.

### src/graph.js

평가 그래프를 SVG로 그린다. 분석 전인 국면은 null이며 선을 끊는다.

### src/record.js

parse는 단일 PGN에서 시작 FEN과 verbose Move 배열을 만든다. replay는 index개의 반수를 재실행해 반복 기록을 보존한다. 주석과 변형은 저장하지 않는다.

### src/style.css

백 우세·흑 우세·실수 색은 :root의 변수로 정한다. 760px 이하에서 분석 패널을 아래로 옮긴다. 보드 크기에 따라 글리프가 조절되며 시스템 체스 기호 글꼴에 의존한다.
