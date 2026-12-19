// Build with NEXT_PUBLIC_PROCESSING_JOBS=true. Every API response is fictional.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const base = process.env.WORKFLOW_BASE_URL || "http://127.0.0.1:3100";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const patient = {
      id: 2,
      first_name: "Alex",
      last_name: "Example",
      date_of_birth: "1990-01-01",
    };
    const job = {
      id: "job-1",
      patient_id: 2,
      note_type: "consultation",
      stage: "transcribe",
      state: "queued",
      version: 1,
      attempts: 0,
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    };
    const keys = [];
    const transcript = "I have no fever.";
    const summary = {
      subjective: transcript,
      objective: "",
      assessment: "",
      plan: "",
    };
    let saved = false;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await context.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      let json = [];
      if (path.endsWith("/auth/me"))
        json = {
          id: 7,
          username: "fiction",
          role: "provider",
          is_active: true,
        };
      else if (path.endsWith("/patients/")) json = [patient];
      else if (path.endsWith("/dashboard"))
        json = { patients: [patient], appointments: [], notes: [] };
      else if (
        path.endsWith("/processing-jobs") &&
        request.method() === "POST"
      ) {
        keys.push(request.headers()["idempotency-key"]);
        if (keys.length === 1) return route.abort();
        json = job;
      } else if (path.endsWith("/processing-jobs")) json = saved ? [] : [job];
      else if (path.endsWith("/result"))
        json = {
          ...job,
          transcript,
          summary: job.state === "ready" ? summary : null,
        };
      else if (path.endsWith("/retry")) {
        Object.assign(job, { version: 5, state: "ready", error_code: null });
        json = job;
      } else if (path.endsWith("/save")) {
        saved = true;
        json = { note_id: 43 };
      } else if (path.endsWith("/notes/43"))
        json = {
          id: 43,
          patient_id: 2,
          provider_id: 7,
          content: transcript,
          transcript,
          status: "pending_review",
          note_type: "consultation",
          created_at: new Date().toISOString(),
        };
      else if (path.endsWith("/transcribe") || path.endsWith("/notes/"))
        errors.push("unexpected second upload");
      await route.fulfill({ json });
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(base + "/notes/new?mode=upload&patient_id=2");
    await page.locator("#note-type").selectOption("consultation");
    await page
      .locator('input[type="file"]')
      .setInputFiles({
        name: "example.wav",
        mimeType: "audio/wav",
        buffer: Buffer.from("fixture"),
      });
    await button("Process in background").click();
    await page.getByText(/Could not confirm/).waitFor();
    await button("Process in background").click();
    await page.waitForURL("**/dashboard");
    await page.getByText("Queued", { exact: true }).waitFor();
    assert.ok(keys[0] && keys[0] === keys[1]);
    Object.assign(job, {
      stage: "draft",
      state: "failed",
      transcript_available: true,
      error_code: "draft_failed",
      version: 4,
    });
    await page.reload();
    await button("Review visit").click();
    await button("Save for review").waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await button("Retry draft").click();
    await page.getByText("Draft ready", { exact: true }).waitFor();
    await page.setViewportSize({ width: 1440, height: 960 });
    await button("Review visit").click();
    await button("Save for review").click();
    await page.waitForURL("**/notes/43");
    assert.ok(saved);
    assert.equal(keys.length, 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: key reuse, dashboard recovery, transcript fallback, draft retry, save and navigation.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
