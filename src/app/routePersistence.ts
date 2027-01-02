import { V01_NAV_ITEMS, type AppRoute } from './navigation';

const VALID_ROUTES = new Set<string>(V01_NAV_ITEMS.map((item) => item.id));

/**
 * Parses an AppRoute from a URL hash string (e.g. `#/academia` or `#academia`).
 * Never inspects or modifies query parameters so `?invite=` onboarding links
 * remain completely unaffected.
 */
export function parseRouteFromHash(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (VALID_ROUTES.has(cleaned)) {
    return cleaned as AppRoute;
  }
  return 'pulse';
}

export function formatRouteHash(route: AppRoute): string {
  return `#/${route}`;
}
