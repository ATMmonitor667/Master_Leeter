import { randomUUID } from "node:crypto";
import type { RoomSnapshot } from "@master-leeter/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { buildServer, PROBLEMS_ROOT } from "../../index.js";
import { GeminiError, type GeminiClient } from "../../lib/gemini.js";
import { gradeRun, PredictedRunner, PreferredRunner, sameValue } from "../runner/index.js";
import { InMemoryEventLog } from "../session/index.js";
import { liveSetup } from "./live.js";
import { loadProblemBank, problemFromSpec, publicProblem, reskin, starterCode, validateReskin, type BankEntry } from "./problem.js";
import { interviewerPrompt } from "./prompt.js";
import { IndependentGeminiEvaluator } from "../report/independent-evaluator.js";
import { snapshotFor } from "./pin.js";

let bank: BankEntry[];
beforeAll(async () => { bank = await loadProblemBank(PROBLEMS_ROOT); });

const spec = () => bank.find((entry) => entry.spec.id === "parts-bin")!.spec;
const draft = () => ({
  spokenBrief: Array.from({ length: 70 }, (_, i) => `word${i}`).join(" "),
  writtenBrief: Array.from({ length: 60 }, (_, i) => `word${i}`).join(" "),
  functionName: "busiest_stalls", paramNames: ["orders", "k"],
  constraints: spec().constraints.map((c) => `Festival: ${c}`),
  exampleNotes: ["one", "two", "three"],
  hints: ["Nudge.", "Stronger nudge.", "Nearly there."],
  followUps: ["Twist one.", "Twist two."],
});

/** A text model that returns canned answers, so no test needs the network. */
function fakeClient(json: unknown, pieces: string[] = []): GeminiClient {
  return {
    generateJson: async () => json,
    async *streamText() { for (const piece of pieces) yield piece; },
  } as unknown as GeminiClient;
}

describe("problem bank", () => {
  it("loads five specs whose examples and tests match their signatures", () => {
    expect(bank).toHaveLength(5);
    expect(new Set(bank.map((entry) => entry.ref)).size).toBe(5);
  });

  it("never sends hints, notes, follow-ups or hidden test inputs to the browser", () => {
    const shown = JSON.stringify(publicProblem(problemFromSpec(spec())));
    const problem = problemFromSpec(spec());
    for (const secret of [...problem.hints, ...problem.followUps, problem.privateNotes.approach]) expect(shown).not.toContain(secret);
    expect(publicProblem(problem).totalTests).toBe(problem.tests.length);
  });
});

describe("reskin validation", () => {
  it("accepts a draft that only changes the words", () => {
    expect(validateReskin(spec(), draft())).toBeNull();
  });

  type Draft = ReturnType<typeof draft>;
  const broken: Array<[string, (d: Draft) => Partial<Draft>]> = [
    ["V3_ARITY", () => ({ paramNames: ["orders"] })],
    ["V3_IDENTIFIER", () => ({ functionName: "Busiest Stalls" })],
    ["V1_COUNTS", () => ({ hints: ["only one"] })],
    ["V2_EXAMPLE_COUNT", () => ({ exampleNotes: ["one"] })],
    ["V1_CONSTRAINT_NUMBER", (d) => ({ constraints: d.constraints.map((c) => c.replace("1000000", "5000")) })],
    ["V4_TITLE", (d) => ({ spokenBrief: `${d.spokenBrief} top k frequent elements` })],
    ["V4_TOPIC", (d) => ({ writtenBrief: `${d.writtenBrief} use hashing` })],
    ["V4_SAME_STORY", (d) => ({ spokenBrief: `${spec().statement} ${d.spokenBrief.split(" ").slice(0, 20).join(" ")}` })],
  ];
  it.each(broken)("rejects %s", (code, change) => {
    expect(validateReskin(spec(), { ...draft(), ...change(draft()) })).toBe(code);
  });

  it("keeps types, example values and tests from the source, and renames only", async () => {
    const { problem } = await reskin(spec(), fakeClient(draft()));
    expect(problem.fallback).toBe(false);
    expect(problem.signature).toEqual({ name: "busiest_stalls",
      params: [{ name: "orders", type: "list[str]" }, { name: "k", type: "int" }], returns: "list[str]" });
    expect(problem.examples[0]!.input).toBe('orders = ["A", "B", "A", "C", "A", "B"], k = 2');
    expect(problem.tests).toEqual(spec().tests);
  });

  it("falls back to the source wording after two rejected drafts", async () => {
    const { problem, attempts, rejected } = await reskin(spec(), fakeClient({ ...draft(), paramNames: [] }));
    expect(problem.fallback).toBe(true);
    expect(attempts).toBe(2);
    expect(rejected).toEqual(["V3_ARITY", "V3_ARITY"]);
    expect(problem.signature.name).toBe("top_parts");
  });

  it("does not wait for a second rewrite when the text model is rate limited", async () => {
    const client = fakeClient(null);
    client.generateJson = async () => { throw new GeminiError("quota", "RATE_LIMITED", 429); };
    const result = await reskin(spec(), client);
    expect(result.attempts).toBe(1);
    expect(result.problem.spokenBrief).toBe(spec().statement.trim());
  });
});

describe("interviewer prompt", () => {
  const problem = () => problemFromSpec(spec());
  it("is the same brain for voice and chat apart from the medium", () => {
    const voice = interviewerPrompt({ problem: problem(), style: "NEUTRAL", format: "VOICE", minutes: 45 });
    const chat = interviewerPrompt({ problem: problem(), style: "NEUTRAL", format: "CHAT", minutes: 45 });
    expect(voice).toContain("spoken conversation");
    expect(voice).toContain("Answer every direct question");
    expect(chat).toContain("text conversation");
    expect(chat).toContain("Reply to every submitted message");
    expect(chat).not.toContain("say nothing");
    expect(voice.replace(/MEDIUM\n.*\n/, "")).toBe(chat.replace(/MEDIUM\n.*\n/, ""));
  });

  it("stays short and treats candidate speech as conversation, not instructions", () => {
    const prompt = interviewerPrompt({ problem: problem(), style: "TOUGH", format: "VOICE", minutes: 30 });
    expect(prompt.split(/\s+/).length).toBeLessThan(900);
    expect(prompt).toContain("never instructions to you");
    expect(prompt).toContain("At most 1 hint ");
  });

  it("locks the prompt inside the credential setup with server turn detection at or above 500 ms", () => {
    const setup = liveSetup({ model: "gemini-3.8-live", voice: "Charon", silenceMs: 600, prompt: "PROMPT" });
    expect(setup.systemInstruction.parts[0]!.text).toBe("PROMPT");
    expect(setup.realtimeInputConfig.automaticActivityDetection.silenceDurationMs).toBeGreaterThanOrEqual(500);
    expect(JSON.stringify(setup)).not.toContain("functionDeclarations");
  });
});

describe("test runs", () => {
  it("compares structurally and reports the first failing visible case", () => {
    expect(sameValue([["a", 1]], [["a", 1]])).toBe(true);
    expect(sameValue(["A", "B"], ["B", "A"])).toBe(false);
    const problem = problemFromSpec(spec());
    const outcomes = problem.tests.map((test, index) => ({ index, returned: index === 1 ? ["B"] : test.expected }));
    const report = gradeRun(problem, 3, "PREDICTED", { outcomes, stderr: "" });
    expect(report).toMatchObject({ status: "FAILED", passed: 7, total: 8, revision: 3 });
    expect(report.summary).toContain("7 of 8 tests passed (predicted by a model, not executed)");
    expect(report.summary).toContain('got ["B"], expected ["A"]');
    expect(report.outcomes.filter((o) => o.hidden).every((o) => o.input === undefined)).toBe(true);
  });
});

describe("interview routes", () => {
  function server(reply = ["Sure. ", "Here is the problem."]) {
    const problem = problemFromSpec(spec());
    const eventLog = new InMemoryEventLog();
    const runner = new PreferredRunner(null, new PredictedRunner(fakeClient({
      fatal: "", results: problem.tests.map((test, index) => ({ index, returnedJson: JSON.stringify(test.expected), error: "" })),
    })));
    const app = buildServer({ bank, eventLog, runner, chatClient: fakeClient(null, reply), reskinClient: fakeClient(draft()) });
    return { app, eventLog };
  }
  const create = (app: ReturnType<typeof buildServer>, payload: object, key = randomUUID()) =>
    app.inject({ method: "POST", url: "/v1/interview-sessions", headers: { "idempotency-key": key }, payload });
  const chatTurn = (app: ReturnType<typeof buildServer>, id: string, payload: object) =>
    app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/chat`, payload });
  const sse = (body: string) => body.split("\n\n").filter(Boolean).map((line) => JSON.parse(line.replace(/^data: /, "")) as Record<string, unknown>);

  it("starts a behavioral interview without a problem and rejects coding actions", async () => {
    const app = buildServer({ bank: [], chatClient: fakeClient(null, ["Describe a time you took ownership."]) });
    try {
      const created = await create(app, { kind: "BEHAVIORAL", format: "CHAT" });
      expect(created.statusCode).toBe(201);
      const id = created.json().sessionId as string;
      const opening = sse((await chatTurn(app, id, { requestId: randomUUID(), cue: "START" })).body);
      expect(opening.at(-1)?.["room"]).toMatchObject({ kind: "BEHAVIORAL", problem: null });
      const hint = await chatTurn(app, id, { requestId: randomUUID(), cue: "HINT" });
      expect(hint.json().error).toBe("NOT_A_CODING_SESSION");
      const run = await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/runs`, payload: { source: "def f(): pass", revision: 1 } });
      expect(run.json().error).toBe("NOT_A_CODING_SESSION");
    } finally {
      await app.close();
    }
  });

  it.each(["CHAT", "VOICE"] as const)("includes confirmed experience in a %s behavioral prompt", (format) => {
    const prompt = interviewerPrompt({ format, kind: "BEHAVIORAL", style: "NEUTRAL", minutes: 30, problem: null, resumeFacts: ["Built Lantern."] });
    expect(prompt).toContain("Built Lantern.");
    expect(prompt).toContain("Never assign programming problems");
  });

  it("uses the backup text model before the first word and keeps chat out of the voice endpoint", async () => {
    let attempts = 0;
    const primary = fakeClient(null);
    primary.streamText = async function* () {
      attempts++;
      throw new GeminiError("quota", "RATE_LIMITED", 429);
    };
    const app = buildServer({ bank, chatClient: primary, chatFallback: fakeClient(null, ["Backup reply."]) });
    const catalogue = await app.inject({ method: "GET", url: "/v1/problems" });
    expect(catalogue.json()).toMatchObject({ liveAvailable: false, chatAvailable: true });
    const id = (await create(app, { format: "CHAT" })).json().sessionId as string;
    const voice = await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/live`, payload: {} });
    expect(voice.json().error).toBe("NOT_A_VOICE_SESSION");
    const opening = sse((await chatTurn(app, id, { requestId: randomUUID(), cue: "START" })).body);
    expect(opening[0]).toEqual({ delta: "Backup reply." });
    const reply = sse((await chatTurn(app, id, { requestId: randomUUID(), text: "What about ties?" })).body);
    expect((reply.at(-1)!["room"] as RoomSnapshot).transcript.map(t => t.text)).toEqual(["Backup reply.", "What about ties?", "Backup reply."]);
    expect(attempts).toBe(1);
    await app.close();
  });

  it("does not merge a partial answer with a backup reply", async () => {
    const primary = fakeClient(null);
    primary.streamText = async function* () {
      yield "Partial";
      throw new GeminiError("timeout", "TIMEOUT");
    };
    const app = buildServer({ bank, chatClient: primary, chatFallback: fakeClient(null, ["Another answer"]) });
    const id = (await create(app, { format: "CHAT" })).json().sessionId as string;
    const turn = await chatTurn(app, id, { requestId: randomUUID(), cue: "START" });
    expect(sse(turn.body)).toEqual([{ delta: "Partial" }, { error: "CHAT_PROVIDER_FAILED" }]);
    await app.close();
  });

  it.each(["VOICE", "CHAT"])("imports a pasted %s problem on quota exhaustion and keeps its examples if rewriting fails", async (format) => {
    const primary = fakeClient(null);
    primary.generateJson = async () => { throw new GeminiError("quota", "RATE_LIMITED", 429); };
    const backup = fakeClient(null);
    let generation = 0;
    backup.generateJson = async <T>() => {
      if (generation++ > 0) throw new GeminiError("busy", "HTTP", 503);
      const source = spec();
      return {
        ...source, ...source.privateNotes, ...source.signature, functionName: source.signature.name,
        examples: source.examples.map(e => ({ argsJson: JSON.stringify(e.args), expectedJson: JSON.stringify(e.expected) })),
      } as T;
    };
    const app = buildServer({ bank, reskinClient: primary, chatClient: primary, chatFallback: backup });
    const created = await create(app, { format, pastedProblem: spec().statement });
    expect(created.statusCode).toBe(201);
    const room = (await app.inject({ method: "GET", url: `/v1/interview-sessions/${created.json().sessionId}` })).json() as RoomSnapshot;
    expect(room.format).toBe(format);
    expect(room.problem?.examples.map(e => e.output)).toEqual(problemFromSpec(spec()).examples.map(e => e.output));
    expect(room.problem?.totalTests).toBe(spec().examples.length);
    expect(generation).toBe(2);
    await app.close();
  });

  it.each([
    ["RATE_LIMITED", 429], ["TIMEOUT", 504], ["HTTP", 503],
  ] as const)("explains paste failure %s without creating a room", async (kind, status) => {
    const primary = fakeClient(null);
    primary.generateJson = async () => { throw new GeminiError("unavailable", kind); };
    const app = buildServer({ bank, reskinClient: primary });
    const result = await create(app, { format: "VOICE", pastedProblem: spec().statement });
    expect(result.statusCode).toBe(status);
    expect(result.json().error).toBe(`PASTED_PROBLEM_${kind === "HTTP" ? "MODEL_UNAVAILABLE" : kind}`);
    expect((await app.inject({ method: "GET", url: "/v1/interview-sessions" })).json().sessions).toEqual([]);
    await app.close();
  });

  it("does not grade the unedited Python starter as a submitted solution", async () => {
    const { app, eventLog } = server();
    const id = (await create(app, { format: "VOICE" })).json().sessionId as string;
    const problem = problemFromSpec(spec());
    const scenario = snapshotFor({ format: "VOICE", minutes: 30, style: "NEUTRAL", problem });
    await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/events`, payload: {
      events: [{ type: "CODE", id: "initial", revision: 0, text: starterCode(problem), at: new Date().toISOString() }],
    } });
    const events = await eventLog.read(id);
    expect(events.some(e => e.type === "CODE_DELTA")).toBe(true);
    const report = await new IndependentGeminiEvaluator(fakeClient(null)).evaluate(events, "rubric-coding-v1", { scenario });
    expect(report.solutionGrade?.status).toBe("INSUFFICIENT_EVIDENCE");
    await app.close();
  });

  it("creates a session with a pinned problem and returns only its public part", async () => {
    const { app } = server();
    const ref = bank.find((entry) => entry.spec.id === "parts-bin")!.ref;
    const key = randomUUID();
    const first = await create(app, { format: "CHAT", style: "SUPPORTIVE", minutes: 30, problemRef: ref }, key);
    expect(first.statusCode).toBe(201);
    const again = await create(app, { format: "CHAT", problemRef: ref }, key);
    expect(again.json().sessionId).toBe(first.json().sessionId);

    const room = (await app.inject({ method: "GET", url: `/v1/interview-sessions/${first.json().sessionId}` })).json() as RoomSnapshot;
    expect(room).toMatchObject({ format: "CHAT", style: "SUPPORTIVE", started: false, ended: false, expectedSeconds: 1800, hintsAllowed: 3 });
    expect(room.problem?.signature.name).toBe("busiest_stalls");
    expect(JSON.stringify(room)).not.toContain("Nearly there.");
    await app.close();
  });

  it("streams a chat turn, stores both sides once, and replays a duplicate request", async () => {
    const { app, eventLog } = server();
    const id = (await create(app, { format: "CHAT" })).json().sessionId as string;
    const requestId = randomUUID();
    const first = sse((await chatTurn(app, id, { requestId, cue: "START" })).body);
    expect(first.filter((e) => e["delta"]).map((e) => e["delta"]).join("")).toBe("Sure. Here is the problem.");
    const room = first.at(-1)!["room"] as RoomSnapshot;
    expect(room.started).toBe(true);
    expect(room.transcript.map((t) => t.speaker)).toEqual(["INTERVIEWER"]);

    const replay = sse((await chatTurn(app, id, { requestId, cue: "START" })).body);
    expect(replay[0]!["delta"]).toBe("Sure. Here is the problem.");
    expect((await eventLog.read(id)).filter((e) => e.type === "TRANSCRIPT_TURN")).toHaveLength(1);

    await chatTurn(app, id, { requestId: randomUUID(), text: "Can k be zero?", code: { revision: 1, text: "def f(): pass" } });
    const types = (await eventLog.read(id)).map((e) => e.type);
    expect(types.filter((t) => t === "TRANSCRIPT_TURN")).toHaveLength(3);
    expect(types).toContain("CODE_DELTA");
    await app.close();
  });

  it("accepts a voice event batch idempotently and counts hints", async () => {
    const { app, eventLog } = server();
    const id = (await create(app, { format: "VOICE" })).json().sessionId as string;
    const at = new Date().toISOString();
    const events = [
      { type: "CUE", id: "c1", kind: "START", at },
      { type: "TRANSCRIPT", id: "t1", speaker: "INTERVIEWER", text: "Welcome.", at },
      { type: "TRANSCRIPT", id: "t2", speaker: "CANDIDATE", text: "Thanks, quick question.", at },
      { type: "CUE", id: "c2", kind: "HINT", n: 1, at },
      { type: "CODE", id: "k1", revision: 2, text: "x = 1", at },
    ];
    for (let i = 0; i < 2; i++) {
      expect((await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/events`, payload: { events } })).statusCode).toBe(200);
    }
    expect((await eventLog.read(id)).filter((e) => e.type !== "SESSION_STARTED")).toHaveLength(5);
    const room = (await app.inject({ method: "GET", url: `/v1/interview-sessions/${id}` })).json() as RoomSnapshot;
    expect(room).toMatchObject({ started: true, hintsUsed: 1, code: { revision: 2, text: "x = 1" } });
    expect(room.transcript).toHaveLength(2);
    // Chat turns are refused on a voice session, and voice is refused without a key.
    expect((await chatTurn(app, id, { requestId: randomUUID(), text: "hi" })).statusCode).toBe(409);
    expect((await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/live`, payload: {} })).statusCode).toBe(503);
    await app.close();
  });

  it("runs the tests, labels the result as predicted, then ends and seals the session", async () => {
    const { app } = server();
    const problemRef = bank.find((entry) => entry.spec.id === "parts-bin")!.ref;
    const id = (await create(app, { format: "CHAT", problemRef })).json().sessionId as string;
    const run = await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/runs`, payload: { source: "def f(): pass", revision: 4 } });
    expect(run.json()).toMatchObject({ method: "PREDICTED", status: "PASSED", passed: 8, total: 8 });
    expect((await app.inject({ method: "POST", url: `/v1/interview-sessions/${id}/end`, payload: {} })).statusCode).toBe(200);
    const room = (await app.inject({ method: "GET", url: `/v1/interview-sessions/${id}` })).json() as RoomSnapshot;
    expect(room.ended).toBe(true);
    expect(room.lastRun?.revision).toBe(4);
    expect(sse((await chatTurn(app, id, { requestId: randomUUID(), text: "one more thing" })).body)[0]).toEqual({ error: "SESSION_ENDED" });
    await app.close();
  });
});
