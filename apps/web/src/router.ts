import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { parseAppSearch } from './lib/invitation-code-search';

export const createAppRouter = () =>
  createRouter({
    routeTree,
    basepath: '/',
    parseSearch: parseAppSearch,
  });

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
