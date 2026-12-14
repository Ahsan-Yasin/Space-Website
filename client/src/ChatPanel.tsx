import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { type ChatMessage, type Scene, MAX_INPUT, sceneLabel } from './lib';
import { IconChevronDown, IconLock, IconOrbit, IconPause, IconRecenter, IconScene, IconSend, IconTrash } from './icons';

const EXAMPLES = [
  'Show me Jupiter',
  'Take me to Artemis I flying past the Moon',
  'Freeze time on the 2024 solar eclipse',
  'Where is Voyager 1 now?',
  'Speed up time',
];

type Props = {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  pending: boolean;
  current: Scene;
  active: boolean;
  locked: boolean;
  onSend: (text: string) => void;
  onRetry: () => void;
  onRecenter: () => void;
  onOverview: () => void;
  onToggleLock: () => void;
  onPause: () => void;
  onClear: () => void;
};

export function ChatPanel(p: Props) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [p.messages.length, p.pending]);

  // Auto-grow the textarea up to a few lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const submit = (value: string) => {
    const v = value.trim();
    if (!v || p.pending || v.length > MAX_INPUT) return;
    p.onSend(v);
    setText('');
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(text);
    }
  };

  useEffect(() => {
    if (p.open) inputRef.current?.focus({ preventScroll: true });
  }, [p.open]);

  const over = text.length > MAX_INPUT;
  const lastIsError = p.messages.at(-1)?.error;

  return (
    <aside
      id="guide"
      className={`panel${p.open ? ' is-open' : ''}`}
      aria-label="Space guide chat"
      aria-hidden={!p.open}
      inert={!p.open}
      onKeyDown={(e) => e.key === 'Escape' && p.onClose()}
    >
      <header className="panel__header">
        <div className="panel__title">
          <h2>Space Guide</h2>
          <div className="panel__actions">
            {p.messages.length > 0 && (
              <button className="icon-btn" onClick={p.onClear} aria-label="Clear conversation" title="Clear conversation">
                <IconTrash size={16} />
              </button>
            )}
            <button className="icon-btn" onClick={p.onClose} aria-label="Close space guide" title="Close">
              <IconChevronDown size={18} />
            </button>
          </div>
        </div>
        <div className="now" aria-live="polite">
          <span className="now__label">Now showing</span>
          <span className="now__value">{p.active ? sceneLabel(p.current) : 'Not started'}</span>
        </div>
        <div className="toolbar" role="toolbar" aria-label="View controls">
          <button className="tool" onClick={p.onRecenter} disabled={!p.active} title="Fly the camera back to the current target">
            <IconRecenter size={16} /> Reset camera
          </button>
          <button className="tool" onClick={p.onOverview} disabled={!p.active} title="Return to the whole solar system">
            <IconOrbit size={16} /> Overview
          </button>
          <button className="tool" onClick={p.onPause} disabled={!p.active} title="Unload the 3D view to free your graphics card">
            <IconPause size={16} /> Pause 3D
          </button>
        </div>
        <label className="lock">
          <span className="lock__text">
            <IconLock size={15} />
            <span>
              <strong>Guided mode</strong>
              <small>
                {p.locked
                  ? 'Only the guide moves the view. Clicking objects is turned off.'
                  : "Off: click any planet or spacecraft to open it. The guide can't see where you've gone."}
              </small>
            </span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={p.locked} onChange={p.onToggleLock} />
        </label>
      </header>

      <div className="messages" ref={listRef} aria-live="polite" aria-relevant="additions">
        {p.messages.length === 0 && (
          <div className="empty">
            <p className="empty__title">Where to?</p>
            <p className="empty__body">
              Ask for any planet, moon or spacecraft, a date between 1950 and 2049, or a question about space. I can
              change the view, but I can't see what's on it.
            </p>
          </div>
        )}
        {p.messages.map((m) => (
          <div key={m.id} className={`msg msg--${m.role}${m.error ? ' msg--error' : ''}`}>
            <p className="msg__text">{m.content}</p>
            {m.scene && (
              <span className="chip" title={m.scene.display_name}>
                <IconScene size={13} /> {sceneLabel(m.scene)}
              </span>
            )}
          </div>
        ))}
        {p.pending && (
          <div className="msg msg--assistant" aria-label="Guide is typing">
            <span className="typing"><i /><i /><i /></span>
          </div>
        )}
        {lastIsError && !p.pending && (
          <button className="retry" onClick={p.onRetry}>Try again</button>
        )}
      </div>

      <form className="composer" onSubmit={onSubmit}>
        <div className={`composer__box${over ? ' is-over' : ''}`}>
          <label htmlFor="prompt" className="sr-only">Message the space guide</label>
          <textarea
            id="prompt"
            ref={inputRef}
            rows={1}
            value={text}
            placeholder="Ask to see anything in the solar system"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={MAX_INPUT + 200}
            enterKeyHint="send"
          />
          <button className="send" type="submit" disabled={!text.trim() || p.pending || over} aria-label="Send">
            <IconSend size={18} />
          </button>
        </div>
        {over && <p className="composer__hint">Keep it under {MAX_INPUT} characters.</p>}
        <div className="examples" aria-label="Example requests">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="example" onClick={() => submit(ex)} disabled={p.pending}>
              {ex}
            </button>
          ))}
        </div>
      </form>
    </aside>
  );
}
