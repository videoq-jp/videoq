import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as original from 'lucide-react';
import * as prepared from './CourseIcons';
const icons = ['ArrowUp', 'ArrowDown', 'ArrowRight', 'GripVertical', 'Plus', 'Trash2', 'Pencil', 'LogOut', 'Share2', 'AlignLeft', 'List', 'Sparkles', 'MessageCircle'] as const;
describe('original course icon presentation', () => {
  it.each(icons)('preserves exact SVG attributes, classes and nodes: %s', name => {
    for (const props of [{ className: 'h-4 w-4' }, { className: 'h-5 w-5', 'aria-hidden': true as const }]) {
      expect(renderToStaticMarkup(createElement(prepared[name], props))).toBe(renderToStaticMarkup(createElement(original[name], props)));
    }
  });
});
