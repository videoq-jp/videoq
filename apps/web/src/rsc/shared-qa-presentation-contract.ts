import type { Dispatch, ReactNode, SetStateAction } from 'react';
export type SharedQaOutput = { view: ReactNode; current: () => boolean };
export type SharedQaOutputTarget = Dispatch<SetStateAction<SharedQaOutput | null>>;
