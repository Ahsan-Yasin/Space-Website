import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScene, buildEyesUrl, TIME_MIN, TIME_MAX, RATE_MAX } from '../../shared/eyes.js';

test('unknown target is rejected', () => {
  const r = validateScene({ target: 'planet_x' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unknown_target');
  assert.equal(validateScene(null).ok, false);
});

test('time is clamped to the Eyes window', () => {
  const lo = validateScene({ target: 'jupiter', time: '1900-01-01T00:00:00Z' });
  const hi = validateScene({ target: 'jupiter', time: '2100-01-01T00:00:00Z' });
  assert.equal(Date.parse(lo.scene.time), TIME_MIN);
  assert.equal(Date.parse(hi.scene.time), TIME_MAX);
  assert.ok(lo.notes.includes('time_clamped') && hi.notes.includes('time_clamped'));
});

test('garbage time is rejected', () => {
  assert.equal(validateScene({ target: 'jupiter', time: 'next tuesday-ish' }).error, 'invalid_time');
  assert.equal(validateScene({ target: 'jupiter', time: 12345 }).error, 'invalid_time');
});

test('rate fractions are rounded and large values clamped', () => {
  assert.equal(validateScene({ target: 'mars', rate: 2.6 }).scene.rate, 3);
  const big = validateScene({ target: 'mars', rate: 1e12 });
  assert.equal(big.scene.rate, RATE_MAX);
  assert.ok(big.notes.includes('rate_clamped'));
  assert.equal(validateScene({ target: 'mars', rate: -1e12 }).scene.rate, -RATE_MAX);
  assert.equal(validateScene({ target: 'mars', rate: 'fast' }).error, 'invalid_rate');
});

test('URL uses canonical moon path and hides the menu', () => {
  const url = buildEyesUrl({ target: 'moon' });
  assert.ok(url.includes('earth/moons/moon'), url);
  assert.ok(url.includes('menu=false'));
  assert.ok(url.startsWith('https://eyes.nasa.gov/apps/solar-system/#/'));
});

test('URL never contains raw user-controlled strings', () => {
  const evil = '"><script>alert(1)</script>';
  const v = validateScene({ target: 'jupiter', time: '2024-04-08T18:17:00Z', rate: 5, extra: evil, constellations: evil });
  assert.equal(v.ok, true);
  const url = buildEyesUrl({ ...v.scene, locked: true });
  assert.ok(!url.includes('script') && !url.includes('alert'));
  assert.ok(url.includes('locked=true'));
  // Unknown target via buildEyesUrl falls back to home, never echoed.
  assert.ok(!buildEyesUrl({ target: evil }).includes('script'));
});
