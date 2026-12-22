import { fireEvent, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LandingDemoVideo } from '@/components/landing/LandingDemoVideo';

it('preserves play, blocked playback, failure and retry on static markup', async () => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<LandingDemoVideo staticDocument />);
  document.body.append(host);
  const playMedia = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const loadMedia = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  try {
    await import('@/public-document');
    const page = within(host);
    // The state toggles use the `hidden` attribute, which role queries skip by default.
    // eslint-disable-next-line no-restricted-syntax -- <video> has no role, and its label is shared with the section
    const video = host.querySelector('video')!;
    const play = page.getByRole('button', { name: 'landing.film.play', hidden: true });
    const error = page.getByText('landing.film.error');
    const blocked = page.getByText('landing.film.blocked');
    const retry = page.getByRole('button', { name: 'landing.film.retry', hidden: true });
    expect(video.preload).toBe('none');
    expect(video.controls).toBe(false);
    expect(play.hidden).toBe(false);
    expect(error.hidden).toBe(true);
    fireEvent.click(play);
    expect(playMedia).toHaveBeenCalledOnce();
    fireEvent.play(video);
    expect(play.hidden).toBe(true);
    expect(video.controls).toBe(true);
    fireEvent.error(video);
    expect(error.hidden).toBe(false);
    fireEvent.click(retry);
    expect(loadMedia).toHaveBeenCalledOnce();
    expect(error.hidden).toBe(true);
    expect(play.hidden).toBe(false);
    expect(video.controls).toBe(false);
    playMedia.mockRejectedValueOnce(new Error('Playback denied'));
    fireEvent.click(play);
    await waitFor(() => expect(blocked.hidden).toBe(false));
    expect(video.controls).toBe(true);
    expect(play.hidden).toBe(true);
    fireEvent.play(video);
    expect(blocked.hidden).toBe(true);
    fireEvent.error(video);
    fireEvent.click(retry);
    let rejectOld!: (reason: Error) => void;
    playMedia.mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject; }));
    fireEvent.click(play);
    fireEvent.error(video);
    fireEvent.click(retry);
    rejectOld(new Error('Old attempt'));
    await Promise.resolve();
    expect(blocked.hidden).toBe(true);
    expect(play.hidden).toBe(false);
    expect(video.controls).toBe(false);
  } finally { host.remove(); playMedia.mockRestore(); loadMedia.mockRestore(); }
});
