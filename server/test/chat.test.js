import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { createApp } from '../src/app.js';

let server, base, app;
let queue; // responses (or Errors) returned in order
let calls; // captured request params

const fake = {
  beta: { messages: { create: async (p) => next(p) } },
  messages: { create: async (p) => next(p) },
};
function next(params) {
  calls.push(params);
  const r = queue.shift();
  if (r instanceof Error) throw r;
  return r;
}
const msg = (content, extra = {}) => ({ content, stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, ...extra });
const toolUse = (input, id = 'toolu_1') => ({ type: 'tool_use', id, name: 'set_scene', input });
const text = (t) => ({ type: 'text', text: t });

async function boot(opts = {}) {
  app = createApp({ anthropic: fake, model: 'claude-opus-5-5', logRequests: false, ...opts });
  await new Promise((res) => (server = app.listen(0, res)));
  base = `http://127.0.0.1:${server.address().port}`;
}
const post = (body) =>
  fetch(`${base}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const ask = (content, extra = {}) => post({ messages: [{ role: 'user', content }], ...extra });

before(() => boot());
after(() => {
  app.locals.stop();
  server.close();
});
beforeEach(() => {
  queue = [];
  calls = [];
});

test('valid tool call returns a scene url', async () => {
  queue.push(msg([text('Off to Jupiter.'), toolUse({ target: 'jupiter', time: '2016-07-05T03:53:00Z', rate: 1 })]));
  const res = await ask('show me Jupiter when Juno arrived', { locked: true });
  const j = await res.json();
  assert.equal(res.status, 200);
  assert.equal(j.reply_text, 'Off to Jupiter.');
  assert.equal(j.scene.target, 'jupiter');
  assert.equal(j.scene.display_name, 'Jupiter');
  assert.ok(j.scene.url.startsWith('https://eyes.nasa.gov/'));
  assert.ok(j.scene.url.includes('locked=true'));
  assert.deepEqual(j.scene.notes, []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tool_choice.disable_parallel_tool_use, true);
  assert.equal(calls[0].tools[0].strict, true);
  assert.deepEqual(calls[0].betas, ['server-side-fallback-2026-07-01']);
});

test('empty text with valid scene gets a default reply', async () => {
  queue.push(msg([toolUse({ target: 'mars' })]));
  const j = await (await ask('mars')).json();
  assert.equal(j.reply_text, 'Taking you to Mars.');
});

test('app context goes into the last user message, system prompt stays static', async () => {
  queue.push(msg([text('Sure.')]));
  await ask('go back', {
    scene: { target: 'jupiter' },
    previousScenes: [{ target: 'mars', rate: 60 }, { target: 'nope' }],
  });
  const last = calls[0].messages.at(-1).content;
  assert.match(last, /^\[App context — last scene this app set: Jupiter \(jupiter\), time: live, rate: 1/);
  assert.match(last, /Mars \(mars\)/);
  assert.ok(!last.includes('nope'));
  assert.ok(!calls[0].system.includes('Jupiter (jupiter), time'));
});

test('unknown target triggers round 2 and no scene when it stays invalid', async () => {
  queue.push(msg([text('Sure!'), toolUse({ target: 'death_star' })]));
  queue.push(msg([text("That isn't in my catalog.")]));
  const j = await (await ask('show me the death star')).json();
  assert.equal(calls.length, 2);
  const tr = calls[1].messages.at(-1).content[0];
  assert.equal(tr.type, 'tool_result');
  assert.equal(tr.is_error, true);
  assert.equal(tr.tool_use_id, 'toolu_1');
  assert.equal(j.scene, undefined);
  assert.equal(j.reply_text, "That isn't in my catalog.");
});

test('round 2 can recover with a valid call', async () => {
  queue.push(msg([toolUse({ target: 'jupiter_planet' })]));
  queue.push(msg([text('Here you go.'), toolUse({ target: 'jupiter' }, 'toolu_2')]));
  const j = await (await ask('jupiter')).json();
  assert.equal(j.scene.target, 'jupiter');
});

test('no tool call returns text only', async () => {
  queue.push(msg([text('Jupiter has 95 known moons.')]));
  const j = await (await ask('how many moons does jupiter have')).json();
  assert.equal(j.scene, undefined);
  assert.equal(j.reply_text, 'Jupiter has 95 known moons.');
});

test('refusal returns a friendly message and no scene', async () => {
  queue.push(msg([toolUse({ target: 'jupiter' })], { stop_reason: 'refusal' }));
  const res = await ask('something');
  const j = await res.json();
  assert.equal(res.status, 200);
  assert.equal(j.scene, undefined);
  assert.ok(j.reply_text.length > 10);
});

test('thinking and fallback blocks are ignored', async () => {
  queue.push(msg([{ type: 'thinking', thinking: '...', signature: 'x' }, { type: 'fallback' }, text('Hi.')]));
  const j = await (await ask('hello')).json();
  assert.equal(j.reply_text, 'Hi.');
});

test('API errors map to codes and never return a scene', async () => {
  const h = new Headers();
  const cases = [
    [new Anthropic.InternalServerError(500, {}, 'boom', h), 502, 'upstream_error'],
    [new Anthropic.RateLimitError(429, {}, 'slow', h), 503, 'upstream_busy'],
    [new Anthropic.AuthenticationError(401, {}, 'key', h), 500, 'not_configured'],
    [new Anthropic.APIConnectionError({ message: 'down' }), 502, 'upstream_unreachable'],
  ];
  for (const [err, status, code] of cases) {
    queue.push(err);
    const res = await ask('hi');
    const j = await res.json();
    assert.equal(res.status, status);
    assert.equal(j.error, code);
    assert.ok(j.reply_text);
    assert.equal(j.scene, undefined);
  }
});

test('oversize and malformed messages are rejected with 400', async () => {
  let res = await ask('x'.repeat(1001));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'message_too_long');
  res = await post({ messages: [] });
  assert.equal((await res.json()).error, 'invalid_request');
  res = await post({ messages: [{ role: 'assistant', content: 'hi' }] });
  assert.equal(res.status, 400);
  res = await post({ messages: [{ role: 'system', content: 'hi' }] });
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
});

test('consecutive same-role turns are merged and history trimmed to 10', async () => {
  queue.push(msg([text('ok')]));
  const messages = [];
  for (let i = 0; i < 8; i++) messages.push({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` });
  messages.push({ role: 'user', content: 'a' }, { role: 'user', content: 'b' });
  await post({ messages });
  const sent = calls[0].messages;
  assert.ok(sent.length <= 10);
  assert.equal(sent[0].role, 'user');
  for (let i = 1; i < sent.length; i++) assert.notEqual(sent[i].role, sent[i - 1].role);
  assert.match(sent.at(-1).content, /a\n\nb$/);
});

test('health endpoint and security headers', async () => {
  const res = await fetch(`${base}/api/health`);
  const j = await res.json();
  assert.deepEqual(Object.keys(j).sort(), ['mongo', 'model', 'ok', 'targets'].sort());
  assert.equal(j.mongo, false);
  assert.match(res.headers.get('content-security-policy'), /frame-src https:\/\/eyes\.nasa\.gov/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const h = await fetch(`${base}/api/history/not-a-uuid`);
  assert.equal(h.status, 400);
  const ok = await fetch(`${base}/api/history/3f2b8c1e-5d4a-4e6f-9a1b-2c3d4e5f6a7b`);
  assert.deepEqual(await ok.json(), { messages: [] });
});

test('missing client returns not_configured', async () => {
  const a = createApp({ anthropic: null, model: 'm', logRequests: false });
  const s = await new Promise((res) => { const x = a.listen(0, () => res(x)); });
  const r = await fetch(`http://127.0.0.1:${s.address().port}/api/chat`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
  });
  assert.equal(r.status, 500);
  assert.equal((await r.json()).error, 'not_configured');
  a.locals.stop();
  s.close();
});

test('21st request in the window gets 429', async () => {
  const a = createApp({ anthropic: fake, model: 'claude-opus-5-5', logRequests: false });
  const s = await new Promise((res) => { const x = a.listen(0, () => res(x)); });
  const url = `http://127.0.0.1:${s.address().port}/api/chat`;
  const go = () => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }) });
  for (let i = 0; i < 20; i++) {
    queue.push(msg([text('ok')]));
    assert.equal((await go()).status, 200);
  }
  const res = await go();
  assert.equal(res.status, 429);
  const j = await res.json();
  assert.equal(j.error, 'rate_limited');
  assert.match(j.reply_text, /sending messages quickly/);
  a.locals.stop();
  s.close();
});
