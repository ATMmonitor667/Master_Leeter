import type { LiveEvent } from "@master-leeter/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioIO } from "./audio-io";
import { LiveSession, type LiveState } from "./live-session";
import type { LiveProviderEvents } from "./provider";

function setup(restored = false) {
  let events!: LiveProviderEvents;
  let state!: LiveState;
  const sendText = vi.fn();
  const upload = vi.fn(async (_batch: LiveEvent[]) => {});
  const mint = vi.fn(async () => ({
    provider: "gemini" as const, model: "models/test", wsUrl: "wss://example.test", expiresAt: "",
  }));
  const session = new LiveSession({
    mint, upload, reactToRuns: false, started: restored,
    initialLines: restored ? [{ id: "1", speaker: "CANDIDATE", text: "Are duplicates allowed?" }] : [],
    createProvider: (callbacks) => {
      events = callbacks;
      return { connect: async () => {}, sendText, sendAudio: vi.fn(), pauseAudio: vi.fn(), close: vi.fn() };
    },
  });
  session.subscribe((value) => { state = value; });
  return { session, mint, upload, sendText, get state() { return state; }, get events() { return events; } };
}

describe("live voice interview", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(AudioIO.prototype, "open").mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("waits for a click, then starts speech and the clock exactly once", async () => {
    const room = setup();
    expect(room.mint).not.toHaveBeenCalled();
    await Promise.all([room.session.connect(), room.session.connect()]);
    expect(room.mint).toHaveBeenCalledTimes(1);
    expect(room.sendText).toHaveBeenCalledTimes(1);
    expect(room.sendText).toHaveBeenCalledWith(expect.stringContaining("[START]"), { respond: true });
    expect(room.state.started).toBe(true);
    expect(room.upload).toHaveBeenCalledWith([expect.objectContaining({ type: "CUE", kind: "START" })]);
    room.events.audio(new Int16Array([5]));
    room.events.modelText("Here is your problem.");
    room.events.turnEnd();
    await vi.advanceTimersByTimeAsync(5000);
    expect(room.state.stalled).toBe(false);
    expect(room.state.lines[0]?.text).toBe("Here is your problem.");
    room.session.dispose();
  });

  it("does not spend a token or start the clock when the microphone is blocked", async () => {
    vi.mocked(AudioIO.prototype.open).mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
    const room = setup();
    await room.session.connect();
    expect(room.state).toMatchObject({ status: "failed", started: false });
    expect(room.mint).not.toHaveBeenCalled();
    await room.session.connect();
    expect(room.state.started).toBe(true);
    room.session.dispose();
  });

  it("restores recent context on reload without starting another clock", async () => {
    const room = setup(true);
    await room.session.connect();
    expect(room.sendText).toHaveBeenCalledWith(expect.stringContaining("Are duplicates allowed?"), { respond: true });
    expect(room.upload).not.toHaveBeenCalled();
    room.session.dispose();
  });

  it.each(["spoken", "typed"])("retries a missed %s question instead of the opening", async (medium) => {
    const room = setup();
    await room.session.connect();
    room.events.audio(new Int16Array([5]));
    room.events.turnEnd();
    const question = "What is the first example?";
    if (medium === "spoken") room.events.userText(question);
    else room.session.typed(question);
    await vi.advanceTimersByTimeAsync(7500);
    expect(room.state.stalled).toBe(true);
    room.session.retry();
    expect(room.sendText).toHaveBeenLastCalledWith(question, { respond: true });
    expect(room.state.lines.map(line => line.text)).toEqual([question]);
    room.session.dispose();
  });

  it("waits for an in-flight upload and saves the last turn before ending", async () => {
    const room = setup();
    let release!: () => void;
    room.upload.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    await room.session.connect();
    room.events.modelText("Final question");
    const ended = room.session.stop();
    release();
    await ended;
    expect(room.upload).toHaveBeenLastCalledWith([expect.objectContaining({ type: "TRANSCRIPT", text: "Final question" })]);
  });
});
