/**
 * Sound effects, synthesised with Web Audio — no audio files, nothing to download.
 */
export type SoundName = 'complete' | 'levelUp' | 'undo';

const SCORES: Record<SoundName, { notes: number[]; step: number; length: number }> = {
  complete: { notes: [659.25, 987.77], step: 0.09, length: 0.22 },
  levelUp: { notes: [523.25, 659.25, 783.99, 1046.5], step: 0.11, length: 0.5 },
  undo: { notes: [440, 329.63], step: 0.09, length: 0.2 },
};

let context: AudioContext | null = null;

export function playSound(name: SoundName, volume: number): void {
  if (volume <= 0 || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const score = SCORES[name];
    const start = context.currentTime + 0.01;
    score.notes.forEach((frequency, index) => {
      const at = start + index * score.step;
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * 0.25), at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + score.length);
      oscillator.connect(gain).connect(context!.destination);
      oscillator.start(at);
      oscillator.stop(at + score.length + 0.02);
    });
  } catch {
    // Audio is a nicety; never let it break an action.
  }
}
