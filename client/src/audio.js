// Tiny synthesized soundscape (no audio files): fireplace crackle scaled by panic stage, sleigh bells.
let ac = null;
let crackleGain = null;
let crackleTimer = null;
let current = { stage: null, on: false, grinch: false };

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    crackleGain = ac.createGain();
    crackleGain.gain.value = 0;
    crackleGain.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

function pop(volume) {
  const a = ctx();
  if (!a) return;
  const len = Math.floor(a.sampleRate * (0.005 + Math.random() * 0.02));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 800 + Math.random() * 2500;
  const g = a.createGain(); g.gain.value = volume;
  src.connect(f).connect(g).connect(crackleGain);
  src.start();
}

const LEVEL = { cozy: 0.25, festive: 0.4, hectic: 0.6, panic: 0.9, arrived: 0.5 };

function tone(freq, endFreq, dur, type = 'sine', vol = 0.08, delay = 0) {
  const a = ctx();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const audio = {
  setStage(stage, on, grinch) {
    if (current.stage === stage && current.on === on && current.grinch === grinch) return;
    current = { stage, on, grinch };
    clearInterval(crackleTimer);
    crackleTimer = null;
    if (!on) { if (crackleGain) crackleGain.gain.value = 0; return; }
    if (!ctx()) return;
    crackleGain.gain.value = LEVEL[stage] ?? 0.3;
    const rate = stage === 'panic' ? 60 : stage === 'hectic' ? 90 : 140;
    crackleTimer = setInterval(() => { if (Math.random() < 0.55) pop(0.15 + Math.random() * 0.35); }, rate);
  },
  bells() {
    const a = ctx();
    if (!a) return;
    const t0 = a.currentTime;
    [2093, 2637, 3136].forEach((freq, i) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'sine';
      o.frequency.value = freq * (1 + (Math.random() - 0.5) * 0.02);
      g.gain.setValueAtTime(0, t0 + i * 0.04);
      g.gain.linearRampToValueAtTime(0.05, t0 + i * 0.04 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.04 + 0.35);
      o.connect(g).connect(a.destination);
      o.start(t0 + i * 0.04);
      o.stop(t0 + i * 0.04 + 0.4);
    });
  },
  clunk() {
    const a = ctx();
    if (!a) return;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(90, a.currentTime); o.frequency.exponentialRampToValueAtTime(40, a.currentTime + 0.2);
    g.gain.setValueAtTime(0.2, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.25);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.3);
  },
  lemmingSkill() { tone(520, 780, 0.08, 'triangle', 0.07); },
  lemmingSaved() { tone(660, 880, 0.09, 'sine', 0.07); tone(990, 1320, 0.12, 'sine', 0.06, 0.07); },
  lemmingSplat() { tone(240, 65, 0.16, 'sawtooth', 0.07); },
  lemmingPop() { tone(180, 50, 0.22, 'square', 0.11); },
  lemmingClink() { tone(1280, 960, 0.07, 'square', 0.05); },
  lemmingWin() { [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.08, i * 0.08)); },
  lemmingLose() { [392, 349, 311, 261].forEach((f, i) => tone(f, f, 0.18, 'sawtooth', 0.06, i * 0.11)); },
};
