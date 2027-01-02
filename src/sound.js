import { style } from "./settings.js";

// 효과음은 파일 없이 잡음과 진동음을 짧게 합성한다.
let audio, noise;
function ready() {
  if (!style.sound) return false;
  // 사용자가 화면을 누르기 전에는 브라우저가 소리를 막으므로 만들지 않는다.
  if (!navigator.userActivation?.hasBeenActive) return false;
  if (!audio) {
    audio = new AudioContext();
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (audio.state === "suspended") audio.resume();
  return true;
}
function envelope(volume, at, length) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(audio.destination);
  return gain;
}
function hiss(type, from, to, length, volume, delay = 0) {
  const at = audio.currentTime + delay;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  source.buffer = noise;
  source.loop = true;
  filter.type = type;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(filter).connect(envelope(volume, at, length));
  source.start(at, Math.random() * 0.3, length);
}
function tone(from, to, length, volume, delay = 0, type = "sine") {
  const at = audio.currentTime + delay;
  const source = audio.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(from, at);
  source.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(envelope(volume, at, length));
  source.start(at);
  source.stop(at + length);
}

const SOUNDS = {
  move: () => (hiss("lowpass", 1800, 300, 0.07, 0.5), tone(190, 90, 0.08, 0.35)),
  none: () => (hiss("lowpass", 2600, 300, 0.09, 0.7), tone(150, 60, 0.12, 0.5)),
  shatter: () => {
    tone(130, 40, 0.25, 0.6);
    hiss("highpass", 2500, 5000, 0.28, 0.4);
    for (let i = 0; i < 5; i++) tone(1800 + Math.random() * 2600, 1500, 0.09, 0.06, 0.04 + i * 0.05, "triangle");
  },
  fly: () => (tone(160, 50, 0.16, 0.6), hiss("bandpass", 500, 2600, 0.45, 0.5)),
  slash: () => (hiss("bandpass", 5200, 1400, 0.16, 0.7), tone(2600, 1900, 0.3, 0.07, 0.03, "triangle")),
  burn: () => (hiss("lowpass", 900, 250, 0.8, 0.7), hiss("highpass", 3500, 2500, 0.5, 0.08)),
  sand: () => (hiss("bandpass", 2600, 5200, 1.1, 0.28), hiss("highpass", 5200, 3600, 0.8, 0.1, 0.15)),
  stomp: () => (tone(140, 34, 0.32, 0.9), hiss("lowpass", 900, 120, 0.22, 0.8)),
  ufo: () => {
    for (let i = 0; i < 9; i++) tone(i % 2 ? 620 + i * 45 : 430 + i * 45, i % 2 ? 430 + i * 45 : 620 + i * 45, 0.16, 0.13, i * 0.13);
  },
  tornado: () => (hiss("bandpass", 260, 900, 3.4, 0.9), hiss("lowpass", 300, 120, 3.2, 0.7), hiss("bandpass", 900, 2200, 2.6, 0.25, 0.4)),
  light: () => (hiss("highpass", 3000, 1800, 0.04, 0.35), tone(1300, 500, 0.05, 0.12)),
  topple: () => (tone(210, 80, 0.1, 0.35), hiss("lowpass", 1400, 300, 0.1, 0.35)),
  mate: () => (tone(75, 32, 1.1, 0.8), hiss("lowpass", 500, 60, 0.9, 0.6)),
  back: () => (hiss("bandpass", 700, 2400, 0.11, 0.35), tone(110, 210, 0.1, 0.22)),
  start: () => (tone(440, 440, 0.14, 0.12), tone(660, 660, 0.25, 0.12, 0.12)),
};
export function sound(name) {
  if (ready()) SOUNDS[name]();
}
