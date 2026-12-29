import test from 'node:test';
import assert from 'node:assert/strict';
import {
  midiToFreq,
  PIANO_LOOP_DURATION_SEC,
  PIANO_SCORE_EVENTS,
} from './pianoScore';

test('midiToFreq computes accurate standard concert pitch frequencies', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 0.001);
  assert.ok(Math.abs(midiToFreq(60) - 261.6256) < 0.01);
  assert.ok(Math.abs(midiToFreq(57) - 220) < 0.001);
});

test('PIANO_SCORE_EVENTS contains sorted valid notes fitting inside loop duration', () => {
  assert.ok(PIANO_SCORE_EVENTS.length >= 40, 'score should have a rich multi-bar arrangement');
  assert.ok(PIANO_LOOP_DURATION_SEC > 15 && PIANO_LOOP_DURATION_SEC < 40);

  for (let i = 0; i < PIANO_SCORE_EVENTS.length; i += 1) {
    const ev = PIANO_SCORE_EVENTS[i];
    assert.ok(ev.time >= 0 && ev.time < PIANO_LOOP_DURATION_SEC);
    assert.ok(ev.midi >= 36 && ev.midi <= 96);
    assert.ok(ev.duration > 0);
    assert.ok(ev.velocity > 0 && ev.velocity <= 1);
    if (i > 0) {
      assert.ok(ev.time >= PIANO_SCORE_EVENTS[i - 1].time, 'score events must be sorted by onset time');
    }
  }
});
