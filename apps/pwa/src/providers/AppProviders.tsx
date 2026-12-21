'use client';

import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';

import { prefetchTagCatalogue } from '@/features/requests/tags';
import { MobileGate } from '@/shell/MobileGate';
import { InstallCoachPrompt } from '@/components/pwa/InstallCoachPrompt';
import { PwaUpdatePrompt } from '@/components/pwa/PwaUpdatePrompt';
import { AppToaster } from '@/components/ui/AppToaster';
import { ContextualAuthProvider } from '@/features/auth/ContextualAuthProvider';
import { SessionProvider } from '@/features/auth/session';
import { queryClient } from '@/lib/query/client';
import { PhoneFrame } from '@/components/layout/PhoneFrame';
import { ThemeProvider } from '@/theme/ThemeProvider';

export function AppProviders({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    void prefetchTagCatalogue();
  }, []);

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <ContextualAuthProvider>
            <AppToaster />
            <MobileGate>
              <PhoneFrame>{children}</PhoneFrame>
              <PwaUpdatePrompt />
            </MobileGate>
            <InstallCoachPrompt />
          </ContextualAuthProvider>
        </SessionProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
