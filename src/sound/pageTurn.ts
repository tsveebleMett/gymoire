import { feedbackSoundEnabled, pageSoundEnabled } from "../preferences";
import { playSound } from "./context";

// Stiff, brittle old paper: sparse irregular crackle grains instead of a smooth
// hiss, a faint dry rustle underneath, and a short thump when the page lands.
const DURATION = 0.42;

function crackleBuffer(audio: AudioContext): AudioBuffer {
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.ceil(rate * DURATION), rate);
  const out = buffer.getChannelData(0);
  // Density follows the gesture: lift (sparse), bend (dense), release (sparse).
  const density = (t: number) =>
    t < 0.06 ? 0.25 : t < 0.24 ? 1 : t < 0.3 ? 0.45 : 0.12;
  let t = 0;
  while (t < DURATION - 0.01) {
    // Sparser and slightly longer grains than a tape-peel crackle (sounded sticky).
    t += (0.006 + Math.random() * 0.02) / density(t);
    const start = Math.floor(t * rate);
    const length = Math.floor(rate * (0.0015 + Math.random() * 0.005));
    const amp = (0.25 + Math.random() ** 2 * 0.75) * (Math.random() < 0.12 ? 1.6 : 1);
    const decay = 3 + Math.random() * 5;
    for (let i = 0; i < length && start + i < out.length; i++) {
      out[start + i] += (Math.random() * 2 - 1) * amp * Math.exp((-decay * i) / length);
    }
  }
  return buffer;
}

function noiseBuffer(audio: AudioContext, seconds: number): AudioBuffer {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * seconds), audio.sampleRate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < out.length; i++) out[i] = Math.random() * 2 - 1;
  return buffer;
}

export function playPageTurn(): Promise<void> {
  return playSound("page", pageSoundEnabled, (audio, output, now) => {
    const master = audio.createGain();
    master.gain.value = 0.9;
    master.connect(output);

    // Crackle: a fresh random grain pattern each time so turns never repeat.
    const crackle = audio.createBufferSource();
    crackle.buffer = crackleBuffer(audio);
    const highpass = audio.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 1000;
    const presence = audio.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2800;
    presence.Q.value = 0.8;
    presence.gain.value = 3;
    const crackleGain = audio.createGain();
    crackleGain.gain.value = 0.16;
    crackle.connect(highpass).connect(presence).connect(crackleGain).connect(master);
    crackle.start(now);

    // Dry rustle under the crackle; balances the grains without becoming a hiss.
    const rustle = audio.createBufferSource();
    rustle.buffer = noiseBuffer(audio, 0.3);
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 1.1;
    band.frequency.setValueAtTime(900, now + 0.03);
    band.frequency.exponentialRampToValueAtTime(2400, now + 0.18);
    band.frequency.exponentialRampToValueAtTime(1100, now + 0.3);
    const rustleGain = audio.createGain();
    rustleGain.gain.setValueAtTime(0, now + 0.03);
    rustleGain.gain.linearRampToValueAtTime(0.05, now + 0.12);
    rustleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.31);
    rustle.connect(band).connect(rustleGain).connect(master);
    rustle.start(now + 0.03);
    rustle.stop(now + 0.32);

    // Landing: short low-passed noise thump plus a dull low body.
    const land = now + 0.3;
    const thump = audio.createBufferSource();
    thump.buffer = noiseBuffer(audio, 0.08);
    const lowpass = audio.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 700;
    const thumpGain = audio.createGain();
    thumpGain.gain.setValueAtTime(0, land);
    thumpGain.gain.linearRampToValueAtTime(0.16, land + 0.004);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, land + 0.07);
    thump.connect(lowpass).connect(thumpGain).connect(master);
    thump.start(land);
    thump.stop(land + 0.08);

    const body = audio.createOscillator();
    const bodyGain = audio.createGain();
    body.type = "sine";
    body.frequency.setValueAtTime(110, land);
    body.frequency.exponentialRampToValueAtTime(60, land + 0.08);
    bodyGain.gain.setValueAtTime(0, land);
    bodyGain.gain.linearRampToValueAtTime(0.05, land + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, land + 0.09);
    body.connect(bodyGain).connect(master);
    body.start(land);
    body.stop(land + 0.1);

    return body;
  });
}

export type FeedbackCue = "save" | "delete" | "undo" | "record" | "error" | "scan";

type Contact = {
  at?: number;
  frequency: number;
  sweep?: number;
  decay: number;
  level: number;
  texture: number;
};

const feedback: Record<FeedbackCue, { duration: number; contacts: Contact[] }> = {
  save: { duration: 0.12, contacts: [
    { frequency: 410, sweep: -80, decay: 0.021, level: 0.12, texture: 0.45 },
  ] },
  delete: { duration: 0.16, contacts: [
    { frequency: 240, sweep: -100, decay: 0.027, level: 0.1, texture: 0.8 },
  ] },
  undo: { duration: 0.19, contacts: [
    { frequency: 350, sweep: 280, decay: 0.032, level: 0.1, texture: 0.65 },
  ] },
  record: { duration: 0.34, contacts: [
    { frequency: 560, decay: 0.062, level: 0.14, texture: 0.15 },
  ] },
  error: { duration: 0.22, contacts: [
    { frequency: 300, sweep: -45, decay: 0.02, level: 0.11, texture: 0.24 },
    { at: 0.08, frequency: 205, sweep: -35, decay: 0.022, level: 0.08, texture: 0.36 },
  ] },
  scan: { duration: 0.09, contacts: [
    { frequency: 1050, sweep: 220, decay: 0.014, level: 0.095, texture: 0.12 },
  ] },
};

const feedbackBuffers = new WeakMap<AudioContext, Map<FeedbackCue, AudioBuffer>>();

function renderContact(out: Float32Array, rate: number, contact: Contact): void {
  const { at = 0, frequency, sweep = 0, decay, level, texture } = contact;
  const start = Math.round(at * rate);
  let noise = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / rate;
    const phase = 2 * Math.PI * (frequency * t + sweep * (t - 0.02 * (1 - Math.exp(-t / 0.02))));
    const resonance = Math.sin(phase) + 0.3 * Math.sin(2.67 * phase) * Math.exp(-t / (decay * 0.6));
    noise = noise * 0.82 + (Math.random() * 2 - 1) * 0.18;
    const attack = Math.min(t / 0.003, 1);
    const release = Math.min((out.length - 1 - i) / (rate * 0.01), 1);
    const body = resonance * Math.exp(-t / decay);
    const transient = 3 * texture * noise * Math.exp(-t / (decay * 0.5));
    out[i] += level * attack * release * (body + transient);
  }
}

function feedbackBuffer(audio: AudioContext, cue: FeedbackCue): AudioBuffer {
  const cached = feedbackBuffers.get(audio) ?? new Map<FeedbackCue, AudioBuffer>();
  const existing = cached.get(cue);
  if (existing) return existing;
  const { duration, contacts } = feedback[cue];
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate);
  for (const contact of contacts) renderContact(buffer.getChannelData(0), audio.sampleRate, contact);
  cached.set(cue, buffer);
  feedbackBuffers.set(audio, cached);
  return buffer;
}

export function warmFeedback(): void {
  void playSound("feedback", feedbackSoundEnabled);
}

export function playFeedback(cue: FeedbackCue): Promise<void> {
  return playSound("feedback", feedbackSoundEnabled, (audio, output, now) => {
    const source = audio.createBufferSource();
    source.buffer = feedbackBuffer(audio, cue);
    source.connect(output);
    source.start(now);
    return source;
  });
}
