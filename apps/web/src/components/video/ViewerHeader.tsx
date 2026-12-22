import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { Link } from '@/lib/i18n';
import { ViewerHeaderView } from './ViewerHeaderView';

export function ViewerHeader({ title, backHref = '/', children }: {
  title: string;
  backHref?: string;
  children?: ReactNode;
}) {
  return (
    <ViewerHeaderView title={title} brand={
      <Link href={backHref} className="site-header-logo text-std-20B-150">
        <BrandLogo />
      </Link>
    }>{children}</ViewerHeaderView>
  );
}
