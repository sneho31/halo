/** The AI model's download: in the background where the phone can, by HALO itself where it can't, and nothing is fetched twice. */
import type { DownloadLook } from "../../../modules/halo-live";
import * as copy from "../../copy";

// the background job on the phone
const mockPhone = { can: true, look: { state: "none" } as DownloadLook, started: [] as Record<string, unknown>[], dropped: 0 };
jest.mock("../../../modules/halo-live", () => ({
  startDownload: (job: Record<string, unknown>) => { if (!mockPhone.can) return false; mockPhone.started.push(job); mockPhone.look = { ...mockPhone.look, state: "waiting", why: "turn" }; return true; },
  lookDownload: () => mockPhone.look,
  dropDownload: () => { mockPhone.dropped++; mockPhone.look = { state: "none" }; },
}));

// HALO's own files and its own download
const mockFiles = new Map<string, number>();
const mockTasks: { onProgress: (n: number) => void; finish: () => void; fail: () => void; cancelled: boolean }[] = [];
const mockDisk = { free: 5_000_000_000 };
jest.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(dir: string, name: string) { this.uri = `${dir}/${name}`; }
    get exists() { return mockFiles.has(this.uri); }
    get size() { return mockFiles.get(this.uri) ?? 0; }
    delete() { mockFiles.delete(this.uri); }
    move(to: File) { mockFiles.set(to.uri, this.size); mockFiles.delete(this.uri); }
    static createDownloadTask(_url: string, to: File, o: { onProgress: (p: { bytesWritten: number }) => void }) {
      let done: () => void, stop: (e: Error) => void;
      const promise = new Promise<void>((yes, no) => { done = yes; stop = no; });
      const task = {
        cancelled: false,
        onProgress: (n: number) => { mockFiles.set(to.uri, n); o.onProgress({ bytesWritten: n }); },
        finish: () => done(), fail: () => stop(new Error("no connection")),
        downloadAsync: () => promise,
        cancel: () => { task.cancelled = true; stop(new Error("cancelled")); },
      };
      mockTasks.push(task);
      return task;
    }
  }
  return { File, Paths: { document: "file:///halo", get availableDiskSpace() { return mockDisk.free; } } };
});

const WHOLE = 806_058_240;
const OWN = "file:///halo/gemma-3-1b-it-Q4_K_M.gguf";
const settle = () => new Promise((r) => setTimeout(r, 0));
type Model = typeof import("../model");
let model: Model;
beforeEach(() => {
  Object.assign(mockPhone, { can: true, look: { state: "none" }, started: [], dropped: 0 });
  mockFiles.clear(); mockTasks.length = 0; mockDisk.free = 5_000_000_000;
  jest.resetModules();
  jest.spyOn(console, "warn").mockImplementation(() => {});
  model = require("../model") as Model;   // a fresh start of HALO each time
});
afterEach(() => { jest.restoreAllMocks(); });

describe("in the background", () => {
  test("a tap starts the job, for Wi-Fi only, with the checksum and the words for its notifications", () => {
    expect(model.getModel()).toBe(true);
    expect(mockPhone.started).toHaveLength(1);
    expect(mockPhone.started[0]).toMatchObject({ bytes: WHOLE, mobile: false, link: "halo://settings/halo", words: copy.ai.phone });
    expect(mockPhone.started[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(String(mockPhone.started[0].url)).toMatch(/^https:\/\/huggingface\.co\/.*gemma-3-1b-it-Q4_K_M\.gguf$/);
    expect(mockTasks).toHaveLength(0);
    expect(model.hasModel()).toBe(false);
  });

  test("a second tap joins the download that is running, it never starts over", () => {
    model.getModel();
    mockPhone.look = { state: "running", got: 340_000_000 };
    model.getModel();
    expect(mockPhone.started).toHaveLength(1);
  });

  test("waiting for Wi-Fi: mobile data takes over from where it is, and nothing is thrown away", () => {
    model.getModel();
    mockPhone.look = { state: "waiting", got: 340_000_000, why: "wifi" };
    model.getModel();
    expect(mockPhone.started).toHaveLength(1);
    model.getModel(true);
    expect(mockPhone.started.map((j) => j.mobile)).toEqual([false, true]);
    expect(mockPhone.dropped).toBe(0);
  });

  test("after a stop, trying again goes on from what is there", () => {
    mockPhone.look = { state: "failed", got: 340_000_000, why: "stopped" };
    expect(model.getModel()).toBe(true);
    expect(mockPhone.started).toHaveLength(1);
    expect(mockPhone.dropped).toBe(0);
  });

  test("once it is here, HALO knows where it is and fetches nothing", () => {
    mockFiles.set(OWN, WHOLE);
    expect(model.hasModel()).toBe(true);
    expect(model.modelUri()).toBe(OWN);
    expect(model.getModel()).toBe(false);
    expect(mockPhone.started).toHaveLength(0);
  });

  test("a full phone is told so before anything starts; half a model needs only half the room", () => {
    mockDisk.free = 900_000_000;
    expect(model.getModel()).toBe(false);
    expect(mockPhone.started).toHaveLength(0);
    expect(mockTasks).toHaveLength(0);
    expect(model.hasModel()).toBe(false);
    mockPhone.look = { state: "failed", got: 400_000_000, why: "stopped" };
    expect(model.getModel()).toBe(true);
  });

  test("mobile data is only mentioned when it would be used", () => {
    expect(model.costsData()).toBe(false);
    mockPhone.look = { state: "none", metered: true };
    expect(model.costsData()).toBe(true);
  });
});

describe("HALO fetches it itself", () => {
  beforeEach(() => { mockPhone.can = false; });

  test("a whole file gets its real name; a second tap doesn't start over", async () => {
    expect(model.getModel()).toBe(false);   // not in the background: HALO has to stay open
    model.getModel();
    expect(mockTasks).toHaveLength(1);
    mockTasks[0].onProgress(WHOLE);
    expect(model.hasModel()).toBe(false);
    mockTasks[0].finish();
    await settle();
    expect(model.modelUri()).toBe(OWN);
    expect(mockFiles.has("file:///halo/gemma.part")).toBe(false);
  });

  test("half a file is never used, and trying again starts a new download", async () => {
    model.getModel();
    mockTasks[0].onProgress(1000);
    mockTasks[0].fail();
    await settle();
    expect(model.hasModel()).toBe(false);
    expect(mockFiles.size).toBe(0);
    model.getModel();
    expect(mockTasks).toHaveLength(2);
  });

  test("cancel, then a new try: the first one can't disturb the second", async () => {
    model.getModel();
    model.deleteModel();
    expect(mockTasks[0].cancelled).toBe(true);
    model.getModel();
    await settle();
    expect(mockTasks).toHaveLength(2);
    mockTasks[1].onProgress(WHOLE);
    mockTasks[1].finish();
    await settle();
    expect(model.hasModel()).toBe(true);
  });
});

test("deleting removes the model wherever it is", () => {
  mockFiles.set(OWN, WHOLE);
  expect(model.hasModel()).toBe(true);   // from an older version of HALO
  model.deleteModel();
  expect(model.hasModel()).toBe(false);
  expect(mockPhone.dropped).toBe(1);
});

describe("a screen that follows it", () => {
  // HALO's first screen does this from the start, so a mistake here keeps the whole app from opening
  const follow = async (hook: () => unknown) => {
    const { act, renderHook } = require("@testing-library/react-native/pure") as typeof import("@testing-library/react-native/pure");
    const view = await renderHook(hook);
    return { now: () => view.result.current, change: (f: () => void) => act(async () => { f(); }), end: () => view.unmount() };
  };

  test("hears of every change", async () => {
    const s = await follow(() => model.useModelWatch(true));
    expect(s.now()).toBe("none");
    await s.change(() => { model.getModel(); });
    expect(s.now()).toBe("getting");
    await s.change(() => { model.deleteModel(); });
    expect(s.now()).toBe("none");
    await s.end();
  });

  test("the settings page does too", async () => {
    const s = await follow(() => model.useModel().at);
    expect(s.now()).toBe("none");
    await s.change(() => { model.getModel(); });
    expect(s.now()).toBe("getting");
    await s.end();
  });
});
