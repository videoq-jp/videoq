import type { ReactNode } from 'react';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import { MenuList, MenuListItem } from '@/components/ui/menu-list';

function SectionHeading({ children, className = 'mb-4' }: { children: ReactNode; className?: string }) {
  return <Heading size="32" className={`text-std-24B-150 md:text-std-32B-150 ${className}`}><HeadingTitle level="h2">{children}</HeadingTitle></Heading>;
}
export function DashboardStats({ title, items }: { title: string; items: { label: string; value: ReactNode }[] }) {
  return <section className="mb-16 md:mb-24">
    <SectionHeading>{title}</SectionHeading>
    <dl className="grid grid-cols-1 border-t border-solid-gray-420 sm:grid-cols-2 lg:grid-cols-4">{items.map(({ label, value }) => <div key={label} className="flex items-baseline justify-between gap-4 border-b border-solid-gray-200 py-4 sm:pr-6">
      <dt className="text-std-17N-170 text-solid-gray-700">{label}</dt><dd className="inline-flex min-h-8 items-center text-std-20B-150 text-solid-gray-800">{value}</dd>
    </div>)}</dl>
  </section>;
}
export function DashboardActions({ title, items, renderAction }: {
  title: string; items: { title: string; description?: ReactNode }[]; renderAction: (index: number, children: ReactNode) => ReactNode;
}) {
  return <section className="mb-16 md:mb-24"><SectionHeading>{title}</SectionHeading><MenuList className="border-t border-solid-gray-420">
    {items.map((item, index) => <MenuListItem key={item.title} className="border-b border-solid-gray-200">{renderAction(index, <>
      <span className="text-std-17B-170 text-solid-gray-800 group-hover/menu-list-item:underline">{item.title}</span>
      {item.description && <div className="text-std-17N-170 text-solid-gray-700">{item.description}</div>}
    </>)}</MenuListItem>)}
  </MenuList></section>;
}
export function DashboardUsage({ title, description, items, unlimitedLabel, loading, notice, upgrade }: {
  title: string; description: string; items: { label: string; value: ReactNode; limit: ReactNode | null; unit?: string }[];
  unlimitedLabel: string; loading?: ReactNode; notice?: ReactNode; upgrade?: ReactNode;
}) {
  return <section className="mb-16 md:mb-24"><SectionHeading>{title}</SectionHeading><p className="mb-4 text-std-17N-170 text-solid-gray-700">{description}</p>
    <dl className="border-t border-solid-gray-420">{items.map(({ label, value, limit, unit }) => <div key={label} className="flex flex-col gap-1 border-b border-solid-gray-200 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-std-17N-170 text-solid-gray-700">{label}</dt><dd className="inline-flex min-h-8 flex-wrap items-baseline text-std-17B-170 text-solid-gray-800">
        {loading ?? <>{value}{unit ? <span className="ml-1 font-normal text-solid-gray-700">{unit}</span> : null}<span className="mx-2 text-solid-gray-600">/</span>{limit ?? unlimitedLabel}{unit && limit !== null ? <span className="ml-1 font-normal text-solid-gray-700">{unit}</span> : null}</>}
      </dd>
    </div>)}</dl>
    {notice && <div className="mt-4">{notice}</div>}{upgrade && <div className="mt-4">{upgrade}</div>}
  </section>;
}
export function DashboardRecentVideos({ title, viewAll, videos, loading, renderLink }: {
  title: string; viewAll: ReactNode; videos: { id: number; title: string; detail: ReactNode }[]; loading?: ReactNode;
  renderLink: (id: number, children: ReactNode) => ReactNode;
}) {
  return <section className="mb-8"><div className="mb-4 flex items-end justify-between gap-4"><SectionHeading className="">{title}</SectionHeading>{viewAll}</div>
    {loading ?? <ul className="border-t border-solid-gray-420">{videos.map(video => <li key={video.id} className="border-b border-solid-gray-200">{renderLink(video.id, <span className="min-w-0">
      <span className="block truncate text-std-17B-170 text-solid-gray-800">{video.title}</span><span className="mt-1 block text-dns-14N-130 text-solid-gray-600">{video.detail}</span>
    </span>)}</li>)}</ul>}
  </section>;
}
