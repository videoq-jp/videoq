import { useEffect } from 'react';

/**
 * YouTube API Services Developer Policies III.E (#2204): for each embedded video designated
 * Made for Kids, tracking must be off. VideoQ's only tracking is the first-party funnel events
 * in `landingAnalytics`; they pause while such a player is on screen. A video whose status is
 * still unknown counts as Made for Kids, so a missing lookup never enables tracking.
 */
let activeKidsPlayers = 0;

export function trackingPausedForKids(): boolean {
  return activeKidsPlayers > 0;
}

export function embedMustNotTrack(video: { youtube_embed_url?: string | null; youtube_made_for_kids?: boolean | null } | null | undefined): boolean {
  return Boolean(video?.youtube_embed_url) && video?.youtube_made_for_kids !== false;
}

/** Pause tracking while this component shows a Made for Kids (or unknown) YouTube player. */
export function usePauseTrackingForKids(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    activeKidsPlayers += 1;
    return () => { activeKidsPlayers -= 1; };
  }, [active]);
}
