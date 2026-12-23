/*
  startListening against a stand-in for the phone's recogniser (expo-speech-recognition): events are sent by hand.
  The recogniser's events are shared by every listening, so a late "end" from the last one must not end the next.
*/
type Handler = (e: unknown) => void;
const mockRec = {
  handlers: new Map<string, Set<Handler>>(),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  start: jest.fn(),
  stop: jest.fn(),
  abort: jest.fn(),
  addListener(name: string, fn: Handler) {
    if (!this.handlers.has(name)) this.handlers.set(name, new Set());
    this.handlers.get(name)!.add(fn);
    return { remove: () => { this.handlers.get(name)?.delete(fn); } };
  },
  emit(name: string, e: unknown = null) {
    for (const fn of [...(this.handlers.get(name) ?? [])]) fn(e);
  },
};
jest.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: mockRec }));
jest.mock("expo", () => ({ requireOptionalNativeModule: () => ({}) }));

type VoiceModule = typeof import("../voice");
/** voice.ts keeps what it learned (loaded, microphone allowed) between listenings: each test starts fresh */
function fresh(): VoiceModule {
  let m: VoiceModule | undefined;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a fresh copy of the module per test
  jest.isolateModules(() => { m = require("../voice"); });
  return m!;
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const events = () => ({ onText: jest.fn(), onEnd: jest.fn(), onProblem: jest.fn(), onReady: jest.fn() });

beforeEach(() => {
  mockRec.handlers.clear();
  jest.clearAllMocks();
  mockRec.getPermissionsAsync.mockResolvedValue({ granted: true });
  mockRec.requestPermissionsAsync.mockResolvedValue({ granted: true });
});
afterEach(() => { jest.useRealTimers(); });

test("ready comes from the recogniser saying it hears, not from asking it to start", async () => {
  const v = fresh();
  const ev = events();
  await v.startListening(ev);
  expect(mockRec.start).toHaveBeenCalledTimes(1);
  expect(ev.onReady).not.toHaveBeenCalled();   // started, but not hearing yet: words said now are lost
  mockRec.emit("start");
  expect(ev.onReady).toHaveBeenCalledTimes(1);
});

test("with the microphone already allowed, it starts without asking first", async () => {
  const v = fresh();
  expect(v.micAllowed()).toBe(false);
  v.prepareVoice();
  await flush();
  expect(v.micAllowed()).toBe(true);
  await v.startListening(events());
  expect(mockRec.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockRec.start).toHaveBeenCalledTimes(1);
});

test("not known to be allowed: it asks, and a no means nothing starts", async () => {
  mockRec.getPermissionsAsync.mockResolvedValue({ granted: false });
  mockRec.requestPermissionsAsync.mockResolvedValue({ granted: false });
  const v = fresh();
  v.prepareVoice();
  await flush();
  expect(v.micAllowed()).toBe(false);
  const ev = events();
  expect(await v.startListening(ev)).toBeNull();
  expect(mockRec.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(ev.onProblem).toHaveBeenCalledWith("denied");
  expect(mockRec.start).not.toHaveBeenCalled();
});

test("a microphone taken away in the phone's settings is asked for again next time", async () => {
  const v = fresh();
  v.prepareVoice();
  await flush();
  const ev = events();
  await v.startListening(ev);
  mockRec.emit("error", { error: "not-allowed" });
  mockRec.emit("end");
  expect(ev.onProblem).toHaveBeenCalledWith("denied");
  expect(v.micAllowed()).toBe(false);
  await v.startListening(events());
  expect(mockRec.requestPermissionsAsync).toHaveBeenCalledTimes(1);
});

test("a late end from the last listening does not end the next one", async () => {
  const v = fresh();
  const first = events();
  const a = await v.startListening(first);
  a!.abort();   // the recogniser's "end" for it is still on its way
  const next = events();
  const b = v.startListening(next);
  await flush();
  expect(mockRec.start).toHaveBeenCalledTimes(1);   // waits for that "end" before listening again
  mockRec.emit("end");
  expect(first.onEnd).toHaveBeenCalledTimes(1);
  expect(next.onEnd).not.toHaveBeenCalled();
  await b;
  expect(mockRec.start).toHaveBeenCalledTimes(2);
  mockRec.emit("start");
  expect(next.onReady).toHaveBeenCalledTimes(1);
  expect(first.onReady).not.toHaveBeenCalled();
});

test("an end that never comes holds the next listening up for 400 ms at most", async () => {
  jest.useFakeTimers();
  const v = fresh();
  await v.startListening(events());
  const b = v.startListening(events());
  await jest.advanceTimersByTimeAsync(399);
  expect(mockRec.start).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1);
  await b;
  expect(mockRec.start).toHaveBeenCalledTimes(2);
});
