import { Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { V01_NAV_ITEMS, getNavItem, type AppRoute } from '../../app/navigation';

export interface AppShellProps {
  activeRoute: AppRoute;
  onSelectRoute: (route: AppRoute) => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  onSelectRoute,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const current = getNavItem(activeRoute);

  const handleSelect = (route: AppRoute) => {
    onSelectRoute(route);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex h-14 items-center border-b border-slate-200 px-5">
          <span className="text-sm font-semibold tracking-tight text-slate-900">
            CP Growth Hub
          </span>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
          {V01_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeRoute;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleSelect(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          Private Team Core (v0.1 scaffold)
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <span className="text-sm font-semibold tracking-tight text-slate-900">
          CP Growth Hub
        </span>
        <button
          type="button"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMobileMenuOpen((open) => !open)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
        >
          {mobileMenuOpen ? (
            <X className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Menu className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile nav drawer */}
      {mobileMenuOpen ? (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="border-b border-slate-200 bg-white p-3 lg:hidden"
        >
          <div className="space-y-1">
            {V01_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeRoute;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleSelect(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      ) : null}

      {/* Main workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white px-4 py-5 sm:px-6 lg:px-8">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            {current.label}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{current.description}</p>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
