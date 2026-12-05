import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from 'react';

type NavigationElement = ReactElement<{ children?: ReactNode; className?: string; 'aria-label'?: string }>;

/** DADS card: image + main form one destination; optional actions remain outside that link. */
export function BrowseCard({ title, primaryLink, image, metadata, status, actions, kind, headingLevel = 'h2' }: {
  title: string;
  kind?: 'video' | 'course';
  headingLevel?: 'h2' | 'h3';
  primaryLink: NavigationElement;
  image: ReactNode;
  metadata?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
}) {
  const Heading = headingLevel;
  return <article data-browse-card data-course-card={kind === 'course' ? '' : undefined} data-video-card={kind === 'video' ? '' : undefined} className="flex min-w-0 flex-col rounded-8 border border-solid-gray-600 bg-white text-solid-gray-800">
    {cloneElement(primaryLink, {
      'aria-label': title,
      className: 'group block min-w-0 flex-1 rounded-8 no-underline focus-visible:outline focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-2 focus-visible:bg-yellow-300 focus-visible:ring-2 focus-visible:ring-yellow-300',
      children: <>
        <div data-browse-image className="aspect-video overflow-hidden rounded-t-8 bg-solid-gray-100 [&>img]:h-full [&>img]:w-full [&>img]:object-cover">{image}</div>
        <div className="min-w-0 space-y-2 p-4">
          <Heading className="break-words text-std-17B-170 text-blue-1000 group-visited:text-magenta-900 underline underline-offset-[0.1875rem] group-hover:decoration-[0.1875rem] group-[:active:not(:focus-visible)]:text-orange-800 group-[:active:not(:focus-visible)]:decoration-1 group-focus-visible:text-blue-1000 [overflow-wrap:anywhere]">{title}</Heading>
          {status && <div className="text-std-16N-170">{status}</div>}
          {metadata && <div className="break-words text-std-16N-170 text-solid-gray-700 [overflow-wrap:anywhere]">{metadata}</div>}
        </div>
      </>,
    })}
    {actions && <div data-browse-actions className="flex flex-wrap gap-4 border-t border-solid-gray-600 p-4">{actions}</div>}
  </article>;
}

/** Two body-text ems between columns; columns shrink to one before a card overflows. */
export function BrowseGrid({ children, hidden }: Pick<ComponentProps<'ul'>, 'children' | 'hidden'>) {
  return <ul hidden={hidden} className="grid min-w-0 [&[hidden]]:hidden grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-[2.125rem]">{children}</ul>;
}
