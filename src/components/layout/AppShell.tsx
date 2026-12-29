import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  NAV_GROUP_LABELS,
  NAV_GROUP_ORDER,
  V01_NAV_ITEMS,
  getNavItem,
  type AppRoute,
  type NavItem,
} from '../../app/navigation';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from '../theme/ThemeToggle';

export interface AppShellProps {
  activeRoute: AppRoute;
  onSelectRoute: (route: AppRoute) => void;
  userRole?: 'admin' | 'member';
  headerAction?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}

interface GroupedNavProps {
  items: readonly NavItem[];
  activeRoute: AppRoute;
  onSelect: (route: AppRoute) => void;
  mobile?: boolean;
}

function GroupedNav({
  items,
  activeRoute,
  onSelect,
  mobile = false,
}: GroupedNavProps) {
  return (
    <div className="space-y-6">
      {NAV_GROUP_ORDER.map((group) => {
        const groupItems = items.filter((item) => item.group === group);
        if (groupItems.length === 0) return null;

        const headingId = `${mobile ? 'mobile' : 'desktop'}-nav-group-${group}`;

        return (
          <div key={group} role="group" aria-labelledby={headingId}>
            <div
              id={headingId}
              className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-content-muted"
            >
              {NAV_GROUP_LABELS[group]}
            </div>
            <div className="space-y-1">
              {groupItems.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeRoute;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onSelect(item.id)}
                    className={`relative flex w-full items-center gap-3 rounded-control px-3 text-left text-sm font-medium transition-colors ${
                      mobile ? 'min-h-[42px] py-2' : 'h-9'
                    } ${
                      isActive
                        ? 'bg-accent-subtle/60 text-content-primary ring-1 ring-inset ring-accent/25'
                        : 'text-content-secondary hover:bg-surface-2 hover:text-content-primary'
                    }`}
                  >
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent"
                      />
                    ) : null}
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-accent' : 'text-content-muted'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AppShell({
  activeRoute,
  onSelectRoute,
  userRole = 'member',
  headerAction,
  wide = false,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const current = getNavItem(activeRoute);

  const visibleItems = V01_NAV_ITEMS.filter(
    (item) => !item.adminOnly || userRole === 'admin',
  );

  const handleSelect = (route: AppRoute) => {
    onSelectRoute(route);
    setMobileMenuOpen(false);
  };

  // Allow keyboard dismissal of mobile navigation drawer via Escape.
  useEffect(() => {
    if (!mobileMenuOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-transparent text-content-primary lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-line-subtle lg:bg-sidebar">
        <div className="flex h-14 shrink-0 items-center border-b border-line-subtle px-5">
          <BrandMark />
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-4 py-5"
        >
          <GroupedNav
            items={visibleItems}
            activeRoute={activeRoute}
            onSelect={handleSelect}
          />
        </nav>

        <div className="shrink-0 border-t border-line-subtle px-5 py-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-content-secondary">
              CP Growth Hub
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-control border border-line-subtle bg-surface-1 px-1.5 py-0.5 font-mono text-[11px] leading-4 text-content-muted">
                v0.1
              </span>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line-subtle bg-sidebar px-4 lg:hidden">
        <BrandMark />
        <button
          ref={menuButtonRef}
          type="button"
          aria-label={
            mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
          }
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMobileMenuOpen((open) => !open)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-line-subtle bg-surface-1 text-content-primary transition-colors hover:bg-surface-2"
        >
          {mobileMenuOpen ? (
            <X className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Menu className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile nav drawer + outside-click backdrop */}
      {mobileMenuOpen ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => {
              setMobileMenuOpen(false);
              menuButtonRef.current?.focus();
            }}
            className="fixed inset-0 z-20 bg-scrim lg:hidden"
          />
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="fixed inset-x-0 top-14 z-30 max-h-[calc(100vh-3.5rem)] overflow-y-auto border-b border-line-subtle bg-sidebar px-4 py-4 lg:hidden"
          >
            <GroupedNav
              items={visibleItems}
              activeRoute={activeRoute}
              onSelect={handleSelect}
              mobile
            />
            <div className="mt-4 flex items-center justify-between border-t border-line-subtle px-3 pt-3.5 text-xs">
              <span className="font-medium text-content-secondary">
                CP Growth Hub
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded-control border border-line-subtle bg-surface-1 px-1.5 py-0.5 font-mono text-[11px] leading-4 text-content-muted">
                  v0.1
                </span>
                <ThemeToggle />
              </div>
            </div>
          </nav>
        </>
      ) : null}

      {/* Main workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`border-b border-line-subtle bg-surface-1 ${
            wide ? 'px-4 py-4 sm:px-5 lg:px-6' : 'px-4 py-5 sm:px-6 lg:px-8'
          }`}
        >
          <div
            className={`mx-auto flex w-full flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${
              wide ? 'max-w-none' : 'max-w-5xl'
            }`}
          >
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight text-content-primary">
                {current.label}
              </h1>
              <p className="mt-1 text-sm text-content-secondary">
                {current.description}
              </p>
            </div>
            {headerAction ? (
              <div className="shrink-0">{headerAction}</div>
            ) : null}
          </div>
        </header>

        <main
          className={`mx-auto w-full flex-1 ${
            wide
              ? 'max-w-none px-4 py-4 sm:px-5 lg:px-6'
              : 'max-w-5xl px-4 py-6 sm:px-6 lg:px-8'
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
