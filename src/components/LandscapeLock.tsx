import React, { useEffect, useLayoutEffect, useState } from 'react';
import { isTouchDevice, setForcedLandscape, tryLockLandscape } from '../lib/orientation.ts';

interface ViewportState {
  width: number;
  height: number;
  rotate: boolean;
}

function measure(): ViewportState {
  const width = window.innerWidth;
  const height = window.innerHeight;
  return { width, height, rotate: isTouchDevice() && height > width };
}

/**
 * Keeps the game in landscape on mobile. It first tries a native
 * fullscreen + orientation lock on the first tap; if the device is still
 * held in portrait (or the browser doesn't support locking), the whole app
 * is rotated 90° so it always displays landscape.
 */
export function LandscapeLock({ children }: { children: React.ReactNode }) {
  const [vp, setVp] = useState<ViewportState>(measure);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setVp(measure()));
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    screen.orientation?.addEventListener?.('change', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      screen.orientation?.removeEventListener?.('change', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  // Try the native landscape lock once, on the first tap (browsers require a
  // user gesture for fullscreen / orientation lock).
  useEffect(() => {
    if (!isTouchDevice()) return;
    const onFirstTouch = () => {
      void tryLockLandscape();
    };
    window.addEventListener('pointerdown', onFirstTouch, { once: true, capture: true });
    return () => window.removeEventListener('pointerdown', onFirstTouch, { capture: true });
  }, []);

  useLayoutEffect(() => {
    setForcedLandscape(vp.rotate);
  }, [vp.rotate]);

  const style: React.CSSProperties & Record<'--app-h', string> = vp.rotate
    ? {
        position: 'fixed',
        top: 0,
        left: 0,
        width: `${vp.height}px`,
        height: `${vp.width}px`,
        transformOrigin: 'top left',
        transform: 'rotate(90deg) translateY(-100%)',
        overflow: 'hidden',
        '--app-h': `${vp.width}px`,
      }
    : {
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        '--app-h': '100vh',
      };

  return (
    <div data-forced-landscape={vp.rotate ? 'true' : undefined} style={style}>
      {children}
    </div>
  );
}
