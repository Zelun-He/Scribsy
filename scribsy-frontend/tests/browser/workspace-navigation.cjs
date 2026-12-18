// Local frontend smoke test. Only the built-in fictional demo uses API routes.
// Other requests are intercepted, including all account and visit requests.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.WORKFLOW_BASE_URL || 'http://127.0.0.1:3100';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true,
    args: ['--no-sandbox'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage();
    const errors = [];
    const button = (name) => page.getByRole('button', { name, exact: true });
    const link = (name) => page.getByRole('link', { name, exact: true });
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(12000);
    const patient = { id: 42, first_name: 'Jamie', last_name: 'Example', date_of_birth: '1995-02-06' };
    const appointment = {
      id: 71,
      patient_id: patient.id,
      title: 'Follow-up',
      scheduled_at: new Date(Date.now() + 1800000).toISOString(),
    };
    const note = {
      id: 93,
      patient_id: 42,
      visit_id: 4,
      provider_id: 101,
      note_type: 'Follow-up',
      created_at: new Date().toISOString(),
      status: 'pending_review',
      content: 'Fictional visit',
      baseline_time_minutes: 15,
      actual_time_minutes: 9,
      soap_subjective: 'Sample statement',
      soap_objective: 'Sample finding',
      soap_assessment: 'Sample assessment',
      soap_plan: 'Sample plan',
    };
    let signedIn = false;
    await context.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith('/api/demo/')) return route.continue();
      if (path.endsWith('/auth/me') && !signedIn) return route.fulfill({ status: 401, json: {} });
      const json = path.endsWith('/auth/me')
        ? { id: 101, username: 'qa', role: 'provider', is_active: true }
        : path.endsWith('/dashboard')
          ? { patients: [patient], appointments: [appointment], notes: [note] }
          : path.endsWith('/notes/93')
            ? note
            : path.includes('/patients')
              ? [patient]
              : [];
      await route.fulfill({ json });
    });

    // A failed session check must leave public pages open and protect private ones.
    await page.goto(root + '/benefits', { waitUntil: 'networkidle' });
    assert.equal(new URL(page.url()).pathname, '/benefits');
    await link('open the sample visit').click();
    await page.waitForURL('**/sample-visit');
    await page.goto(root + '/notes');
    await page.waitForURL('**/login');

    await page.goto(root + '/');
    await button('Dark mode').click();
    await button('Transcript').click();
    await page.getByText('What brings you in?', { exact: false }).first().waitFor();
    await button('SOAP draft').click();
    await link('Try a sample visit').first().click();
    await page.waitForURL('**/sample-visit');
    await page.reload();
    await button('Edit').waitFor();
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).colorScheme), 'dark');
    // Assessment and plan share a time, but must point to different words.
    const linked = page.getByRole('region', { name: 'Transcript text' }).locator('mark[data-linked]');
    await page.getByRole('searchbox', { name: 'Find in transcript' }).fill('basketball');
    await button('Assessment source at 04:12').click();
    await linked.waitFor();
    assert.match(await linked.innerText(), /ankle sprain/);
    assert.doesNotMatch(await linked.innerText(), /ankle brace/);
    await button('Plan source at 04:12').click();
    assert.match(await linked.innerText(), /ankle brace/);
    assert.doesNotMatch(await linked.innerText(), /ankle sprain/);
    await button('Add to Subjective').click();
    const added = page.getByText('The outside of the right ankle is sore.', { exact: true });
    await added.waitFor();
    await button('Undo').click();
    assert.equal(await added.count(), 0);
    await page.setViewportSize({ width: 320, height: 800 });
    await button('Subjective source at 00:15–00:34').click();
    await page.locator('blockquote').waitFor();
    assert.match(await page.locator('blockquote').innerText(), /sore on the outside/);
    await button('Transcript').click();
    assert.equal(await button('Edit').isVisible(), false);
    await button('Add to Subjective').click();
    await added.waitFor();
    await button('Edit').click();
    assert.match(await page.getByLabel('Subjective', { exact: true }).inputValue(), /outside of the right ankle/);
    await page.getByLabel('Subjective', { exact: true }).fill('Fictional sample edit.');
    await button('Save sample changes').click();
    await page.getByText('Fictional sample edit.', { exact: true }).waitFor();
    assert.equal(await button('Undo').count(), 0);
    assert.equal(await button('Add to Subjective').count(), 0);
    await button('Approve & export').click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(await button('Approve & download PDF').isDisabled(), true);
    assert.equal(
      await dialog.evaluate((el) => getComputedStyle(el).backgroundColor),
      await page.locator('figure').evaluate((el) => getComputedStyle(el).backgroundColor),
    );
    await dialog.getByRole('checkbox').check();
    const downloaded = page.waitForEvent('download');
    await button('Approve & download PDF').click();
    assert.match((await downloaded).suggestedFilename(), /\.pdf$/);
    await button('Download PDF').waitFor();
    await page.getByText('Sample PDF created', { exact: true }).waitFor();
    assert.equal(await button('Edit').count(), 0);
    await button('Reset sample').click();
    await button('Add to Subjective').waitFor();
    assert.equal(await page.getByText('Fictional sample edit.', { exact: true }).count(), 0);

    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + '/');
    await button('View demo dashboard').click();
    await page.getByText(/Demo workspace · Fictional data/).waitFor();
    await link('Review sample').waitFor();
    await link('Notes history').click();
    await page.getByText('No note timings recorded yet').waitFor();
    await link('Patients').click();
    await page.getByRole('heading', { name: 'Patients', exact: true }).waitFor();
    await page.getByLabel('Search patients').fill('Avery Morgan');
    await page.getByText('1 patient', { exact: true }).waitFor();
    assert.equal(await link('Add patient').count(), 0);
    await button('Exit demo').click();
    await page.waitForURL(root + '/');

    signedIn = true;
    await page.goto(root + '/notes');
    const totals = page.getByRole('region', { name: 'Practice totals' });
    await totals.getByText('6m', { exact: true }).waitFor();
    await totals.getByText('Counts only time under 15 min per note').waitFor();

    await page.goto(root + '/dashboard');
    await button('Change patient or method').click();
    const picker = page.getByRole('combobox', { name: /^Patient/ });
    const visit = page.locator('#capture-visit');
    await visit.waitFor();
    assert.equal(await picker.inputValue(), '42');
    assert.equal(await picker.getAttribute('aria-describedby'), 'capture-visit');
    assert.match(await visit.innerText(), /Follow-up.*\d+:\d{2}/s);
    for (const width of [320, 375, 1021, 1081, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      const fits = await picker.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        const arrow = el.parentElement.querySelector('svg').getBoundingClientRect();
        const text = el.parentElement.querySelectorAll('span, small, time');
        return (
          arrow.right <= bounds.right - 8 &&
          [...text].every((node) => {
            const rect = node.getBoundingClientRect();
            return rect.width > 0 && rect.right < arrow.left && rect.bottom <= bounds.bottom;
          })
        );
      });
      assert.ok(fits, 'Patient details fit at ' + width + 'px');
    }
    await picker.focus();
    await page.keyboard.press('ArrowUp');
    await visit.waitFor({ state: 'detached' });
    assert.equal(await picker.inputValue(), '');
    await page.getByRole('button', { name: /^Type notes/ }).click();
    await button('Start typing').click();
    await page.getByRole('textbox', { name: 'Manual notes' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.id === 'manual-notes');
    await button('Patient required').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'visit-patient');
    await link('Dashboard').click();
    await link('This week’s notes').click();
    await page.locator('a[href*="filter=ready"]').first().click();
    await link('Jamie Example').click();
    await page.getByText('0 of 4 sections approved').waitFor();
    for (const key of ['subjective', 'objective', 'assessment', 'plan']) {
      assert.equal(await button('Approve & export').isDisabled(), true);
      await button('Approve ' + key).click();
    }
    assert.equal(await button('Approve & export').isEnabled(), true);
    await link('Back to notes').click();
    await page.waitForURL('**/notes?filter=ready&range=week');
    assert.equal(await link('Draft ready').getAttribute('aria-current'), 'page');
    assert.equal(await page.getByLabel('Date range').inputValue(), 'week');
    await link('Needs review').click();
    await page.waitForURL('**/notes?filter=review&range=week');
    await link('Jamie Example').click();
    await link('Back to review queue').click();
    await page.waitForURL('**/notes?filter=review&range=week');
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      assert.equal(
        await page.locator('.workspace-main').evaluate((el) => el.scrollWidth > el.clientWidth),
        false,
      );
    }
    await page.setViewportSize({ width: 375, height: 750 });
    await button('Open navigation').click();
    await page.keyboard.press('Escape');
    await button('Open navigation').waitFor();
    assert.equal(await button('Open navigation').evaluate((el) => el === document.activeElement), true);
    assert.deepEqual(errors, []);
    console.log(
      'PASS: signed-out routes, timing estimates, persistent theme, sample source links, reversible edit, PDF and reset, demo navigation, patient search, native patient picker, capture focus, review progress, status and date filters, mobile drawer and five viewports.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
