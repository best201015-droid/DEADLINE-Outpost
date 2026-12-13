// Shared state for the mobile "forced landscape" mode.
//
// On touch devices held in portrait, the whole app is rotated 90° with CSS so
// the game always renders in landscape. Code that reads raw pointer
// coordinates (e.g. the 3D engine's aim raycast) needs to convert screen
// coordinates into the rotated app's local space via `toAppCoords`.

let forcedLandscape = false;

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return (
    window.matchMedia('(hover: none) and (pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches)
  );
}

export function isForcedLandscape(): boolean {
  return forcedLandscape;
}

export function setForcedLandscape(value: boolean): void {
  forcedLandscape = value;
}

/**
 * Converts viewport (client) coordinates into the rotated app's local
 * coordinate space. The app is rotated 90° clockwise, so the app's top edge
 * sits along the right side of the physical screen.
 */
export function toAppCoords(clientX: number, clientY: number): { x: number; y: number } {
  if (!forcedLandscape) return { x: clientX, y: clientY };
  return { x: clientY, y: window.innerWidth - clientX };
}

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape') => Promise<void>;
};

/**
 * Best-effort native landscape lock: enters fullscreen and locks the screen
 * orientation where the browser allows it (mostly Android Chrome). Browsers
 * that don't support it (e.g. iOS Safari) fall back to the CSS rotation.
 */
export async function tryLockLandscape(): Promise<void> {
  try {
    const root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: 'hide' });
    }
    const orientation = screen.orientation as LockableOrientation | undefined;
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // Not supported or not permitted — the CSS rotation fallback handles it.
  }
}
