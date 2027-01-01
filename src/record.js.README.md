# src/record.js

parse는 단일 PGN에서 시작 FEN과 verbose Move 배열을 만든다. replay는 index개의 반수를 재실행해 반복 기록을 보존한다. 주석과 변형은 저장하지 않는다. 긴 기보 최적화 시 반복 판정을 검사한다.
