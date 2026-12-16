// Exercise the result screens with fictional, intercepted API responses.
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 940 } });
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = name => page.getByRole('button', { name, exact: true });
    const patient = { id: 42, first_name: 'Alex', last_name: 'Example', date_of_birth: '1995-02-06' };
    const transcript = '00:12  Clinician: Which ankle?\n00:13  Patient: My right ankle.';
    const soap = { subjective: 'Fictional history.', objective: 'Fictional finding.',
      assessment: 'Fictional assessment.', plan: 'Fictional plan.' };
    const note = {
      id: 1042, patient_id: patient.id, provider_id: 101, visit_id: 218, note_type: 'Consultation',
      patient_first_name: patient.first_name, patient_last_name: patient.last_name,
      created_at: new Date().toISOString(), status: 'pending_review', transcript,
      content: transcript + '\n\n=== GENERATED SOAP NOTE ===\nFictional history.',
      ...Object.fromEntries(Object.entries(soap).map(([k, v]) => ['soap_' + k, v])),
    };
    let uploads = 0;
    let retry;
    await context.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      let json = [];
      if (path.endsWith('/auth/me')) json = { id: 101, username: 'qa', role: 'provider', is_active: true };
      else if (path.endsWith('/dashboard')) json = { patients: [patient], appointments: [], notes: [note] };
      else if (path.endsWith('/notes/1042')) json = note;
      else if (path.endsWith('/notes/1043')) json = {
        ...note, id: 1043, content: transcript, soap_subjective: null, soap_objective: null,
        soap_assessment: null, soap_plan: null,
      };
      else if (path.includes('/patients')) json = [patient];
      else if (path.endsWith('/transcribe')) {
        uploads++;
        json = { transcript, summary: null, summary_error: 'Internal error details' };
      } else if (path.endsWith('/notes/summarize-text')) {
        retry = route.request().postDataJSON();
        json = soap;
      }
      await route.fulfill({ json });
    });

    await page.goto(root + '/notes/1042?filter=review');
    const search = page.getByLabel('Find in transcript', { exact: true });
    await search.fill('ankle');
    await page.getByText('1 of 2', { exact: true }).waitFor();
    assert.equal(await page.locator('mark[data-current=true]').count(), 1);
    await search.press('Enter');
    await page.getByText('2 of 2', { exact: true }).waitFor();
    await search.press('Shift+Enter');
    await page.getByText('1 of 2', { exact: true }).waitFor();
    await search.fill('.*');
    await page.getByText('No match', { exact: true }).waitFor();
    await search.press('Escape');
    assert.equal(await search.inputValue(), '');
    await button('Approve plan').click();
    await page.getByText('1 of 4 sections approved', { exact: true }).waitFor();
    assert.deepEqual(await page.locator('figure [data-done]').evaluateAll(steps =>
      steps.map(step => step.dataset.done)), ['false', 'false', 'false', 'true']);
    assert.ok(await button('Approve & export').isDisabled());
    await button('Dark mode').first().click();
    await page.setViewportSize({ width: 320, height: 800 });
    await button('Transcript').click();
    await search.waitFor();
    await button('SOAP draft').click();
    assert.equal(await button('Approved plan').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    for (const key of ['subjective', 'objective', 'assessment']) await button('Approve ' + key).click();
    await button('Approve & export').click();
    const confirm = button('Finalize & download PDF');
    await page.getByRole('dialog').getByRole('checkbox').check();
    assert.ok(await confirm.isEnabled());
    await button('Keep reviewing').click();
    await button('Approve & export').click();
    await confirm.waitFor();
    assert.ok(await confirm.isDisabled());
    await button('Keep reviewing').click();

    await page.goto(root + '/notes/1043');
    await search.fill('ankle');
    await page.getByText('1 of 2', { exact: true }).waitFor();
    assert.equal(await page.locator('figure mark').count(), 2);
    assert.equal(await page.locator('figure h3').count(), 0);

    await page.goto(root + '/notes/new?mode=upload');
    await page.getByLabel('Upload audio file', { exact: true }).setInputFiles({
      name: 'fictional.wav', mimeType: 'audio/wav', buffer: Buffer.from('fixture'),
    });
    await button('Transcribe & generate SOAP note').click();
    const result = page.getByRole('region', { name: 'Generated visit draft' });
    await result.getByText('Transcript ready').waitFor();
    await result.getByText('My right ankle.').waitFor();
    assert.equal(await result.locator('h3').count(), 0);
    assert.equal((await page.locator('body').innerText()).includes('Internal error details'), false);
    await search.fill('ankle');
    await search.press('Enter');
    await result.getByText('2 of 2', { exact: true }).waitFor();
    await result.getByRole('link', { name: 'go to Generate SOAP' }).click();
    await page.waitForFunction(() => document.activeElement.id === 'generate-soap', null, { timeout: 4000 });
    await page.keyboard.press('Enter');
    await result.getByText(soap.subjective).waitFor();
    assert.equal(uploads, 1);
    assert.ok(Object.values(retry).includes(transcript));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    console.log('PASS: literal search, keyboard navigation, section progress, mobile views and transcript-only retry.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
