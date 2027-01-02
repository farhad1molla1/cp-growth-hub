/**
 * Safe, explicit, dry-run-default local emulator refresher for PB-2
 * Problem Learning Guidance fields on existing `problemBank` documents.
 *
 * Safety boundaries:
 * - Strictly emulator-only: refuses `cp-growth-hub`, any non-demo project ID,
 *   and any non-loopback host.
 * - Default mode is DRY-RUN (zero Firestore writes). Pass `--apply` to update.
 * - Uses Firestore PATCH with explicit `updateMask.fieldPaths` covering ONLY the
 *   5 optional PB-2 guidance fields: `purposeRole`, `targetMinutes`,
 *   `beforeYouSolve`, `hints`, and `editorialSummary`.
 * - Never touches learner private states, never deletes records, and never
 *   overwrites problem statements, titles, URLs, or IDs.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const PROJECT_ID = 'demo-cp-growth-hub';
export const TEAM_ID = 'team-local-dev';
export const FIRESTORE_EMULATOR_URL = 'http://127.0.0.1:8080';

const GUIDANCE_FIELDS = [
  'purposeRole',
  'targetMinutes',
  'beforeYouSolve',
  'hints',
  'editorialSummary',
];

function assertSafeTarget() {
  if (PROJECT_ID !== 'demo-cp-growth-hub') {
    throw new Error(`Refused unexpected project ID: ${PROJECT_ID} (must be demo-cp-growth-hub)`);
  }
  if (TEAM_ID !== 'team-local-dev') {
    throw new Error(`Refused unexpected team ID: ${TEAM_ID} (must be team-local-dev)`);
  }
  const parsed = new URL(FIRESTORE_EMULATOR_URL);
  if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
    throw new Error(`Refused non-loopback emulator host: ${parsed.hostname}`);
  }
}

function loadJson(relPath) {
  return JSON.parse(readFileSync(resolve(process.cwd(), relPath), 'utf8'));
}

const str = (v) => ({ stringValue: String(v ?? '') });
const intOrNull = (v) =>
  typeof v === 'number' && Number.isInteger(v)
    ? { integerValue: String(v) }
    : { nullValue: null };
const strArr = (arr) => ({
  arrayValue: {
    values: (Array.isArray(arr) ? arr : []).map((v) => ({
      stringValue: String(v),
    })),
  },
});

function docBaseUrl(problemId) {
  return `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/teams/${TEAM_ID}/problemBank/${problemId}`;
}

function readExistingStr(field) {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function readExistingIntOrNull(field) {
  if (typeof field?.integerValue === 'string') {
    const n = Number(field.integerValue);
    return Number.isInteger(n) ? n : null;
  }
  return null;
}

function readExistingStrArr(field) {
  const vals = field?.arrayValue?.values;
  if (!Array.isArray(vals)) return [];
  return vals.map((v) => (typeof v?.stringValue === 'string' ? v.stringValue : ''));
}

function guidanceMatches(existingFields, seedProblem) {
  const sameRole = readExistingStr(existingFields.purposeRole) === (seedProblem.purposeRole ?? '');
  const seedTarget =
    typeof seedProblem.targetMinutes === 'number' && Number.isInteger(seedProblem.targetMinutes)
      ? seedProblem.targetMinutes
      : null;
  const sameTarget = readExistingIntOrNull(existingFields.targetMinutes) === seedTarget;
  const sameBefore =
    readExistingStr(existingFields.beforeYouSolve) === (seedProblem.beforeYouSolve ?? '');
  const sameEditorial =
    readExistingStr(existingFields.editorialSummary) === (seedProblem.editorialSummary ?? '');
  const existingHints = readExistingStrArr(existingFields.hints);
  const seedHints = Array.isArray(seedProblem.hints) ? seedProblem.hints : [];
  const sameHints =
    existingHints.length === seedHints.length &&
    existingHints.every((h, idx) => h === seedHints[idx]);
  return sameRole && sameTarget && sameBefore && sameHints && sameEditorial;
}

async function main() {
  assertSafeTarget();
  const apply = process.argv.includes('--apply');
  const problems = [
    ...loadJson('docs/academia-seed/m0-exercises.json'),
    ...loadJson('docs/academia-seed/problem-bank.json'),
  ];

  const maskQuery = GUIDANCE_FIELDS.map(
    (f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`,
  ).join('&');

  let updated = 0;
  let wouldUpdate = 0;
  let unchanged = 0;
  let missing = 0;

  for (const p of problems) {
    const getRes = await fetch(docBaseUrl(p.id), {
      headers: { Authorization: 'Bearer owner' },
    });
    if (getRes.status === 404) {
      missing++;
      console.log(`  [missing] ${p.id} (run npm run seed:emulator first)`);
      continue;
    }
    if (!getRes.ok) {
      throw new Error(`GET ${p.id} failed: ${getRes.status} ${await getRes.text()}`);
    }
    const existingDoc = await getRes.json();
    const existingFields = existingDoc.fields ?? {};

    if (guidanceMatches(existingFields, p)) {
      unchanged++;
      continue;
    }

    if (!apply) {
      wouldUpdate++;
      continue;
    }

    const patchRes = await fetch(`${docBaseUrl(p.id)}?${maskQuery}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        Authorization: 'Bearer owner',
      },
      body: JSON.stringify({
        fields: {
          purposeRole: str(p.purposeRole ?? ''),
          targetMinutes: intOrNull(p.targetMinutes),
          beforeYouSolve: str(p.beforeYouSolve ?? ''),
          hints: strArr(p.hints ?? []),
          editorialSummary: str(p.editorialSummary ?? ''),
        },
      }),
    });
    if (!patchRes.ok) {
      throw new Error(`PATCH ${p.id} failed: ${patchRes.status} ${await patchRes.text()}`);
    }
    updated++;
  }

  console.log(
    `[refresh:problem-guidance] Mode=${apply ? 'APPLY' : 'DRY-RUN'} Project=${PROJECT_ID} Team=${TEAM_ID} Total=${problems.length} Updated=${updated} WouldUpdate=${wouldUpdate} Unchanged=${unchanged} Missing=${missing}`,
  );
  if (!apply && wouldUpdate > 0) {
    console.log(
      '[refresh:problem-guidance] Re-run with --apply to write only the 5 PB-2 guidance fields.',
    );
  }
}

main().catch((err) => {
  console.error('[refresh:problem-guidance] FAILED:', err);
  process.exit(1);
});
