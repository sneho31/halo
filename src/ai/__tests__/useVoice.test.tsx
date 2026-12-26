/*
  useVoice with a stand-in recogniser: each listening is recorded, and its events are sent by hand.
  The timing matters here: a tap must never open the microphone, a hold must start it early and take it over,
  and a quick second hold must not swallow the words of the first.
*/
import { act, renderHook } from "@testing-library/react-native";
import type { VoiceEvents } from "../voice";
import { useVoice, WARM_MS } from "../useVoice";

type Session = { ev: VoiceEvents; continuous: boolean; stop: jest.Mock; abort: jest.Mock };
const mockVoice = { allowed: true, sessions: [] as Session[] };
jest.mock("../voice", () => ({
  ...jest.requireActual("../voice"),
  micAllowed: () => mockVoice.allowed,
  startListening: async (ev: VoiceEvents, opts: { continuous?: boolean } = {}) => {
    const s = { ev, continuous: !!opts.continuous, stop: jest.fn(), abort: jest.fn() };
    mockVoice.sessions.push(s);
    return { stop: s.stop, abort: s.abort };
  },
}));

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); await flush(); });
const run = (fn: () => unknown) => act(async () => { fn(); await flush(); });

async function setup() {
  const onProblem = jest.fn();
  const view = await renderHook(() => useVoice(onProblem));
  return { onProblem, v: () => view.result.current };
}

beforeEach(() => {
  jest.useFakeTimers();
  mockVoice.allowed = true;
  mockVoice.sessions = [];
});
afterEach(() => { jest.useRealTimers(); });

test("a quick tap never starts the recogniser", async () => {
  const { v } = await setup();
  await run(() => v().warm());
  await later(WARM_MS - 50);
  await run(() => v().drop());   // lifted: it was a tap
  await later(500);
  expect(mockVoice.sessions).toHaveLength(0);
  expect(v().listening).toBe(false);
});

test("a press that lasts starts it early; the hold takes it over, with no second start", async () => {
  const { v } = await setup();
  await run(() => v().warm());
  await later(WARM_MS);
  expect(mockVoice.sessions).toHaveLength(1);
  expect(v().listening).toBe(true);
  expect(v().starting).toBe(true);
  await run(() => v().start());   // the hold registers
  expect(mockVoice.sessions).toHaveLength(1);
  await run(() => mockVoice.sessions[0].ev.onReady!());
  expect(v().starting).toBe(false);
});

test("it says it is getting ready until the recogniser hears", async () => {
  const { v } = await setup();
  await run(() => v().start());
  expect(v().listening).toBe(true);
  expect(v().starting).toBe(true);
  await run(() => mockVoice.sessions[0].ev.onReady!());
  expect(v().starting).toBe(false);
});

test("no early start while the microphone isn't allowed yet: asking waits for a real hold", async () => {
  mockVoice.allowed = false;
  const { v } = await setup();
  await run(() => v().warm());
  await later(WARM_MS * 3);
  expect(mockVoice.sessions).toHaveLength(0);
});

test("a problem in the early start stays quiet; the hold starts again and reports its own", async () => {
  const { v, onProblem } = await setup();
  await run(() => v().warm());
  await later(WARM_MS);
  await run(() => mockVoice.sessions[0].ev.onProblem("other"));
  expect(onProblem).not.toHaveBeenCalled();
  expect(v().listening).toBe(false);
  await run(() => v().start());
  expect(mockVoice.sessions).toHaveLength(2);
  await run(() => mockVoice.sessions[1].ev.onProblem("other"));
  expect(onProblem).toHaveBeenCalledWith("other");
});

test("taken over by the hold, the early listening reports its problems", async () => {
  const { v, onProblem } = await setup();
  await run(() => v().warm());
  await later(WARM_MS);
  await run(() => v().start());
  await run(() => mockVoice.sessions[0].ev.onProblem("no-speech"));
  expect(onProblem).toHaveBeenCalledWith("no-speech");
});

describe("a second hold while the first is still finishing", () => {
  async function finishing() {
    const s = await setup();
    await run(() => s.v().start());
    const first = mockVoice.sessions[0];
    await run(() => { first.ev.onReady!(); first.ev.onText("Essay by friday", false); });
    let words: string | undefined;
    await run(() => { void s.v().finish().then((t) => { words = t; }); });
    expect(first.stop).toHaveBeenCalled();
    return { ...s, first, words: () => words };
  }

  test("waits for it, and the first words still arrive", async () => {
    const { v, first, words } = await finishing();
    await run(() => { void v().start(); });
    expect(mockVoice.sessions).toHaveLength(1);   // not yet: the first is sending its last words
    expect(v().starting).toBe(true);
    await run(() => { first.ev.onText("Essay by Friday", true); first.ev.onEnd(); });
    expect(words()).toBe("Essay by Friday");
    expect(mockVoice.sessions).toHaveLength(2);
    expect(v().starting).toBe(true);
  });

  test("slid away before it began: nothing new starts, and the first words still arrive", async () => {
    const { v, first, words } = await finishing();
    await run(() => { void v().start(); });
    await run(() => v().drop());
    expect(v().starting).toBe(false);
    await run(() => { first.ev.onText("Essay by Friday", true); first.ev.onEnd(); });
    expect(words()).toBe("Essay by Friday");
    expect(mockVoice.sessions).toHaveLength(1);
    expect(first.abort).not.toHaveBeenCalled();
  });

  test("released before it began: it heard nothing, and the first words still arrive", async () => {
    const { v, first, words } = await finishing();
    await run(() => { void v().start(); });
    let second: string | undefined;
    await run(() => { void v().finish().then((t) => { second = t; }); });
    expect(second).toBe("");
    await run(() => { first.ev.onText("Essay by Friday", true); first.ev.onEnd(); });
    expect(words()).toBe("Essay by Friday");
    expect(mockVoice.sessions).toHaveLength(1);
  });

  test("a first listening that never says it ended is let go after 1.5 s, and the second begins", async () => {
    const { v, words } = await finishing();
    await run(() => { void v().start(); });
    await later(1500);
    expect(words()).toBe("Essay by friday");   // what was heard so far
    expect(mockVoice.sessions).toHaveLength(2);
  });
});

test("cancel() throws away a listening that is finishing too (the widget's Type instead)", async () => {
  const { v } = await setup();
  await run(() => v().start());
  const first = mockVoice.sessions[0];
  await run(() => first.ev.onText("Essay by friday", false));
  let words: string | undefined;
  await run(() => { void v().finish().then((t) => { words = t; }); });
  await run(() => v().cancel());
  expect(first.abort).toHaveBeenCalled();
  expect(words).toBe("");
  expect(v().text).toBe("");
});

test("a listening that already ended is not stopped again", async () => {
  const { v } = await setup();
  await run(() => v().start());
  const first = mockVoice.sessions[0];
  await run(() => first.ev.onEnd());
  await run(() => v().cancel());
  await run(() => v().drop());
  expect(first.abort).not.toHaveBeenCalled();   // a second stop would send another "end"
});
