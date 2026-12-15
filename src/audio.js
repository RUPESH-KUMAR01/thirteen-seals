// Tiny WebAudio synth: every sound is generated, nothing to download.
let ctx = null, master = null, musicGain = null, muted = false, hostMuted = false, musicOn = false, nextNote = 0, step = 0;
const noiseBuf = () => { const b = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
let nb = null;

export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.connect(master);
    master.input = comp;
    musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(comp);
    nb = noiseBuf(); applyMute();
  }
  if (ctx.state === 'suspended') ctx.resume();
}
function applyMute() { if (master) master.gain.value = muted || hostMuted ? 0 : 0.8; }
export const toggleMute = () => { muted = !muted; applyMute(); return muted; };
export const setHostMute = m => { hostMuted = m; applyMute(); };
export const isMuted = () => muted;

function tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0, dest) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || master.input); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.3, freq = 1200, q = 1, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = nb; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master.input); s.start(t); s.stop(t + dur);
}

export const sfx = {
  charge: () => tone(300, 0.12, 'triangle', 0.05, 1.6),
  throw: c => { tone(520 + c * 400, 0.18, 'sawtooth', 0.09, 0.4); noise(0.15, 0.12 + c * 0.1, 2500 + c * 2000, 2); },
  hit: () => { noise(0.08, 0.25, 1800, 3); tone(180, 0.08, 'square', 0.08, 0.6); },
  kill: () => { noise(0.25, 0.3, 700, 1); tone(240, 0.25, 'triangle', 0.15, 0.3); },
  coin: () => { tone(1320, 0.07, 'square', 0.05); tone(1760, 0.12, 'square', 0.05, 1, 0.06); },
  hurt: () => { tone(160, 0.25, 'sawtooth', 0.2, 0.5); noise(0.15, 0.2, 500, 1); },
  dash: () => noise(0.2, 0.18, 900, 0.7),
  ui: () => tone(880, 0.06, 'triangle', 0.08),
  bad: () => { tone(220, 0.25, 'square', 0.08, 0.7); },
  good: () => { tone(660, 0.1, 'triangle', 0.12); tone(990, 0.16, 'triangle', 0.12, 1, 0.08); },
  card: () => { tone(440, 0.3, 'sine', 0.15, 2); noise(0.3, 0.1, 3000, 4); },
  boom: () => { noise(0.7, 0.6, 300, 0.6); tone(90, 0.6, 'sine', 0.4, 0.3); },
  warp: () => { tone(200, 0.8, 'sine', 0.2, 6); tone(300, 0.8, 'triangle', 0.1, 4, 0.1); },
  seal: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.5, 'triangle', 0.14, 1, i * 0.1)),
  drum: (k) => { tone([110, 147, 196, 262][k] || 110, 0.18, 'sine', 0.4, 0.5); noise(0.05, 0.12, 3000, 2); },
  tick: () => tone(1400, 0.03, 'square', 0.04),
  roar: () => { tone(70, 1.2, 'sawtooth', 0.3, 0.6); noise(1, 0.3, 250, 0.5); },
};

// slow pentatonic ambience scheduled ahead of time
const scale = [0, 2, 4, 7, 9, 12, 14, 16];
export function startMusic() { musicOn = true; if (ctx) nextNote = ctx.currentTime + 0.2; }
export function stopMusic() { musicOn = false; }
export function musicTick(tense) {
  if (!ctx || !musicOn) return;
  while (nextNote < ctx.currentTime + 0.3) {
    const root = [57, 53, 60, 55][Math.floor(step / 16) % 4], dt = tense ? 0.22 : 0.42;
    const delay = Math.max(0, nextNote - ctx.currentTime);
    if (step % 2 === 0 || tense) { const n = root + 12 + scale[(step * 5 + (step >> 3)) % scale.length]; tone(440 * 2 ** ((n - 69) / 12), dt * 2.2, 'triangle', 0.18, 1, delay, musicGain); }
    if (step % 8 === 0) tone(440 * 2 ** ((root - 81) / 12), dt * 8, 'sine', 0.35, 1, delay, musicGain);
    if (tense && step % 4 === 0) noise(0.08, 0.08, 4000, 2, delay);
    nextNote += dt; step++;
  }
}
