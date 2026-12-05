let context: AudioContext | undefined;
let noise: AudioBuffer | undefined;

// Called only by tab clicks: no files, microphone access or native permissions.
export async function playPageTurn(): Promise<void> {
  try {
    context ??= new AudioContext();
    const audio = context;
    if (audio.state === "suspended") await audio.resume();
    if (audio.state !== "running") return;
    if (!noise) {
      noise = audio.createBuffer(
        1,
        Math.ceil(audio.sampleRate * 0.34),
        audio.sampleRate,
      );
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const now = audio.currentTime;
    for (const [offset, duration, frequency, peak] of [
      [0, 0.19, 1100, 0.1],
      [0.045, 0.23, 2200, 0.085],
      [0.13, 0.2, 1500, 0.065],
    ]) {
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      const gain = audio.createGain();
      const start = now + offset;
      source.buffer = noise;
      filter.type = "bandpass";
      filter.Q.value = 0.7;
      filter.frequency.setValueAtTime(frequency, start);
      filter.frequency.exponentialRampToValueAtTime(
        frequency * 1.65,
        start + duration * 0.4,
      );
      filter.frequency.exponentialRampToValueAtTime(
        frequency * 0.6,
        start + duration,
      );
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      source.connect(filter).connect(gain).connect(audio.destination);
      source.onended = () => {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      source.start(start);
      source.stop(start + duration);
    }
    const flap = audio.createOscillator();
    const gain = audio.createGain();
    flap.type = "sine";
    flap.frequency.setValueAtTime(130, now + 0.23);
    flap.frequency.exponentialRampToValueAtTime(55, now + 0.33);
    gain.gain.setValueAtTime(0, now + 0.23);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.245);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    flap.connect(gain).connect(audio.destination);
    flap.onended = () => {
      flap.disconnect();
      gain.disconnect();
    };
    flap.start(now + 0.23);
    flap.stop(now + 0.34);
  } catch {
    // Audio is optional; unsupported or blocked contexts must not affect navigation.
  }
}
