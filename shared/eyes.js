// Shared, dependency-free helpers for building NASA Eyes URLs.
// Used by the server (to turn validated tool calls into a URL) and by the
// client (reset view / lock toggle). Every limit here was verified against the
// live app on 2026-12-12 — see docs/FINDINGS.md.

import targetsFile from './targets.json' with { type: 'json' };

export const EYES_BASE = 'https://eyes.nasa.gov/apps/solar-system/';

export const TARGETS = targetsFile.targets;
export const TARGET_IDS = TARGETS.map((t) => t.id);
const BY_ID = new Map(TARGETS.map((t) => [t.id, t]));

// Eyes hard-clamps its clock to this window (app.js time manager).
export const TIME_MIN = Date.parse('1949-12-31T00:00:00.000Z');
export const TIME_MAX = Date.parse('2049-12-30T23:59:59.000Z');

// Rates are simulated seconds per real second. Eyes accepts any integer up to
// ±94,608,000 (3 years/s); larger values are rejected and fractions become 0.
export const RATE_MAX = 94_608_000;

// Display flags we always send. Eyes reads these only on a full page load.
const BASE_FLAGS = {
  menu: 'false',
  search: 'false',
  featured: 'false',
  shareButton: 'false',
  hideExternalLinks: 'true',
  collapseSettingsOptions: 'true',
};

export function getTarget(id) {
  return BY_ID.get(id) ?? null;
}

/** Returns an ISO string Eyes accepts, or null if unparseable. Clamps to range. */
export function normalizeTime(input) {
  if (typeof input !== 'string' || input.length > 40) return null;
  const ms = Date.parse(input);
  if (Number.isNaN(ms)) return null;
  const clamped = Math.min(TIME_MAX, Math.max(TIME_MIN, ms));
  // Eyes' own URL format: 2022-11-21T12:44:00.000+00:00
  return {
    iso: new Date(clamped).toISOString().replace('Z', '+00:00'),
    clamped: clamped !== ms,
  };
}

/** Integer rate within Eyes' accepted range, or null. */
export function normalizeRate(input) {
  const n = Number(input);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return { rate: Math.max(-RATE_MAX, Math.min(RATE_MAX, r)), clamped: Math.abs(r) > RATE_MAX || r !== n };
}

/**
 * Builds the iframe URL from already-validated values only.
 * Never pass model output here without running it through validateScene first.
 * @param {{ target?: string, time?: string, rate?: number, locked?: boolean, constellations?: boolean, nonce?: number }} [opts]
 */
export function buildEyesUrl({ target = 'home', time, rate, locked = false, constellations = false, nonce } = {}) {
  const t = getTarget(target) ?? getTarget('home');
  const params = new URLSearchParams();
  if (time) params.set('time', time);
  if (rate !== undefined && rate !== null) params.set('rate', String(rate));
  for (const [k, v] of Object.entries(BASE_FLAGS)) params.set(k, v);
  if (locked) params.set('locked', 'true');
  if (constellations) params.set('layerConstellations', 'show');
  // A changing, ignored param forces Eyes to re-run its route (used by "reset camera").
  if (nonce) params.set('r', String(nonce));
  // URLSearchParams encodes "+" as "%2B" and ":" as "%3A"; Eyes decodes both.
  return `${EYES_BASE}#/${t.path}?${params.toString()}`;
}

/**
 * Validates raw tool input from the model. Returns { ok, scene, notes } or { ok:false, error }.
 * scene contains only whitelisted, clamped values.
 */
export function validateScene(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'invalid_input' };
  const target = getTarget(input.target);
  if (!target) return { ok: false, error: 'unknown_target', detail: String(input.target).slice(0, 60) };

  const scene = { target: target.id };
  const notes = [];

  if (input.time !== undefined && input.time !== null && input.time !== '') {
    const t = normalizeTime(input.time);
    if (!t) return { ok: false, error: 'invalid_time' };
    scene.time = t.iso;
    if (t.clamped) notes.push('time_clamped');
  }
  if (input.rate !== undefined && input.rate !== null) {
    const r = normalizeRate(input.rate);
    if (!r) return { ok: false, error: 'invalid_rate' };
    scene.rate = r.rate;
    if (r.clamped) notes.push('rate_clamped');
  }
  if (input.constellations === true) scene.constellations = true;
  return { ok: true, scene, notes };
}
