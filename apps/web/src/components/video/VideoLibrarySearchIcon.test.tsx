import { renderToStaticMarkup } from 'react-dom/server';
import { Search } from 'lucide-react';
import { expect, it } from 'vitest';
import { VideoLibrarySearchIcon } from './VideoLibrarySearchIcon';

it('preserves the original search icon SVG, classes and accessibility attributes', () => {
  const props = { className: 'absolute left-4 top-1/2 -translate-y-1/2 text-solid-gray-600 w-4 h-4 z-10' };
  expect(renderToStaticMarkup(<VideoLibrarySearchIcon {...props} />)).toBe(renderToStaticMarkup(<Search {...props} />));
});
