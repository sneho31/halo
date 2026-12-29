/* One Google sign-in for two features: what is asked for, and that leaving one never cuts off the other. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { NO_CALENDAR } from "../../calendar/types";
import { migrate } from "../../db/migrations";
import { setCal } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
let mockScopes: string[] = [];
const mockG = {
  configure: jest.fn((o: { scopes: string[]; accountName?: string }) => { mockScopes = o.scopes; }),
  hasPlayServices: jest.fn(async () => true),
  signIn: jest.fn(async () => ({ type: "success", data: { user: { email: "me@example.com" }, scopes: mockScopes } })),
  addScopes: jest.fn(async () => null),
  signOut: jest.fn(async () => null),
  revokeAccess: jest.fn(async () => null),
  getCurrentUser: jest.fn(() => ({})),
  getTokens: jest.fn(async () => ({ accessToken: "t1" })),
  clearCachedAccessToken: jest.fn(async () => null),
};
jest.mock("../../db/client", () => ({ getDb: () => mockDb }));
jest.mock("@react-native-google-signin/google-signin", () => ({
  get GoogleSignin() { return mockG; },
  isSuccessResponse: (r: { type: string }) => r.type === "success",
  isErrorWithCode: () => false, statusCodes: {},
}));

import { drive, multipart, shortName } from "../../backup/drive";
import { setBackup } from "../../backup/saved";
import { googleCall, leave, SCOPES, signInFor } from "../auth";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(async () => {
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  await leave("backup");   // forgets the last configuration
  jest.clearAllMocks();
});
const calendarOn = () => setCal(mockDb, { ...NO_CALENDAR, connected: true, account: "cal@example.com" });
const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) as Response;
const refused = (status: number, reason: string) => reply(status, { error: { errors: [{ reason }] } });

test("backup alone asks only for the hidden folder", async () => {
  expect((await signInFor("backup")).account).toBe("me@example.com");
  expect(mockG.configure).toHaveBeenLastCalledWith({ scopes: SCOPES.backup });
});

test("with the calendar on, backup joins its account and keeps its access", async () => {
  calendarOn();
  await signInFor("backup");
  expect(mockG.configure).toHaveBeenLastCalledWith({ scopes: [...SCOPES.calendar, ...SCOPES.backup], accountName: "cal@example.com" });
});

test("without the permission it needs, a feature isn't signed in", async () => {
  mockG.signIn.mockResolvedValueOnce({ type: "success", data: { user: { email: "me@example.com" }, scopes: ["email"] } });
  await expect(signInFor("backup")).rejects.toMatchObject({ code: "noAccess" });
  expect(mockG.signOut).toHaveBeenCalled();
});

test("disconnecting the calendar leaves the backup signed in; the last one signs out, and never revokes by itself", async () => {
  setBackup(mockDb, { on: true, account: "me@example.com" });
  await leave("calendar");
  expect(mockG.signOut).not.toHaveBeenCalled();
  setBackup(mockDb, { on: false });
  await leave("calendar");
  expect(mockG.signOut).toHaveBeenCalledTimes(1);
  expect(mockG.revokeAccess).not.toHaveBeenCalled();
  await leave("backup", true);
  expect(mockG.revokeAccess).toHaveBeenCalledTimes(1);
});

test("access is not given back while the calendar still uses it", async () => {
  calendarOn();
  await leave("backup", true);
  expect(mockG.revokeAccess).not.toHaveBeenCalled();
});

test("Google's answers become HALO's own errors, and a stale token is renewed once", async () => {
  const f = jest.fn();
  globalThis.fetch = f as unknown as typeof fetch;
  const code = async () => googleCall("backup", "https://x").then(() => "ok", (e) => (e as { code: string }).code);
  f.mockResolvedValueOnce(refused(403, "storageQuotaExceeded"));
  expect(await code()).toBe("full");
  f.mockResolvedValueOnce(refused(403, "accessNotConfigured"));
  expect(await code()).toBe("notSetUp");
  f.mockResolvedValueOnce(refused(404, "notFound"));
  expect(await code()).toBe("gone");
  f.mockRejectedValueOnce(new TypeError("network"));
  expect(await code()).toBe("offline");
  f.mockResolvedValueOnce(refused(401, "authError")).mockResolvedValueOnce(reply(200, {}));
  expect(await code()).toBe("ok");
  expect(mockG.clearCachedAccessToken).toHaveBeenCalledTimes(1);
});

test("calls at the same moment ask for one token", async () => {
  globalThis.fetch = jest.fn(async () => reply(200, {})) as unknown as typeof fetch;
  await Promise.all([googleCall("calendar", "https://a"), googleCall("backup", "https://b"), googleCall("calendar", "https://c")]);
  expect(mockG.getTokens).toHaveBeenCalledTimes(1);
});

test("a backup goes into the hidden folder, and only that folder is listed", async () => {
  const file = { id: "f1", createdTime: "2026-12-01T10:00:00Z", appProperties: { device: "d", phone: "S22", tasks: "4" } };
  const f = jest.fn(async (_url: string, _init: RequestInit) => reply(200, { ...file, files: [file] }));
  globalThis.fetch = f as unknown as typeof fetch;
  await drive.save({ device: "d", phone: "S22", tasks: 4 }, "{\"a\":\"é\"}");
  const sent = f.mock.calls[0][1];
  expect(sent.body).toContain("\"parents\":[\"appDataFolder\"]");
  expect((sent.headers as Record<string, string>)["Content-Type"]).toContain("multipart/related; boundary=");
  expect(await drive.list()).toEqual([{ id: "f1", at: Date.UTC(2026, 11, 1, 10), device: "d", phone: "S22", tasks: 4 }]);
  expect(f.mock.calls[1][0]).toContain("spaces=appDataFolder");
});

test("the parts are separated as Google expects, and a long phone name fits its limit", () => {
  const m = multipart({ device: "d", phone: "p", tasks: 1 }, "{}");
  expect(m.body.split("--halo-backup-part")).toHaveLength(4);
  expect(m.body.endsWith("--halo-backup-part--")).toBe(true);
  expect(encodeURIComponent(shortName("ফোন".repeat(60))).replace(/%../g, "x").length).toBeLessThanOrEqual(100);
});
