import {
  midiToFreq,
  PIANO_LOOP_DURATION_SEC,
  PIANO_SCORE_EVENTS,
  type PianoNoteEvent,
} from './pianoScore';

let pianoCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let reverbNode: ConvolverNode | null = null;
let schedulerTimer: number | null = null;
let isPlaying = false;
let nextNoteIndex = 0;
let loopStartTime = 0;

function getOrCreateContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!pianoCtx) {
    pianoCtx = new AudioCtx();
  }
  return pianoCtx;
}

/**
 * Generates a warm, intimate wooden-study impulse response for subtle natural piano resonance.
 */
function buildHallImpulse(ctx: AudioContext, seconds = 2.4, decay = 2.6): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      const env = Math.pow(1 - i / length, decay);
      // Light low-pass smoothing for warm wooden absorption
      const raw = (Math.random() * 2 - 1) * env;
      channelData[i] = i > 0 ? channelData[i - 1] * 0.62 + raw * 0.38 : raw;
    }
  }
  return impulse;
}

function ensureAudioGraph(ctx: AudioContext): { master: GainNode; reverb: ConvolverNode } {
  if (!masterGain) {
    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.28, ctx.currentTime);
    masterGain.connect(ctx.destination);
  }
  if (!reverbNode) {
    reverbNode = ctx.createConvolver();
    reverbNode.buffer = buildHallImpulse(ctx);
    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.42, ctx.currentTime);
    reverbNode.connect(wetGain);
    wetGain.connect(masterGain);
  }
  return { master: masterGain, reverb: reverbNode };
}

/**
 * Synthesizes one soft felt grand-piano note with unison detuning, harmonics, and velocity-mapped filter decay.
 */
function triggerPianoNote(ctx: AudioContext, note: PianoNoteEvent, when: number): void {
  const { master, reverb } = ensureAudioGraph(ctx);
  const freq = midiToFreq(note.midi);
  const vel = Math.min(Math.max(note.velocity, 0.05), 1);

  const noteGain = ctx.createGain();
  noteGain.gain.setValueAtTime(0.0001, when);
  noteGain.gain.linearRampToValueAtTime(vel * 0.24, when + 0.012);
  noteGain.gain.exponentialRampToValueAtTime(vel * 0.11, when + 0.38);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, when + note.duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const brightCutoff = Math.min(3600, freq * (3.2 + vel * 3.0));
  const warmCutoff = Math.max(420, freq * 1.45);
  filter.frequency.setValueAtTime(brightCutoff, when);
  filter.frequency.exponentialRampToValueAtTime(warmCutoff, when + Math.min(1.6, note.duration));
  filter.Q.setValueAtTime(0.65, when);

  // Three softly voiced partials emulate felt hammers hitting unison strings
  const partials: Array<{ ratio: number; detune: number; level: number; type: OscillatorType }> = [
    { ratio: 1, detune: -3, level: 0.72, type: 'triangle' },
    { ratio: 1, detune: 3, level: 0.42, type: 'sine' },
    { ratio: 2, detune: 1, level: 0.22, type: 'sine' },
    { ratio: 3, detune: -2, level: 0.07, type: 'sine' },
  ];

  const stopAt = when + note.duration + 0.08;
  partials.forEach((partial) => {
    const osc = ctx.createOscillator();
    osc.type = partial.type;
    osc.frequency.setValueAtTime(freq * partial.ratio, when);
    osc.detune.setValueAtTime(partial.detune, when);

    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(partial.level, when);

    osc.connect(pGain);
    pGain.connect(filter);
    osc.start(when);
    osc.stop(stopAt);
  });

  filter.connect(noteGain);

  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    const pan = Math.max(-0.36, Math.min(0.36, (note.midi - 62) / 42));
    panner.pan.setValueAtTime(pan, when);
    noteGain.connect(panner);
    panner.connect(master);
    panner.connect(reverb);
  } else {
    noteGain.connect(master);
    noteGain.connect(reverb);
  }
}

const LOOKAHEAD_SEC = 0.22;
const SCHEDULER_INTERVAL_MS = 75;

function scheduleAhead(): void {
  if (!isPlaying || !pianoCtx || pianoCtx.state !== 'running') return;
  const horizon = pianoCtx.currentTime + LOOKAHEAD_SEC;

  while (true) {
    const ev = PIANO_SCORE_EVENTS[nextNoteIndex];
    const targetTime = loopStartTime + ev.time;
    if (targetTime > horizon) break;

    if (targetTime >= pianoCtx.currentTime - 0.05) {
      triggerPianoNote(pianoCtx, ev, Math.max(pianoCtx.currentTime, targetTime));
    }

    nextNoteIndex += 1;
    if (nextNoteIndex >= PIANO_SCORE_EVENTS.length) {
      nextNoteIndex = 0;
      loopStartTime += PIANO_LOOP_DURATION_SEC;
    }
  }
}

export function startPianoMusic(): boolean {
  try {
    const ctx = getOrCreateContext();
    if (!ctx) return false;
    ensureAudioGraph(ctx);

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (isPlaying && masterGain) {
          masterGain.gain.cancelScheduledValues(ctx.currentTime);
          masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
          masterGain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.8);
          loopStartTime = ctx.currentTime + 0.06;
          nextNoteIndex = 0;
          scheduleAhead();
        }
      }).catch(() => undefined);
    }

    if (isPlaying) return ctx.state === 'running';
    isPlaying = true;

    if (ctx.state === 'running' && masterGain) {
      masterGain.gain.cancelScheduledValues(ctx.currentTime);
      masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.8);
      loopStartTime = ctx.currentTime + 0.06;
      nextNoteIndex = 0;
    }

    if (schedulerTimer === null) {
      schedulerTimer = window.setInterval(scheduleAhead, SCHEDULER_INTERVAL_MS);
    }
    scheduleAhead();
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function stopPianoMusic(): void {
  isPlaying = false;
  if (schedulerTimer !== null) {
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  if (pianoCtx && masterGain) {
    try {
      const now = pianoCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    } catch {
      // Ignore audio shutdown issues
    }
  }
}

export function isPianoMusicActive(): boolean {
  return isPlaying && pianoCtx?.state === 'running';
}
