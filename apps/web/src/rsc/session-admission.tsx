'use client';
import { createContext, useContext } from 'react';

type Admission = { subject: string | null; ready: boolean };
export const SessionAdmission = createContext<Admission | null>(null);

/** UI lifecycle gate only. Protected Server resources still authorize every read. */
export function useSessionAdmission(subject: string) {
  const admission = useContext(SessionAdmission);
  return admission === null || (admission.ready && admission.subject === subject);
}
