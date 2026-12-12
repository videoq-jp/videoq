import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { AuthPageIntro } from '@/components/layout/AuthPageIntro';
import { MessageAlert } from '@/components/common/MessageAlert';
import { InlineLoading } from '@/components/common/InlineLoading';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useAuthSession } from '@/lib/authSession';
import { useI18nNavigate } from '@/lib/i18n';
import { LmsApiError, teachingApi } from '@/lib/teachingApi';
function ConnectionReview({ ticket, userId, email }: { ticket: string; userId: string; email: string }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(''), [error, setError] = useState('');
  const [pending, setPending] = useState(false), [done, setDone] = useState(false);
  const query = useQuery({ queryKey: ['teaching-review', ticket, userId], retry: false,
    queryFn: ({ signal }) => teachingApi.review(ticket, signal) });
  const review = query.data, courseId = selected || String(review?.courses[0]?.id ?? '');
  async function connect() {
    if (!review || pending) return;setPending(true);setError('');
    try {
      await teachingApi.connect(ticket, Number(courseId));
      setDone(true);
    } catch (cause) {
      setError(t(cause instanceof LmsApiError && cause.status === 409 ? 'auth.teachingConnect.conflict' : 'auth.teachingConnect.connectError'));
    } finally { setPending(false); }
  }
  if (done) return <MessageAlert role="status" type="success" message={t('auth.teachingConnect.success')} />;
  if (query.isPending) return <InlineLoading message={t('auth.teachingConnect.loading')} />;
  if (query.error || !review) return <MessageAlert type="error" message={t('auth.teachingConnect.reviewError')} />;
  return <div className="space-y-5">
    {error && <MessageAlert type="error" message={error} />}
    <p>{t('auth.teachingConnect.class', { provider: review.provider === 'moodle' ? 'Moodle' : 'Google Classroom', title: review.title })}</p>
    <p>{t('auth.teachingConnect.teacher', { name: review.teacherName })}</p>
    <p>{t('auth.teachingConnect.account', { email })}</p>
    <div className="space-y-2">
      <Label htmlFor="teaching-course">{t('auth.teachingConnect.course')}</Label>
      <Select value={courseId} onValueChange={setSelected} disabled={pending || !review.courses.length}>
        <SelectTrigger id="teaching-course" blockSize="md" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{review.courses.map(course => <SelectItem key={course.id} value={String(course.id)}>{course.name}</SelectItem>)}</SelectContent>
      </Select>
      {!review.courses.length && <p>{t('auth.teachingConnect.noCourses')}</p>}
    </div>
    <p>{t('auth.teachingConnect.usage')}</p>
    <Button disabled={pending || !courseId} onClick={() => void connect()}>{t(pending ? 'auth.teachingConnect.connecting' : 'auth.teachingConnect.connect')}</Button>
  </div>;
}
export default function TeachingConnectPage() {
  const { t } = useTranslation();
  const session = useAuthSession(), navigate = useI18nNavigate(), location = useLocation();
  const params = new URLSearchParams(location.search), ticket = params.get('ticket');
  const valid = params.size === 1 && !!ticket && /^[a-f0-9]{64}$/.test(ticket);
  const user = session.data?.user;
  return <>
    <AuthPageIntro badge="VideoQ" title={t('auth.teachingConnect.title')} />
    {!valid ? <MessageAlert type="error" message={t('auth.teachingConnect.invalid')} />
      : session.isPending ? <InlineLoading message={t('auth.teachingConnect.loading')} />
      : !user ? <Button onClick={() => navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))}>{t('auth.teachingConnect.login')}</Button>
      : <ConnectionReview key={ticket + ':' + user.id} ticket={ticket} userId={user.id} email={user.email} />}
  </>;
}
