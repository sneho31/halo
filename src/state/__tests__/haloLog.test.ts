import type { ChangeSet } from "../../db/repo";
import { addToLog, LOG_MAX, logItems, readLog } from "../haloLog";

const DAY = 86_400_000;
const move = { taskId: "t", title: "Essay", oldId: "s1", from: 0, fromEnd: 1, why: "Made room." };

describe("HALO's log", () => {
  it("keeps what HALO said, but not its questions", () => {
    let log = addToLog([], { text: "Done. I planned 2 sessions.", state: "happy", kind: "change" }, 1000);
    log = addToLog(log, { text: "Is that a rest day?", state: "quiet", kind: "chat", ask: { id: "rest" } as never }, 2000);
    expect(log.map((e) => e.text)).toEqual(["Done. I planned 2 sessions."]);
  });

  it("drops entries older than 7 days and keeps at most 200", () => {
    const now = 10 * DAY;
    const old = addToLog([], { text: "old", state: "quiet", kind: "chat" }, now - 8 * DAY);
    expect(addToLog(old, { text: "new", state: "quiet", kind: "chat" }, now).map((e) => e.text)).toEqual(["new"]);
    let many: ReturnType<typeof readLog> = [];
    for (let i = 0; i < LOG_MAX + 5; i++) many = addToLog(many, { text: `m${i}`, state: "quiet", kind: "chat" }, now + i);
    expect(many).toHaveLength(LOG_MAX);
    expect(many[0].text).toBe("m5");
  });

  it("reads bad saved data as an empty log", () => {
    expect(readLog(undefined)).toEqual([]);
    expect(readLog("not json")).toEqual([]);
    expect(readLog('{"a":1}')).toEqual([]);
  });

  it("joins a message with the sessions moved at the same moment, newest first", () => {
    const log = [{ at: 1000, text: "Essay added", kind: "change" as const }, { at: 50_000, text: "Deleted Gym.", kind: "system" as const }];
    const sets: ChangeSet[] = [
      { id: "a", trigger: "Essay added", applied: true, createdAt: 1003, moves: [move] },
      { id: "b", trigger: "Old change", applied: true, createdAt: 10, moves: [move] },
    ];
    const items = logItems(log, sets);
    expect(items.map((i) => i.text)).toEqual(["Deleted Gym.", "Essay added", "Old change"]);
    expect(items[1].moves).toHaveLength(1);
    expect(items[0].moves).toHaveLength(0);
  });
});
