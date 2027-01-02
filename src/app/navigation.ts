import type { LucideIcon } from 'lucide-react';
import {
  GraduationCap,
  LayoutDashboard,
  ShieldCheck,
  Swords,
  UserCircle2,
} from 'lucide-react';

export type AppRoute = 'pulse' | 'arena' | 'academia' | 'admin' | 'account';

export type NavGroup = 'workspace' | 'management' | 'account';

export interface NavItem {
  id: AppRoute;
  label: string;
  description: string;
  icon: LucideIcon;
  group: NavGroup;
  adminOnly?: boolean;
}

export const NAV_GROUP_LABELS: Record<NavGroup, string> = {
  workspace: 'Workspace',
  management: 'Management',
  account: 'Account',
};

export const NAV_GROUP_ORDER: readonly NavGroup[] = [
  'workspace',
  'management',
  'account',
] as const;

/**
 * Approved v0.1 functional navigation inventory (H1 §8).
 * Connect (v0.3) and Growth (v0.4) are intentionally excluded from v0.1 routes.
 */
export const V01_NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'pulse',
    label: 'Pulse',
    description: 'Team overview and permitted status updates.',
    icon: LayoutDashboard,
    group: 'workspace',
  },
  {
    id: 'arena',
    label: 'Arena',
    description: 'Individual Practice, Team Practice, and Team Challenges.',
    icon: Swords,
    group: 'workspace',
  },
  {
    id: 'academia',
    label: 'Academia',
    description: 'Structured M0–M7 learning path, mastery, mistakes, and revision.',
    icon: GraduationCap,
    group: 'workspace',
  },
  {
    id: 'admin',
    label: 'Team Admin',
    description: 'Team settings, membership, and member-only invitations.',
    icon: ShieldCheck,
    group: 'management',
    adminOnly: true,
  },
  {
    id: 'account',
    label: 'Account',
    description: 'Authentication entry, profile basics, and session controls.',
    icon: UserCircle2,
    group: 'account',
  },
] as const;

export function getNavItem(route: AppRoute): NavItem {
  const found = V01_NAV_ITEMS.find((item) => item.id === route);
  return found ?? V01_NAV_ITEMS[0]!;
}
