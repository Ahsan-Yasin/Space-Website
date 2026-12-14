type Props = { open: boolean; unread: boolean; onClick: () => void };

/** Floating launcher: a small Earth that opens the guide; turns into a close button when open. */
export function EarthButton({ open, unread, onClick }: Props) {
  return (
    <button
      className={`launcher${open ? ' is-open' : ''}`}
      onClick={onClick}
      aria-label={open ? 'Close space guide' : 'Open space guide'}
      aria-expanded={open}
      aria-controls="guide"
    >
      <svg className="launcher__earth" viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <radialGradient id="ocean" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#5aa9ff" />
            <stop offset="0.55" stopColor="#1f6fd6" />
            <stop offset="1" stopColor="#0a2a63" />
          </radialGradient>
          <radialGradient id="shade" cx="30%" cy="25%" r="85%">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.55" />
          </radialGradient>
          <clipPath id="globe"><circle cx="20" cy="20" r="17" /></clipPath>
        </defs>
        <circle cx="20" cy="20" r="17" fill="url(#ocean)" />
        <g clipPath="url(#globe)" fill="#7ed39a" opacity="0.92">
          {/* Stylised Americas and Africa/Europe — recognisable at 28px, not cartographic. */}
          <path d="M9 9c3-2 7-1.5 8 1 .8 2-1.5 3-1 5 .4 1.8 2.5 2 2.2 4.4-.3 2.2-2.6 2.6-3 5-.3 2 1 4.5-.6 6-1.4 1.2-3.2-.8-3.6-3-.5-2.6.4-4.6-1-6.6C8.6 18.6 6 17.6 6.4 14.6 6.7 12.3 7.4 10.2 9 9z" />
          <path d="M24 8.5c2.4-.6 5 .2 6.6 2 1.3 1.4.4 3-1.3 3.4-1.5.4-1.6 1.8-.4 2.8 1.6 1.3 3.6 1.4 4.1 3.6.6 2.6-1 5-2.6 7.2-1.4 1.9-2.4 4.6-4.6 4.4-1.8-.2-1.6-2.6-1.4-4.4.2-2-1.2-3.2-2.2-4.8-1-1.7-.4-3.6 1-4.6 1.2-.9 1-2.3-.1-3.1-1.4-1-1.6-2.9.2-3.8z" />
        </g>
        <circle cx="20" cy="20" r="17" fill="url(#shade)" />
        <circle cx="20" cy="20" r="16.5" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="1" />
      </svg>
      <svg className="launcher__close" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {unread && !open && <span className="launcher__dot" aria-label="New reply" />}
    </button>
  );
}
