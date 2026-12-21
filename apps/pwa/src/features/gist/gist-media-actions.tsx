'use client';

import { createContext, useContext, type ReactNode } from 'react';

export type GistMediaActions = {
  onReplaceImage: (pos: number) => void | Promise<void>;
  onReplaceVideo: (pos: number) => void | Promise<void>;
  onDeleteMedia: (pos: number) => void;
  onSetCover: (pos: number) => void;
};

const GistMediaActionsContext = createContext<GistMediaActions | null>(null);

export function GistMediaActionsProvider({
  value,
  children,
}: {
  value: GistMediaActions;
  children: ReactNode;
}) {
  return <GistMediaActionsContext.Provider value={value}>{children}</GistMediaActionsContext.Provider>;
}

export function useGistMediaActions() {
  const value = useContext(GistMediaActionsContext);
  if (!value) {
    throw new Error('useGistMediaActions must be used within GistMediaActionsProvider');
  }
  return value;
}

export function useOptionalGistMediaActions() {
  return useContext(GistMediaActionsContext);
}