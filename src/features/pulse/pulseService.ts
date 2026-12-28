import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { listIndividualSessions } from '../practice/individualService';
import type { IndividualSessionRecord } from '../practice/individualValidation';
import { listTeamSessions } from '../practice/teamService';
import type { TeamSessionRecord } from '../practice/teamValidation';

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
  const [teamSnap, membersSnap, teamSessions, ownIndividualSessions] =
    await Promise.all([
      getDoc(doc(db, 'teams', input.teamId)),
      getDocs(
        query(
          collection(db, 'teamMembers'),
          where('teamId', '==', input.teamId),
        ),
      ),
      listTeamSessions(db, input.teamId),
      listIndividualSessions(db, input.uid),
    ]);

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
  };
}
