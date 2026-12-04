import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoursePreview } from './CoursePreview';
import { BrowseCourseCard } from './BrowseCourseCard';
vi.mock('@/lib/apiConfig', () => ({ API_URL: 'https://api.example.test/api' }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const youtube = { id: 1, source_type: 'youtube' as const, youtube_video_id: 'abcdefghijk', file: null };

describe('course previews', () => {
  it('uses the supplied first-video image and retains the count after a failed image', () => {
    const { container } = render(<BrowseCourseCard title="Course" description="Description" count={<span>4 videos</span>} preview={youtube} primaryLink={<a href="/videos/courses/2" />} />);
    const image = container.querySelector('img')!;
    expect(image).toHaveAttribute('src', 'https://img.youtube.com/vi/abcdefghijk/hqdefault.jpg');
    expect(image).toHaveAttribute('alt', '');
    expect(image).toHaveAttribute('loading', 'lazy');
    fireEvent.error(image);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('4 videos')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Course' })).toHaveAttribute('href', '/videos/courses/2');
  });
  it('loads an uploaded first frame only near the viewport, without autoplay or controls', () => {
    let notify!: IntersectionObserverCallback;
    class Observer {
      constructor(callback: IntersectionObserverCallback) { notify = callback; }
      observe() {} disconnect() {} unobserve() {} takeRecords() { return []; }
    }
    vi.stubGlobal('IntersectionObserver', Observer);
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const { container } = render(<CoursePreview preview={{ id: 2, source_type: 'uploaded', youtube_video_id: null, file: '/api/media/video.mp4' }} fallback={<p>No preview</p>} />);
    expect(container.querySelector('video')).toBeNull();
    act(() => notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    const video = container.querySelector('video')!;
    expect(video).toHaveAttribute('src', 'https://api.example.test/api/media/video.mp4');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video.muted).toBe(true);
    expect(video.controls).toBe(false);
    expect(video.autoplay).toBe(false);
    expect(video).toHaveAttribute('aria-hidden', 'true');
    Object.defineProperty(video, 'duration', { value: 120 });
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(0.1);
    expect(play).not.toHaveBeenCalled();
    fireEvent.error(video);
    expect(screen.getByText('No preview')).toBeVisible();
  });
  it('recovers when an unavailable first video is replaced and handles an empty course', () => {
    const { container, rerender } = render(<CoursePreview preview={youtube} fallback={<p>No preview</p>} />);
    fireEvent.error(container.querySelector('img')!);
    rerender(<CoursePreview preview={{ ...youtube, id: 2, youtube_video_id: 'newvideo123' }} fallback={<p>No preview</p>} />);
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://img.youtube.com/vi/newvideo123/hqdefault.jpg');
    rerender(<CoursePreview preview={null} fallback={<p>No preview</p>} />);
    expect(container.querySelector('img,video')).toBeNull();
    expect(screen.getByText('No preview')).toBeVisible();
  });
});
