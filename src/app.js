import "@fontsource-variable/noto-sans-kr";
import { Chess } from "chess.js";
import { Board } from "./board.js";
import { Demo } from "./demo.js";
import { Engine, MODELS } from "./engine.js";
import { Link, randomId } from "./net.js";
import { Match } from "./match.js";
import { pieceSrc } from "./pieces.js";
import { style, onStyle } from "./settings.js";
import { openStudio } from "./studio.js";
import { tune } from "./tune.js";
import { sound } from "./sound.js";

const $ = (selector) => document.querySelector(selector);
const SESSION = "chesstrial-room"; // 탭마다 따로 저장해 새로고침해도 대국을 이어 간다.
const GRACE = 3000; // 상대 시계가 0이 된 뒤 상대의 통보를 기다리는 시간
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const KOREAN = { w: "백", b: "흑" };
const rival = (color) => (color === "w" ? "b" : "w");

let room = null; // 링크 대국 { id, host, token, control, white } · 엔진 대국 { host, bot } · 한 기기 대국 { host }
let link = null;
let engine = null; // 대국 상대 엔진
let match = null;
let shown = null; // 결과 창을 이미 띄운 판
let offers = {}; // 무승부와 재대국 제안: { myDraw, theirDraw, myRematch, theirRematch }
let analysis = null; // 처음 요청할 때 내려받는 분석 모듈

const board = new Board($("#playboard"), {
  drag: true,
  movesFrom: (square) => {
    if (!match || match.result || view !== "game") return [];
    if (myColor() && match.turn !== myColor()) return [];
    return match.chess.moves({ square, verbose: true });
  },
  onMove: (move, from) => {
    const played = match.play(move.lan);
    offers.myDraw = offers.theirDraw = false;
    sync();
    board.play(match.chess, played, { from }).then(conclude);
    update();
    think();
  },
});
const demo = new Demo($("#demo"));

// 내 색. 한 기기에서 둘이 두면 없다.
function myColor() {
  if (!(room?.id || room?.bot) || !match) return null;
  return (match.white === "host") === room.host ? "w" : "b";
}

/* ---- 화면 전환 ---- */

let view = "";
function show(name) {
  view = name;
  for (const node of document.querySelectorAll("[data-view]")) node.hidden = node.dataset.view !== name;
  $("#home").hidden = name === "lobby";
  scrollTo(0, 0);
  if (name === "lobby") demo.loop();
  else demo.stop();
  if (name !== "analysis") analysis?.leave();
}

let toastTimer;
function toast(text, actions = []) {
  clearTimeout(toastTimer);
  const buttons = actions.map(([label, run]) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => {
      $("#toast").hidden = true;
      run();
    };
    return button;
  });
  $("#toast").replaceChildren(text, ...buttons);
  $("#toast").hidden = !text;
  // 모달 창 위에도 보이도록 열려 있는 창 안으로 옮긴다.
  ($("dialog[open]") || document.body).append($("#toast"));
  if (!actions.length) toastTimer = setTimeout(() => ($("#toast").hidden = true), 3500);
}

/* ---- 대국 ---- */

function save() {
  if (!room?.id) return;
  sessionStorage.setItem(SESSION, JSON.stringify({ room, match: match?.pack(), at: Date.now(), ended: shown }));
}
function sync() {
  save();
  link?.send({ type: "state", ...match.pack() });
}
function begin(next) {
  match = next;
  offers = {};
  $("#result").close();
  $("#invite").close();
  $("#toast").hidden = true;
  show("game");
  board.flip(myColor() === "b");
  board.set(match.chess, match.moves.at(-1));
  save();
  update();
  if (!match.moves.length) sound("start");
  conclude();
  think();
}

// 엔진 차례이면 수를 골라 둔다.
async function think() {
  const now = match;
  if (!room.bot || now.result || now.turn === myColor()) return;
  const { time, depth, margin } = room.bot;
  // 시계가 있으면 남은 시간의 일부만 쓴다.
  const budget = now.clock ? Math.min(time, Math.max(50, now.left(now.turn) / 25)) : time;
  const pause = new Promise((resolve) => setTimeout(resolve, 600)); // 앞 수의 효과가 보일 틈
  try {
    const moves = now.moves.map((m) => m.lan);
    const lan = await engine.choose(new Chess().fen(), moves, { time: Math.round(budget), depth, margin });
    await pause;
    if (match !== now || now.result || now.moves.length !== moves.length) return;
    const played = now.play(lan);
    board.play(now.chess, played).then(conclude);
    update();
  } catch (error) {
    if (match !== now) return;
    console.warn(error);
    toast("엔진을 불러오지 못했어요.", [["다시 시도", think]]);
  }
}
function rematch() {
  const white = match.white === "host" ? "guest" : "host";
  begin(new Match({ number: match.number + 1, control: match.control, white }));
  if (link) sync();
}
function askRematch() {
  if (!room.id) return rematch();
  if (link.status !== "open") return toast("상대와 연결이 끊겨 있어요.");
  link.send({ type: "rematch", number: match.number });
  offers.myRematch = true;
  if (!offers.theirRematch) toast("다시 두자고 물어봤어요.");
  agreeRematch();
  update();
}
// 둘 다 원하면 방을 만든 쪽이 색을 바꿔 새 판을 연다.
function agreeRematch() {
  if (offers.myRematch && offers.theirRematch && room.host) rematch();
}

function receive(message) {
  try {
    if (message.type === "state") receiveState(message);
    else if (!match) return;
    else if (message.type === "rematch" && match.result && message.number === match.number) {
      offers.theirRematch = true;
      if (!offers.myRematch) toast("상대가 한 판 더 두자고 해요.", [["좋아요", askRematch], ["닫기", () => {}]]);
      agreeRematch();
    } else if (message.type === "draw" && !match.result) {
      offers.theirDraw = true;
      toast("상대가 무승부를 제안했어요.", [
        ["수락", () => offers.theirDraw && end(null, "agreement")],
        ["거절", () => ((offers.theirDraw = false), link?.send({ type: "decline" }))],
      ]);
    } else if (message.type === "decline" && offers.myDraw) {
      offers.myDraw = false;
      toast("상대가 무승부를 거절했어요.");
    }
    update();
  } catch (error) {
    console.warn("상대의 메시지를 무시합니다.", error);
  }
}
function receiveState(data) {
  if (!match || (!room.host && data.number > match.number)) {
    if (!room.host) begin(Match.unpack(data));
    return;
  }
  if (data.number !== match.number) return data.number < match.number && sync();
  // 내가 제안하지 않은 무승부 합의는 받아들이지 않는다.
  if (data.result?.reason === "agreement" && !match.result && !offers.myDraw) return;
  const { played, behind } = match.merge(data);
  if (behind) sync();
  save();
  if (played.length) {
    offers.myDraw = offers.theirDraw = false;
    $("#toast").hidden = true;
  }
  if (played.length === 1) board.play(match.chess, played[0]).then(conclude);
  else {
    if (played.length) board.set(match.chess, match.moves.at(-1));
    conclude();
  }
}

function end(winner, reason) {
  if (match.result) return;
  engine?.stop();
  match.finish(winner, reason);
  sync();
  update();
  conclude();
}

// 끝난 판이면 효과를 보여 준 뒤 결과 창을 띄운다.
async function conclude() {
  const ended = match;
  if (!ended?.result || shown === ended.number) return;
  shown = ended.number;
  save();
  const { winner, reason } = ended.result;
  board.select(null);
  if (winner) await board.defeat(rival(winner), ended.moves.at(-1), reason === "checkmate");
  await new Promise((resolve) => setTimeout(resolve, winner ? 700 : 400));
  if (match === ended && view === "game") showResult();
}

const DRAWS = [
  ["isStalemate", "스테일메이트"],
  ["isInsufficientMaterial", "기물 부족"],
  ["isThreefoldRepetition", "같은 국면 세 번 반복"],
  ["isDrawByFiftyMoves", "50수 규칙"],
];
function resultText() {
  const { winner, reason } = match.result;
  const mine = myColor();
  const why = {
    checkmate: "체크메이트",
    resign: "기권",
    time: "시간 초과",
    agreement: "합의",
    draw: DRAWS.find(([test]) => match.chess[test]())?.[1],
  }[reason];
  const title = !winner ? "무승부" : !mine ? KOREAN[winner] + " 승리" : winner === mine ? "승리!" : "패배";
  return { title, why: why + " · " + Math.ceil(match.moves.length / 2) + "수" };
}
function showResult() {
  const { title, why } = resultText();
  $("#result h2").textContent = title;
  $("#result p").textContent = why;
  $("#result").dataset.kind = !match.result.winner ? "draw" : title === "패배" ? "loss" : "win";
  $("#result").showModal();
}

/* ---- 표시 ---- */

const STATUS = {
  connecting: "연결 중…",
  waiting: "상대를 기다리는 중",
  absent: "방을 찾는 중… 상대가 화면을 켜 두었는지 확인해 주세요",
  open: "연결됨",
  lost: "연결이 끊겨 다시 잇는 중…",
  full: "이미 두 사람이 두고 있는 방이에요",
  failed: "연결 기능을 내려받지 못했어요. 새로고침해 주세요",
};
function showStatus() {
  const status = link?.status || "";
  $("#status").textContent = room?.id ? STATUS[status] || "" : room?.bot ? limits(room.bot) : "한 기기에서 번갈아 두기";
  $("#status").dataset.status = status;
  $("#invite .state").textContent = STATUS[status] || "";
  $(".joining p").textContent = STATUS[status] || "";
}

const limits = ({ time, depth, margin }) =>
  [`${time / 1000}초`, depth ? `깊이 ${depth}수` : "깊이 제한 없음", margin && `빈틈 ${margin / 100}점`]
    .filter(Boolean)
    .join(" · ");

function clockText(ms) {
  const tenths = Math.ceil(ms / 100);
  if (tenths < 200) return (tenths / 10).toFixed(1);
  const seconds = Math.ceil(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function showClocks() {
  for (const color of "wb") {
    const node = barOf(color).querySelector("time");
    node.hidden = !match.clock;
    if (!match.clock) continue;
    const left = match.left(color);
    node.textContent = clockText(left);
    node.classList.toggle("low", left < 20000);
  }
}
const barOf = (color) => $((color === "b") === board.flipped ? "#near" : "#far");

function update() {
  showStatus();
  if (!match) return;
  const mine = myColor();
  // 잡은 기물과 점수 차
  const taken = { w: [], b: [] };
  for (const m of match.moves) if (m.captured) taken[m.color].push(m.captured);
  const worth = { w: 0, b: 0 };
  for (const p of match.chess.board().flat()) if (p) worth[p.color] += WORTH[p.type];
  for (const color of "wb") {
    const bar = barOf(color);
    bar.classList.toggle("moving", !match.result && match.turn === color);
    bar.querySelector("b").textContent = mine ? (color === mine ? "나" : room.bot ? MODELS[room.bot.model].name : "상대") : KOREAN[color];
    bar.querySelector("img").src = pieceSrc(style.shape, style.material, color, "k");
    const images = taken[color]
      .sort((a, b) => WORTH[b] - WORTH[a])
      .map((type) => {
        const image = new Image();
        image.alt = "";
        image.src = pieceSrc(style.shape, style.material, rival(color), type);
        return image;
      });
    const lead = worth[color] - worth[rival(color)];
    bar.querySelector(".taken").replaceChildren(...images, lead > 0 ? "+" + lead : "");
  }
  showClocks();
  $("#say").textContent = match.result
    ? Object.values(resultText()).join(" · ")
    : mine
      ? match.turn === mine ? "내 차례예요" : room.bot ? "엔진이 생각하는 중…" : "상대 차례예요"
      : KOREAN[match.turn] + " 차례예요";

  const list = $("#moves");
  const nodes = [];
  match.moves.forEach((m, i) => {
    if (i % 2 === 0) {
      const number = document.createElement("small");
      number.textContent = i / 2 + 1 + ".";
      nodes.push(number);
    }
    const san = document.createElement("span");
    san.textContent = m.san;
    nodes.push(san);
  });
  list.replaceChildren(...nodes);
  list.scrollTop = list.scrollHeight;
  list.scrollLeft = list.scrollWidth;

  const over = !!match.result;
  $("#resign").hidden = over;
  $("#offer").hidden = over || !room.id;
  $("#offer").disabled = offers.myDraw || match.moves.length < 2;
  $("#review").hidden = $("#again").hidden = !over;
}

// 시계를 그리고 시간 초과를 판정한다.
setInterval(() => {
  if (view !== "game" && !link) return;
  if (!match?.running) return;
  if (view === "game") showClocks();
  const color = match.turn;
  if (match.left(color)) {
    match.expired = 0;
    return;
  }
  // 내 시계는 내가 바로 알리고, 상대 시계는 통보가 없을 때만 대신 끝낸다.
  match.expired ||= Date.now();
  if (room.id && color !== myColor() && Date.now() - match.expired < GRACE) return;
  engine?.stop();
  match.timeout(color);
  sync();
  update();
  conclude();
}, 100);

/* ---- 방 ---- */

const address = () => location.href.split("#")[0] + "#room=" + room.id;
function connect() {
  link?.close();
  link = new Link({
    room: room.id,
    host: room.host,
    token: room.token,
    onMessage: receive,
    onStatus: (status) => {
      if (status === "open" && room.host) {
        if (!match) begin(new Match({ control: room.control, white: room.white }));
        sync();
      } else if (status === "open" && match) sync();
      $("#retry").hidden = status !== "full";
      update();
    },
  });
  showStatus();
}
function createRoom(control, white) {
  room = { id: randomId(), host: true, control, white };
  match = null;
  shown = null;
  history.replaceState(null, "", address());
  save();
  connect();
  openInvite();
}
function openInvite() {
  $("#invite input").value = address();
  $("#share").hidden = !navigator.share;
  $("#invite").showModal();
}
function leave() {
  if (room?.id) {
    if (match && !match.result && !confirm("대국을 나가면 기권으로 끝나요. 나갈까요?")) return false;
    if (match && !match.result) {
      match.finish(rival(myColor()), "resign");
      link.send({ type: "state", ...match.pack() });
    }
  } else if (match && !match.result && match.moves.length && !confirm("이 대국을 그만둘까요?")) return false;
  link?.close();
  engine?.close();
  link = engine = room = match = shown = null;
  sessionStorage.removeItem(SESSION);
  history.replaceState(null, "", location.pathname + location.search);
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  $("#toast").hidden = true;
  show("lobby");
  return true;
}

// 주소에 방이 있으면 이어서 두거나 상대의 방에 들어간다.
function start() {
  const id = /^#room=([a-z0-9]{6,20})$/.exec(location.hash)?.[1];
  if (!id) return show("lobby");
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(SESSION));
  } catch {
    saved = null;
  }
  if (saved?.room?.id === id) {
    room = saved.room;
    shown = saved.ended ?? null;
    if (saved.match) {
      saved.match.spent += Math.max(0, Date.now() - saved.at);
      begin(Match.unpack(saved.match));
    }
  } else {
    room = { id, host: false, token: randomId() };
    save();
  }
  if (!match) show(room.host ? "lobby" : "joining");
  connect();
  if (!match && room.host) openInvite();
}
addEventListener("hashchange", () => location.reload());

/* ---- 분석 ---- */

async function analyze(moves) {
  $("#result").close();
  try {
    analysis ??= await import("./analysis.js");
  } catch {
    return toast("분석 기능을 내려받지 못했어요. 새로고침해 주세요.");
  }
  show("analysis");
  analysis.open(moves && { start: new Chess().fen(), moves }, myColor() === "b");
}

/* ---- 단추 ---- */

const choice = (name) => $(`input[name=${name}]:checked`).value;
// 직접 정하는 제한 시간. 마지막에 고른 것을 기억한다.
const CLOCK = "chesstrial-clock";
const clock = Object.fromEntries([...document.querySelectorAll("#clock .tune")].map((row) => [row.dataset.key, tune(row, keepClock)]));
function keepClock() {
  $("#clock").hidden = choice("time") !== "custom";
  try {
    localStorage.setItem(CLOCK, JSON.stringify({ time: choice("time"), minutes: clock.minutes.read(), increment: clock.increment.read() }));
  } catch {
    // 저장하지 못해도 이번 대국에는 적용한다.
  }
}
try {
  const saved = JSON.parse(localStorage.getItem(CLOCK)) || {};
  for (const key in clock) clock[key].set(saved[key] ?? "");
  for (const input of document.querySelectorAll("input[name=time]")) if (input.value === saved.time) input.checked = true;
} catch {
  // 저장된 값을 못 읽으면 기본값을 쓴다.
}
$("#clock").hidden = choice("time") !== "custom";
for (const input of document.querySelectorAll("input[name=time]")) input.onchange = keepClock;
function control() {
  const time = choice("time");
  const [minutes, increment] = time === "custom" ? [clock.minutes.read(), clock.increment.read()] : time.split("+").map(Number);
  return minutes ? { time: minutes * 60000, increment: increment * 1000 } : null;
}
// 백을 잡을 쪽. 방을 만든 사람이나 엔진과 두는 사람이 host다.
function white() {
  const color = choice("color");
  return (color === "random" ? Math.random() < 0.5 : color === "w") ? "host" : "guest";
}
$("#create").onclick = () => createRoom(control(), white());
for (const [name, { name: label }] of Object.entries(MODELS)) {
  const input = Object.assign(document.createElement("input"), { type: "radio", name: "rival", value: name });
  input.defaultChecked = name === "chesstrial";
  const text = document.createElement("span");
  text.textContent = label;
  const node = document.createElement("label");
  node.append(input, text);
  $("#bot fieldset").append(node);
}

// 엔진 제한. 마지막에 정한 값을 기억한다.
const LIMITS = "chesstrial-limits";
const tunes = Object.fromEntries([...document.querySelectorAll("#bot .tune")].map((row) => [row.dataset.key, tune(row)]));
function limitDepth() {
  tunes.depth.range.disabled = tunes.depth.number.disabled = $("#deep").checked;
}
$("#deep").onchange = limitDepth;
try {
  const saved = JSON.parse(localStorage.getItem(LIMITS)) || {};
  for (const key in tunes) tunes[key].set(saved[key] ?? "");
  $("#deep").checked = saved.deep === true;
} catch {
  // 저장된 값을 못 읽으면 기본값을 쓴다.
}
limitDepth();

$("#versus").onclick = () => $("#bot").showModal();
$("#bot .close").onclick = () => $("#bot").close();
$("#fight").onclick = () => {
  $("#bot").close();
  const values = {};
  for (const key in tunes) values[key] = tunes[key].read();
  const deep = $("#deep").checked;
  try {
    localStorage.setItem(LIMITS, JSON.stringify({ ...values, deep }));
  } catch {
    // 저장하지 못해도 이번 대국에는 적용한다.
  }
  const time = Math.round(values.time * 1000),
    depth = deep ? 0 : values.depth,
    margin = Math.round(values.margin * 100);
  room = { host: true, bot: { model: choice("rival"), time, depth, margin } };
  engine = new Engine(room.bot.model);
  shown = null;
  begin(new Match({ control: control(), white: white() }));
};
$("#local").onclick = () => {
  room = { host: true };
  shown = null;
  begin(new Match({ control: control() }));
};
$("#study").onclick = () => analyze(null);
$("#style").onclick = openStudio;
$("#home").onclick = () => {
  if (view === "analysis" && match) show("game"), update();
  else leave();
};
$("#copy").onclick = async () => {
  const input = $("#invite input");
  try {
    await navigator.clipboard.writeText(input.value);
    toast("링크를 복사했어요.");
  } catch {
    input.select();
    toast("링크를 길게 눌러 복사해 주세요.");
  }
};
$("#share").onclick = () =>
  navigator.share({ title: "Chesstrial 대국 초대", text: "체스 한 판 둬요!", url: address() }).catch(() => {});
$("#invite .close").onclick = leave;
$("#invite").oncancel = (e) => {
  e.preventDefault();
  leave();
};
$("#retry").onclick = () => location.reload();
$("#giveup").onclick = leave;
$("#turnover").onclick = () => {
  board.flip();
  update();
};
$("#resign").onclick = () => {
  if (confirm(myColor() ? "기권할까요?" : KOREAN[match.turn] + "이 기권할까요?")) end(rival(myColor() || match.turn), "resign");
};
$("#offer").onclick = () => {
  if (link.status !== "open") return toast("상대와 연결이 끊겨 있어요.");
  offers.myDraw = true;
  link.send({ type: "draw" });
  toast("무승부를 제안했어요.");
  update();
};
for (const id of ["#review", "#result .analyze"]) $(id).onclick = () => analyze(match.moves);
for (const id of ["#again", "#result .again"])
  $(id).onclick = () => {
    $("#result").close();
    askRematch();
  };
$("#result .close").onclick = () => $("#result").close();
onStyle(update);

start();
