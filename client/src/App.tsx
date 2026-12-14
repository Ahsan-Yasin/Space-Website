import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatPanel } from './ChatPanel';
import { EarthButton } from './EarthButton';
import { SceneView } from './SceneView';
import { type ChatMessage, type Scene, homeScene, loadHistory, sceneUrl, sendChat, uid } from './lib';

const LOCK_KEY = 'eg.locked';

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  // The scene this app last set. Eyes can't report back, so this is our only source of truth.
  const [current, setCurrent] = useState<Scene>(homeScene);
  const [previous, setPrevious] = useState<Scene[]>([]);
  // Free exploration by default: clicking any planet or spacecraft in Eyes opens it.
  const [locked, setLocked] = useState(() => localStorage.getItem(LOCK_KEY) === 'true');
  const [active, setActive] = useState(false); // has the user opted in to loading the 3D view?
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(false); // floating guide card
  const [unread, setUnread] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  // A brief detour target used to make Eyes re-run its camera fly-in (see recenter()).
  const [hop, setHop] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hopTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    loadHistory().then((h) => h.length && setMessages((m) => (m.length ? m : h)));
  }, []);

  // Hash-only changes fly the camera in place, without reloading Eyes.
  const src = useMemo(
    () => sceneUrl(hop ? { ...current, target: hop } : current, { locked }),
    [current, locked, hop],
  );
  // Display flags (locked) are only read on a full load, so the iframe remounts when they change.
  const frameKey = `eyes-${locked ? 'locked' : 'free'}`;

  const currentRef = useRef(current);
  currentRef.current = current;

  /**
   * Eyes only re-frames the camera when its route changes, and ignores extra params
   * (verified). So we detour to a neighbouring route for a moment and come back,
   * which replays the default fly-in for the current target.
   */
  const recenter = useCallback(() => {
    const t = currentRef.current.target;
    window.clearTimeout(hopTimer.current);
    setHop(t === 'home' ? 'sun' : 'home');
    hopTimer.current = window.setTimeout(() => setHop(null), 250);
  }, []);
  useEffect(() => () => window.clearTimeout(hopTimer.current), []);

  const goTo = useCallback(
    (scene: Scene) => {
      const cur = currentRef.current;
      if (cur.target !== scene.target || cur.time !== scene.time || cur.rate !== scene.rate) {
        setPrevious((p) => [...p.slice(-9), cur]);
        setCurrent(scene);
      } else {
        recenter(); // same scene asked again: still fly back to it
      }
      setActive(true);
      setPaused(false);
    },
    [recenter],
  );

  const send = useCallback(
    async (text: string, base?: ChatMessage[]) => {
      const history = [...(base ?? messages), { id: uid(), role: 'user' as const, content: text }];
      setMessages(history);
      setPending(true);
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await sendChat({ messages: history, scene: active ? current : null, previousScenes: previous, locked, signal: ctrl.signal });
        const reply: ChatMessage = { id: uid(), role: 'assistant', content: res.reply_text, error: Boolean(res.error) };
        // Only a validated scene from the server ever changes the view; failures leave it untouched.
        if (res.scene && !res.error) {
          reply.scene = res.scene;
          goTo(res.scene);
        }
        setMessages((m) => [...m, reply]);
        if (!openRef.current) setUnread(true);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setMessages((m) => [...m, { id: uid(), role: 'assistant', content: 'Something went wrong. Please try again.', error: true }]);
        }
      } finally {
        if (abortRef.current === ctrl) setPending(false);
      }
    },
    [messages, active, current, previous, locked, goTo],
  );

  const retry = useCallback(() => {
    // Drop the failed reply and resend the last user message.
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const idx = messages.lastIndexOf(lastUser);
    send(lastUser.content, messages.slice(0, idx));
  }, [messages, send]);

  const toggleLock = useCallback(() => {
    setLocked((l) => {
      localStorage.setItem(LOCK_KEY, String(!l));
      return !l;
    });
  }, []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    setPending(false);
    setMessages([]);
    fetch(`/api/history/${localStorage.getItem('eg.clientId')}`, { method: 'DELETE' }).catch(() => {});
  }, []);

  return (
    <main className="stage">
      <SceneView
        src={src}
        frameKey={frameKey}
        active={active}
        paused={paused}
        onStart={() => {
          setActive(true);
          setPaused(false);
          setOpen(true);
        }}
      />
      <EarthButton
        open={open}
        unread={unread}
        onClick={() => {
          setOpen((o) => !o);
          setUnread(false);
        }}
      />
      <ChatPanel
        open={open}
        onClose={() => setOpen(false)}
        messages={messages}
        pending={pending}
        current={current}
        active={active && !paused}
        locked={locked}
        onSend={(t) => send(t)}
        onRetry={retry}
        onRecenter={recenter}
        onOverview={() => goTo({ ...homeScene(), url: '' })}
        onToggleLock={toggleLock}
        onPause={() => setPaused(true)}
        onClear={clear}
      />
    </main>
  );
}
