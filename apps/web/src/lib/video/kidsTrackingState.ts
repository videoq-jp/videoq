/**
 * How many Made for Kids (or not-yet-checked) YouTube players are on screen (#2204).
 * Kept free of React so the static pages' analytics bundle stays small.
 */
let activeKidsPlayers = 0;

export function trackingPausedForKids(): boolean {
  return activeKidsPlayers > 0;
}

export function holdKidsPlayer(): () => void {
  activeKidsPlayers += 1;
  return () => { activeKidsPlayers -= 1; };
}
