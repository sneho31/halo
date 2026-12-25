/*
  The phone side of reminders: permission, scheduling and the buttons on a notification. Everything here is
  best effort. If the phone has no notifications (the web preview, or a build without the module) it does nothing.
*/
import { Platform } from "react-native";
import * as copy from "../copy";
import type { Reminder } from "./reminders";

type Notifs = typeof import("expo-notifications");
let mod: Notifs | null | undefined;
function N(): Notifs | null {
  if (mod !== undefined) return mod;
  if (Platform.OS === "web") return (mod = null);
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use, and only where the module exists
  try { mod = require("expo-notifications") as Notifs; } catch { mod = null; }
  return mod;
}

const CHANNEL = "reminders";
/** the buttons on a notification: for a session, and for a reminder the user set */
const CATEGORY: Partial<Record<Reminder["kind"], string>> = { session: "session", mine: "mine" };
export type ReminderAction = "open" | "start" | "snooze" | "move" | "done";
export interface ReminderResponse { action: ReminderAction; kind: Reminder["kind"]; sessionId?: string; taskId?: string; mineId?: string }

let ready: Promise<void> | null = null;
/** Once per app start: how notifications look while HALO is open, the Android channel, and the three buttons. */
export function setupNotifications(): Promise<void> {
  const n = N();
  if (!n) return Promise.resolve();
  return (ready ??= (async () => {
    n.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
    if (Platform.OS === "android") await n.setNotificationChannelAsync(CHANNEL, { name: copy.remind.channel, importance: n.AndroidImportance.HIGH, vibrationPattern: [0, 120, 80, 120] });
    await n.setNotificationCategoryAsync("session", [
      { identifier: "start", buttonTitle: copy.remind.start, options: { opensAppToForeground: true } },
      { identifier: "snooze", buttonTitle: copy.remind.snooze, options: { opensAppToForeground: true } },
      { identifier: "move", buttonTitle: copy.remind.move, options: { opensAppToForeground: true } },
    ]);
    await n.setNotificationCategoryAsync("mine", [
      { identifier: "done", buttonTitle: copy.mine.done, options: { opensAppToForeground: true } },
      { identifier: "snooze", buttonTitle: copy.remind.snooze, options: { opensAppToForeground: true } },
    ]);
  })().catch((e) => { console.warn("Notifications could not be set up", e); }));
}

/** Whether HALO may send notifications. With ask, the phone's own question is shown (once; later it answers by itself). */
export async function notifyAllowed(ask: boolean): Promise<boolean> {
  const n = N();
  if (!n) return false;
  try {
    const now = await n.getPermissionsAsync();
    if (now.granted || !ask || !now.canAskAgain) return now.granted;
    return (await n.requestPermissionsAsync()).granted;
  } catch { return false; }
}

let scheduled = "";
let queue: Promise<void> = Promise.resolve();
/** Replace every scheduled reminder with this list. Cheap to call often: nothing happens if the list is the same. */
export function syncReminders(list: Reminder[]): Promise<void> {
  const n = N();
  if (!n) return Promise.resolve();
  const key = JSON.stringify(list);
  queue = queue.then(async () => {
    if (key === scheduled) return;
    await setupNotifications();
    await n.cancelAllScheduledNotificationsAsync();
    for (const r of list) {
      await n.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, data: { kind: r.kind, sessionId: r.sessionId, taskId: r.taskId, mineId: r.mineId }, ...(CATEGORY[r.kind] ? { categoryIdentifier: CATEGORY[r.kind] } : {}) },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
    scheduled = key;
  }).catch((e) => { scheduled = ""; console.warn("Reminders could not be scheduled", e); });
  return queue;
}

/** Demo tools: send these reminders a few seconds from now (10 s apart), next to the scheduled ones. */
export async function testReminders(list: Reminder[]): Promise<boolean> {
  const n = N();
  if (!n || !(await notifyAllowed(true))) return false;
  await setupNotifications();
  for (const [i, r] of list.entries()) {
    await n.scheduleNotificationAsync({
      identifier: `test-${r.id}`,
      content: { title: r.title, body: r.body, data: { kind: r.kind, sessionId: r.sessionId, taskId: r.taskId, mineId: r.mineId }, ...(CATEGORY[r.kind] ? { categoryIdentifier: CATEGORY[r.kind] } : {}) },
      trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 10 * (i + 1), channelId: CHANNEL },
    });
  }
  return true;
}

/** Calls back when the user taps a notification or one of its buttons, including the one that opened the app. */
export function onReminderResponse(cb: (r: ReminderResponse) => void): () => void {
  const n = N();
  if (!n) return () => {};
  const handle = (res: import("expo-notifications").NotificationResponse) => {
    const d = (res.notification.request.content.data ?? {}) as { kind?: Reminder["kind"]; sessionId?: string; taskId?: string; mineId?: string };
    if (!d.kind) return;
    const a = res.actionIdentifier;
    const action: ReminderAction = a === "start" || a === "snooze" || a === "move" || a === "done" ? a : "open";
    if (action !== "open") n.dismissNotificationAsync(res.notification.request.identifier).catch(() => {});
    cb({ action, kind: d.kind, sessionId: d.sessionId, taskId: d.taskId, mineId: d.mineId });
  };
  try {
    const last = n.getLastNotificationResponse();
    if (last) { n.clearLastNotificationResponse(); handle(last); }
  } catch { /* not available on this phone */ }
  const sub = n.addNotificationResponseReceivedListener((res) => { handle(res); try { n.clearLastNotificationResponse(); } catch { /* fine */ } });
  return () => sub.remove();
}
