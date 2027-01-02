// 슬라이더와 숫자 칸이 같은 값을 가리키는 한 줄(.tune). 값이 정해지면 onSet을 부른다.
export function tune(row, onSet = () => {}) {
  const [range, number] = row.querySelectorAll("input[type=range], input[type=number]");
  // 범위를 벗어나거나 비운 값은 가장 가까운 허용값이나 직전 값으로 고친다.
  const set = (value) => {
    if (value !== "" && Number.isFinite(+value)) range.value = value;
    number.value = range.value;
  };
  range.oninput = () => (number.value = range.value);
  range.onchange = () => onSet(+range.value);
  number.oninput = () => number.value !== "" && (range.value = number.value);
  number.onchange = () => (set(number.value), onSet(+range.value));
  // 입력하던 값까지 확정해 읽는다.
  const read = () => (set(number.value), +range.value);
  return { set, read, range, number };
}
