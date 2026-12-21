import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { publicAccessToken } from '@videoq/domain/public-course';
import { SharedCourseView } from '@/components/video/SharedCourseView';
import { Link } from '@/lib/i18n';
import { PublicCourseNoticeLinks } from '@/components/public-course/PublicCourseNoticeDialogs';

/** What viewers need to know before asking: storage, limits and YouTube's own data collection. */
function PublicCourseNotice({ slug }: { slug: string }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1 py-1 text-std-16N-170 text-solid-gray-700">
      <p>{t('publicCourse.notice.questions')}</p>
      <p>{t('publicCourse.notice.limits')}</p>
      <p>
        {t('publicCourse.notice.youtube')}{' '}
        <Link className="underline" href="/privacy">{t('publicCourse.notice.privacy')}</Link>
      </p>
      <PublicCourseNoticeLinks slug={slug} />
    </div>
  );
}

/** Public course at /c/{slug} (#2178): the shared viewer, without community Q&A. */
export default function PublicCoursePage() {
  const params = useParams<{ slug: string }>();
  const slug = (params?.slug ?? '').toLowerCase();
  return <SharedCourseView shareToken={publicAccessToken(slug)} communityQa={false} intro={<PublicCourseNotice slug={slug} />} />;
}
