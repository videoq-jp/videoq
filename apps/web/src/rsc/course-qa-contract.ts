export type CourseQaIslandProps = {
  subject: string; courseId: number; locale: 'ja' | 'en'; videoId?: number; videoTitle?: string;
  active: boolean; admitted: boolean; onVideoPlay: (id: number, time: string) => void;
};
