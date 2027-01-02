# 소스 구조

app.js가 화면을 전환하고 대국을 진행합니다. 분석에 필요한 코드는 analysis.js를 통해 요청할 때만 내려받으므로, 대국 쪽 파일에서 엔진이나 오프닝 표를 import하지 않습니다.

### src/app.js

첫 화면, 대국, 결과 창을 다룬다. room은 방과 상대, match는 현재 판이다. 상태가 바뀌면 sync가 전체 상태를 보내고 sessionStorage에 저장하며, update가 화면을 다시 그린다.

### src/match.js

한 판의 수순, 시계, 결과다. 화면과 통신을 모른다. 상대가 보낸 값은 unpack과 merge에서 모두 검사한다. 메시지 형식을 바꾸면 이 검사와 테스트를 함께 고친다.

### src/net.js

PeerJS로 두 브라우저를 잇는다. 주기적으로 상태를 확인해 끊기면 다시 연결한다. 메시지의 뜻은 모른다.

### src/board.js, src/board.css

대국, 분석, 미리보기가 함께 쓰는 보드다. 규칙은 movesFrom으로 묻고 수는 onMove로 알린다. set은 즉시 그리고, play와 defeat는 연출한다. 보드 테마는 css의 변수 묶음이며 추가하면 settings.js에 이름을 등록한다.

### src/effects.js, src/sound.js

효과는 조각 목록을 반환하는 함수다. 기물 하나마다 따로 도는 효과는 EFFECTS에, 모든 기물을 한꺼번에 다루는 체크메이트 효과는 MASS에 둔다. 납작하게 찍기와 승자만 비추기는 기물과 칸 자체를 움직이므로 board.js가 그린다. 추가하면 settings.js의 이름과 sound.js의 소리를 함께 등록한다.

### src/pieces.js

기물의 윤곽과 재질을 조합해 SVG를 만든다.

### src/settings.js, src/studio.js, src/demo.js

고른 스타일의 저장, 설정 창, 미리보기 대국이다.

### src/analysis.js

기보 분석 화면이다. record와 index가 진행의 기준이다. go가 위치를 복원하고 화면을 갱신하며, showEngine은 분석 결과가 올 때마다 다시 그린다. 분석은 시작 FEN과 수순을 키로 cache에 남는다. 화면을 떠나면 leave가 계산을 멈춘다.

### src/position.js

탐색 전용 0x88 보드다. chess.js보다 빠르며 make와 undo로 수를 적용하고 되돌린다. 규칙을 고치면 perft 테스트로 확인한다.

### src/evaluate.js

evaluatePosition은 탐색과 화면이 함께 쓰는 유일한 계산이며 둘 차례인 쪽 기준이다. trace를 주면 모든 가감을 알려 준다. evaluate는 이를 백 기준 rows, raw, result로 정리한다. 항목을 추가하면 CRITERIA와 루트 표를 갱신하고, 색 반전 대칭 테스트를 통과해야 한다.

### src/weights.js

[중반, 종반] 가중치와 승률 기울기다. 평가는 가중치의 1차식이어야 tools/tune.js로 조정할 수 있다.

### src/search.js

negamax 탐색이다. 점수는 내부에서 둘 차례인 쪽 기준이고 결과는 백 기준이다. 시간이 끝나면 마지막으로 완료한 깊이의 결과를 반환하고 국면을 복원한다.

### src/engine.js, src/worker.js

MODELS에 등록한 엔진을 분석과 대국에서 고를 수 있다. choose는 대국에서 둘 수 하나를 고른다. 탐색을 Worker에서 실행한다. 새 요청이 오면 진행 중인 Worker를 종료한다. 반복 판정을 위해 시작 FEN과 진행 전체를 전달한다.

### src/tree.js

분석의 수순을 나무로 보관한다. 본 수순(main)과 다른 수는 만약의 가지가 된다. remove로 본 수순을 지우면 그 자리부터 본 수순을 다시 잇는다. 분석 결과는 마디의 key로 찾는다.

### src/dolus/

tools/dolus/build.sh가 만든 결과물(dolus.js, dolus.wasm)과 망 파일이므로 직접 고치지 않는다. worker.js만 손으로 쓴 연결 코드다. 엔진이나 망을 바꾸면 engine.test.js의 기대값을 원본 엔진으로 다시 구한다.

### src/explain.js

explain은 둔 수의 사실 한 줄과 가장 크게 변한 평가 기준 두 개만 반환한다. judge는 승률과 평가치의 하락, 차선수, 이론 여부로 수의 등급을 정한다.

### src/tactics.js

findTactics는 수순을 재생해 전술 이름과 근거를 반환한다. 전술을 추가하면 detect와 MEANING을 함께 고치고, 맞는 예와 아닌 예를 모두 테스트한다.

### src/openings.js, src/openings.json

json은 tools/openings.js가 만든 수순 트리이므로 직접 고치지 않는다. buildBook이 국면 해시 표로 바꾸고 한국어 이름을 붙인다. 이름과 등급 표시에만 쓴다.

### src/graph.js

평가 그래프를 SVG로 그린다. 분석 전인 국면은 null이며 선을 끊는다.

### src/record.js

parse는 단일 PGN에서 시작 FEN과 verbose Move 배열을 만든다. replay는 index개의 반수를 재실행해 반복 기록을 보존한다. 주석과 변형은 저장하지 않는다.

### src/style.css, src/analysis.css

공통·대국 화면과 분석 화면의 스타일이다. 760px 이하에서 옆 패널을 아래로 옮긴다.
