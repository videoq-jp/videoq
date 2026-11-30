import type { TFunction } from 'i18next';
import { BrandLogo } from '../components/layout/BrandLogo';
import { ViewerHeaderView } from '../components/video/ViewerHeaderView';
import { localizedPath } from '../lib/seo';
import { ApplicationLink } from './ApplicationLink';
import { ServerCourseActions } from './ServerCourseActions';

/** Original masthead markup; title, branding, labels and action presentation stay on the Server. */
export function ServerCourseHeader({ name, locale, canManage, t }: { name: string; locale: 'ja' | 'en'; canManage: boolean; t: TFunction }) {
  return <ViewerHeaderView title={name} brand={<ApplicationLink to={localizedPath('/videos/courses', locale)} className="site-header-logo text-std-20B-150"><BrandLogo /></ApplicationLink>}>
    <ServerCourseActions canManage={canManage} t={t} />
  </ViewerHeaderView>;
}
