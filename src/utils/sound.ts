let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  return sharedCtx;
}

/**
 * Synthesizes a quiet, tactile paper page-turn rustle via filtered white noise.
 * Fails silently when autoplay policy or environment blocks Web Audio.
 */
export function playPageFlipSound(burstCount = 3): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime;
    for (let i = 0; i < burstCount; i += 1) {
      const start = now + i * 0.21;
      const duration = 0.16;
      const sampleCount = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let s = 0; s < sampleCount; s += 1) {
        const progress = s / sampleCount;
        const envelope = Math.sin(progress * Math.PI) * (1 - progress * 0.35);
        data[s] = (Math.random() * 2 - 1) * envelope;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 + i * 260, start);
      filter.frequency.exponentialRampToValueAtTime(750, start + duration);
      filter.Q.setValueAtTime(1.1, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(start);
    }
  } catch {
    // Gracefully skip audio in restricted environments
  }
}

function resumeContext(ctx: AudioContext): void {
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => undefined);
  }
}

/**
 * Synthesizes realistic burning paper audio: corner ignition whoosh,
 * warm low convection rumble, and scattered dry cellulose crackles/pops.
 */
export function playPaperBurnSound(durationMs = 2150, dualPage = false): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    resumeContext(ctx);

    const now = ctx.currentTime;
    const totalSec = Math.max(0.8, durationMs / 1000 + 0.35);
    const sampleRate = ctx.sampleRate;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(dualPage ? 0.92 : 0.78, now);
    masterGain.connect(ctx.destination);

    // 1. Ignition flare whoosh at bottom-right corner
    const whooshDur = 0.42;
    const whooshSamples = Math.floor(sampleRate * whooshDur);
    const whooshBuf = ctx.createBuffer(1, whooshSamples, sampleRate);
    const wData = whooshBuf.getChannelData(0);
    for (let i = 0; i < whooshSamples; i += 1) {
      const p = i / whooshSamples;
      const env = Math.sin(p * Math.PI) * Math.pow(1 - p, 0.75);
      wData[i] = (Math.random() * 2 - 1) * env;
    }
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = whooshBuf;
    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.frequency.setValueAtTime(340, now);
    whooshFilter.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    whooshFilter.frequency.exponentialRampToValueAtTime(380, now + whooshDur);
    whooshFilter.Q.setValueAtTime(1.4, now);
    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, now);
    whooshGain.gain.linearRampToValueAtTime(0.16, now + 0.08);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, now + whooshDur);
    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(masterGain);
    whooshSrc.start(now);

    // 2. Sustained warm draft & flame roar (brown-weighted noise with slow breathing modulation)
    const bodySamples = Math.floor(sampleRate * totalSec);
    const bodyBuf = ctx.createBuffer(1, bodySamples, sampleRate);
    const bData = bodyBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bodySamples; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.055 * white) / 1.055;
      // Add subtle airy fizz on top of warm flame body
      bData[i] = lastOut * 2.4 + white * 0.14;
    }
    const bodySrc = ctx.createBufferSource();
    bodySrc.buffer = bodyBuf;
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(420, now);
    bodyFilter.frequency.linearRampToValueAtTime(760, now + totalSec * 0.42);
    bodyFilter.frequency.exponentialRampToValueAtTime(240, now + totalSec);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.11, now + 0.22);
    bodyGain.gain.linearRampToValueAtTime(0.14, now + totalSec * 0.48);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + totalSec);

    // Subtle organic flame draft LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(4.7, now);
    lfoGain.gain.setValueAtTime(0.025, now);
    lfo.connect(lfoGain);
    lfoGain.connect(bodyGain.gain);
    lfo.start(now);
    lfo.stop(now + totalSec + 0.05);

    bodySrc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(masterGain);
    bodySrc.start(now);

    // 3. Scattered dry cellulose crackles & ember pops
    const crackleCount = dualPage ? 34 : 22;
    for (let c = 0; c < crackleCount; c += 1) {
      const bias = Math.random();
      const offset = 0.08 + bias * (totalSec - 0.35);
      const t = now + offset;
      const popDur = 0.014 + Math.random() * 0.028;
      const popSamples = Math.max(64, Math.floor(sampleRate * popDur));
      const popBuf = ctx.createBuffer(1, popSamples, sampleRate);
      const pData = popBuf.getChannelData(0);
      for (let s = 0; s < popSamples; s += 1) {
        const decay = Math.pow(1 - s / popSamples, 2.2);
        pData[s] = (Math.random() * 2 - 1) * decay;
      }

      const popSrc = ctx.createBufferSource();
      popSrc.buffer = popBuf;
      const popFilter = ctx.createBiquadFilter();
      popFilter.type = 'bandpass';
      popFilter.frequency.setValueAtTime(1750 + Math.random() * 3400, t);
      popFilter.Q.setValueAtTime(1.8 + Math.random() * 2.4, t);

      const envPeak = Math.sin(Math.min(1, offset / totalSec) * Math.PI);
      const popGain = ctx.createGain();
      const amp = (0.045 + Math.random() * 0.095) * (0.4 + 0.6 * envPeak);
      popGain.gain.setValueAtTime(amp, t);
      popGain.gain.exponentialRampToValueAtTime(0.0001, t + popDur);

      popSrc.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(masterGain);
      popSrc.start(t);
    }
  } catch {
    // Gracefully skip audio in restricted environments
  }
}

/**
 * Synthesizes authentic physical bookmark foley (no synthetic chimes):
 * - Adding: woven silk ribbon sliding smoothly across cotton rag paper,
 *   fine paper-edge friction, and a soft damped fingertip press to settle it.
 * - Removing: dry sliding draw-out whisper sweeping downward, finishing with
 *   a light crisp flick as the ribbon clears the page margin.
 */
export function playBookmarkSound(added: boolean): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    resumeContext(ctx);

    const now = ctx.currentTime;
    const sampleRate = ctx.sampleRate;

    if (added) {
      // 1. Subtle woven silk sliding onto textured cotton paper (upward velocity grain)
      const slideDur = 0.14;
      const slideSamples = Math.floor(sampleRate * slideDur);
      const slideBuf = ctx.createBuffer(1, slideSamples, sampleRate);
      const sData = slideBuf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < slideSamples; i += 1) {
        const p = i / slideSamples;
        const white = Math.random() * 2 - 1;
        // Slight pink tilt for silky softness rather than harsh hiss
        prev = (prev + 0.18 * white) / 1.18;
        const weaveRipple = 0.8 + 0.2 * Math.sin(p * Math.PI * 19);
        const env = Math.sin(p * Math.PI) * Math.pow(1 - p * 0.28, 0.8);
        sData[i] = (prev * 1.9 + white * 0.25) * env * weaveRipple;
      }

      const slideSrc = ctx.createBufferSource();
      slideSrc.buffer = slideBuf;
      const slideFilter = ctx.createBiquadFilter();
      slideFilter.type = 'bandpass';
      slideFilter.frequency.setValueAtTime(1450, now);
      slideFilter.frequency.exponentialRampToValueAtTime(3100, now + slideDur * 0.72);
      slideFilter.frequency.exponentialRampToValueAtTime(2200, now + slideDur);
      slideFilter.Q.setValueAtTime(2.1, now);

      const slideGain = ctx.createGain();
      slideGain.gain.setValueAtTime(0.0001, now);
      slideGain.gain.linearRampToValueAtTime(0.11, now + 0.03);
      slideGain.gain.exponentialRampToValueAtTime(0.0001, now + slideDur);

      slideSrc.connect(slideFilter);
      slideFilter.connect(slideGain);
      slideGain.connect(ctx.destination);
      slideSrc.start(now);

      // 2. Micro paper-edge grain ticks as ribbon rubs past page fibers
      const tickOffsets = [0.025, 0.058, 0.089];
      tickOffsets.forEach((off, idx) => {
        const t = now + off;
        const dur = 0.016;
        const n = Math.max(64, Math.floor(sampleRate * dur));
        const buf = ctx.createBuffer(1, n, sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < n; i += 1) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(3400 + idx * 520, t);
        hp.Q.setValueAtTime(2.6, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.032, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(hp);
        hp.connect(g);
        g.connect(ctx.destination);
        src.start(t);
      });

      // 3. Soft damped fingertip pat/tuck settling the ribbon into the gutter
      const tapTime = now + 0.11;
      const tapDur = 0.065;
      const tapSamples = Math.floor(sampleRate * tapDur);
      const tapBuf = ctx.createBuffer(1, tapSamples, sampleRate);
      const tData = tapBuf.getChannelData(0);
      for (let i = 0; i < tapSamples; i += 1) {
        const p = i / tapSamples;
        tData[i] = (Math.random() * 2 - 1) * Math.pow(1 - p, 2.6);
      }
      const tapSrc = ctx.createBufferSource();
      tapSrc.buffer = tapBuf;
      const tapFilter = ctx.createBiquadFilter();
      tapFilter.type = 'lowpass';
      tapFilter.frequency.setValueAtTime(420, tapTime);
      tapFilter.frequency.exponentialRampToValueAtTime(130, tapTime + tapDur);
      const tapGain = ctx.createGain();
      tapGain.gain.setValueAtTime(0.14, tapTime);
      tapGain.gain.exponentialRampToValueAtTime(0.0001, tapTime + tapDur);
      tapSrc.connect(tapFilter);
      tapFilter.connect(tapGain);
      tapGain.connect(ctx.destination);
      tapSrc.start(tapTime);

      // Tiny muted table/paper-block weight resonance (non-pitched damped impulse)
      const thumpOsc = ctx.createOscillator();
      thumpOsc.type = 'sine';
      thumpOsc.frequency.setValueAtTime(112, tapTime);
      thumpOsc.frequency.exponentialRampToValueAtTime(58, tapTime + 0.055);
      const thumpGain = ctx.createGain();
      thumpGain.gain.setValueAtTime(0.0001, tapTime);
      thumpGain.gain.linearRampToValueAtTime(0.065, tapTime + 0.005);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, tapTime + 0.06);
      thumpOsc.connect(thumpGain);
      thumpGain.connect(ctx.destination);
      thumpOsc.start(tapTime);
      thumpOsc.stop(tapTime + 0.07);
    } else {
      // Removing: draw silk ribbon gently out from between the pages
      const pullDur = 0.16;
      const pullSamples = Math.floor(sampleRate * pullDur);
      const pullBuf = ctx.createBuffer(1, pullSamples, sampleRate);
      const pData = pullBuf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < pullSamples; i += 1) {
        const p = i / pullSamples;
        const white = Math.random() * 2 - 1;
        prev = (prev + 0.16 * white) / 1.16;
        // Speeds up slightly as the ribbon slips free
        const env = Math.pow(p, 0.48) * Math.pow(1 - p, 0.72);
        const grain = 0.84 + 0.16 * Math.cos(p * Math.PI * 15);
        pData[i] = (prev * 1.85 + white * 0.28) * env * grain;
      }

      const pullSrc = ctx.createBufferSource();
      pullSrc.buffer = pullBuf;
      const pullFilter = ctx.createBiquadFilter();
      pullFilter.type = 'bandpass';
      pullFilter.frequency.setValueAtTime(3000, now);
      pullFilter.frequency.exponentialRampToValueAtTime(1250, now + pullDur);
      pullFilter.Q.setValueAtTime(1.8, now);

      const pullGain = ctx.createGain();
      pullGain.gain.setValueAtTime(0.0001, now);
      pullGain.gain.linearRampToValueAtTime(0.1, now + 0.035);
      pullGain.gain.exponentialRampToValueAtTime(0.0001, now + pullDur);

      pullSrc.connect(pullFilter);
      pullFilter.connect(pullGain);
      pullGain.connect(ctx.destination);
      pullSrc.start(now);

      // Faint crisp paper-lip release snap as ribbon tip clears the edge
      const snapTime = now + 0.115;
      const snapDur = 0.024;
      const snapSamples = Math.max(64, Math.floor(sampleRate * snapDur));
      const snapBuf = ctx.createBuffer(1, snapSamples, sampleRate);
      const spData = snapBuf.getChannelData(0);
      for (let i = 0; i < snapSamples; i += 1) {
        spData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / snapSamples, 2.2);
      }
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = snapBuf;
      const snapFilter = ctx.createBiquadFilter();
      snapFilter.type = 'bandpass';
      snapFilter.frequency.setValueAtTime(2700, snapTime);
      snapFilter.Q.setValueAtTime(2.0, snapTime);
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.048, snapTime);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, snapTime + snapDur);
      snapSrc.connect(snapFilter);
      snapFilter.connect(snapGain);
      snapGain.connect(ctx.destination);
      snapSrc.start(snapTime);
    }
  } catch {
    // Gracefully skip audio in restricted environments
  }
}

/**
 * Synthesizes opening a heavy antique leather hardcover tome:
 * soft stitched-spine creak, muted board lift, and a faint air draw.
 */
export function playLeatherCoverOpenSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    resumeContext(ctx);

    const now = ctx.currentTime;

    // 1. Subtle leather spine flex / creak (warm low-mid resonant friction)
    const creakDur = 0.28;
    const creakSamples = Math.floor(ctx.sampleRate * creakDur);
    const creakBuf = ctx.createBuffer(1, creakSamples, ctx.sampleRate);
    const cData = creakBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < creakSamples; i += 1) {
      const p = i / creakSamples;
      const white = Math.random() * 2 - 1;
      last = (last + 0.09 * white) / 1.09;
      // Gentle grain ripple like taut leather bending over sewn binding
      const ripple = 0.72 + 0.28 * Math.sin(p * Math.PI * 11);
      cData[i] = last * 2.2 * Math.sin(p * Math.PI) * ripple;
    }
    const cSrc = ctx.createBufferSource();
    cSrc.buffer = creakBuf;
    const cFilter = ctx.createBiquadFilter();
    cFilter.type = 'bandpass';
    cFilter.frequency.setValueAtTime(210, now);
    cFilter.frequency.exponentialRampToValueAtTime(380, now + 0.12);
    cFilter.frequency.exponentialRampToValueAtTime(250, now + creakDur);
    cFilter.Q.setValueAtTime(2.6, now);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.0001, now);
    cGain.gain.linearRampToValueAtTime(0.14, now + 0.06);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + creakDur);
    cSrc.connect(cFilter);
    cFilter.connect(cGain);
    cGain.connect(ctx.destination);
    cSrc.start(now);

    // 2. Soft low-end hardcover board lift & rest against walnut table
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(108, now + 0.14);
    thumpOsc.frequency.exponentialRampToValueAtTime(52, now + 0.34);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, now + 0.14);
    thumpGain.gain.linearRampToValueAtTime(0.095, now + 0.165);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(ctx.destination);
    thumpOsc.start(now + 0.14);
    thumpOsc.stop(now + 0.4);

    // 3. Soft heavy cotton-paper fan right as the cover opens
    const fanStart = now + 0.19;
    const fanDur = 0.24;
    const fanSamples = Math.floor(ctx.sampleRate * fanDur);
    const fanBuf = ctx.createBuffer(1, fanSamples, ctx.sampleRate);
    const fData = fanBuf.getChannelData(0);
    for (let i = 0; i < fanSamples; i += 1) {
      const p = i / fanSamples;
      fData[i] = (Math.random() * 2 - 1) * Math.sin(p * Math.PI) * (1 - p * 0.25);
    }
    const fSrc = ctx.createBufferSource();
    fSrc.buffer = fanBuf;
    const fFilter = ctx.createBiquadFilter();
    fFilter.type = 'bandpass';
    fFilter.frequency.setValueAtTime(980, fanStart);
    fFilter.frequency.exponentialRampToValueAtTime(540, fanStart + fanDur);
    fFilter.Q.setValueAtTime(0.95, fanStart);
    const fGain = ctx.createGain();
    fGain.gain.setValueAtTime(0.0001, fanStart);
    fGain.gain.linearRampToValueAtTime(0.065, fanStart + 0.05);
    fGain.gain.exponentialRampToValueAtTime(0.0001, fanStart + fanDur);
    fSrc.connect(fFilter);
    fFilter.connect(fGain);
    fGain.connect(ctx.destination);
    fSrc.start(fanStart);
  } catch {
    // Gracefully skip audio in restricted environments
  }
}

/**
 * Synthesizes closing a heavy leather-bound hardcover tome:
 * descending compressed-air whoosh followed by a warm weighted leather thud.
 */
export function playLeatherCoverCloseSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    resumeContext(ctx);

    const now = ctx.currentTime;

    // 1. Air cushion pushed out between the heavy cover & pages
    const airDur = 0.22;
    const airSamples = Math.floor(ctx.sampleRate * airDur);
    const airBuf = ctx.createBuffer(1, airSamples, ctx.sampleRate);
    const aData = airBuf.getChannelData(0);
    for (let i = 0; i < airSamples; i += 1) {
      const p = i / airSamples;
      aData[i] = (Math.random() * 2 - 1) * Math.pow(p, 0.8) * Math.pow(1 - p, 0.65);
    }
    const aSrc = ctx.createBufferSource();
    aSrc.buffer = airBuf;
    const aFilter = ctx.createBiquadFilter();
    aFilter.type = 'lowpass';
    aFilter.frequency.setValueAtTime(640, now);
    aFilter.frequency.exponentialRampToValueAtTime(190, now + airDur);
    const aGain = ctx.createGain();
    aGain.gain.setValueAtTime(0.0001, now);
    aGain.gain.linearRampToValueAtTime(0.11, now + 0.09);
    aGain.gain.exponentialRampToValueAtTime(0.0001, now + airDur);
    aSrc.connect(aFilter);
    aFilter.connect(aGain);
    aGain.connect(ctx.destination);
    aSrc.start(now);

    // 2. Weighted leather-board impact thump onto the page block
    const hitTime = now + 0.16;
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(118, hitTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(42, hitTime + 0.19);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, hitTime);
    bodyGain.gain.linearRampToValueAtTime(0.24, hitTime + 0.008);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, hitTime + 0.24);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(hitTime);
    bodyOsc.stop(hitTime + 0.26);

    // 3. Muted dull leather slap texture at the moment of contact
    const slapDur = 0.075;
    const slapSamples = Math.floor(ctx.sampleRate * slapDur);
    const slapBuf = ctx.createBuffer(1, slapSamples, ctx.sampleRate);
    const sData = slapBuf.getChannelData(0);
    for (let i = 0; i < slapSamples; i += 1) {
      const p = i / slapSamples;
      sData[i] = (Math.random() * 2 - 1) * Math.pow(1 - p, 2.4);
    }
    const sSrc = ctx.createBufferSource();
    sSrc.buffer = slapBuf;
    const sFilter = ctx.createBiquadFilter();
    sFilter.type = 'lowpass';
    sFilter.frequency.setValueAtTime(480, hitTime);
    sFilter.frequency.exponentialRampToValueAtTime(150, hitTime + slapDur);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.18, hitTime);
    sGain.gain.exponentialRampToValueAtTime(0.0001, hitTime + slapDur);
    sSrc.connect(sFilter);
    sFilter.connect(sGain);
    sGain.connect(ctx.destination);
    sSrc.start(hitTime);
  } catch {
    // Gracefully skip audio in restricted environments
  }
}
