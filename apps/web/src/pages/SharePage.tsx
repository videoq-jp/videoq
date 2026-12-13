import { useParams } from 'react-router';
import { SharedCourseView } from '@/components/video/SharedCourseView';

export default function SharePage() {
  const params = useParams<{ token: string }>();
  return <SharedCourseView shareToken={params?.token ?? ''} />;
}
