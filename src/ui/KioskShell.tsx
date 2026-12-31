'use client';

import { useRef } from 'react';

/** Core owns this mount point. Runtime integration follows the renderer handoff. */
export function KioskShell() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  return (
    <main className="kiosk">
      <header>
        <p className="eyebrow">Living Worlds</p>
        <h1>A little movement. A living world.</h1>
        <p>One shared garden, ready for its visitors.</p>
      </header>
      <section className="stage" aria-label="Virtual mirror stage">
        <canvas ref={canvasRef} aria-label="Character rendering canvas">
          Your kiosk browser needs canvas support.
        </canvas>
        <div className="stage-message" role="status">
          <strong>The garden starts here</strong>
          <span>Scaffold ready · camera and characters are not connected yet</span>
        </div>
      </section>
      <footer>Local processing · Temporary visitor IDs · No image storage</footer>
    </main>
  );
}
