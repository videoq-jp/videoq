import { expect, it } from 'vitest';
import { coursePreviewMediaUrl } from '../course-preview-media';
it('preserves signed media URLs and resolves relative API paths without a browser origin', () => {
  expect(coursePreviewMediaUrl('https://media.example.test/video?signature=fixture', '/api')).toBe('https://media.example.test/video?signature=fixture');
  expect(coursePreviewMediaUrl('/api/media/video.mp4', 'https://api.example.test/prefix')).toBe('https://api.example.test/api/media/video.mp4');
  expect(coursePreviewMediaUrl('media/video.mp4', 'https://api.example.test/prefix')).toBe('https://api.example.test/prefix/media/video.mp4');
  expect(coursePreviewMediaUrl('/api/media/video.mp4', '/api')).toBe('/api/media/video.mp4');
  expect(coursePreviewMediaUrl('media/video.mp4', '/prefix/api')).toBe('/prefix/api/media/video.mp4');
});
