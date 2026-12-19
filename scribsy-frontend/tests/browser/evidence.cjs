// Exercise the result screens with fictional, intercepted API responses.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = process.env.WORKFLOW_BASE_URL || "http://127.0.0.1:3100";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true,
    args: ["--no-sandbox"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 940 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const patient = {
      id: 42,
      first_name: "Alex",
      last_name: "Example",
      date_of_birth: "1995-02-06",
    };
    const transcript =
      "00:12  Clinician: Which ankle?\n00:13  Patient: My right ankle.";
    const soap = {
      subjective: "Fictional history.",
      objective: "Fictional finding.",
      assessment: "Fictional assessment.",
      plan: "Fictional plan.",
    };
    const note = {
      id: 1042,
      patient_id: patient.id,
      provider_id: 101,
      visit_id: 218,
      note_type: "Consultation",
      patient_first_name: patient.first_name,
      patient_last_name: patient.last_name,
      created_at: new Date().toISOString(),
      status: "pending_review",
      transcript,
      content:
        transcript + "\n\n=== GENERATED SOAP NOTE ===\nFictional history.",
      ...Object.fromEntries(
        Object.entries(soap).map(([k, v]) => ["soap_" + k, v]),
      ),
    };
    const link = {
      section: "subjective",
      text: soap.subjective,
      source_quote: "My right ankle.",
    };
    const source = {
      ...link,
      id: 1,
      sentence_index: 0,
      note_id: note.id,
      transcript_start_ms: 13000,
      transcript_end_ms: 14000,
    };
    const user = { id: 101, username: "qa", role: "provider", is_active: true };
    let linked = true;
    await context.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      let json = [];
      if (path.endsWith("/auth/me")) json = user;
      else if (path.endsWith("/dashboard"))
        json = { patients: [patient], appointments: [], notes: [note] };
      else if (path.endsWith("/notes/1042")) json = note;
      else if (path.endsWith("/notes/1042/provenance") && linked)
        json = [
          source,
          {
            ...source,
            id: 2,
            source_quote: "Missing passage.",
            text: soap.plan,
            section: "plan",
          },
        ];
      else if (path.includes("/patients")) json = [patient];
      else if (path.endsWith("/notes/summarize-text"))
        json = { ...soap, evidence: { links: [link], signature: "fixture" } };
      await route.fulfill({ json });
    });
    const statement = button("Show source for " + soap.subjective);
    const mark = page.locator("mark[data-linked]");
    await page.goto(root + "/notes/1042");
    await page.getByLabel("Find in transcript", { exact: true }).fill("ankle");
    await statement.press("Enter");
    await mark.waitFor();
    assert.equal(await mark.innerText(), link.source_quote);
    await page.getByText("Linked passage · 00:13").waitFor();
    await page.waitForFunction(() =>
      document.activeElement.matches("mark[data-linked]"),
    );
    await page.keyboard.press("Escape");
    await page.waitForFunction(() =>
      document.activeElement.matches('button[aria-label^="Show source"]'),
    );
    assert.equal(await button("Show source for " + soap.plan).count(), 0);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await statement.click();
    await mark.waitFor();
    assert.equal(await statement.isVisible(), false);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await button("Back to sentence").click();
    await statement.waitFor();
    linked = false;
    await page.reload();
    await page.getByText(soap.subjective, { exact: true }).waitFor();
    assert.equal(await statement.count(), 0);
    await page.goto(root + "/notes/new?mode=type");
    const input = page.getByLabel("Manual notes", { exact: true });
    await input.fill("My right ankle.");
    await button("Generate SOAP").click();
    await statement.click();
    await mark.waitFor();
    assert.equal(await page.locator("figure time").count(), 0);
    await button("Back to sentence").click();
    await input.fill("Changed my account of the visit.");
    assert.equal(await statement.count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: exact source, keyboard return, mobile dark theme, typed notes and missing references.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
