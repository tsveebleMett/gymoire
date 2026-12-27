import { pageSoundEnabled } from "../preferences";

let context: AudioContext | undefined;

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

// Called only by tab clicks: no files, microphone access or native permissions.
export async function playPageTurn(): Promise<void> {
  if (!pageSoundEnabled()) return;
  try {
    context ??= new AudioContext();
    const audio = context;
    if (audio.state === "suspended") await audio.resume();
    if (audio.state !== "running") return;
    const now = audio.currentTime;
    const master = audio.createGain();
    master.gain.value = 0.9;
    master.connect(audio.destination);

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

    body.onended = () => master.disconnect();
  } catch {
    // Audio is optional; unsupported or blocked contexts must not affect navigation.
  }
}
