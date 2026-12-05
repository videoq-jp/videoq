import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LibraryThumbnail } from './LibraryThumbnail';
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('library video previews', () => {
  it('keeps server HTML free of media requests', () => {
    const html = renderToStaticMarkup(<LibraryThumbnail src="/api/videos/7/file"><span>Preview</span></LibraryThumbnail>);
    expect(html).toContain('Preview'); expect(html).not.toContain('<video');
  });
  it('loads metadata only on intersection, then plays and resets on row mouse entry/exit', () => {
    let update!: IntersectionObserverCallback;
    const observe = vi.fn(), disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class { constructor(callback: IntersectionObserverCallback) { update = callback; } observe = observe; disconnect = disconnect; });
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const { container } = render(<div data-video-card><LibraryThumbnail src="/api/videos/7/file"><span>Preview</span></LibraryThumbnail><p>Title outside the thumbnail</p></div>);
    expect(container.querySelector('video')).toBeNull();
    act(() => { update([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver); });
    const video = container.querySelector('video')!;
    expect(video).toHaveAttribute('aria-hidden', 'true'); expect(video.tabIndex).toBe(-1);
    expect(video.getAttribute('src')).toBe('/api/videos/7/file'); expect(video.preload).toBe('metadata');
    fireEvent.mouseEnter(container.firstElementChild!); expect(play).toHaveBeenCalledTimes(1);
    video.currentTime = 2; fireEvent.mouseLeave(container.firstElementChild!);
    expect(pause).toHaveBeenCalledTimes(1); expect(video.currentTime).toBe(0);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
