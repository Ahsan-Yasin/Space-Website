// Client-side types, API call, and small formatting helpers.
import { buildEyesUrl, getTarget } from '../../shared/eyes.js';

export type Scene = {
  target: string;
  display_name: string;
  type?: string;
  time?: string;
  rate?: number;
  url: string;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  scene?: Scene;
  error?: boolean;
};

type ChatResponse = { reply_text: string; scene?: Scene; error?: string };

const HISTORY_TURNS = 10;
export const MAX_INPUT = 1000;

export const uid = () => crypto.randomUUID();

/** Anonymous id for optional server-side history. Not tied to any personal data. */
export function getClientId(): string {
  let id = localStorage.getItem('eg.clientId');
  if (!id) {
    id = uid();
    localStorage.setItem('eg.clientId', id);
  }
  return id;
}

export async function sendChat(args: {
  messages: ChatMessage[];
  scene: Scene | null;
  previousScenes: Scene[];
  locked: boolean;
  signal?: AbortSignal;
}): Promise<ChatResponse> {
  // Only plain text turns go to the server; failed bot turns are left out.
  const turns = args.messages
    .filter((m) => !m.error)
    .slice(-HISTORY_TURNS)
    .map(({ role, content }) => ({ role, content }));
  const strip = (s: Scene | null) => (s ? { target: s.target, time: s.time, rate: s.rate } : null);

  let res: Response;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: turns,
        scene: strip(args.scene),
        previousScenes: args.previousScenes.slice(-5).map(strip),
        locked: args.locked,
        clientId: getClientId(),
      }),
      signal: args.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return { error: 'network', reply_text: "I couldn't reach the server. Check your connection and try again." };
  }

  const data = (await res.json().catch(() => null)) as ChatResponse | null;
  if (!data || typeof data.reply_text !== 'string') {
    return { error: 'bad_response', reply_text: 'Something went wrong on my side. Please try again.' };
  }
  return data;
}

export async function loadHistory(): Promise<ChatMessage[]> {
  try {
    const res = await fetch(`/api/history/${getClientId()}`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.messages ?? []).map((m: { role: 'user' | 'assistant'; content: string }) => ({
      id: uid(),
      role: m.role,
      content: m.content,
    }));
  } catch {
    return [];
  }
}

/** Rebuilds the iframe URL from a scene the server already validated. */
export function sceneUrl(scene: Pick<Scene, 'target' | 'time' | 'rate'>, opts: { locked: boolean; nonce?: number }) {
  return buildEyesUrl({ target: scene.target, time: scene.time, rate: scene.rate, locked: opts.locked, nonce: opts.nonce });
}

export function homeScene(): Scene {
  const t = getTarget('home');
  return { target: 'home', display_name: t?.display_name ?? 'Solar System', url: '' };
}

const dateFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function formatTime(iso?: string): string {
  if (!iso) return 'Now';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'Now' : dateFmt.format(d);
}

const UNITS: [number, string][] = [
  [31_536_000, 'yr'],
  [604_800, 'wk'],
  [86_400, 'day'],
  [3_600, 'hr'],
  [60, 'min'],
  [1, 'sec'],
];

export function formatRate(rate?: number): string | null {
  if (rate === undefined || rate === 1) return null;
  if (rate === 0) return 'Paused';
  const abs = Math.abs(rate);
  const [size, unit] = UNITS.find(([s]) => abs >= s) ?? [1, 'sec'];
  const n = Math.round((abs / size) * 10) / 10;
  return `${rate < 0 ? 'Rewind ' : ''}${n} ${unit}${n === 1 ? '' : 's'}/s`;
}

export function sceneLabel(s: Scene): string {
  return [s.display_name, formatTime(s.time), formatRate(s.rate)].filter(Boolean).join(' · ');
}
