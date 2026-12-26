/*
  What the update bar and the version row read from expo-updates, with a stand-in for its state.
*/
import { renderHook } from "@testing-library/react-native";
import { useAppUpdate } from "../AppUpdate";

const base = {
  currentlyRunning: { isEmbeddedLaunch: true, isEmergencyLaunch: false, emergencyLaunchReason: null, createdAt: new Date(2026, 11, 24) },
  isStartupProcedureRunning: false, isUpdateAvailable: false, isUpdatePending: false, isChecking: false, isDownloading: false, isRestarting: false, restartCount: 0,
} as Record<string, unknown>;
let mockState = base;
const mockUpdates = { isEnabled: true, runtimeVersion: "1.1.0" };
jest.mock("expo-updates", () => ({
  get isEnabled() { return mockUpdates.isEnabled; },
  get runtimeVersion() { return mockUpdates.runtimeVersion; },
  useUpdates: () => mockState,
}));
jest.mock("expo-router", () => ({ usePathname: () => "/today" }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "1.1.0" } } }));

const read = async (s: Record<string, unknown>, enabled = true) => {
  mockState = { ...base, ...s };
  mockUpdates.isEnabled = enabled;
  const view = await renderHook(() => useAppUpdate());
  return view.result.current;
};

test("the version, and the APK's own code until an update has run", async () => {
  const r = await read({});
  expect(r).toMatchObject({ version: "1.1.0", since: "As installed", status: "idle" });
  const updated = await read({ currentlyRunning: { ...(base.currentlyRunning as object), isEmbeddedLaunch: false } });
  expect(updated.since).toBe("Updated 24 Dec");
});

test("where an update stands", async () => {
  expect((await read({ isChecking: true })).status).toBe("checking");
  expect((await read({ isUpdateAvailable: true, isDownloading: true })).status).toBe("downloading");
  expect((await read({ isUpdateAvailable: true, isUpdatePending: true, downloadedUpdate: { updateId: "u2" } }))).toMatchObject({ status: "ready", readyId: "u2" });
  expect((await read({ lastCheckForUpdateTimeSinceRestart: new Date() })).status).toBe("current");
  expect((await read({ checkError: new Error("offline") })).status).toBe("failed");
});

test("a ready update wins over an old error", async () => {
  expect((await read({ isUpdatePending: true, checkError: new Error("offline") })).status).toBe("ready");
});

test("off in the web preview and in development builds", async () => {
  expect(await read({ isUpdatePending: true }, false)).toMatchObject({ status: "off", since: "As installed" });
});
