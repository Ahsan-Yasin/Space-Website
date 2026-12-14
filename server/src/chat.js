import Anthropic from '@anthropic-ai/sdk';
import { getTarget, validateScene, buildEyesUrl } from '../../shared/eyes.js';
import { SYSTEM_PROMPT, SET_SCENE_TOOL, FALLBACK_MODELS } from './prompt.js';

export const MAX_MESSAGES = 10;
export const MAX_USER_CHARS = 1000;
export const MAX_ASSISTANT_CHARS = 2000;
export const MAX_PREVIOUS = 5;

const FRIENDLY = {
  invalid_request: "I couldn't read that message. Try typing it again.",
  message_too_long: 'That message is a bit long for me. Could you shorten it to under 1,000 characters?',
  rate_limited: "You're sending messages quickly — give it a few seconds and try again.",
  upstream_busy: "I'm a little overloaded right now. Please try again in a moment.",
  not_configured: "The guide isn't set up on this server yet (missing or invalid API key).",
  upstream_unreachable: "I couldn't reach my brain just now. Check the connection and try again.",
  upstream_error: 'Something went wrong on my end. Please try again.',
};
export const friendly = (code) => FRIENDLY[code];

export class ChatError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Validates the request body; returns { messages, scene, previous, locked, clientId }. Throws ChatError. */
export function parseChatBody(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.messages) || body.messages.length === 0) {
    throw new ChatError(400, 'invalid_request');
  }
  const kept = body.messages.slice(-MAX_MESSAGES);
  const cleaned = [];
  for (const m of kept) {
    if (!m || typeof m !== 'object' || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') {
      throw new ChatError(400, 'invalid_request');
    }
    let content = m.content.trim();
    if (m.role === 'user') {
      if (content.length > MAX_USER_CHARS) throw new ChatError(400, 'message_too_long');
    } else {
      content = content.slice(0, MAX_ASSISTANT_CHARS);
    }
    if (!content) {
      if (m.role === 'user') throw new ChatError(400, 'invalid_request');
      continue; // drop empty assistant turns
    }
    const last = cleaned[cleaned.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${content}`;
    else cleaned.push({ role: m.role, content });
  }
  while (cleaned.length && cleaned[0].role !== 'user') cleaned.shift();
  if (!cleaned.length || cleaned[cleaned.length - 1].role !== 'user') throw new ChatError(400, 'invalid_request');

  const clientId =
    typeof body.clientId === 'string' && UUID_V4.test(body.clientId) ? body.clientId.toLowerCase() : null;

  return {
    messages: cleaned,
    scene: cleanSceneRef(body.scene),
    previous: (Array.isArray(body.previousScenes) ? body.previousScenes : [])
      .slice(-MAX_PREVIOUS)
      .map(cleanSceneRef)
      .filter(Boolean),
    locked: body.locked === true,
    clientId,
  };
}

export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Re-validates a client-supplied scene reference; unknown targets are dropped. */
function cleanSceneRef(ref) {
  if (!ref || typeof ref !== 'object' || typeof ref.target !== 'string' || !getTarget(ref.target)) return null;
  const v = validateScene({ target: ref.target, time: ref.time, rate: ref.rate });
  return v.ok ? v.scene : null;
}

const describeScene = (s) => {
  const t = getTarget(s.target);
  return `${t.display_name} (${t.id}), time: ${s.time ?? 'live'}, rate: ${s.rate ?? 1}`;
};

function contextPrefix(scene, previous) {
  if (!scene && !previous.length) return '';
  const parts = [];
  parts.push(scene ? `last scene this app set: ${describeScene(scene)}` : 'no scene set yet');
  if (previous.length) parts.push(`Previous scenes (oldest first): ${previous.map(describeScene).join('; ')}`);
  return `[App context — ${parts.join('. ')}. The user may have moved inside Eyes since; you cannot see the scene.]\n\n`;
}

const textOf = (content) =>
  content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();

function addUsage(total, usage) {
  total.input += usage?.input_tokens ?? 0;
  total.output += usage?.output_tokens ?? 0;
}

async function callModel(anthropic, model, messages) {
  const params = {
    model,
    max_tokens: 4000,
    cache_control: { type: 'ephemeral' },
    system: SYSTEM_PROMPT,
    tools: [SET_SCENE_TOOL],
    tool_choice: { type: 'auto', disable_parallel_tool_use: true },
    messages,
  };
  if (FALLBACK_MODELS.has(model)) {
    params.output_config = { effort: 'low' };
    return anthropic.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  }
  return anthropic.messages.create(params);
}

/** Maps SDK errors to ChatError. Most specific class first; never string-matches messages. */
export function mapApiError(err) {
  if (err instanceof ChatError) return err;
  if (err instanceof Anthropic.AuthenticationError) return new ChatError(500, 'not_configured');
  if (err instanceof Anthropic.RateLimitError) return new ChatError(503, 'upstream_busy');
  if (err instanceof Anthropic.BadRequestError) return new ChatError(502, 'upstream_error');
  if (err instanceof Anthropic.APIConnectionError) return new ChatError(502, 'upstream_unreachable');
  if (err instanceof Anthropic.APIError) {
    return err.status === 529 ? new ChatError(503, 'upstream_busy') : new ChatError(502, 'upstream_error');
  }
  return new ChatError(502, 'upstream_error');
}

const refused = (r) => r.stop_reason === 'refusal';
const REFUSAL_TEXT = "Sorry, I can't help with that one. Want to explore a planet or a spacecraft instead?";

function sceneResult(scene, notes, locked) {
  const t = getTarget(scene.target);
  return {
    target: scene.target,
    display_name: t.display_name,
    type: t.type,
    ...(scene.time ? { time: scene.time } : {}),
    ...(scene.rate !== undefined ? { rate: scene.rate } : {}),
    url: buildEyesUrl({ ...scene, locked }),
    notes,
  };
}

function invalidExplanation(v) {
  const base = {
    unknown_target: `"${v.detail ?? ''}" is not a valid target id. Use only ids from the catalog and, if the thing isn't in it, tell the user and suggest the closest ones.`,
    invalid_time: 'time could not be parsed. Use ISO 8601 UTC like 2024-04-08T18:17:00Z, or omit it for live.',
    invalid_rate: 'rate must be an integer number of simulated seconds per real second.',
    invalid_input: 'the tool input was not a valid object.',
  }[v.error] ?? 'invalid input.';
  return `Invalid scene: ${base}`;
}

/**
 * Runs up to two model rounds. Returns { reply_text, scene?, model, usage }.
 * Throws ChatError for upstream failures.
 */
export async function runChat({ anthropic, model, parsed }) {
  if (!anthropic) throw new ChatError(500, 'not_configured');
  const usage = { input: 0, output: 0 };
  const msgs = parsed.messages.map((m) => ({ ...m }));
  const lastIdx = msgs.length - 1;
  msgs[lastIdx].content = contextPrefix(parsed.scene, parsed.previous) + msgs[lastIdx].content;

  const finish = (reply_text, scene) => ({ reply_text, ...(scene ? { scene } : {}), usage });

  try {
    const r1 = await callModel(anthropic, model, msgs);
    addUsage(usage, r1.usage);
    if (refused(r1)) return finish(REFUSAL_TEXT);

    const text1 = textOf(r1.content);
    const calls = r1.content.filter((b) => b.type === 'tool_use' && b.name === 'set_scene');
    if (!calls.length) return finish(text1 || "I'm not sure how to help with that. Try asking me to show a planet, spacecraft or event.");

    const v1 = validateScene(calls[0].input);
    if (v1.ok) {
      const scene = sceneResult(v1.scene, v1.notes, parsed.locked);
      return finish(text1 || `Taking you to ${scene.display_name}.`, scene);
    }

    // Round 2: report the error back to the model.
    const toolUses = r1.content.filter((b) => b.type === 'tool_use');
    const results = toolUses.map((b) => ({
      type: 'tool_result',
      tool_use_id: b.id,
      is_error: true,
      content: b === calls[0] ? invalidExplanation(v1) : 'Only one set_scene call is allowed per turn.',
    }));
    const r2 = await callModel(anthropic, model, [
      ...msgs,
      { role: 'assistant', content: r1.content },
      { role: 'user', content: results },
    ]);
    addUsage(usage, r2.usage);
    if (refused(r2)) return finish(REFUSAL_TEXT);

    const text2 = textOf(r2.content);
    const call2 = r2.content.find((b) => b.type === 'tool_use' && b.name === 'set_scene');
    if (call2) {
      const v2 = validateScene(call2.input);
      if (v2.ok) {
        const scene = sceneResult(v2.scene, v2.notes, parsed.locked);
        return finish(text2 || `Taking you to ${scene.display_name}.`, scene);
      }
    }
    return finish(text2 || "I couldn't find that in my catalog. Try a planet, moon, spacecraft or event by name.");
  } catch (err) {
    throw mapApiError(err);
  }
}
