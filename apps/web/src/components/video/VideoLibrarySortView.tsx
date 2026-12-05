import type { ComponentProps } from 'react';

export type LibrarySortLabels = { uploadedDesc: string; uploadedAsc: string; titleAsc: string };

/** DADS select: the option list belongs to the operating system. */
export function VideoLibrarySortView({ labels, ...props }: ComponentProps<'select'> & { labels: LibrarySortLabels }) {
  return <select id="videos-sort" name="ordering" data-slot="library-sort" data-size="md"
    className="min-h-12 min-w-[min(100%,12rem)] max-w-full rounded-8 border border-solid-gray-600 bg-white px-4 py-3 text-oln-16N-100 text-solid-gray-800 hover:border-black focus:outline focus:outline-4 focus:outline-black focus:outline-offset-2 focus:ring-2 focus:ring-yellow-300" {...props}>
    <option value="uploaded_at_desc">{labels.uploadedDesc}</option>
    <option value="uploaded_at_asc">{labels.uploadedAsc}</option>
    <option value="title_asc">{labels.titleAsc}</option>
  </select>;
}
