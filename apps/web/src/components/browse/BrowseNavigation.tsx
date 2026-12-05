import { MenuListItem, menuListItemVariants } from '../ui/menu-list';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@/lib/i18n';
import { features } from '@/lib/deployment';
import { useAuthSession } from '@/lib/authSession';
import { trpc } from '@/lib/trpc';
import { BrowseNavigationList } from './BrowseWorkspace';

export function BrowseNavigation({ activePage }: { activePage?: string }) {
  const { t } = useTranslation();
  const session = useAuthSession();
  const account = useQuery(trpc.account.me.queryOptions(undefined, { enabled: !!session.data?.user && !session.isPending, retry: false, staleTime: 60_000 }));
  const items = [
    { href: '/videos', key: 'videoLibrary', label: 'home' },
    { href: '/videos/courses', key: 'courses', label: 'coursesNav' },
    ...(features.billing ? [{ href: '/pricing', key: 'pricing', label: 'pricing' }] : []),
    { href: '/settings', key: 'settings', label: 'settings' },
    ...(account.data?.is_admin ? [{ href: '/admin', key: 'admin', label: 'admin' }] : []),
  ];
  return <BrowseNavigationList label={t('navigation.primary')}>{items.map(item => <MenuListItem key={item.key}>
    <Link data-type="standard" data-size="regular" data-current={activePage === item.key ? '' : undefined} href={item.href} reloadDocument={item.key === 'pricing' || undefined} className={menuListItemVariants()} aria-current={activePage === item.key ? 'page' : undefined}>{t(`navigation.${item.label}`)}</Link>
  </MenuListItem>)}</BrowseNavigationList>;
}
