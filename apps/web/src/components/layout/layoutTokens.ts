// Measured from digital.go.jp: 1190px content + 24px gutters;
// its masthead uses a wider 1440px container. Explicit widths work in Tailwind 4.
export const APP_CONTAINER_CLASS = 'max-w-[77.375rem] px-6';
export const APP_HEADER_CONTAINER_CLASS = 'max-w-[90rem] px-6';

// Video viewer (video detail, course detail, share page and their loading state):
// player column 7fr, side panel 3fr with a 22rem minimum, stacked below lg.
// Change the viewer layout here; every viewer screen reads these tokens.
export const VIEWER_GRID_CLASS = 'flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]';
// Player frame height: leaves room for the mobile side panel and caps tall desktop windows.
export const VIEWER_PLAYER_FRAME_CLASS = 'aspect-video w-full max-h-[clamp(4rem,calc(100dvh-27rem),28dvh)] lg:max-h-[72dvh]';
