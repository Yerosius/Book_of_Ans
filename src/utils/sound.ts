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
