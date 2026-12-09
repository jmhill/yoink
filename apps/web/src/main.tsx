import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { initSentry } from './instrument';
import { createAppQueryClient, installLiveQueryTestHook } from './lib/live-query';
import { installSafePointerCapture } from './lib/safe-pointer-capture';
import { createAppRouter } from './router';
import './index.css';

installSafePointerCapture();

const queryClient = createAppQueryClient();
installLiveQueryTestHook(queryClient);

const appRouter = createAppRouter();

// Initialize Sentry with router for route-based tracing
initSentry(appRouter);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={appRouter} />
    </QueryClientProvider>
  </StrictMode>
);
