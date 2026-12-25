/** Tiny synthesised sounds: wood, stone, breath and bell. Created lazily after a user gesture. */
import { read, write } from './store.ts';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = read('muted') === '1';
export const isMuted = () => muted;
export function setMuted(m: boolean): void { muted = m; write('muted', m ? '1' : '0'); }

function ready(): boolean {
  if (muted || document.hidden) return false;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain(); out.gain.value = 0.32; out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx.state === 'running';
  } catch { return false; }
}
function tone(freq: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0): void {
  const c = ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out!); o.start(t); o.stop(t + dur + 0.02);
}
function hiss(freq: number, dur: number, vol: number, delay = 0, q = 1): void {
  const c = ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out!); s.start(t); s.stop(t + dur);
}
const SOUNDS = {
  play: () => { hiss(900, 0.12, 0.5); tone(210, 120, 0.13, 0.5, 'triangle'); },
  land: () => { tone(120, 58, 0.18, 0.8); hiss(320, 0.09, 0.5); },
  move: () => hiss(600, 0.22, 0.35, 0, 2),
  hit: () => { hiss(1500, 0.07, 0.6); tone(170, 70, 0.12, 0.6, 'square'); },
  ward: () => { tone(1300, 900, 0.25, 0.25); tone(1960, 1500, 0.2, 0.15); },
  death: () => { tone(190, 45, 0.4, 0.5, 'triangle'); hiss(260, 0.3, 0.4); },
  heal: () => { tone(420, 630, 0.22, 0.25); },
  light: () => { tone(659, 657, 0.6, 0.3); tone(988, 986, 0.8, 0.18, 'sine', 0.07); },
  round: () => { tone(147, 145, 1.3, 0.5); tone(220, 219, 1.1, 0.22); tone(391, 389, 0.7, 0.1); },
  pass: () => tone(300, 220, 0.1, 0.3, 'triangle'),
  turn: () => { tone(440, 440, 0.12, 0.22); tone(587, 587, 0.2, 0.22, 'sine', 0.1); },
  no: () => tone(150, 120, 0.14, 0.35, 'square'),
  win: () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.7, 0.28, 'sine', i * 0.13)),
  lose: () => [330, 294, 220].forEach((f, i) => tone(f, f * 0.98, 0.7, 0.28, 'triangle', i * 0.2)),
};
export type Sound = keyof typeof SOUNDS;
export function sound(s: Sound): void { if (ready()) try { SOUNDS[s](); } catch { /* audio is optional */ } }
