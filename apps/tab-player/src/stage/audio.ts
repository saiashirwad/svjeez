import type { Note } from "@svjeez/tab";

/**
 * Shared live acoustic energy readout so the deck's vibrating audio string animates in sympathy with the strings
 * at 60fps without triggering `@effect/ui` tree re-renders.
 */
export const acousticEnergy = {
  value: 0,
};

/** Lightweight opt-in Web Audio guitar pluck synthesizer for the Reed Loom. */
export class PluckSynth {
  private ctx: AudioContext | null = null;
  private muted = true;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    const wasMuted = this.muted;
    this.muted = next;

    if (!next && wasMuted) {
      this.pluckNote(64, { string: 1, fret: 12, harmonic: true }, 0.32);
    }
  }

  pluckNote(midi: number, note: Note, durationSec: number): void {
    if (this.muted || note.tied || typeof window === "undefined") {
      return;
    }
    try {
      const AudioCtor = window.AudioContext;

      if (!AudioCtor) {
        return;
      }
      this.ctx ??= new AudioCtor();

      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      const dur = Math.max(0.18, Math.min(2.4, durationSec));
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      if (note.fret === "x") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.045);
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(420, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.055, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.06);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.07);

        return;
      }

      osc.type = note.harmonic ? "sine" : "triangle";
      const baseFreq = note.harmonic ? freq * 2 : freq;
      osc.frequency.setValueAtTime(baseFreq, now);

      if (note.bend !== undefined && note.bend > 0) {
        const target = baseFreq * Math.pow(2, (note.bend * 2) / 12);
        osc.frequency.linearRampToValueAtTime(target, now + Math.min(0.24, dur * 0.65));
      }

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(note.harmonic ? 3600 : note.ghost ? 980 : 1850, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + dur + 0.16);

      const peak = note.ghost ? 0.032 : note.harmonic ? 0.06 : 0.068;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0007, now + dur + 0.18);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.2);
    } catch {
      // Audio playback is best-effort in restricted environments.
    }
  }

  destroy(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
