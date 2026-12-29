import type {
  IndividualProblemRecord,
  IndividualSessionRecord,
  IndividualSessionStatus,
} from './individualValidation';
import type {
  ParticipantStatus,
  TeamParticipantRecord,
  TeamSessionRecord,
  TeamSessionStatus,
} from './teamValidation';

export type IndividualFilterStatus = 'all' | IndividualSessionStatus;
export type TeamFilterStatus =
  | 'all'
  | Extract<TeamSessionStatus, 'scheduled' | 'active' | 'completed'>;

export const INDIVIDUAL_FILTER_OPTIONS: readonly {
  value: IndividualFilterStatus;
  label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'planned', label: 'Planned' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
] as const;

export const TEAM_FILTER_OPTIONS: readonly {
  value: TeamFilterStatus;
  label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
] as const;

const PARTICIPANT_SUMMARY_ORDER: readonly ParticipantStatus[] = [
  'solving',
  'solved',
  'stuck',
  'joined',
  'left',
] as const;

/**
 * Safely parses an http/https URL and returns its display hostname (without leading www.).
 * Returns null for empty, malformed, or non-http(s) URLs.
 */
export function extractProblemHostname(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const hostname = parsed.hostname.replace(/^www\./i, '');
    return hostname || null;
  } catch {
    return null;
  }
}

export function filterIndividualSessions(
  sessions: readonly IndividualSessionRecord[],
  statusFilter: IndividualFilterStatus,
  searchQuery: string,
): IndividualSessionRecord[] {
  const needle = searchQuery.trim().toLowerCase();
  return sessions.filter((session) => {
    if (statusFilter !== 'all' && session.status !== statusFilter) {
      return false;
    }
    if (needle && !session.title.toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });
}

export function filterTeamSessions(
  sessions: readonly TeamSessionRecord[],
  statusFilter: TeamFilterStatus,
  searchQuery: string,
): TeamSessionRecord[] {
  const needle = searchQuery.trim().toLowerCase();
  return sessions.filter((session) => {
    if (statusFilter !== 'all' && session.status !== statusFilter) {
      return false;
    }
    if (needle && !session.title.toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });
}

export function countSolvedProblems(
  problems: readonly IndividualProblemRecord[],
): { solved: number; total: number } {
  let solved = 0;
  for (const problem of problems) {
    if (problem.status === 'solved') solved += 1;
  }
  return { solved, total: problems.length };
}

export function summarizeParticipantStatuses(
  participants: readonly TeamParticipantRecord[],
): { status: ParticipantStatus; count: number }[] {
  const counts = new Map<ParticipantStatus, number>();
  for (const p of participants) {
    counts.set(p.status, (counts.get(p.status) ?? 0) + 1);
  }
  const result: { status: ParticipantStatus; count: number }[] = [];
  for (const status of PARTICIPANT_SUMMARY_ORDER) {
    const count = counts.get(status) ?? 0;
    if (count > 0) {
      result.push({ status, count });
    }
  }
  return result;
}
