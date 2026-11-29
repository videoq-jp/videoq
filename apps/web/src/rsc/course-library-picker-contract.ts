import type { ReactNode } from 'react';
export type CourseLibraryPickerIslandProps = {
  subject: string; courseId: number; locale: 'ja' | 'en'; open: boolean; admitted: boolean;
  loading: ReactNode; failure: ReactNode;
  onClose: () => void; onSaved: () => Promise<void>;
};
