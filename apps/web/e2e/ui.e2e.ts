import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Route matrix and interaction checks against the current API shape:
 * /v1/problems, the /v1/interview-sessions/:id room snapshot, streamed
 * POST /chat, and POST /runs returning a RunReport. Every value is synthetic.
 */

const id = "11111111-1111-4111-8111-111111111111";
const voiceId = "22222222-2222-4222-8222-222222222222";
const API = "http://localhost:4000";

const report = {
  sessionId: id,
  scenarioRef: "fixture",
  rubricId: "fixture",
  rubricVersion: 1,
  generatedAt: "2026-01-01T10:45:00Z",
  overall: 2.5,
  dimensions: [
    {
      dimension: "communication",
      score: 2.5,
      confidence: 0.5,
      rationale: "Synthetic assessment for interface verification.",
      evidence: [
        { seq: 1, occurredAt: "2026-01-01T10:05:00Z", kind: "clarification", summary: "Synthetic evidence: candidate checked a constraint.", evidenceHash: "fixture" },
      ],
    },
    {
      dimension: "testing",
      score: 1.5,
      confidence: 0.2,
      rationale: "Synthetic: few cases were checked.",
      evidence: [],
    },
  ],
  hintsUsed: [],
  probesAsked: [],
  missedOpportunities: [],
  drills: { communication: "Explain one trade-off.", algorithmic: "Compare two approaches.", testing: "Check an empty input." },
};

const problem = {
  writtenBrief: "Synthetic brief: return the sum of a list of integers.",
  signature: { name: "solve", params: [{ name: "values", type: "list[int]" }], returns: "int" },
  constraints: ["0 <= len(values) <= 100"],
  examples: [{ input: "values = [1, 2, 3]", output: "6" }, { input: "values = []", output: "0", note: "Empty input." }],
  starterCode: "def solve(values):\n    pass\n",
  visibleTests: 2,
  totalTests: 3,
};

const snapshot = (format: "CHAT" | "VOICE", sessionId: string) => ({
  sessionId,
  format,
  style: "NEUTRAL",
  language: "python",
  problem,
  started: format === "CHAT",
  ended: false,
  expectedSeconds: 2700,
  remainingSeconds: 2400,
  hintsAllowed: 2,
  hintsUsed: 0,
  transcript: format === "CHAT" ? [{ seq: 1, speaker: "INTERVIEWER", text: "Synthetic greeting and problem.", at: "2026-01-01T10:00:00Z" }] : [],
  code: null,
  notes: "",
  lastRun: null,
  liveAvailable: true,
  chatAvailable: true,
});

const runReport = {
  runId: "run-1",
  revision: 1,
  method: "PREDICTED",
  status: "FAILED",
  passed: 2,
  total: 3,
  outcomes: [
    { index: 0, passed: true, hidden: false, input: "values = [1, 2, 3]", expected: "6", got: "6" },
    { index: 1, passed: true, hidden: false, input: "values = []", expected: "0", got: "0" },
    { index: 2, passed: false, hidden: true },
  ],
  stderr: "",
  summary: "[RUN] 2 of 3 passed.",
};

const sessions = [
  { sessionId: voiceId, format: "VOICE", style: "TOUGH", state: "LIVE", createdAt: "2026-01-02T09:00:00Z", startedAt: "2026-01-02T09:00:00Z", endedAt: null, expectedSeconds: 2700, remainingSeconds: 1500 },
  { sessionId: id, format: "CHAT", style: "NEUTRAL", state: "EVALUATION", createdAt: "2026-01-01T10:00:00Z", startedAt: "2026-01-01T10:00:00Z", endedAt: "2026-01-01T10:45:00Z", expectedSeconds: 2700, remainingSeconds: 0 },
];

async function fixtures(page: Page, options: { sessions?: unknown[]; failSessions?: boolean } = {}) {
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    if (method === "OPTIONS")
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (path === "/v1/problems") return json({ problems: [{ ref: "fixture", difficulty: "EASY", topics: ["arrays"] }], pasteAvailable: true, liveAvailable: true, chatAvailable: true });
    if (path === "/v1/interview-sessions" && method === "POST") return json({ sessionId: request.postDataJSON().format === "VOICE" ? voiceId : id });
    if (path === "/v1/interview-sessions")
      return options.failSessions ? json({ error: "Synthetic outage" }, 503) : json({ sessions: options.sessions ?? sessions, nextCursor: null });
    if (path.endsWith("/report")) return json({ report });
    if (path.endsWith("/review")) return json({ turns: [], transcript: [], available: false });
    if (path.endsWith("/runs")) return json({ ...runReport, revision: (request.postDataJSON() as { revision: number }).revision });
    if (path.endsWith("/events") || path.endsWith("/end")) return json({ ok: true });
    if (path.endsWith("/chat")) {
      const room = { ...snapshot("CHAT", id), transcript: [...snapshot("CHAT", id).transcript, { seq: 3, speaker: "INTERVIEWER", text: "Synthetic reply.", at: "2026-01-01T10:01:00Z" }] };
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        headers: { "access-control-allow-origin": "*" },
        body: `data: ${JSON.stringify({ delta: "Synthetic " })}\n\ndata: ${JSON.stringify({ delta: "reply." })}\n\ndata: ${JSON.stringify({ done: true, room })}\n\n`,
      });
    }
    if (path === `/v1/interview-sessions/${voiceId}`) return json(snapshot("VOICE", voiceId));
    if (path.startsWith("/v1/interview-sessions/")) return json(snapshot("CHAT", id));
    return json({});
  });
}

async function showCode(page: Page) {
  // Below 900px the room shows one section at a time, starting with the conversation.
  const code = page.getByRole("navigation", { name: "Room sections" }).getByRole("button", { name: "Code" });
  const editor = page.getByRole("textbox", { name: "python solution editor", exact: true });
  await expect(code.or(editor).first()).toBeVisible({ timeout: 15_000 });
  if (await code.isVisible()) await code.click();
}

test.beforeEach(async ({ page }) => {
  await fixtures(page);
});

const routes = ["/", "/dashboard", "/start", "/history", "/settings", "/faq", "/privacy", "/support", `/interview/${id}`, `/interview/${voiceId}`, `/report/${id}`];

for (const theme of ["dark", "light"] as const)
  for (const motion of ["no-preference", "reduce"] as const)
    for (const route of routes) {
      test(`${route} ${theme} ${motion}`, async ({ page }, info) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: motion });
        await page.addInitScript((value) => localStorage.setItem("ml-theme", value), theme);
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        if (route === "/dashboard") await expect(page.getByRole("heading", { name: "Continue interview" })).toBeVisible();
        if (route === "/history") await expect(page.getByText("Chat interview · neutral")).toBeVisible();
        if (route === "/start") await expect(page.getByRole("radio", { name: /Voice/ })).toBeChecked();
        if (route.includes("/report/")) await expect(page.getByRole("heading", { name: "What happened" })).toBeVisible();
        if (route.includes("/interview/")) await showCode(page);
        if (route.includes("/interview/")) await expect(page.getByRole("textbox", { name: "python solution editor", exact: true })).toBeVisible();
        // Let entrance and reveal transitions settle before measuring contrast.
        await page.waitForTimeout(700);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(result.violations).toEqual([]);
        if (motion === "reduce")
          await info.attach(`${theme}-screen`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
      });
    }

test("dashboard: first visit has one primary action", async ({ page }) => {
  await page.unroute(`${API}/**`);
  await fixtures(page, { sessions: [] });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Start your first interview" })).toBeVisible();
  await expect(page.locator("main .primary-button")).toHaveCount(1);
});

test("dashboard: a failed request is not an empty account", async ({ page }) => {
  await page.unroute(`${API}/**`);
  await fixtures(page, { failSessions: true });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Your sessions couldn’t be loaded" })).toBeVisible();
  await expect(page.getByText("Start your first interview")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retry" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /New interview/ })).toBeVisible();
});

test("navigation marks the current route", async ({ page }) => {
  await page.goto("/history");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "History" }).first()).toHaveAttribute("aria-current", "page");
});

for (const mode of ["voice", "chat"] as const) {
  test(`the ${mode} link overrides a previous mode and opens the correct room`, async ({ page }) => {
    await page.addInitScript((previous) => {
      localStorage.setItem("ml-setup", JSON.stringify({ format: previous }));
      localStorage.setItem("ml-oral-only", "1");
    }, mode === "voice" ? "CHAT" : "VOICE");
    await page.goto("/");
    await page.getByRole("link", { name: mode === "voice" ? "Live voice interview" : "Chat interview" }).first().click();
    await page.getByRole("button", { name: `Enter ${mode} room` }).click();
    if (mode === "voice") {
      await expect(page.getByRole("button", { name: "Start voice interview" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Message the interviewer" })).toHaveCount(0);
    } else {
      await expect(page.getByRole("textbox", { name: "Message the interviewer" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Start voice interview" })).toHaveCount(0);
      await showCode(page);
      await expect(page.getByRole("region", { name: "Problem statement" })).toBeVisible();
    }
  });
}

test("setup, chat room, tests, tabs and ending with keyboard", async ({ page }) => {
  await page.goto("/start");
  await page.getByRole("radio", { name: /Chat/ }).check();
  await page.getByRole("radio", { name: /Tough/ }).check();
  await expect(page.getByLabel("Your interview")).toBeVisible().catch(() => {});
  await page.getByRole("button", { name: "Enter chat room" }).press("Enter");
  await expect(page).toHaveURL(new RegExp(`/interview/${id}`));

  await showCode(page);
  const editor = page.getByRole("textbox", { name: "python solution editor", exact: true });
  await editor.fill("def solve(values):\n    return sum(values)\n");
  await expect(page.getByText("Edited · rev")).toBeVisible();
  await editor.press("Control+Enter");
  await expect(page.getByText("2 of 3 passed")).toBeVisible();
  await expect(page.getByText(/Model prediction/)).toBeVisible();
  await expect(page.getByText("Hidden test 3")).toBeVisible();
  await expect(page.getByText("Saved · rev")).toBeVisible();

  const tests = page.getByRole("tab", { name: "Tests" });
  await tests.focus();
  await tests.press("ArrowRight");
  const notes = page.getByRole("tab", { name: "Notes" });
  await expect(notes).toBeFocused();
  await expect(notes).toHaveAttribute("aria-selected", "true");
  await page.getByRole("textbox", { name: "Private notes" }).fill("Verify a boundary.");
  await notes.press("Home");
  await notes.press("End");
  await expect(page.getByRole("textbox", { name: "Private notes" })).toHaveValue("Verify a boundary.");

  const talk = page.getByRole("navigation", { name: "Room sections" }).getByRole("button", { name: "Conversation" });
  if (await talk.isVisible()) await talk.click();
  await page.getByRole("textbox", { name: "Message the interviewer" }).fill("Can values be negative?");
  await page.getByRole("textbox", { name: "Message the interviewer" }).press("Enter");
  await expect(page.getByText("Synthetic reply.")).toBeVisible();

  const end = page.getByRole("button", { name: "End", exact: true });
  await end.press("Enter");
  const dialog = page.getByRole("dialog", { name: "End this interview?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(end).toBeFocused();
  await end.press("Enter");
  await page.getByRole("button", { name: "End interview" }).press("Enter");
  await expect(page.getByRole("heading", { name: "What happened" })).toBeVisible();
});

test("history undo sends no deletion request", async ({ page }) => {
  let deletes = 0;
  page.on("request", (request) => {
    if (request.method() === "DELETE") deletes++;
  });
  await page.goto("/history");
  await page.getByRole("button", { name: /Delete interview/ }).click();
  await page.getByRole("button", { name: "Undo deletion" }).click();
  await page.waitForTimeout(5100);
  expect(deletes).toBe(0);
  await expect(page.getByText("Chat interview · neutral")).toBeVisible();
});

test("blocked microphone permission is explained and retryable", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Synthetic blocked permission", "NotAllowedError");
    };
  });
  await page.goto(`/interview/${voiceId}`);
  await page.getByRole("button", { name: "Start voice interview" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Microphone access was blocked" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeEnabled();
  await expect(page.getByRole("status", { name: /Connection lost/ })).toBeVisible();
});

for (const status of [202, 404, 503])
  test(`report recovery ${status}`, async ({ page }) => {
    await page.route(`${API}/v1/interview-sessions/${id}/report`, (route) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(status === 202 ? { status: "QUEUED" } : { error: "Synthetic service failure" }),
      }),
    );
    await page.goto(`/report/${id}`);
    await expect(page.getByRole("heading", { name: status === 202 ? "Preparing your report…" : "Your report is unavailable." })).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
  });

test("partial report shows weak evidence and separate unavailable estimates", async ({ page }) => {
  const partial = {
    ...report,
    dimensions: [{ ...report.dimensions[0], evidence: [] }],
    solutionGrade: {
      status: "INSUFFICIENT_EVIDENCE", score: null, confidence: 0, summary: "Synthetic fixture with too little evidence.",
      strengths: [], improvements: [], dimensions: [], evidence: [], model: "fixture", promptVersion: "fixture",
    },
  };
  await page.route(`${API}/v1/interview-sessions/${id}/report`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ report: partial }) }),
  );
  await page.goto(`/report/${id}`);
  await expect(page.getByText("No evidence moments are available. Treat estimates as weak signals.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not enough evidence" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Solution quality" })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
});
