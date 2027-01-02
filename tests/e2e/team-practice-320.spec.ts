import { expect, test } from '@playwright/test';
import { resolveIsolatedE2eEmulatorConfig } from './e2eEmulatorEnv';

const {
  projectId: PROJECT_ID,
  authEmulatorUrl: AUTH_EMULATOR_URL,
  firestoreEmulatorUrl: FIRESTORE_EMULATOR_URL,
} = resolveIsolatedE2eEmulatorConfig();

const TEAM_ID = 'team-e2e-320';
const SESSION_ID = 'sess-e2e-320';
const PASSWORD = 'TestPassword-123!';
const MEMBER_EMAIL = 'e2e-320-member@team.test';

const str = (v: string) => ({ stringValue: v });
const int = (v: number) => ({ integerValue: String(v) });
const ts = (iso: string) => ({ timestampValue: iso });

async function clearEmulators(): Promise<void> {
  await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' },
  );
  await fetch(
    `${FIRESTORE_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
}

async function createVerifiedMember(): Promise<string> {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: MEMBER_EMAIL,
        password: PASSWORD,
        displayName: 'E2E 320 Member',
        returnSecureToken: true,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to create user: ${res.status}`);
  }
  const data = (await res.json()) as { localId: string; idToken: string };
  await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: data.idToken }),
    },
  );
  const oobRes = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
  );
  const oobData = (await oobRes.json()) as {
    oobCodes?: Array<{ email?: string; requestType?: string; oobCode?: string }>;
  };
  const match = (oobData.oobCodes ?? [])
    .reverse()
    .find(
      (e) =>
        e.email?.toLowerCase() === MEMBER_EMAIL.toLowerCase() &&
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
  return data.localId;
}

async function seedDoc(path: string, fields: Record<string, unknown>): Promise<void> {
  const res = await fetch(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        Authorization: 'Bearer owner',
      },
      body: JSON.stringify({ fields }),
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to seed ${path}: ${res.status}`);
  }
}

test.describe('TeamPracticeView 320px narrow mobile QA (isolated E2E)', () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test('renders session, member-added problem, duplicate warning, and discussion without horizontal overflow at 320px', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await clearEmulators();
    const memberUid = await createVerifiedMember();
    const now = new Date().toISOString();

    await seedDoc(`teams/${TEAM_ID}`, {
      teamId: str(TEAM_ID),
      name: str('Narrow Mobile QA Team'),
      createdBy: str(memberUid),
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedDoc(`teamMembers/${memberUid}`, {
      uid: str(memberUid),
      teamId: str(TEAM_ID),
      role: str('member'),
      status: str('active'),
      joinedAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedDoc(`teams/${TEAM_ID}/sessions/${SESSION_ID}`, {
      teamId: str(TEAM_ID),
      createdBy: str(memberUid),
      title: str('Weekly DP & Graph Practice'),
      status: str('active'),
      outcome: str(''),
      scheduledStartAt: { nullValue: null },
      startedAt: ts(now),
      completedAt: { nullValue: null },
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });

    const assertNoOverflow = async (label: string) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow at 320px (${label})`).toBeLessThanOrEqual(0);
    };

    await page.goto('/');
    await page.getByLabel('Email', { exact: true }).fill(MEMBER_EMAIL);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('button', { name: /Open navigation/i })).toBeVisible();

    // Navigate to Arena -> Team Practice
    await page.getByRole('button', { name: /Open navigation/i }).click();
    await page.getByRole('button', { name: /^Arena$/i }).first().click();
    await page.getByRole('tab', { name: /Team/i }).click();
    await expect(page.getByText('Weekly DP & Graph Practice')).toBeVisible();
    await assertNoOverflow('session list');

    // Open session details
    await page.getByText('Weekly DP & Graph Practice').first().click();
    await expect(page.getByRole('heading', { name: 'Shared problem list' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Session discussion' })).toBeVisible();
    await expect(page.getByText(/No discussion notes yet/i)).toBeVisible();
    await assertNoOverflow('empty session details');

    // Add a problem with a real URL
    await page.locator('#new-team-problem-title').fill('Tree Diameter');
    await page.locator('#new-team-problem-url').fill('https://cses.fi/problemset/task/1131');
    await page.getByRole('button', { name: 'Add problem' }).click();
    await expect(page.getByRole('paragraph').filter({ hasText: 'Tree Diameter' }).first()).toBeVisible();
    await expect(page.getByText(/Added by/i)).toBeVisible();
    await assertNoOverflow('after adding problem');

    // Duplicate URL warning
    await page.locator('#new-team-problem-title').fill('Tree Diameter Duplicate');
    await page.locator('#new-team-problem-url').fill('http://www.cses.fi/problemset/task/1131/#top');
    await expect(page.getByText(/Duplicate link detected/i)).toBeVisible();
    await assertNoOverflow('duplicate warning');
    await page.locator('#new-team-problem-url').fill('');

    // Empty message validation feedback
    await page.getByRole('button', { name: 'Post message' }).click();
    await expect(page.getByText(/Message cannot be empty/i)).toBeVisible();
    await assertNoOverflow('message validation error');

    // Post a long unbreakable token message to ensure wrapping holds at 320px
    const longMsg = `Watch overflow: ${'A'.repeat(60)} and check edge cases.`;
    await page.locator('#team-session-message-draft').fill(longMsg);
    await page.getByRole('button', { name: 'Post message' }).click();
    await expect(page.getByText(/Watch overflow:/i)).toBeVisible();
    await assertNoOverflow('after posting long message');

    // Post a problem-specific message and verify filtering (v0.3-A)
    await page.locator('#team-session-message-problem').selectOption({ label: 'Tree Diameter' });
    await page.locator('#team-session-message-draft').fill('Double BFS works cleanly here.');
    await page.getByRole('button', { name: 'Post message' }).click();
    await expect(page.getByText('Double BFS works cleanly here.')).toBeVisible();
    await assertNoOverflow('after posting problem-specific message');

    // Filter to problem-specific thread
    await page.getByRole('group', { name: 'Filter discussion messages' }).getByRole('button', { name: 'Tree Diameter' }).click();
    await expect(page.getByText('Double BFS works cleanly here.')).toBeVisible();
    await expect(page.getByText(/Watch overflow:/i)).toBeHidden();
    await assertNoOverflow('problem-specific filter');

    // Filter to session-wide only
    await page.getByRole('group', { name: 'Filter discussion messages' }).getByRole('button', { name: 'Session-wide' }).click();
    await expect(page.getByText(/Watch overflow:/i)).toBeVisible();
    await expect(page.getByText('Double BFS works cleanly here.')).toBeHidden();

    // Return to all session messages
    await page.getByRole('group', { name: 'Filter discussion messages' }).getByRole('button', { name: 'All session messages' }).click();
    await expect(page.getByText(/Watch overflow:/i)).toBeVisible();
    await expect(page.getByText('Double BFS works cleanly here.')).toBeVisible();
    await assertNoOverflow('all messages filter');

    // F1 regression: delete the problem currently selected in composer, confirm fallback to Session-wide, and post safely
    await page.getByRole('button', { name: 'Remove Tree Diameter' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.locator('#team-session-message-problem')).toHaveValue('');
    await expect(page.getByText('Removed problem')).toBeVisible();
    await page.locator('#team-session-message-draft').fill('After delete session-wide note.');
    await page.getByRole('button', { name: 'Post message' }).click();
    await expect(page.getByText('After delete session-wide note.')).toBeVisible();
    await expect(page.getByText(/Permission denied/i)).toBeHidden();
    await assertNoOverflow('after deleting selected problem and posting');

    // v0.3-B Shared Problem Collections flow at 320px
    await page.getByRole('button', { name: 'New collection' }).click();
    await page.locator('#new-collection-title').fill('Greedy Warm-ups');
    await page.getByRole('button', { name: 'Create collection' }).click();
    await expect(page.getByRole('heading', { name: 'Greedy Warm-ups' })).toBeVisible();
    await assertNoOverflow('after creating collection');

    await page.locator('#new-collection-item-title').fill('Ferris Wheel');
    await page.locator('#new-collection-item-url').fill('https://cses.fi/problemset/task/1090');
    await page.getByRole('button', { name: 'Add to collection' }).click();
    await expect(page.getByText('1 / 50 items')).toBeVisible();
    await assertNoOverflow('after adding collection item');

    await page.getByRole('button', { name: 'Import items' }).click();
    await expect(page.getByText(/Imported 1 problem\(s\)/i)).toBeVisible();
    await assertNoOverflow('after importing collection into session');

    // v0.3-C Collaborative Warm-up preset at 320px
    await page.getByRole('button', { name: 'Start warm-up session' }).click();
    await expect(page.locator('#warmup-session-title')).toHaveValue('Greedy Warm-ups — Warm-up');
    await page.getByRole('button', { name: 'Create warm-up session' }).click();
    await expect(page.getByText(/Warm-up session created · Imported 1 problem\(s\)/i)).toBeVisible();
    await assertNoOverflow('after starting collaborative warm-up session');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
