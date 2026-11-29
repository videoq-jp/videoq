export function seekAndPlay(element: HTMLVideoElement, seconds: number) {
  element.currentTime = seconds;
  // Browser autoplay restrictions leave the native play controls available.
  void element.play().catch(() => {});
}

/** Reattach the same paused selection after verification; never starts playback. */
export function restorePausedPosition(element: HTMLVideoElement, seconds: number) {
  try {
    element.currentTime = Number.isFinite(element.duration) && element.duration > 0 ? Math.min(seconds, element.duration) : seconds;
    return true;
  } catch { return false; } // Metadata can be unavailable until a later canplay.
}
