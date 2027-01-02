import { expect, test, type Page } from '@playwright/test';
import { resolveIsolatedE2eEmulatorConfig } from './e2eEmulatorEnv';

const {
  projectId: PROJECT_ID,
  authEmulatorUrl: AUTH_EMULATOR_URL,
  firestoreEmulatorUrl: FIRESTORE_EMULATOR_URL,
} = resolveIsolatedE2eEmulatorConfig();
const TEAM_ID = 'team-e2e';
const PASSWORD = 'TestPassword-123!';
const ADMIN_EMAIL = 'e2e-admin@team.test';
const MEMBER_EMAIL = 'e2e-member@team.test';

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

async function createVerifiedEmulatorUser(
  email: string,
  displayName: string,
): Promise<string> {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password: PASSWORD,
        displayName,
        returnSecureToken: true,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to create emulator user ${email}: ${res.status}`);
  }
  const data = (await res.json()) as { localId: string; idToken: string };

  // Request verification OOB code and apply it immediately
  await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        requestType: 'VERIFY_EMAIL',
        idToken: data.idToken,
      }),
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
        e.email?.toLowerCase() === email.toLowerCase() &&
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

async function seedFirestoreDoc(
  path: string,
  fields: Record<string, unknown>,
): Promise<void> {
  // Uses emulator Owner Bearer token to bypass security rules during test setup ONLY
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
    throw new Error(`Failed to seed ${path}: ${res.status} ${await res.text()}`);
  }
}

const str = (value: string) => ({ stringValue: value });
const int = (value: number) => ({ integerValue: String(value) });
const ts = (iso: string) => ({ timestampValue: iso });
const arr = (values: string[]) => ({
  arrayValue: { values: values.map((v) => ({ stringValue: v })) },
});

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: /^Academia$/i }).or(page.getByRole('button', { name: /Open navigation/i })).first()).toBeVisible();
}

async function openAcademia(page: Page): Promise<void> {
  const mobileMenu = page.getByRole('button', { name: /Open navigation/i });
  if (await mobileMenu.isVisible()) {
    await mobileMenu.click();
  }
  await page.getByRole('button', { name: /^Academia$/i }).first().click();
  await expect(page.getByRole('heading', { name: 'CP Academia' })).toBeVisible();
}

function attachErrorCollectors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

test.describe('CP Academia E2E QA (Emulator-Backed)', () => {
  let adminUid = '';
  let memberUid = '';

  test.beforeEach(async () => {
    await clearEmulators();
    adminUid = await createVerifiedEmulatorUser(ADMIN_EMAIL, 'E2E Admin');
    memberUid = await createVerifiedEmulatorUser(MEMBER_EMAIL, 'E2E Member');
    const now = new Date().toISOString();

    await seedFirestoreDoc(`teams/${TEAM_ID}`, {
      teamId: str(TEAM_ID),
      name: str('E2E Team'),
      createdBy: str(adminUid),
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedFirestoreDoc(`teamMembers/${adminUid}`, {
      uid: str(adminUid),
      teamId: str(TEAM_ID),
      role: str('admin'),
      status: str('active'),
      joinedAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedFirestoreDoc(`teamMembers/${memberUid}`, {
      uid: str(memberUid),
      teamId: str(TEAM_ID),
      role: str('member'),
      status: str('active'),
      joinedAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
  });

  test('renders clean unauthenticated sign-in and empty Academia state for Admin', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await signIn(page, ADMIN_EMAIL);
    await openAcademia(page);

    await expect(
      page.getByText('No curriculum topics available yet'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Add topic/i })).toBeVisible();

    await page.getByRole('tab', { name: 'Problem Bank' }).click();
    await expect(
      page.getByText('No problem bank items populated yet'),
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Review & Mistakes' }).click();
    await expect(page.getByText('Nothing due for review')).toBeVisible();
    await expect(page.getByText('No mistake entries yet')).toBeVisible();

    await page.getByRole('tab', { name: 'My Progress' }).click();
    await expect(page.getByText('No assessments recorded yet')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('exercises full populated Academia, Arena links, CodeMirror, Mistake, Revision, Assessment, theme & mobile layout', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    const now = new Date().toISOString();

    await seedFirestoreDoc(`teams/${TEAM_ID}/curriculumTopics/m0-basics`, {
      teamId: str(TEAM_ID),
      milestoneId: str('M0'),
      title: str('C++ I/O & Overflow'),
      summary: str('Read input, write output, and avoid 32-bit overflow.'),
      prerequisiteTopicIds: arr([]),
      order: int(0),
      createdBy: str(adminUid),
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedFirestoreDoc(`teams/${TEAM_ID}/problemBank/m0-ex-01`, {
      teamId: str(TEAM_ID),
      milestoneId: str('M0'),
      topicIds: arr(['m0-basics']),
      prerequisiteTopicIds: arr([]),
      title: str('Sum and Difference'),
      platform: str('other'),
      externalId: str('M0-01'),
      url: str(''),
      difficultyBand: str('foundational'),
      learningGoal: str('Practice standard I/O and 64-bit arithmetic.'),
      statement: str('Given two integers a and b, print a + b and a - b.'),
      inputSpec: str('Two space-separated integers.'),
      outputSpec: str('Two lines with sum and difference.'),
      constraints: str('-10^9 <= a, b <= 10^9'),
      sampleInput: str('7 3'),
      sampleOutput: str('10\n4'),
      order: int(0),
      createdBy: str(adminUid),
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedFirestoreDoc(`teams/${TEAM_ID}/learningResources/res-cppref`, {
      teamId: str(TEAM_ID),
      topicId: str('m0-basics'),
      title: str('cppreference — Fundamental Types'),
      url: str('https://en.cppreference.com/w/cpp/language/types'),
      kind: str('reference'),
      order: int(0),
      createdBy: str(adminUid),
      createdAt: ts(now),
      updatedAt: ts(now),
      schemaVersion: int(1),
    });
    await seedFirestoreDoc(
      `teams/${TEAM_ID}/curriculumTopics/m0-basics/lessons/sec-concept`,
      {
        teamId: str(TEAM_ID),
        topicId: str('m0-basics'),
        sectionType: str('concept'),
        heading: str('Why 64-bit Integers Matter'),
        body: str('Use `long long` when products can exceed **2^31 - 1**.\n\n```cpp\nlong long prod = 1LL * a * b;\n```'),
        codeSnippet: str(''),
        codeLanguage: str('cpp'),
        referenceUrls: arr(['https://en.cppreference.com/w/cpp/language/types']),
        order: int(0),
        contentVersion: int(1),
        publicationStatus: str('published'),
        createdBy: str(adminUid),
        createdAt: ts(now),
        updatedAt: ts(now),
        schemaVersion: int(1),
      },
    );
    await seedFirestoreDoc(
      `teams/${TEAM_ID}/curriculumTopics/m0-basics/lessons/sec-draft`,
      {
        teamId: str(TEAM_ID),
        topicId: str('m0-basics'),
        sectionType: str('intuition'),
        heading: str('SECRET-UNPUBLISHED-DRAFT'),
        body: str('Draft lesson section hidden from ordinary members.'),
        codeSnippet: str(''),
        codeLanguage: str('cpp'),
        referenceUrls: arr([]),
        order: int(1),
        contentVersion: int(1),
        publicationStatus: str('draft'),
        createdBy: str(adminUid),
        createdAt: ts(now),
        updatedAt: ts(now),
        schemaVersion: int(1),
      },
    );

    // Sign in as ordinary member first: verify NO Admin controls are visible
    await signIn(page, MEMBER_EMAIL);
    await openAcademia(page);

    await expect(page.getByRole('button', { name: /Add topic/i })).toHaveCount(0);
    await expect(page.getByText('C++ I/O & Overflow')).toBeVisible();

    // Verify no horizontal overflow on active viewport (covers 375px mobile too!)
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);

    // Open Topic Detail & verify resources, published lesson (draft hidden), 7-stage nav, and Arena links
    await page.getByRole('button', { name: 'Open topic' }).click();
    await expect(
      page.getByText('cppreference — Fundamental Types'),
    ).toBeVisible();
    await expect(page.getByText('Why 64-bit Integers Matter')).toBeVisible();
    await expect(page.getByText('SECRET-UNPUBLISHED-DRAFT')).toHaveCount(0);
    await expect(
      page.getByRole('navigation', { name: /Seven-stage learning journey/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Start Individual Practice/i }),
    ).toBeVisible();

    // Open Problem Drawer & verify return context + collapsible CodeMirror editor
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.getByText('Given two integers a and b')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Back to C\+\+ I\/O & Overflow/i }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Show upsolve code editor/i }).click();
    await expect(page.locator('.cm-editor')).toBeVisible();

    // Update private status + assistance invariant + save
    await page.getByLabel('Status').selectOption('solved_with_hint');
    await page.getByLabel('Assistance type').selectOption('teammate_walkthrough');
    await page.getByLabel('Solving time (minutes, optional)').fill('15');
    await page.getByRole('button', { name: 'Save Private State' }).click();
    await expect(page.getByText('Private problem state saved.')).toBeVisible();

    // Add to Revision queue
    await page.getByRole('button', { name: 'Add to Revision' }).click();
    await expect(
      page.getByText('Added to your private revision queue.'),
    ).toBeVisible();

    // Navigate back using preserved topic return context, verify unique stage nav, then switch to Review & Mistakes
    await page.getByRole('button', { name: /Back to C\+\+ I\/O & Overflow/i }).click();
    await expect(page.getByText('Why 64-bit Integers Matter')).toBeVisible();
    await expect(page.getByRole('link', { name: '1. Learn' })).toBeVisible();
    await expect(page.getByRole('link', { name: '7. Assessment & Readiness' })).toBeVisible();
    const duplicateStageIds = await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll('section[id^="topic-stage-"]')).map((el) => el.id);
      return ids.length !== new Set(ids).size;
    });
    expect(duplicateStageIds).toBe(false);
    await page.getByRole('navigation', { name: 'Seven-stage learning journey' }).getByRole('button', { name: 'Review & Mistakes' }).click();

    // Create, edit, and delete a Mistake Journal entry
    await page.getByRole('button', { name: 'Log mistake' }).click();
    await page.getByLabel(/What happened/i).fill('Forgot long long');
    await page.getByLabel(/Lesson learned/i).fill('Check constraints first');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Forgot long long')).toBeVisible();

    await page.getByRole('button', { name: /Edit mistake Forgot long long/i }).click();
    await page.getByLabel(/What happened/i).fill('Missed 64-bit overflow');
    await page.getByRole('button', { name: 'Update entry' }).click();
    await expect(page.getByText('Missed 64-bit overflow')).toBeVisible();

    await page
      .getByRole('button', { name: /Delete mistake Missed 64-bit overflow/i })
      .click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('No mistake entries yet')).toBeVisible();

    // Check revision interval preferences validation & save
    await page.getByLabel('Intervals (days)').fill('1, 3, 7, 14');
    await page.getByRole('button', { name: 'Save intervals' }).click();
    await expect(page.getByText(/Revision intervals saved/i)).toBeVisible();

    // Switch to My Progress & record immutable assessment + apply to topic mastery
    await page.getByRole('tab', { name: 'My Progress' }).click();
    await page.getByRole('button', { name: 'Record assessment' }).click();
    await page.getByLabel('Conceptual understanding').selectOption('3');
    await page.getByLabel('Implementation ability').selectOption('3');
    await page.getByLabel('Independent solving').selectOption('3');
    await page.getByLabel('Transfer ability').selectOption('3');
    await page.getByRole('button', { name: 'Save Assessment' }).click();
    await expect(
      page.getByText(/Assessment evidence recorded privately/i),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Apply to topic mastery' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Apply to topic mastery' }).click();
    await expect(
      page.getByText(/Applied assessment snapshot/i),
    ).toBeVisible();

    // Test Light/Dark theme toggle if visible
    const themeToggle = page.getByRole('button', { name: /theme|dark|light/i }).first();
    if (await themeToggle.isVisible()) {
      await themeToggle.click();
    }

    // Verify Arena integration link works
    await page.getByRole('tab', { name: 'Curriculum' }).click();
    await page.getByRole('button', { name: 'Open topic' }).click();
    await page.getByRole('button', { name: /Start Individual Practice/i }).click();
    await expect(page.getByRole('tablist', { name: /Practice session modes/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('exercises full Revision workflow, Light/Dark theme rendering, and cross-account privacy', async ({
    page,
    browser,
  }, testInfo) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    const now = new Date();
    const nowIso = now.toISOString();
    const yesterdayIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    await seedFirestoreDoc(`teams/${TEAM_ID}/curriculumTopics/m0-basics`, {
      teamId: str(TEAM_ID),
      milestoneId: str('M0'),
      title: str('C++ Basics'),
      summary: str('Core readiness topic.'),
      prerequisiteTopicIds: arr([]),
      order: int(0),
      createdBy: str(adminUid),
      createdAt: ts(nowIso),
      updatedAt: ts(nowIso),
      schemaVersion: int(1),
    });

    await seedFirestoreDoc(`users/${memberUid}/revisionItems/rev-e2e-1`, {
      ownerUid: str(memberUid),
      topicId: str('m0-basics'),
      problemId: str(''),
      intervalDays: int(1),
      reviewAt: { nullValue: null },
      dueAt: ts(yesterdayIso),
      reviewCount: int(0),
      lastOutcome: { nullValue: null },
      status: str('due'),
      createdAt: ts(nowIso),
      updatedAt: ts(nowIso),
      schemaVersion: int(1),
    });

    await seedFirestoreDoc(`users/${adminUid}/mistakeLogs/admin-secret`, {
      ownerUid: str(adminUid),
      topicId: str('m0-basics'),
      problemId: str(''),
      primaryCategory: str('overflow'),
      secondaryCategories: arr([]),
      summary: str('ADMIN-ONLY-SECRET-MISTAKE'),
      lesson: str('Private lesson belonging strictly to Admin A.'),
      createdAt: ts(nowIso),
      updatedAt: ts(nowIso),
      schemaVersion: int(1),
    });

    await seedFirestoreDoc(`users/${memberUid}/mistakeLogs/member-secret`, {
      ownerUid: str(memberUid),
      topicId: str('m0-basics'),
      problemId: str(''),
      primaryCategory: str('edge_case'),
      secondaryCategories: arr([]),
      summary: str('MEMBER-ONLY-SECRET-MISTAKE'),
      lesson: str('Private lesson belonging strictly to Member B.'),
      createdAt: ts(nowIso),
      updatedAt: ts(nowIso),
      schemaVersion: int(1),
    });

    // 1. Admin A sees ONLY Admin A's own private record, never Member B's
    await signIn(page, ADMIN_EMAIL);
    await openAcademia(page);
    await page.getByRole('tab', { name: 'Review & Mistakes' }).click();
    await expect(page.getByText('ADMIN-ONLY-SECRET-MISTAKE')).toBeVisible();
    await expect(page.getByText('MEMBER-ONLY-SECRET-MISTAKE')).toHaveCount(0);

    // 2. Verify actual Light/Dark theme rendering change + capture screenshots
    const initialBg = await page.evaluate(() => ({
      bg: getComputedStyle(document.body).backgroundColor,
      themeAttr: document.documentElement.getAttribute('data-theme'),
      classes: document.documentElement.className,
    }));
    await page.screenshot({
      path: testInfo.outputPath(`academia-${testInfo.project.name}-theme-before.png`),
      fullPage: true,
    });

    // Open mobile menu if needed to reach theme toggle
    const mobileMenu = page.getByRole('button', { name: /Open navigation/i });
    const toggleBtn = page.getByRole('button', { name: /theme|dark|light/i }).first();
    if (!(await toggleBtn.isVisible()) && (await mobileMenu.isVisible())) {
      await mobileMenu.click();
    }
    if (await toggleBtn.isVisible()) {
      await toggleBtn.click();
      // Close mobile drawer if it was opened
      const closeBtn = page.getByRole('button', { name: /Close navigation/i });
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }
      const afterBg = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        themeAttr: document.documentElement.getAttribute('data-theme'),
        classes: document.documentElement.className,
      }));
      expect(
        afterBg.bg !== initialBg.bg ||
          afterBg.themeAttr !== initialBg.themeAttr ||
          afterBg.classes !== initialBg.classes,
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`academia-${testInfo.project.name}-theme-after.png`),
        fullPage: true,
      });
    }

    // Verify Admin A cannot read Member B's private doc via Firestore Rules (403)
    const signInResAdmin = await fetch(
      `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: ADMIN_EMAIL,
          password: PASSWORD,
          returnSecureToken: true,
        }),
      },
    );
    const adminToken = ((await signInResAdmin.json()) as { idToken: string }).idToken;
    const adminReadMember = await fetch(
      `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${memberUid}/mistakeLogs/member-secret`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    expect(adminReadMember.status).toBe(403);

    // Open a completely isolated browser context for Member B
    const memberContext = await browser.newContext({
      viewport: page.viewportSize() ?? undefined,
    });
    const memberPage = await memberContext.newPage();
    const memberErrors = attachErrorCollectors(memberPage);
    await signIn(memberPage, MEMBER_EMAIL);
    await openAcademia(memberPage);

    // Member B cannot see Admin controls or Admin A's private record
    await expect(memberPage.getByRole('button', { name: /Add topic/i })).toHaveCount(0);
    await memberPage.getByRole('tab', { name: 'Review & Mistakes' }).click();
    await expect(memberPage.getByText('MEMBER-ONLY-SECRET-MISTAKE')).toBeVisible();
    await expect(memberPage.getByText('ADMIN-ONLY-SECRET-MISTAKE')).toHaveCount(0);

    // Verify Member B cannot read Admin A's private doc OR write shared curriculum (403)
    const signInResMember = await fetch(
      `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: MEMBER_EMAIL,
          password: PASSWORD,
          returnSecureToken: true,
        }),
      },
    );
    const memberToken = ((await signInResMember.json()) as { idToken: string }).idToken;
    const memberReadAdmin = await fetch(
      `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${adminUid}/mistakeLogs/admin-secret`,
      { headers: { Authorization: `Bearer ${memberToken}` } },
    );
    expect(memberReadAdmin.status).toBe(403);
    const memberWriteShared = await fetch(
      `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/teams/${TEAM_ID}/curriculumTopics/m0-basics`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${memberToken}` },
      },
    );
    expect(memberWriteShared.status).toBe(403);

    // 3. Full Revision Queue browser workflow (Confident -> Partial -> Still shaky -> Snooze -> Due Date -> Complete -> Reopen -> Preferences)
    const queueSelect = memberPage.getByLabel('Queue');
    await expect(memberPage.getByText('Interval: 1d')).toBeVisible();

    await memberPage.getByRole('button', { name: 'Confident' }).click();
    await expect(memberPage.getByText('Nothing due for review')).toBeVisible();
    await queueSelect.selectOption('upcoming');
    await expect(memberPage.getByText('Interval: 3d')).toBeVisible();
    await expect(memberPage.getByText('Reviews: 1')).toBeVisible();
    await expect(memberPage.getByText('Last: Confident')).toBeVisible();

    await memberPage.getByRole('button', { name: 'Partial' }).click();
    await expect(memberPage.getByText('Interval: 3d')).toBeVisible();
    await expect(memberPage.getByText('Reviews: 2')).toBeVisible();
    await expect(memberPage.getByText('Last: Partial')).toBeVisible();

    await memberPage.getByRole('button', { name: 'Still shaky' }).click();
    await expect(memberPage.getByText('Interval: 1d')).toBeVisible();
    await expect(memberPage.getByText('Reviews: 3')).toBeVisible();
    await expect(memberPage.getByText('Last: Still shaky')).toBeVisible();

    await memberPage.getByRole('button', { name: /Snooze \+2d/i }).click();
    await expect(memberPage.getByText('Snoozed', { exact: true })).toBeVisible();

    await memberPage.getByRole('button', { name: 'Set due date' }).click();
    await memberPage.getByLabel('New due date (UTC)').fill('2028-02-01');
    await memberPage.getByRole('button', { name: 'Save date' }).click();
    await expect(memberPage.getByText('Due: 2028-02-01')).toBeVisible();
    await expect(memberPage.getByText('Interval: 1d')).toBeVisible();

    await memberPage.getByRole('button', { name: 'Complete' }).click();
    await queueSelect.selectOption('completed');
    await expect(memberPage.getByText('Completed', { exact: true })).toBeVisible();

    await memberPage.getByRole('button', { name: 'Reopen' }).click();
    await queueSelect.selectOption('upcoming');
    await expect(memberPage.getByText('Interval: 1d')).toBeVisible();
    await expect(memberPage.getByText('Due: 2028-02-01')).toBeVisible();
    await expect(memberPage.getByText('Reviews: 3')).toBeVisible();
    await expect(memberPage.getByText('Last: Still shaky')).toBeVisible();

    // Updating preferences must preserve existing item's Interval: 1d
    await memberPage.getByLabel('Intervals (days)').fill('2, 5, 10');
    await memberPage.getByRole('button', { name: 'Save intervals' }).click();
    await expect(memberPage.getByText(/Revision intervals saved/i)).toBeVisible();
    await expect(memberPage.getByText('Interval: 1d')).toBeVisible();

    expect(memberErrors.pageErrors).toEqual([]);
    expect(memberErrors.consoleErrors).toEqual([]);
    await memberContext.close();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
