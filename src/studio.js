import { boardNames, specialBoards, moveNames, captureNames, mateNames, presets, tiers, tierNames, style, setStyle, onStyle } from "./settings.js";
import { shapeNames, materialNames, specialNames, pieceSrc } from "./pieces.js";
import { Demo } from "./demo.js";
import "./snowfall.js";

// 보드, 기물, 효과를 고르는 설정 창
const dialog = document.querySelector("#studio");
let demo;

const groups = [
  { title: "스타일 세트", names: Object.fromEntries(Object.entries(presets).map(([k, p]) => [k, p.name])), preset: true },
  { title: "보드", key: "board", names: boardNames },
  { title: "특수 보드", key: "board", names: specialBoards },
  { title: "기물 모양", key: "shape", names: shapeNames },
  { title: "기물 재질", key: "material", names: materialNames },
  { title: "특수 재질", key: "material", names: specialNames, shape: "classic" },
  { title: "이동 효과", key: "move", names: moveNames, preview: "move", note: "기물을 끌어다 놓으면 이동 효과가 나오지 않아요. 기물을 누른 다음 갈 칸을 눌러 보세요." },
  { title: "잡을 때 효과", key: "capture", names: captureNames, preview: "capture" },
  { title: "체크메이트 효과", key: "mate", names: mateNames, preview: "mate" },
];
const chosen = ({ key, preset }, value) =>
  preset ? ["board", "shape", "material"].every((k) => presets[value][k] === style[k]) : style[key] === value;

// 단추 안의 작은 그림
function sample({ key, preset }, value) {
  const look = preset ? presets[value] : { ...style, [key]: value };
  if (!preset && !["board", "shape", "material"].includes(key)) return [];
  const node = document.createElement("span");
  node.className = "sample";
  node.dataset.board = look.board;
  node.innerHTML = "<i class='light'></i><i class='dark'></i>";
  if (key !== "board")
    [...node.children].forEach((cell, i) => {
      const image = new Image();
      image.alt = "";
      image.src = pieceSrc(look.shape, look.material, i ? "w" : "b", i ? "q" : "n");
      cell.append(image);
    });
  return [node];
}

const choices = [];
for (const group of groups) {
  const box = document.createElement("fieldset");
  const legend = document.createElement("legend");
  legend.textContent = group.title;
  box.append(legend);
  for (const value in group.names) {
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => {
      const { board, shape, material } = presets[value] || {};
      setStyle(group.preset ? { board, shape, material } : { [group.key]: value });
      if (group.preview) demo[group.preview]();
      else demo.stop(), demo.show(24);
    };
    const tier = tiers[group.key]?.[value];
    if (tier) (button.dataset.tier = tier), (button.title = tierNames[tier] + " 등급");
    choices.push({ group, value, button });
    box.append(button);
  }
  if (group.note) {
    const note = document.createElement("small");
    note.textContent = group.note;
    box.append(note);
  }
  group.box = box;
  dialog.querySelector(".options").append(box);
}
const toggle = dialog.querySelector("#sound");
toggle.onchange = () => setStyle({ sound: toggle.checked });

function refresh() {
  // 모양마다 고를 수 있는 재질이 다르다.
  for (const { box, shape } of groups) box.hidden = !!shape && shape !== style.shape;
  for (const { group, value, button } of choices) {
    button.replaceChildren(...sample(group, value), group.names[value]);
    button.ariaPressed = chosen(group, value);
  }
  toggle.checked = style.sound;
}
onStyle(() => dialog.open && refresh());

export function openStudio() {
  refresh();
  dialog.showModal();
  dialog.querySelector(".options").scrollTop = 0;
  demo ??= new Demo(dialog.querySelector(".preview"));
  demo.board.mute = false;
  demo.show(24);
}
dialog.addEventListener("close", () => {
  demo.stop();
  demo.show(24);
});
dialog.querySelector(".close").onclick = () => dialog.close();
