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
 * Contemplative 16-bar library nocturne in F major / D minor (approx. 66 BPM, 3/4 waltz pulse).
 * Designed to loop seamlessly with soft, airy arpeggios and a quiet singing melody.
 */
const BEAT = 60 / 66; // ~0.909s per quarter note
const BAR = BEAT * 3; // ~2.727s per bar (3/4)

export const PIANO_LOOP_DURATION_SEC = BAR * 8; // ~21.82s calm seamless cycle

// Each bar: bass/chord arpeggio (left hand) + sparse lyrical melody (right hand)
interface BarPattern {
  left: number[]; // 3 or 6 eighth/quarter notes across the 3-beat measure
  melody: Array<{ beatOffset: number; midi: number; durationBeats: number; velocity: number }>;
}

const PROGRESSION: BarPattern[] = [
  // Bar 1: Fmaj7 (luminous, inviting)
  {
    left: [53, 60, 64, 60, 69, 60],
    melody: [{ beatOffset: 0, midi: 76, durationBeats: 2.5, velocity: 0.42 }],
  },
  // Bar 2: Dm9 (reflective, warm)
  {
    left: [50, 57, 60, 64, 60, 57],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.38 },
      { beatOffset: 1.5, midi: 72, durationBeats: 1.5, velocity: 0.32 },
    ],
  },
  // Bar 3: Bbmaj7 (open horizon)
  {
    left: [46, 53, 57, 62, 57, 53],
    melody: [{ beatOffset: 0, midi: 74, durationBeats: 2.6, velocity: 0.4 }],
  },
  // Bar 4: C6add9 (gentle suspension)
  {
    left: [48, 55, 62, 64, 62, 55],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 1.6, velocity: 0.36 },
      { beatOffset: 2.0, midi: 69, durationBeats: 1.0, velocity: 0.3 },
    ],
  },
  // Bar 5: Fmaj7 (returning with tender top voice)
  {
    left: [53, 60, 64, 69, 64, 60],
    melody: [
      { beatOffset: 0, midi: 77, durationBeats: 1.5, velocity: 0.42 },
      { beatOffset: 1.5, midi: 76, durationBeats: 1.5, velocity: 0.34 },
    ],
  },
  // Bar 6: Am7 (quiet hush)
  {
    left: [45, 52, 55, 60, 55, 52],
    melody: [{ beatOffset: 0, midi: 72, durationBeats: 2.6, velocity: 0.38 }],
  },
  // Bar 7: Gm9 (soft wonder)
  {
    left: [43, 50, 53, 58, 62, 58],
    melody: [
      { beatOffset: 0, midi: 74, durationBeats: 1.5, velocity: 0.35 },
      { beatOffset: 1.5, midi: 70, durationBeats: 1.5, velocity: 0.3 },
    ],
  },
  // Bar 8: C9sus4 -> resolve softly back into Fmaj7
  {
    left: [48, 55, 58, 62, 64, 60],
    melody: [
      { beatOffset: 0, midi: 72, durationBeats: 2.0, velocity: 0.36 },
      { beatOffset: 2.0, midi: 74, durationBeats: 1.0, velocity: 0.28 },
    ],
  },
];

function buildPianoScore(): PianoNoteEvent[] {
  const events: PianoNoteEvent[] = [];

  PROGRESSION.forEach((bar, barIndex) => {
    const barStart = barIndex * BAR;
    const step = BAR / bar.left.length;

    bar.left.forEach((midi, idx) => {
      // Slightly soften inner arpeggio notes for a human felt-piano touch
      const isDownbeat = idx === 0;
      events.push({
        time: Number((barStart + idx * step).toFixed(4)),
        midi,
        duration: isDownbeat ? 3.4 : 2.35,
        velocity: isDownbeat ? 0.32 : idx % 2 === 0 ? 0.21 : 0.17,
      });
    });

    bar.melody.forEach((note) => {
      events.push({
        time: Number((barStart + note.beatOffset * BEAT).toFixed(4)),
        midi: note.midi,
        duration: Math.max(1.8, note.durationBeats * BEAT * 1.45),
        velocity: note.velocity,
      });
    });
  });

  return events.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

export const PIANO_SCORE_EVENTS: PianoNoteEvent[] = buildPianoScore();
