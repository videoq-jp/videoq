import type { ReactNode } from 'react';
import { BookOpen } from '@/components/common/CourseIcons';

/** Original assistant bubble, also used for the Server-prepared initial greeting. */
export function ChatAssistantBubbleView({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="w-full sm:w-[90%] space-y-2 border border-solid-gray-420 border-l-4 border-l-key-900 bg-white p-4 text-std-17N-170">
        <div className="mb-1 flex items-center gap-2 text-dns-14B-120 font-bold text-key-900">
          <BookOpen className="h-3.5 w-3.5" />
          {label}
        </div>
        {children}
      </div>
    </div>
  );
}
