'use client';
import { createContext, useContext } from 'react';
export const ViewerActionsReturnTarget = createContext<(() => HTMLButtonElement | null) | null>(null);
export function useViewerActionsReturnTarget() { return useContext(ViewerActionsReturnTarget); }
