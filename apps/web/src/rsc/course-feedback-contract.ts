import type { FeedbackContextValue } from '../components/common/feedback';
export type CourseFeedbackIslandProps = {
  locale: 'ja' | 'en';
  register: (service: FeedbackContextValue | null) => void;
};
