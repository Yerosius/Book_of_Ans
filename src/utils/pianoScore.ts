export interface PianoNoteEvent {
  /** Start time from beginning of loop in seconds */
  time: number;
  /** MIDI note number (60 = C4) */
  midi: number;
  /** Duration in seconds */
  duration: number;
  /** Normalized velocity 0..1 */
  velocity: number;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * 32-bar four-movement felt-piano nocturne (~90s seamless cycle at ~64 BPM, 3/4 time):
 * I. Candlelight Prelude (Bars 1-8, F major warmth)
 * II. Turning the Folio (Bars 9-16, D minor contemplation)
 * III. Starlight & Astrolabe (Bars 17-24, rising upper-register lyricism)
 * IV. Midnight Sanctuary (Bars 25-32, deep open resonance returning home)
 */
const BEAT = 60 / 64; // ~0.9375s per quarter note
const BAR = BEAT * 3; // 2.8125s per bar (3/4)

export const PIANO_BAR_COUNT = 32;
export const PIANO_LOOP_DURATION_SEC = BAR * PIANO_BAR_COUNT; // 90.0s rich seamless cycle

interface MelodyVoice {
  beatOffset: number;
  midi: number;
  durationBeats: number;
  velocity: number;
}

interface BarPattern {
  /** Warm bass & flowing broken-chord accompaniment across the 3-beat measure */
  left: number[];
  /** Optional counter-voice or bell-like upper harmonic accent */
  melody: MelodyVoice[];
  /** Subtle dynamic contour multiplier for musical phrasing across movements */
  phraseGain?: number;
}

const PROGRESSION: BarPattern[] = [
  // ─── Movement I: Candlelight Prelude (Bars 1-8) ───
  // Bar 1: Fmaj7
  {
    left: [41, 53, 60, 64, 60, 69],
    melody: [
      { beatOffset: 0, midi: 76, durationBeats: 2.2, velocity: 0.4 },
      { beatOffset: 2.0, midi: 74, durationBeats: 1.0, velocity: 0.31 },
    ],
  },
  // Bar 2: Dm9
  {
    left: [38, 50, 57, 60, 64, 57],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 1.5, velocity: 0.37 },
      { beatOffset: 1.5, midi: 69, durationBeats: 1.5, velocity: 0.31 },
    ],
  },
  // Bar 3: Bbmaj7
  {
    left: [46, 53, 57, 62, 57, 53],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 2.0, velocity: 0.39 },
      { beatOffset: 2.0, midi: 76, durationBeats: 1.0, velocity: 0.33 },
    ],
  },
  // Bar 4: C6add9
  {
    left: [48, 55, 62, 64, 62, 55],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 1.6, velocity: 0.35 },
      { beatOffset: 1.5, midi: 67, durationBeats: 1.4, velocity: 0.27 },
    ],
  },
  // Bar 5: Fmaj7/A (tender inversion)
  {
    left: [45, 53, 60, 64, 69, 64],
    melody: [
      { beatOffset: 0, midi: 77, durationBeats: 1.5, velocity: 0.42 },
      { beatOffset: 1.5, midi: 76, durationBeats: 0.75, velocity: 0.34 },
      { beatOffset: 2.25, midi: 74, durationBeats: 0.75, velocity: 0.3 },
    ],
  },
  // Bar 6: Am7
  {
    left: [45, 52, 55, 60, 64, 60],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 2.4, velocity: 0.38 },
    ],
  },
  // Bar 7: Gm9
  {
    left: [43, 50, 53, 58, 62, 58],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.36 },
      { beatOffset: 1.5, midi: 70, durationBeats: 1.5, velocity: 0.31 },
    ],
  },
  // Bar 8: C13sus4 -> gentle cadence
  {
    left: [48, 55, 58, 62, 64, 60],
    melody: [
      { beatOffset: 0, midi: 69, durationBeats: 1.5, velocity: 0.33 },
      { beatOffset: 1.5, midi: 72, durationBeats: 1.5, velocity: 0.29 },
    ],
  },

  // ─── Movement II: Turning the Folio (Bars 9-16) ───
  // Bar 9: Dm11
  {
    left: [38, 50, 55, 57, 60, 64],
    melody: [
      { beatOffset: 0, midi: 69, durationBeats: 1.0, velocity: 0.36 },
      { beatOffset: 1.0, midi: 74, durationBeats: 1.0, velocity: 0.41 },
      { beatOffset: 2.0, midi: 76, durationBeats: 1.0, velocity: 0.37 },
    ],
    phraseGain: 1.04,
  },
  // Bar 10: Am7/C
  {
    left: [48, 52, 55, 60, 64, 60],
    melody: [
      { beatOffset: 0, midi: 77, durationBeats: 1.75, velocity: 0.43 },
      { beatOffset: 2.0, midi: 76, durationBeats: 1.0, velocity: 0.34 },
    ],
    phraseGain: 1.04,
  },
  // Bar 11: Bbmaj9
  {
    left: [46, 53, 57, 60, 62, 69],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.41 },
      { beatOffset: 1.5, midi: 72, durationBeats: 0.75, velocity: 0.35 },
      { beatOffset: 2.25, midi: 70, durationBeats: 0.75, velocity: 0.31 },
    ],
    phraseGain: 1.06,
  },
  // Bar 12: Fmaj7/C
  {
    left: [48, 53, 57, 60, 64, 69],
    melody: [
      { beatOffset: 0, midi: 69, durationBeats: 2.5, velocity: 0.38 },
      { beatOffset: 2.0, midi: 81, durationBeats: 1.0, velocity: 0.25 },
    ],
  },
  // Bar 13: Gm9
  {
    left: [43, 50, 55, 58, 62, 65],
    melody: [
      { beatOffset: 0, midi: 79, durationBeats: 1.5, velocity: 0.42 },
      { beatOffset: 1.5, midi: 77, durationBeats: 1.5, velocity: 0.36 },
    ],
    phraseGain: 1.05,
  },
  // Bar 14: Dm7/A
  {
    left: [45, 50, 53, 57, 60, 57],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.38 },
      { beatOffset: 1.5, midi: 69, durationBeats: 1.5, velocity: 0.3 },
    ],
  },
  // Bar 15: Bbmaj7 -> C6
  {
    left: [46, 53, 58, 48, 55, 62],
    melody: [
      { beatOffset: 0, midi: 70, durationBeats: 1.5, velocity: 0.37 },
      { beatOffset: 1.5, midi: 72, durationBeats: 1.5, velocity: 0.34 },
    ],
  },
  // Bar 16: Asus4 -> A7 (poetic turn toward Movement III)
  {
    left: [45, 52, 57, 62, 61, 57],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.37 },
      { beatOffset: 1.5, midi: 73, durationBeats: 1.5, velocity: 0.33 },
    ],
  },

  // ─── Movement III: Starlight & Astrolabe (Bars 17-24) ───
  // Bar 17: Dm9 (soaring upper octave voice)
  {
    left: [38, 50, 57, 60, 64, 69],
    melody: [
      { beatOffset: 0, midi: 81, durationBeats: 2.0, velocity: 0.45 },
      { beatOffset: 2.0, midi: 79, durationBeats: 1.0, velocity: 0.37 },
    ],
    phraseGain: 1.08,
  },
  // Bar 18: Bbmaj7#11
  {
    left: [46, 53, 57, 62, 64, 69],
    melody: [
      { beatOffset: 0, midi: 77, durationBeats: 1.5, velocity: 0.44 },
      { beatOffset: 1.5, midi: 76, durationBeats: 1.5, velocity: 0.38 },
    ],
    phraseGain: 1.08,
  },
  // Bar 19: C/E -> Fmaj7
  {
    left: [40, 48, 55, 60, 64, 67],
    melody: [
      { beatOffset: 0, midi: 79, durationBeats: 1.5, velocity: 0.46 },
      { beatOffset: 1.5, midi: 84, durationBeats: 1.5, velocity: 0.42 },
    ],
    phraseGain: 1.1,
  },
  // Bar 20: Fmaj9 (luminous high summit)
  {
    left: [41, 53, 60, 64, 67, 69],
    melody: [
      { beatOffset: 0, midi: 81, durationBeats: 2.25, velocity: 0.44 },
      { beatOffset: 2.25, midi: 77, durationBeats: 0.75, velocity: 0.35 },
    ],
    phraseGain: 1.06,
  },
  // Bar 21: Gm11
  {
    left: [43, 50, 58, 60, 62, 65],
    melody: [
      { beatOffset: 0, midi: 79, durationBeats: 1.5, velocity: 0.42 },
      { beatOffset: 1.5, midi: 77, durationBeats: 0.75, velocity: 0.36 },
      { beatOffset: 2.25, midi: 74, durationBeats: 0.75, velocity: 0.32 },
    ],
  },
  // Bar 22: Am7
  {
    left: [45, 52, 55, 60, 64, 67],
    melody: [
      { beatOffset: 0, midi: 76, durationBeats: 2.0, velocity: 0.39 },
      { beatOffset: 2.0, midi: 72, durationBeats: 1.0, velocity: 0.32 },
    ],
  },
  // Bar 23: Ebmaj7 (unexpected warm moonlit color)
  {
    left: [39, 51, 55, 58, 62, 67],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.38 },
      { beatOffset: 1.5, midi: 79, durationBeats: 1.5, velocity: 0.35 },
    ],
  },
  // Bar 24: C9sus4 (soft breath before closing stillness)
  {
    left: [48, 55, 58, 62, 65, 62],
    melody: [
      { beatOffset: 0, midi: 77, durationBeats: 1.5, velocity: 0.35 },
      { beatOffset: 1.5, midi: 76, durationBeats: 1.5, velocity: 0.3 },
    ],
    phraseGain: 0.96,
  },

  // ─── Movement IV: Midnight Sanctuary (Bars 25-32) ───
  // Bar 25: Fmaj7 (wide open quiet)
  {
    left: [41, 48, 57, 64, 69, 60],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 2.5, velocity: 0.34 },
    ],
    phraseGain: 0.92,
  },
  // Bar 26: Dm9
  {
    left: [38, 45, 53, 60, 64, 57],
    melody: [
      { beatOffset: 0, midi: 76, durationBeats: 1.5, velocity: 0.33 },
      { beatOffset: 1.5, midi: 74, durationBeats: 1.5, velocity: 0.28 },
    ],
    phraseGain: 0.92,
  },
  // Bar 27: Bbmaj7/F
  {
    left: [41, 50, 53, 57, 62, 58],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 2.0, velocity: 0.33 },
      { beatOffset: 2.0, midi: 70, durationBeats: 1.0, velocity: 0.26 },
    ],
    phraseGain: 0.9,
  },
  // Bar 28: C7add9/G
  {
    left: [43, 48, 55, 62, 64, 58],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 1.75, velocity: 0.32 },
      { beatOffset: 2.0, midi: 69, durationBeats: 1.0, velocity: 0.25 },
    ],
    phraseGain: 0.9,
  },
  // Bar 29: Dm7 -> F/C
  {
    left: [38, 50, 57, 48, 57, 60],
    melody: [
      { beatOffset: 0, midi: 77, durationBeats: 1.5, velocity: 0.35 },
      { beatOffset: 1.5, midi: 76, durationBeats: 1.5, velocity: 0.29 },
    ],
    phraseGain: 0.92,
  },
  // Bar 30: Gm7
  {
    left: [43, 50, 55, 58, 62, 58],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.32 },
      { beatOffset: 1.5, midi: 72, durationBeats: 1.5, velocity: 0.27 },
    ],
    phraseGain: 0.88,
  },
  // Bar 31: C9sus4 -> C7 (gentle sighing suspension)
  {
    left: [48, 55, 58, 62, 64, 60],
    melody: [
      { beatOffset: 0, midi: 70, durationBeats: 1.5, velocity: 0.3 },
      { beatOffset: 1.5, midi: 69, durationBeats: 1.5, velocity: 0.25 },
    ],
    phraseGain: 0.86,
  },
  // Bar 32: Fadd9 (tender open cadence leading smoothly back to Bar 1)
  {
    left: [41, 48, 55, 57, 60, 64],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 2.2, velocity: 0.32 },
      { beatOffset: 2.0, midi: 81, durationBeats: 1.1, velocity: 0.22 },
    ],
    phraseGain: 0.85,
  },
];

function buildPianoScore(): PianoNoteEvent[] {
  const events: PianoNoteEvent[] = [];

  PROGRESSION.forEach((bar, barIndex) => {
    const barStart = barIndex * BAR;
    const step = BAR / bar.left.length;
    const gain = bar.phraseGain ?? 1;

    bar.left.forEach((midi, idx) => {
      const isDownbeat = idx === 0;
      // Subtle expressive micro-rubato on inner accompaniment beats
      const rubato = isDownbeat ? 0 : Math.sin(barIndex * 0.9 + idx * 1.1) * 0.014;
      const time = Math.max(0, Math.min(PIANO_LOOP_DURATION_SEC - 0.05, barStart + idx * step + rubato));
      const baseVel = isDownbeat ? 0.31 : idx === 3 ? 0.22 : idx % 2 === 0 ? 0.19 : 0.15;

      events.push({
        time: Number(time.toFixed(4)),
        midi,
        duration: isDownbeat ? 3.8 : 2.55,
        velocity: Number(Math.min(0.95, Math.max(0.08, baseVel * gain)).toFixed(4)),
      });
    });

    bar.melody.forEach((note, mIdx) => {
      const rubato = note.beatOffset === 0 ? 0.008 : Math.cos(barIndex + mIdx) * 0.012;
      const time = Math.max(
        0,
        Math.min(PIANO_LOOP_DURATION_SEC - 0.05, barStart + note.beatOffset * BEAT + rubato),
      );
      events.push({
        time: Number(time.toFixed(4)),
        midi: note.midi,
        duration: Math.max(1.9, Number((note.durationBeats * BEAT * 1.55).toFixed(4))),
        velocity: Number(Math.min(0.95, Math.max(0.08, note.velocity * gain)).toFixed(4)),
      });
    });
  });

  return events.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

export const PIANO_SCORE_EVENTS: PianoNoteEvent[] = buildPianoScore();
