import type { ComponentProps } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { VideoDetailEditDialog } from '@/components/video/detail/VideoDetailEditDialog';

function createProps(overrides: Partial<ComponentProps<typeof VideoDetailEditDialog>> = {}): ComponentProps<typeof VideoDetailEditDialog> {
  return {
    isOpen: true,
    tags: [],
    editedTitle: 'Lecture 1',
    editedDescription: 'Original YouTube description',
    editedTagIds: [],
    isUpdating: false,
    updateError: null,
    onOpenChange: vi.fn(),
    onEditedTitleChange: vi.fn(),
    onEditedDescriptionChange: vi.fn(),
    onEditedTagIdsChange: vi.fn(),
    onCreateNewTag: vi.fn(),
    onSave: vi.fn(),
    ...overrides,
  };
}

const descriptionBox = () => screen.getByRole('dialog').querySelector<HTMLTextAreaElement>('#video-edit-description')!;

describe('VideoDetailEditDialog', () => {
  it('keeps an uploaded video description editable without a source notice', () => {
    render(<VideoDetailEditDialog {...createProps()} />);

    expect(descriptionBox()).not.toHaveAttribute('readonly');
    expect(descriptionBox()).not.toHaveAttribute('aria-describedby');
    expect(document.getElementById('video-edit-description-source')).toBeNull();
  });

  it('makes a YouTube description read-only and explains why', async () => {
    render(<VideoDetailEditDialog {...createProps({ descriptionReadOnly: true })} />);

    expect(descriptionBox()).toHaveAttribute('readonly');
    expect(descriptionBox()).toHaveAttribute('aria-describedby', 'video-edit-description-source');
    await waitFor(() => expect(document.getElementById('video-edit-description-source')).not.toBeEmptyDOMElement());
  });
});
