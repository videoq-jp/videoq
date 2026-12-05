import { BrowseSearchProvider } from '../browse/BrowseSearch';
import { BrowseWorkspace } from '../browse/BrowseWorkspace';
import { BrowseNavigation } from '../browse/BrowseNavigation';
import type { ReactNode } from 'react';
import { AppFooter } from '@/components/layout/AppFooter';
import { AppNav, type ActivePage } from '@/components/layout/AppNav';
import { APP_CONTAINER_CLASS } from '@/components/layout/layoutTokens';

interface AppPageShellProps {
  activePage?: ActivePage;
  children: ReactNode;
  contentClassName?: string;
  variant?: 'standard' | 'workspace' | 'viewer' | 'browse';
}

export function AppPageShell({
  activePage,
  children,
  contentClassName = APP_CONTAINER_CLASS,
  variant = 'standard',
}: AppPageShellProps) {
  if (variant === 'viewer') return <>{children}</>;

  const mainClassName = variant === 'workspace'
    ? 'flex w-full flex-1 flex-col'
    : `mx-auto w-full flex-1 pb-36 pt-12 lg:pt-20 ${contentClassName}`;

  const shell = (
    <div
      className={`flex min-h-screen flex-col text-solid-gray-800 ${variant === 'standard' || variant === 'browse' ? 'bg-background' : 'bg-solid-gray-50'}${variant === 'browse' ? ' browse-search-shell' : ''}`}
    >
      <AppNav activePage={activePage} navigationMode={variant === 'browse' ? 'sidebar' : 'header'} />
      {variant === 'browse' ? <BrowseWorkspace navigation={<BrowseNavigation activePage={activePage} />}>{children}</BrowseWorkspace> : <main className={mainClassName}>{children}</main>}
      {(variant === 'standard' || variant === 'browse') && <AppFooter />}
    </div>
  );
  return <BrowseSearchProvider>{shell}</BrowseSearchProvider>;
}
