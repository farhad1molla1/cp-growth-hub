/**
 * Idempotent, non-overwriting local emulator seed script for CP Academia (M0–M2).
 *
 * Safety boundaries:
 * - Strictly emulator-only: refuses `cp-growth-hub`, any non-demo project ID,
 *   and any non-loopback host.
 * - Never overwrites existing Firestore documents (checks GET before writing).
 * - Never reads `.env.local` or touches production credentials.
 * - Uses only localhost Auth (127.0.0.1:9099) and Firestore (127.0.0.1:8080) emulators.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const PROJECT_ID = 'demo-cp-growth-hub';
export const TEAM_ID = 'team-local-dev';
export const AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';
export const FIRESTORE_EMULATOR_URL = 'http://127.0.0.1:8080';
export const LOCAL_ADMIN_EMAIL = 'local-admin@demo.local';
export const LOCAL_ADMIN_PASSWORD =
  process.env.LOCAL_ADMIN_PASSWORD || 'LocalDev-12345!';

function assertSafeTarget() {
  if (!PROJECT_ID.startsWith('demo-') || PROJECT_ID === 'cp-growth-hub') {
    throw new Error(`Refused non-demo project ID: ${PROJECT_ID}`);
  }
  for (const rawUrl of [AUTH_EMULATOR_URL, FIRESTORE_EMULATOR_URL]) {
    const parsed = new URL(rawUrl);
    if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
      throw new Error(`Refused non-loopback emulator host: ${parsed.hostname}`);
    }
  }
}

function loadJson(relPath) {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8'));
}

const str = (v) => ({ stringValue: String(v ?? '') });
const int = (v) => ({ integerValue: String(Math.trunc(Number(v ?? 0))) });
const ts = (iso) => ({ timestampValue: iso });
const strArr = (arr) => ({
  arrayValue: {
    values: (Array.isArray(arr) ? arr : []).map((v) => ({ stringValue: String(v) })),
  },
});

async function ensureEmulatorAdmin() {
  // Try sign-in first (idempotent)
  const signInRes = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: LOCAL_ADMIN_EMAIL,
        password: LOCAL_ADMIN_PASSWORD,
        returnSecureToken: true,
      }),
    },
  );
  if (signInRes.ok) {
    const data = await signInRes.json();
    return data.localId;
  }

  // Otherwise create and verify
  const signUpRes = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: LOCAL_ADMIN_EMAIL,
        password: LOCAL_ADMIN_PASSWORD,
        displayName: 'Local Dev Admin',
        returnSecureToken: true,
      }),
    },
  );
  if (!signUpRes.ok) {
    throw new Error(`Failed to create local emulator admin: ${signUpRes.status} ${await signUpRes.text()}`);
  }
  const created = await signUpRes.json();

  await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        requestType: 'VERIFY_EMAIL',
        idToken: created.idToken,
      }),
    },
  );
  const oobRes = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
  );
  const oobData = await oobRes.json();
  const match = (oobData.oobCodes ?? [])
    .reverse()
    .find(
      (e) =>
        e.email?.toLowerCase() === LOCAL_ADMIN_EMAIL.toLowerCase() &&
        e.requestType === 'VERIFY_EMAIL',
    );
  if (match?.oobCode) {
    await fetch(
      `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ oobCode: match.oobCode }),
      },
    );
  }
  return created.localId;
}

function docUrl(path) {
  return `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
}

async function createIfMissing(path, fields, counts) {
  const existing = await fetch(docUrl(path), {
    headers: { Authorization: 'Bearer owner' },
  });
  if (existing.ok) {
    counts.skipped++;
    return;
  }
  if (existing.status !== 404) {
    throw new Error(`GET ${path} failed: ${existing.status} ${await existing.text()}`);
  }
  const writeRes = await fetch(docUrl(path), {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify({ fields }),
  });
  if (!writeRes.ok) {
    throw new Error(`PATCH ${path} failed: ${writeRes.status} ${await writeRes.text()}`);
  }
  counts.created++;
}

async function main() {
  assertSafeTarget();
  const adminUid = await ensureEmulatorAdmin();
  const now = new Date().toISOString();
  const counts = { created: 0, skipped: 0 };

  await createIfMissing(
    `teams/${TEAM_ID}`,
    {
      teamId: str(TEAM_ID),
      name: str('CP Growth Hub (Local Emulator)'),
      createdBy: str(adminUid),
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    },
    counts,
  );

  await createIfMissing(
    `teamMembers/${adminUid}`,
    {
      uid: str(adminUid),
      teamId: str(TEAM_ID),
      role: str('admin'),
      status: str('active'),
      joinedAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    },
    counts,
  );

  const topics = loadJson('docs/academia-seed/curriculum-topics.json');
  const problems = [
    ...loadJson('docs/academia-seed/m0-exercises.json'),
    ...loadJson('docs/academia-seed/problem-bank.json'),
  ];
  const resources = loadJson('docs/academia-seed/learning-resources.json');
  const lessons = [
    ...loadJson('docs/academia-seed/m0-lessons.json'),
    ...loadJson('docs/academia-seed/m1-lessons.json'),
    ...loadJson('docs/academia-seed/m2-lessons.json'),
  ];

  for (const t of topics) {
    await createIfMissing(
      `teams/${TEAM_ID}/curriculumTopics/${t.id}`,
      {
        teamId: str(TEAM_ID),
        milestoneId: str(t.milestoneId),
        title: str(t.title),
        summary: str(t.summary),
        prerequisiteTopicIds: strArr(t.prerequisiteTopicIds ?? []),
        order: int(t.order),
        createdBy: str(adminUid),
        createdAt: ts(now),
        updatedAt: ts(now),
        schemaVersion: int(1),
      },
      counts,
    );
  }

  for (const p of problems) {
    await createIfMissing(
      `teams/${TEAM_ID}/problemBank/${p.id}`,
      {
        teamId: str(TEAM_ID),
        milestoneId: str(p.milestoneId),
        topicIds: strArr(p.topicIds),
        prerequisiteTopicIds: strArr(p.prerequisiteTopicIds ?? []),
        title: str(p.title),
        platform: str(p.platform),
        externalId: str(p.externalId ?? ''),
        url: str(p.url ?? ''),
        difficultyBand: str(p.difficultyBand),
        learningGoal: str(p.learningGoal),
        statement: str(p.statement ?? ''),
        inputSpec: str(p.inputSpec ?? ''),
        outputSpec: str(p.outputSpec ?? ''),
        constraints: str(p.constraints ?? ''),
        sampleInput: str(p.sampleInput ?? ''),
        sampleOutput: str(p.sampleOutput ?? ''),
        purposeRole: str(p.purposeRole ?? ''),
        targetMinutes:
          typeof p.targetMinutes === 'number' && Number.isInteger(p.targetMinutes)
            ? int(p.targetMinutes)
            : { nullValue: null },
        beforeYouSolve: str(p.beforeYouSolve ?? ''),
        hints: strArr(p.hints ?? []),
        editorialSummary: str(p.editorialSummary ?? ''),
        order: int(p.order),
        createdBy: str(adminUid),
        createdAt: ts(now),
        updatedAt: ts(now),
        schemaVersion: int(1),
      },
      counts,
    );
  }

  for (const r of resources) {
    await createIfMissing(
      `teams/${TEAM_ID}/learningResources/${r.id}`,
      {
        teamId: str(TEAM_ID),
        topicId: str(r.topicId),
        title: str(r.title),
        url: str(r.url),
        kind: str(r.kind),
        order: int(r.order),
        createdBy: str(adminUid),
        createdAt: ts(now),
        updatedAt: ts(now),
        schemaVersion: int(1),
      },
      counts,
    );
  }

  for (const l of lessons) {
    await createIfMissing(
      `teams/${TEAM_ID}/curriculumTopics/${l.topicId}/lessons/${l.id}`,
      {
        teamId: str(TEAM_ID),
        topicId: str(l.topicId),
        sectionType: str(l.sectionType),
        heading: str(l.heading),
        body: str(l.body),
        codeSnippet: str(l.codeSnippet ?? ''),
        codeLanguage: str(l.codeLanguage ?? 'cpp'),
        referenceUrls: strArr(l.referenceUrls ?? []),
        order: int(l.order),
        contentVersion: int(l.contentVersion),
        publicationStatus: str(l.publicationStatus),
        createdBy: str(adminUid),
        createdAt: ts(now),
        updatedAt: ts(now),
        schemaVersion: int(1),
      },
      counts,
    );
  }

  console.log(
    `[seed:emulator] Project=${PROJECT_ID} Team=${TEAM_ID} Lessons=${lessons.length} Created=${counts.created} Skipped=${counts.skipped}`,
  );
  console.log(
    `[seed:emulator] Local Admin Email: ${LOCAL_ADMIN_EMAIL} (emulator-only account)`,
  );
}

main().catch((err) => {
  console.error('[seed:emulator] FAILED:', err);
  process.exit(1);
});
