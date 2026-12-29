import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import {
  getChallengeCounts,
  listChallenges,
} from '../challenges/challengeService';
import type {
  ChallengeCountsRecord,
  ChallengeRecord,
} from '../challenges/challengeValidation';
import { listIndividualSessions } from '../practice/individualService';
import type { IndividualSessionRecord } from '../practice/individualValidation';
import { listTeamSessions } from '../practice/teamService';
import type { TeamSessionRecord } from '../practice/teamValidation';

export const PULSE_ACTIVE_CHALLENGE_LIMIT = 2;

export interface PulseChallengeItem {
  challenge: ChallengeRecord;
  counts: ChallengeCountsRecord | null;
}

export interface PulseChallengesSummary {
  items: PulseChallengeItem[];
  error: string | null;
}

export interface IndividualSummary {
  total: number;
  planned: number;
  active: number;
  completed: number;
  recent: IndividualSessionRecord[];
}

export interface TeamSummary {
  total: number;
  scheduled: number;
  active: number;
  completed: number;
  recent: TeamSessionRecord[];
}

export interface PulseOverview {
  teamName: string | null;
  activeMemberCount: number;
  team: TeamSummary;
  individual: IndividualSummary;
  activeChallenges: PulseChallengesSummary;
}

/**
 * Pure helper that filters challenges to active, team-scoped entries and caps
 * the list at PULSE_ACTIVE_CHALLENGE_LIMIT (2).
 */
export function summarizeActiveChallenges(
  challenges: readonly ChallengeRecord[],
  countsById: Readonly<Record<string, ChallengeCountsRecord | null | undefined>>,
  expectedTeamId: string,
): PulseChallengeItem[] {
  return challenges
    .filter((c) => c.teamId === expectedTeamId && c.status === 'active')
    .slice(0, PULSE_ACTIVE_CHALLENGE_LIMIT)
    .map((challenge) => ({
      challenge,
      counts: countsById[challenge.id] ?? null,
    }));
}

function readErrorMessage(reason: unknown): string {
  const code =
    typeof reason === 'object' &&
    reason !== null &&
    'code' in reason &&
    typeof (reason as { code: unknown }).code === 'string'
      ? (reason as { code: string }).code
      : '';
  if (code === 'permission-denied') {
    return 'Access denied by Firestore Security Rules.';
  }
  if (reason instanceof Error && reason.message) {
    return reason.message;
  }
  return 'Unable to load active challenges.';
}

async function loadActiveChallengesForPulse(
  db: Firestore,
  teamId: string,
): Promise<PulseChallengesSummary> {
  try {
    const active = await listChallenges(db, teamId, {
      status: 'active',
      maxResults: PULSE_ACTIVE_CHALLENGE_LIMIT,
    });
    const limited = active
      .filter((c) => c.teamId === teamId && c.status === 'active')
      .slice(0, PULSE_ACTIVE_CHALLENGE_LIMIT);

    const countResults = await Promise.allSettled(
      limited.map((c) => getChallengeCounts(db, teamId, c.id)),
    );

    const countsById: Record<string, ChallengeCountsRecord | null> = {};
    for (let i = 0; i < limited.length; i += 1) {
      const res = countResults[i]!;
      countsById[limited[i]!.id] = res.status === 'fulfilled' ? res.value : null;
    }

    return {
      items: summarizeActiveChallenges(limited, countsById, teamId),
      error: null,
    };
  } catch (err) {
    return {
      items: [],
      error: readErrorMessage(err),
    };
  }
}

export function summarizeIndividualSessions(
  sessions: readonly IndividualSessionRecord[],
  expectedOwnerUid: string,
): IndividualSummary {
  const owned = sessions.filter((s) => s.ownerUid === expectedOwnerUid);
  let planned = 0;
  let active = 0;
  let completed = 0;

  for (const s of owned) {
    if (s.status === 'planned') planned += 1;
    else if (s.status === 'active') active += 1;
    else if (s.status === 'completed') completed += 1;
  }

  return {
    total: owned.length,
    planned,
    active,
    completed,
    recent: owned.slice(0, 3),
  };
}

export function summarizeTeamSessions(
  sessions: readonly TeamSessionRecord[],
  expectedTeamId: string,
): TeamSummary {
  const scoped = sessions.filter((s) => s.teamId === expectedTeamId);
  let scheduled = 0;
  let active = 0;
  let completed = 0;

  for (const s of scoped) {
    if (s.status === 'scheduled') scheduled += 1;
    else if (s.status === 'active') active += 1;
    else if (s.status === 'completed') completed += 1;
  }

  return {
    total: scoped.length,
    scheduled,
    active,
    completed,
    recent: scoped.slice(0, 5),
  };
}

/**
 * Loads the v0.1 Pulse overview using only existing approved paths and
 * Security Rules. Never queries another user's private collections.
 */
export async function loadPulseOverview(
  db: Firestore,
  input: { uid: string; teamId: string },
): Promise<PulseOverview> {
  const [coreResults, activeChallengesResult] = await Promise.all([
    Promise.all([
      getDoc(doc(db, 'teams', input.teamId)),
      getDocs(
        query(
          collection(db, 'teamMembers'),
          where('teamId', '==', input.teamId),
        ),
      ),
      listTeamSessions(db, input.teamId),
      listIndividualSessions(db, input.uid),
    ]),
    Promise.allSettled([loadActiveChallengesForPulse(db, input.teamId)]),
  ]);

  const [teamSnap, membersSnap, teamSessions, ownIndividualSessions] =
    coreResults;
  const challengeEntry = activeChallengesResult[0]!;
  const activeChallenges: PulseChallengesSummary =
    challengeEntry.status === 'fulfilled'
      ? challengeEntry.value
      : { items: [], error: readErrorMessage(challengeEntry.reason) };

  const teamName =
    teamSnap.exists() && typeof teamSnap.data()['name'] === 'string'
      ? (teamSnap.data()['name'] as string)
      : null;

  let activeMemberCount = 0;
  for (const snap of membersSnap.docs) {
    if (snap.data()['status'] === 'active') {
      activeMemberCount += 1;
    }
  }

  return {
    teamName,
    activeMemberCount,
    team: summarizeTeamSessions(teamSessions, input.teamId),
    individual: summarizeIndividualSessions(ownIndividualSessions, input.uid),
    activeChallenges,
  };
}
