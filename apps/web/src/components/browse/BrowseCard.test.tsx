import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BrowseCard } from './BrowseCard';

describe('browse card navigation and actions', () => {
  it('keeps a course action outside the primary destination and retains its behavior', () => {
    const manage = vi.fn();
    render(<BrowseCard title="線形代数" primaryLink={<a href="/videos/courses/7" />} image={<img src="/fixture.png" alt="" />} metadata="12本の動画" actions={<button onClick={manage}>管理する</button>} />);
    const link = screen.getByRole('link', { name: '線形代数' });
    const button = screen.getByRole('button', { name: '管理する' });
    expect(link).toHaveAttribute('href', '/videos/courses/7');
    expect(link).toContainElement(screen.getByRole('heading', { name: '線形代数' }));
    expect(link).not.toContainElement(button);
    expect(link.querySelector('button,a,input,select,textarea')).toBeNull();
    fireEvent.click(button);
    expect(manage).toHaveBeenCalledOnce();
  });

  it('preserves the supplied navigation adapter and its callback', () => {
    const navigate = vi.fn(event => event.preventDefault());
    render(<BrowseCard title="Lecture" primaryLink={<a href="/en/videos/2" onClick={navigate} data-route="video" />} image={<span>画像なし</span>} status="処理中" />);
    const link = screen.getByRole('link', { name: 'Lecture' });
    expect(link).toHaveAttribute('data-route', 'video');
    expect(screen.getByText('処理中')).toBeVisible();
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('retains the complete long title as the destination name', () => {
    const title = 'VeryLongLectureNameWithoutSpaces'.repeat(8);
    render(<BrowseCard title={title} primaryLink={<a href="/videos/2" />} image={<span>画像なし</span>} />);
    expect(screen.getByRole('link', { name: title })).toHaveTextContent(title);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
