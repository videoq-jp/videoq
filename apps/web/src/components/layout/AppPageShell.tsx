import type { ReactNode } from 'react';
import { AppFooter } from '@/components/layout/AppFooter';
import { AppNav, type ActivePage } from '@/components/layout/AppNav';
import { APP_CONTAINER_CLASS } from '@/components/layout/layoutTokens';
import { useAuthSession } from '@/lib/authSession';

interface AppPageShellProps {
  activePage?: ActivePage;
  children: ReactNode;
  contentClassName?: string;
  /** `viewer` renders children only: the viewer screens own their full-height layout. */
  variant?: 'standard' | 'viewer';
}

export function AppPageShell({
  activePage,
  children,
  contentClassName = APP_CONTAINER_CLASS,
  variant = 'standard',
}: AppPageShellProps) {
  const session = useAuthSession();
  if (variant === 'viewer') return <>{children}</>;
  // Hidden while the session loads too, so the links do not flash and vanish
  // for the signed-in majority.
  const showAuthLinks = !session.isPending && !session.data?.user;

  return (
    <div className="flex min-h-screen flex-col bg-background text-solid-gray-800">
      <AppNav activePage={activePage} />
      <main className={`mx-auto w-full flex-1 pb-36 pt-12 lg:pt-20 ${contentClassName}`}>
        {children}
      </main>
      <AppFooter showAuthLinks={showAuthLinks} />
    </div>
  );
}
