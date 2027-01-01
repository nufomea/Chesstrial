# 소스 구조

app.js가 입력을 받고 record.js로 위치를 복원합니다. evaluate.js가 점수를 계산하고 explain.js가 직전 위치와의 차이를 설명합니다.

### src/app.js

record와 index가 진행의 기준이다. go가 위치를 복원하고 해설과 화면을 갱신한다. clickSquare는 선택, 승격, 이후 진행 교체를 처리한다. 입력 방식을 바꿀 때 합법수는 game.moves에서만 가져온다.

### src/evaluate.js

evaluate(game)은 보드를 변경하지 않고 rows, raw, result를 반환한다. 각 행의 terms는 부호 있는 정수 cp와 칸 표기를 포함한다. score는 화면 변환 전용이다. 가중치를 수정하면 루트 표와 예제도 갱신한다.

### src/explain.js

explain(game, move, previous)는 수를 둔 뒤의 보드와 직전 평가를 비교한다. 첫 행은 기물 가치이고 나머지는 칸과 점수 쌍의 차집합으로 설명한다. 행 순서를 바꾸면 비교 코드도 수정한다. 공격 대상과 상대가 실제로 잡을 수 있는 수를 구분한다.

### src/record.js

parse는 단일 PGN에서 시작 FEN과 verbose Move 배열을 만든다. replay는 index개의 반수를 재실행해 반복 기록을 보존한다. 주석과 변형은 저장하지 않는다. 긴 기보 최적화 시 반복 판정을 검사한다.

### src/style.css

녹색 보드, 좌표, 선택 및 목적지 표시를 담당한다. 760px 이하에서 분석 패널을 아래로 옮긴다. 보드 크기에 따라 글리프가 조절되며 시스템 체스 기호 글꼴에 의존한다.
