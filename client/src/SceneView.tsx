import { memo } from 'react';
import { IconPlay } from './icons';

type Props = {
  src: string;
  /** Changing this remounts the iframe — needed when display flags change (Eyes reads them only on load). */
  frameKey: string;
  active: boolean;
  paused: boolean;
  onStart: () => void;
};

/**
 * The left pane. Until the user opts in, it shows a static, CSS-only facade so the
 * page opens instantly and NASA's WebGL engine doesn't spin up the GPU unasked.
 */
export const SceneView = memo(function SceneView({ src, frameKey, active, paused, onStart }: Props) {
  if (!active || paused) {
    return (
      <section className="scene scene--facade" aria-label="3D view">
        <div className="facade">
          <p className="facade__eyebrow">Space Guide</p>
          <h1 className="facade__title">{paused ? 'The 3D view is paused.' : 'The solar system, on request.'}</h1>
          <p className="facade__body">
            {paused
              ? 'Resume to reload the scene where you left it.'
              : 'Ask for a planet, a spacecraft or a moment in history and the view will fly there.'}
          </p>
          <button className="btn btn--primary" onClick={onStart}>
            <IconPlay size={16} />
            {paused ? 'Resume 3D view' : 'Enter the 3D view'}
          </button>
          <p className="facade__note">Uses your graphics card. You can pause it anytime.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="scene" aria-label="3D view">
      <a className="credit" href="https://science.nasa.gov/eyes/" target="_blank" rel="noopener noreferrer">
        3D view: NASA/JPL-Caltech, Eyes on the Solar System
      </a>
      <iframe
        key={frameKey}
        className="scene__frame"
        src={src}
        title="NASA Eyes on the Solar System, interactive 3D view"
        allow="accelerometer; fullscreen"
        allowFullScreen
        // Same-origin is required by Eyes' own scripts; top-navigation, popups and forms are not granted.
        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </section>
  );
});
