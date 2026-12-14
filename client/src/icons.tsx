// Inline SVG icons (no icon library). 1.6px strokes, currentColor, 20px grid.
type P = { size?: number };
const base = (size = 18) => ({
  width: size,
  height: size,
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const IconSend = ({ size }: P) => (
  <svg {...base(size)}><path d="M10 16V4M4.5 9.5 10 4l5.5 5.5" /></svg>
);
export const IconRecenter = ({ size }: P) => (
  <svg {...base(size)}><circle cx="10" cy="10" r="2.2" /><path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3" /></svg>
);
export const IconOrbit = ({ size }: P) => (
  <svg {...base(size)}><circle cx="10" cy="10" r="2.4" /><ellipse cx="10" cy="10" rx="7.5" ry="3.2" transform="rotate(-20 10 10)" /></svg>
);
export const IconLock = ({ size }: P) => (
  <svg {...base(size)}><rect x="4.5" y="9" width="11" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>
);
export const IconPause = ({ size }: P) => (
  <svg {...base(size)}><path d="M7.5 5v10M12.5 5v10" /></svg>
);
export const IconPlay = ({ size }: P) => (
  <svg {...base(size)}><path d="M7 4.8v10.4L15.2 10z" /></svg>
);
export const IconScene = ({ size }: P) => (
  <svg {...base(size)}><path d="M4 10h10M10 5l5 5-5 5" /></svg>
);
export const IconTrash = ({ size }: P) => (
  <svg {...base(size)}><path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6" /></svg>
);
export const IconChevronDown = ({ size }: P) => (
  <svg {...base(size)}><path d="M5.5 8l4.5 4.5L14.5 8" /></svg>
);
