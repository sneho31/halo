import type { Session } from "../../engine/types";
import { ignoredRun, shouldAskAboutReminders } from "../ignored";

const H = 3600_000;
const s = (end: number, state: Session["state"]): Session => ({ id: String(end), taskId: "t", start: end - H, end, state, reason: "", more: [] });

test("three ignored in a row ask once; anything acted on starts the count again", () => {
  const list = [s(1 * H, "planned"), s(2 * H, "moved"), s(3 * H, "done"), s(4 * H, "planned"), s(5 * H, "moved"), s(6 * H, "planned")];
  expect(ignoredRun(list, 0, 3.5 * H, 0)).toBe(0);           // the done one reset it
  expect(ignoredRun(list, 0, 10 * H, 0)).toBe(3);
  expect(ignoredRun(list, 3.5 * H, 5.5 * H, 1)).toBe(3);      // carries on from where it was
  expect(ignoredRun([s(7 * H, "started")], 6 * H, 8 * H, 3)).toBe(0);
  expect(shouldAskAboutReminders(3, null, 0)).toBe(true);
  expect(shouldAskAboutReminders(2, null, 0)).toBe(false);
  expect(shouldAskAboutReminders(3, 0, 5 * 86_400_000)).toBe(false);
  expect(shouldAskAboutReminders(3, 0, 15 * 86_400_000)).toBe(true);
});
