import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSmokeParticleColor,
  sampleCurlFlow,
  spawnCharacterSmoke,
  stepSmokeParticles,
} from './smokePhysics';

test('sampleCurlFlow produces finite bounded swirling vector components', () => {
  const f1 = sampleCurlFlow(40, 20, 0.5);
  const f2 = sampleCurlFlow(80, 60, 1.2);
  assert.ok(Number.isFinite(f1.ux) && Number.isFinite(f1.uy));
  assert.ok(Math.abs(f1.ux) <= 2 && Math.abs(f1.uy) <= 2);
  assert.notDeepEqual(f1, f2);
});

test('spawnCharacterSmoke creates glyph, smoke puffs, and embers at the deleted character origin', () => {
  let seq = 1;
  const spawned = spawnCharacterSmoke({
    char: '明',
    originX: 120,
    originY: 48,
    nextId: () => seq++,
    randomFn: () => 0.5,
  });
  const kinds = new Set(spawned.map((p) => p.kind));
  assert.equal(kinds.has('glyph'), true);
  assert.equal(kinds.has('puff'), true);
  assert.equal(kinds.has('ember'), true);
  assert.ok(spawned.every((p) => Math.abs(p.x - 120) < 12 && Math.abs(p.y - 48) < 12));
});

test('stepSmokeParticles integrates thermal rise, cooling, expansion, and lifetime expiry', () => {
  let seq = 1;
  const initial = spawnCharacterSmoke({
    char: '问',
    originX: 100,
    originY: 60,
    nextId: () => seq++,
    randomFn: () => 0.5,
  });
  const puff0 = initial.find((p) => p.kind === 'puff')!;

  let current = initial;
  for (let i = 0; i < 20; i += 1) {
    current = stepSmokeParticles(current, 0.016, i * 0.016);
  }
  const puffLater = current.find((p) => p.id === puff0.id)!;
  assert.ok(puffLater, 'smoke puff should still be alive at ~0.32s');
  assert.ok(puffLater.y < puff0.y, 'thermal buoyancy must lift smoke upward');
  assert.ok(puffLater.temperature < puff0.temperature, 'smoke must cool over time');
  assert.ok(puffLater.radius > puff0.radius, 'smoke puff must expand via diffusion');
  assert.ok(puffLater.alpha < puff0.alpha, 'smoke puff must dilute and fade');

  // After long elapsed time, all particles expire cleanly
  for (let i = 0; i < 160; i += 1) {
    current = stepSmokeParticles(current, 0.02, 0.32 + i * 0.02);
  }
  assert.equal(current.length, 0);
});

test('getSmokeParticleColor stays golden while dimming from pale gold to amber gold', () => {
  const hot = getSmokeParticleColor({
    id: 1,
    kind: 'puff',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    baseRadius: 5,
    radius: 5,
    diffusion: 10,
    temperature: 1,
    coolingRate: 1,
    drag: 2,
    age: 0,
    lifetime: 1,
    angle: 0,
    spin: 0,
    alpha: 1,
  });
  const cool = getSmokeParticleColor({
    id: 2,
    kind: 'puff',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    baseRadius: 5,
    radius: 5,
    diffusion: 10,
    temperature: 0,
    coolingRate: 1,
    drag: 2,
    age: 0,
    lifetime: 1,
    angle: 0,
    spin: 0,
    alpha: 1,
  });
  assert.ok(hot.r > cool.r);
  assert.ok(hot.r > hot.g && hot.g > hot.b, 'hot puff must be golden');
  assert.ok(cool.r > cool.g && cool.g > cool.b, 'cool puff must remain amber-gold');
});
