type SoundGroup = "page" | "feedback";

let context: AudioContext | undefined;
let resume: Promise<void> | undefined;
const playing = new Map<SoundGroup, GainNode>();

async function runningContext(): Promise<AudioContext | undefined> {
  if (!context || context.state === "closed") context = new AudioContext();
  const audio = context;
  if (audio.state === "suspended") {
    resume ??= audio.resume().finally(() => { resume = undefined; });
    await resume;
  }
  return audio.state === "running" ? audio : undefined;
}

export async function playSound(
  group: SoundGroup,
  enabled: () => boolean,
  schedule?: (audio: AudioContext, output: GainNode, now: number) => AudioScheduledSourceNode,
): Promise<void> {
  if (!enabled()) return;
  let output: GainNode | undefined;
  try {
    const audio = await runningContext();
    if (!audio || !schedule || !enabled()) return;
    const now = audio.currentTime;
    output = audio.createGain();
    output.connect(audio.destination);
    const lastSource = schedule(audio, output, now);
    lastSource.onended = () => {
      output?.disconnect();
      if (playing.get(group) === output) playing.delete(group);
    };

    // Let a new action take precedence over a ringing or rustling tail.
    const previous = playing.get(group);
    if (previous?.context === audio) {
      previous.gain.setValueAtTime(1, now);
      previous.gain.linearRampToValueAtTime(0, now + 0.015);
    }
    playing.set(group, output);
  } catch {
    output?.disconnect();
    // A blocked or unavailable audio device cannot interfere with the action.
  }
}
