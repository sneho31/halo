import * as copy from "../copy";
/*
  The app's live state: what the screens show. It is a copy of the database, refreshed after every action,
  plus the current time. Screens read from here; actions write to the database through service.ts.
*/
import { create } from "zustand";
import type { Parsed } from "../ai/ruleParser";
import { getDb } from "../db/client";
import { askQueued } from "../ai/useGemma";
import { tidy } from "../ai/refine";
import { remember, type Learned } from "../ai/learned";
import { deleteCommitment, pruneChangeSets, saveCommitment, getMeta, getOverrides, getTask, saveTask, getSettings, listCommitments, listSessions, listTasks, savePlan, saveSettings, setMeta, wipeAll, type Boldness, type Voice } from "../db/repo";
import { busyIntervalsFor, isActive, unpinInside } from "../engine/planner";
import { appNow, clockOffset, setClockOffset, travelTo } from "./clock";
import { seedDemo } from "./demo";
import { startStep, type Step } from "../onboarding/steps";
import { addedMsg, firstView, newWeek, quote, sessionDoneMsg, UNDO_FRESH_MS, type HaloMsg, type HaloView } from "./voice";
import { editTask, removeTask, restoreSnapshot, setSessionDone, setSessionPinned, setTaskDone, takeSnapshot, type PlanEdit, type Snapshot } from "./taskActions";
import { ignoredRun, shouldAskAboutReminders } from "./ignored";
import { answered, askAfterAdd, askOnNewDay, remindAsk, weekAsk, type Ask, type AskId, type Option } from "./questions";
import { dayKey, fmtDate, fmtDur, fmtTime, planDay, WD, WD_LONG, weekday, relSessionLower, setClock12, setNight } from "../engine/time";
import { feel, setFeel } from "../ui/feel";
import { isTheme, type Mode, type ThemeKey } from "../ui/theme";
import type { Character } from "../mascot/types";
import type { Commitment, FitOption, Move, PlanInput, Profile, Session, Task } from "../engine/types";
import { notifyAllowed, syncReminders, type ReminderResponse } from "./notify";
import { planReminders } from "./reminders";
import { learnedFactor, learnFrom, readBook } from "./calibration";
import { applyBlock, applyMove, PART_HOURS } from "./commands";
import { DEFAULT_FOCUS, type FocusCfg } from "../engine/focus";
import { elapsedMs, pauseRun, reshapeRun, totalMs, resumeRun, runState, skipRun, startRun, type FocusRun } from "../engine/focusRun";
import { corrected } from "../engine/planner";
import { bookings, clashesOf, totalOverlap, type Booking } from "../engine/dayClash";
import { unstartSession, applyFit, approvePlan, keepSessions, mayMove, undoOneMove, addCommitment, addTask, carryForward, checkIn, endFocus, type FocusEnd, moveSession, moveSessionTo, startSession, makeRoomFor, changeAndReplan, commitmentFromParsed, newCommitmentId, taskFromParsed, type AddResult, type TaskEdit } from "./service";

/** Small app preferences, kept in the database's app_meta table. */
export interface Prefs { clock: "24h" | "12h"; /** how back-to-back sessions are drawn */ strip: "pulse" | "agenda"; mode: Mode | null; /** minutes of the day when the check-in card appears (from 90 min before) */ checkinAt: number; /** the day (key) the check-in was last done or skipped */ checkedIn: string | null; /** a reminder before each session */ remindSessions: boolean; /** minutes before */ remindLead: number; /** every session, or only the first of each day */ remindScope: "all" | "first"; /** a notification at check-in time */ remindCheckin: boolean; /** focus rounds and breaks */ focus: FocusCfg; /** demo tools: how fast the focus timer runs (1 = real time) */ focusSpeed: number; /** the on-phone AI reads new tasks (when its model is downloaded) */ gemma: boolean; /** small vibrations */ haptics: boolean; /** a chime when something is done */ sounds: boolean; /** HALO's body colour; null = automatic (white on dark, mint on light) */ mascot: string | null; /** the colour theme */ theme: ThemeKey; /** which mascot draws HALO: the cat or the hooded figure */ character: Character }

interface PlanState {
  ready: boolean;
  now: number;
  profile: Profile | null;
  voice: Voice;
  boldness: Boldness;
  prefs: Prefs;
  tasks: Task[];
  sessions: Session[];
  commitments: Commitment[];
  /** a change HALO made by itself (shown in the change card), or one waiting for the user's OK */
  change: ChangeCard | null;
  approveChange: () => void;
  keepOldPlan: () => void;
  undoChange: () => void;
  undoMove: (oldId: string) => void;
  dismissChange: () => void;
  /** the running focus timer, if any (saved, so it survives the app closing) */
  focusRun: FocusRun | null;
  /** tasks whose title Gemma is still tidying (planned before it answered) */
  tidying: string[];
  /** lengths the user corrected, remembered for tasks like them (3.6) */
  learned: Learned[];
  forgetLearned: () => void;
  /** Gemma reads the sentence again after "Plan it" and tidies the title only (never what was planned). */
  tidyLater: (taskId: string, text: string) => void;
  /** Read everything from the database (app start, and after each action). */
  load: () => void;
  /** Move the clock forward (called every 30 s), so the now line and "starts in" stay correct. */
  tick: () => void;
  /** "Plan it": plan and save what HALO understood. Null when there is nothing to plan yet (no deadline). */
  plan: (p: Parsed, text: string, edit?: TaskEdit) => (AddResult & { kind: "task" | "commitment"; title: string; taskId: string | null }) | null;
  /** Change the user's day (limits, rest days, focus time…) and re-plan around it. `confirmed` fields stop being "assumed". */
  updateProfile: (patch: Partial<Profile>, confirmed?: string[], fresh?: boolean) => void;
  /** The first run: which step it is on (saved, so closing the app continues there), and its first task. */
  welcome: Step;
  firstTask: string | null;
  setWelcome: (step: Step) => void;
  setFirstTask: (id: string) => void;
  /** HALO's voice and how boldly it reschedules (saved; no re-plan needed). */
  setHalo: (patch: { voice?: Voice; boldness?: Boldness }) => void;
  removeCommitment: (id: string) => void;
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;

  /* ---- tasks and sessions (each shows a message with Undo) ---- */
  halo: HaloMsg | null;
  haloView: HaloView;
  /** changes with every message, so the same text twice is still a new message */
  haloId: number;
  haloAt: number;
  spoke: boolean;
  todayScrolled: boolean;
  say: (m: HaloMsg) => void;
  showHalo: () => void;
  /** The evening check-in: minutes worked per task today (none = skipped for today). */
  checkIn: (worked: Record<string, number>) => void;
  /** Turn reminders on: asks the phone for permission first. False if the phone said no. */
  turnOnReminders: (which: "both" | "sessions" | "checkin") => Promise<boolean>;
  /** A button or tap on a reminder. */
  fromReminder: (r: ReminderResponse) => void;
  /** Move one session: HALO picks the time, or the user did (pinned). */
  moveSession: (id: string) => void;
  moveSessionTo: (id: string, start: number) => void;
  /** Focus mode (4.2): start a session's timer, pause or resume it, skip to the next part, and finish. */
  startFocus: (id: string) => void;
  pauseFocus: () => void;
  skipFocus: () => void;
  endFocus: (result: FocusEnd) => void;
  setFocusCfg: (patch: Partial<FocusCfg>) => void;
  /** Undo starting the timer: nothing is counted, the session is planned again as it was. */
  cancelFocus: () => void;
  /** "Keep going": n more minutes of focus at the end. */
  extendFocus: (min: number) => void;
  /** Use one way to make a task fit; true when it started a session now (the caller opens focus mode). */
  chooseFit: (taskId: string, opt: FitOption) => boolean;
  /** Plan commands (W13), after the preview: make a time busy, or move a session there. */
  runBlock: (c: Commitment, useNextFree: boolean) => void;
  runMove: (sessionId: string, start: number, longer?: { day: number; cap: number }) => void;
  /** "Plan my week fresh" (W10): everything not pinned or done is planned again from now, with Undo. */
  freshStart: () => void;
  /** Add or change a fixed time from the form; what it moves is shown (or asked first) in the change card. */
  /** false when it would sit on top of something (nothing is saved then) */
  saveFixed: (c: Commitment, replaces?: string) => boolean;
  /** The user's answer to a question HALO asked. */
  answer: (ask: Ask, o: Option) => void;
  /** auto = it went away by itself, so it waits as the dot */
  hideHalo: (auto: boolean) => void;
  newVisit: () => void;
  setTodayScrolled: (on: boolean) => void;
  /** Make the moves the Add sheet offered. */
  makeRoom: (taskId: string) => AddResult | null;
  /** HALO says what "Plan it" did. Called once the Add sheet has closed. */
  tellAdded: (r: AddResult, taskId: string | null, title: string) => void;
  undo: () => void;
  deleteTask: (id: string) => void;
  finishTask: (id: string, done: boolean) => void;
  finishSession: (id: string, done: boolean) => void;
  pinSession: (id: string, pinned: boolean) => void;
  editTask: (id: string, edit: PlanEdit) => void;

  /* ---- demo tools (time travel and scenarios) ---- */
  /** Move the app clock to `ms`, or back to the real time with null. Saved, so a reload keeps it. */
  travel: (ms: number | null) => void;
  /** Fill in the sample week (only when there are no tasks yet). */
  demoWeek: () => void;
  /** A one-hour meeting lands on top of the next session; the plan repairs itself. Returns what moved. */
  demoMeeting: () => AddResult | null;
  /** Delete everything and start as a new user. */
  demoReset: () => void;
}

/**
 * Fixed times never overlap: a change to sleep, work or a fixed time may lower the week's overlap (fixing old data),
 * never raise it. Returns what the change would sit on, or null when it is fine.
 */
function wouldClash(before: Booking[], after: Booking[], changed: string[]): string | null {
  if (totalOverlap(after) <= totalOverlap(before)) return null;
  for (const id of changed) { const b = after.find((x) => x.id === id); const hit = b && clashesOf(b, after)[0]; if (hit) return hit.a.title; }
  return after.map((b) => clashesOf(b, after)[0]).find(Boolean)?.a.title ?? "something else";
}

export const usePlan = create<PlanState>((set, get) => ({
  ready: false,
  now: appNow(),
  profile: null,
  voice: "chatty",
  boldness: "balanced",
  prefs: { clock: "24h", strip: "pulse", checkinAt: 21 * 60 + 30, checkedIn: null, remindSessions: false, remindLead: 5, remindScope: "all", remindCheckin: false, focus: DEFAULT_FOCUS, focusSpeed: 1, gemma: true, mode: null, haptics: true, sounds: false, mascot: null, theme: "teal", character: "halo" },
  halo: null,
  haloView: "seen",
  haloId: 0,
  haloAt: 0,
  spoke: false,
  todayScrolled: false,
  welcome: "hello",
  firstTask: null,
  tasks: [],
  sessions: [],
  commitments: [],
  focusRun: null,
  tidying: [],
  learned: [],
  forgetLearned: () => { setMeta(getDb(), "learned", "[]"); set({ learned: [] }); },
  change: null,

  approveChange: () => {
    const ch = get().change;
    if (!ch?.pending) return;
    approvePlan(getDb(), ch.pending, ch.trigger, ch.moves, appNow());
    get().load();
    set({ change: { ...ch, pending: null } });
    feel("planned");
  },
  keepOldPlan: () => {
    const ch = get().change;
    if (!ch) return;
    keepSessions(getDb(), ch.moves.map((m) => m.oldId), appNow());
    set({ change: null });
    get().load();
    get().say({ text: copy.change.kept, state: "quiet", kind: "change", feel: "light" });
  },
  undoChange: () => {
    const ch = get().change;
    if (!ch) return;
    const db = getDb(), now = appNow();
    restoreSnapshot(db, ch.undo, now);
    if (!ch.undo.commitments) keepSessions(db, ch.moves.map((m) => m.oldId), now);   // only the sessions came back: keep them there
    set({ change: null });
    get().load();
    get().say({ text: copy.change.back, state: "quiet", kind: "change", feel: "light" });
  },
  undoMove: (oldId) => {
    const ch = get().change;
    const m = ch?.moves.find((x) => x.oldId === oldId);
    const old = ch?.undo.sessions.find((x) => x.id === oldId);
    if (!ch || !m || !old) return;
    undoOneMove(getDb(), m, old, appNow());
    const moves = ch.moves.filter((x) => x.oldId !== oldId);
    set({ change: moves.length ? { ...ch, moves } : null });
    get().load();
    feel("light");
  },
  dismissChange: () => set({ change: null }),

  tidyLater: (taskId, text) => {
    const before = get().tasks.find((t) => t.id === taskId)?.title;
    if (!before) return;
    set((x) => ({ tidying: [...x.tidying, taskId] }));
    askQueued(text, true)
      .then((r) => {
        const t = get().tasks.find((x) => x.id === taskId);
        const title = r.answer ? tidy(r.answer.title) : "";
        // only if the user hasn't renamed it meanwhile, and Gemma's title is really different
        if (!t || t.title !== before || title.length < 2 || title.toLowerCase() === t.title.toLowerCase()) return;
        const db = getDb();
        const undo = takeSnapshot(db);
        saveTask(db, { ...t, title }, appNow());
        get().load();
        get().say({ text: copy.ai.tidied(quote(title)), state: "explaining", kind: "chat", undo, feel: "light" });
      })
      .catch(() => {})
      .finally(() => set((x) => ({ tidying: x.tidying.filter((i) => i !== taskId) })));
  },

  load: () => {
    const db = getDb();
    setClockOffset(Number(getMeta(db, "clockOffset") ?? 0) || 0);
    const now = appNow();
    const settings = getSettings(db, now);
    setNight(settings.profile);
    // a new day: yesterday's unmarked sessions move forward quietly before anything is shown
    carryForward(db, now);
    pruneChangeSets(db, now);   // the change history keeps 7 days
    const prefs: Prefs = { checkinAt: Number(getMeta(db, "checkinAt")) || 21 * 60 + 30, checkedIn: getMeta(db, "checkedIn") ?? null, remindSessions: getMeta(db, "remindSessions") === "true", remindLead: Number(getMeta(db, "remindLead")) || 5, remindScope: getMeta(db, "remindScope") === "first" ? "first" : "all", remindCheckin: getMeta(db, "remindCheckin") === "true", focus: readJson(getMeta(db, "focusCfg"), DEFAULT_FOCUS), focusSpeed: Number(getMeta(db, "focusSpeed")) || 1, gemma: getMeta(db, "gemma") !== "false", strip: getMeta(db, "strip") === "agenda" ? "agenda" : "pulse", clock: getMeta(db, "clock") === "12h" ? "12h" : "24h", mode: (getMeta(db, "mode") as Mode | undefined) || null, haptics: getMeta(db, "haptics") !== "false", sounds: getMeta(db, "sounds") === "true", mascot: getMeta(db, "mascot") || null, theme: isTheme(getMeta(db, "theme")) ? (getMeta(db, "theme") as ThemeKey) : "teal", character: getMeta(db, "character") === "hood" ? "hood" : "halo" };
    setFeel(prefs);
    setClock12(prefs.clock === "12h");
    const tasks = listTasks(db);
    set({
      welcome: startStep(getMeta(db, "welcome"), tasks.length > 0), firstTask: getMeta(db, "firstTask") ?? null,
      ready: true, now, profile: settings.profile, voice: settings.voice, boldness: settings.boldness, prefs,
      tasks, sessions: listSessions(db), commitments: listCommitments(db), focusRun: liveRun(db), learned: readJson<{ list: Learned[] }>(`{"list":${getMeta(db, "learned") || "[]"}}`, { list: [] }).list,
    });
    syncNow(get());
    // Monday morning, once: a question HALO asks by itself
    const week = get().welcome === "done" ? newWeek(now, getMeta(db, "weekAsked"), tasks.some((t) => !t.done)) : null;
    if (week) {
      setMeta(db, "weekAsked", week);
      const ask = weekAsk();
      get().say({ text: ask.text, state: "hello", kind: "chat", ask });
    }
    // a later day: confirm one guess in passing
    if (get().welcome === "done") {
      const hasOpen = tasks.some((t) => !t.done), today = dayKey(planDay(now)), last = getMeta(db, "lastDay");
      const ask = week || settings.voice !== "chatty" ? null : askOnNewDay(settings.profile, now, last, hasOpen, askedSet());
      if (last !== today) setMeta(db, "lastDay", today);
      if (ask) { markAsked(ask.id); get().say({ text: ask.text, state: "explaining", kind: "chat", ask }); }
      // the reminders aren't helping (4.12): count the ones that went by unused since last time
      if (prefs.remindSessions) {
        const since = Number(getMeta(db, "remindSeen")) || now;
        const run = ignoredRun(get().sessions, since, now, Number(getMeta(db, "ignoredRun")) || 0);
        setMeta(db, "remindSeen", String(now)); setMeta(db, "ignoredRun", String(run));
        const lastAsked = Number(getMeta(db, "remindAsked")) || null;
        if (!week && !ask && settings.voice !== "off" && shouldAskAboutReminders(run, lastAsked, now)) {
          setMeta(db, "remindAsked", String(now)); setMeta(db, "ignoredRun", "0");
          const q = remindAsk();
          get().say({ text: q.text, state: "explaining", kind: "chat", ask: q });
        }
      }
    }
  },

  tick: () => set({ now: appNow() }),

  plan: (p, text, edit) => {
    const db = getDb();
    const now = appNow();
    // the user changed the length: remember it for tasks like this one (3.6)
    if (p.kind === "task" && edit?.estimate != null && edit.estimate !== p.estimate) {
      const book = remember(get().learned, p.title, edit.estimate, now);
      setMeta(db, "learned", JSON.stringify(book));
      set({ learned: book });
    }
    const made = taskFromParsed(p, text, now, undefined, edit);
    const factor = made ? learnedFactor(readBook(db), made.type) : null;
    const task = made && factor ? { ...made, factor } : made;
    const commitment = task ? null : commitmentFromParsed(p);
    if (!task && !commitment) return null;
    set({ halo: null });   // an older Undo would now undo this too
    const undo = takeSnapshot(db, !task);
    const result = task ? addTask(db, task, now) : addCommitment(db, commitment!, now, allowFor(get()));
    get().load();
    if (!task) showChange(get, `${commitment!.title} was added`, result, undo);
    return { ...result, kind: task ? "task" : "commitment", title: task?.title ?? commitment!.title, taskId: task?.id ?? null };
  },

  updateProfile: (patch, confirmed = [], fresh = false) => {
    const { profile, voice, boldness, commitments } = get();
    if (!profile) return;
    if (!fresh && ["sleep", "wake", "workStart", "workEnd", "workDays", "restDays"].some((k) => k in patch)) {
      const hit = wouldClash(bookings(profile, commitments), bookings({ ...profile, ...patch }, commitments), ["sleep", "work"]);
      if (hit) { get().say({ text: copy.halo.clashRefused(quote(hit)), state: "quiet", kind: "chat", feel: "removed" }); return; }
    }
    const next = { ...profile, ...patch, assumed: profile.assumed.filter((a) => !confirmed.includes(a)) };
    set({ halo: null });
    const undo = takeSnapshot(getDb(), true);
    const trigger = describeDayChange(profile, patch);
    const r = changeAndReplan(getDb(), appNow(), trigger, (tx) => saveSettings(tx, { profile: next, voice, boldness }), fresh, fresh ? undefined : allowFor(get()));
    get().load();
    if (!fresh) showChange(get, trigger, r, undo);
  },

  setHalo: (patch) => {
    const { profile, voice, boldness } = get();
    if (!profile) return;
    saveSettings(getDb(), { profile, voice: patch.voice ?? voice, boldness: patch.boldness ?? boldness });
    get().load();
  },

  removeCommitment: (id) => {
    const title = get().commitments.find((c) => c.id === id)?.title ?? "Fixed time";
    set({ halo: null });
    const undo = takeSnapshot(getDb(), true);
    const r = changeAndReplan(getDb(), appNow(), `${title} removed`, (tx) => deleteCommitment(tx, id), false, allowFor(get()));
    get().load();
    showChange(get, `${title} was removed`, r, undo);
  },

  setPref: (key, value) => {
    const db = getDb();
    const remind = key === "remindSessions" || key === "remindCheckin" || key === "checkinAt" || key === "remindLead" || key === "remindScope";
    if (value == null) setMeta(db, key, ""); else setMeta(db, key, String(value));
    if (key === "clock") setClock12(value === "12h");
    const prefs = { ...get().prefs, [key]: value };
    setFeel(prefs);
    set({ prefs });
    if (remind) syncNow(get());
  },

  setWelcome: (step) => { setMeta(getDb(), "welcome", step); set({ welcome: step }); if (step === "done") syncNow(get()); },
  setFirstTask: (id) => { setMeta(getDb(), "firstTask", id); set({ firstTask: id }); },

  makeRoom: (taskId) => {
    const r = makeRoomFor(getDb(), taskId, appNow());
    get().load();
    return r;
  },
  say: (m) => {
    if (m.feel) feel(m.feel);   // felt even when the message itself stays quiet
    set((x) => ({ halo: m, haloView: firstView(m, x.spoke), haloId: x.haloId + 1, haloAt: Date.now(), spoke: true }));
  },
  showHalo: () => set((x) => (x.halo ? { haloView: "shown", haloId: x.haloId + 1, halo: Date.now() - x.haloAt > UNDO_FRESH_MS ? { ...x.halo, undo: undefined } : x.halo } : {})),
  checkIn: (answers) => {
    const db = getDb(), now = appNow();
    setMeta(db, "checkedIn", dayKey(planDay(now)));
    if (!Object.keys(answers).length) { get().load(); return; }   // skipped: nothing is said
    const undo = takeSnapshot(db);
    const r = checkIn(db, now, answers);
    get().load();
    get().say({ ...(r.moved >= 2 ? { text: copy.checkIn.manyMoved, state: "quiet" as const } : r.moved === 1 ? { text: copy.checkIn.oneMoved, state: "quiet" as const } : r.finished ? { text: copy.checkIn.allDone, state: "happy" as const } : r.part ? { text: copy.checkIn.restLater, state: "quiet" as const } : { text: copy.checkIn.allDone, state: "happy" as const }), kind: "chat", undo, feel: r.done + r.part ? "done" : "light" });
  },
  turnOnReminders: async (which) => {
    const ok = await notifyAllowed(true);
    if (!ok) { get().say({ text: copy.remind.blocked, state: "quiet", kind: "system" }); return false; }
    if (which !== "checkin") get().setPref("remindSessions", true);
    if (which !== "sessions") get().setPref("remindCheckin", true);
    syncNow(get());
    return true;
  },
  fromReminder: (r) => {
    setMeta(getDb(), "ignoredRun", "0");   // a reminder that was used: the count starts again
    const db = getDb(), now = appNow();
    const s = r.sessionId ? get().sessions.find((x) => x.id === r.sessionId) : undefined;
    const t = s && get().tasks.find((x) => x.id === s.taskId);
    if (r.action === "start" && s) get().startFocus(s.id);
    else if (r.action === "snooze" && s) {
      const at = now + 15 * 60_000;
      setMeta(db, "snooze", JSON.stringify({ sessionId: s.id, at }));
      get().load();
      get().say({ text: copy.remind.snoozed(fmtTime(at)), state: "quiet", kind: "system", feel: "light" });
    } else if (r.action === "move" && s && t) get().moveSession(s.id);
  },
  moveSession: (id) => {
    const db = getDb(), now = appNow();
    const s = get().sessions.find((x) => x.id === id), t = s && get().tasks.find((x) => x.id === s.taskId);
    if (!s || !t) return;
    set({ halo: null });
    const undo = takeSnapshot(db);
    const next = moveSession(db, id, now);
    if (next === undefined) return;
    get().load();
    get().say({ text: next ? copy.move.movedTo(quote(t.title), `${relSessionLower(next.start, now)} ${fmtTime(next.start)}`) : copy.remind.movedNoRoom(quote(t.title)), state: "explaining", kind: "change", undo, feel: "planned" });
  },
  moveSessionTo: (id, start) => {
    const db = getDb(), now = appNow();
    const s = get().sessions.find((x) => x.id === id), t = s && get().tasks.find((x) => x.id === s.taskId);
    if (!s || !t) return;
    set({ halo: null });
    const undo = takeSnapshot(db);
    if (!moveSessionTo(db, id, start, now)) return;
    get().load();
    get().say({ text: copy.move.pinnedTo(quote(t.title), `${relSessionLower(start, now)} ${fmtTime(start)}`), state: "explaining", kind: "change", undo, feel: "planned" });
  },
  startFocus: (id) => {
    const db = getDb(), now = appNow();
    const s = get().sessions.find((x) => x.id === id);
    if (!s || !isActive(s)) return;
    const cur = get().focusRun;
    if (cur?.sessionId === id) return;
    startSession(db, id, now);
    const run = startRun(id, (s.end - s.start) / 60_000, get().prefs.focus, now, get().prefs.focusSpeed);
    setMeta(db, "focusRun", JSON.stringify(run));
    set({ halo: null });
    get().load();
  },
  pauseFocus: () => {
    const run = get().focusRun;
    if (!run) return;
    const now = appNow();
    saveRun(get, run.pausedAt == null ? pauseRun(run, now) : resumeRun(run, now));
  },
  skipFocus: () => { const run = get().focusRun; if (run) saveRun(get, skipRun(run, appNow())); },
  endFocus: (result) => {
    const run = get().focusRun;
    if (!run) return;
    const db = getDb(), now = appNow();
    const st = runState(run, now);
    const undo = takeSnapshot(db);
    const task = endFocus(db, run.sessionId, result, st.focused / 60, now);
    setMeta(db, "focusRun", "");
    if (task?.done) learnFrom(db, task, listSessions(db));
    get().load();
    if (!task) return;
    const t = get().tasks.find((x) => x.id === task.id) ?? task;
    const title = quote(t.title);
    const left = Math.max(0, corrected(t) - t.doneMin);
    const text = t.done ? copy.focus.msgTask(title) : result === "part" ? (nextOf(get(), t.id) ? copy.focus.msgPartAt(title, nextOf(get(), t.id)!) : copy.focus.msgPart(title)) : left > 0 ? copy.focus.msgDone(fmtDur(left), title) : copy.focus.msgAllDone(title);
    get().say({ text, state: result === "part" ? "explaining" : "happy", kind: result === "part" ? "change" : "chat", undo, feel: t.done ? "taskDone" : "done" });
  },
  extendFocus: (min) => {
    const run = get().focusRun;
    if (!run) return;
    // the timer goes on from where it ended; skipped or paused time is unchanged
    const ended = runState(run, appNow()).finished;
    const used = ended ? { ...run, skippedMs: run.skippedMs - Math.max(0, elapsedMs(run, appNow()) - totalMs(run.segs)) } : run;
    saveRun(get, { ...used, segs: [...run.segs, { kind: "focus", min }] });
  },
  cancelFocus: () => {
    const run = get().focusRun;
    if (!run) return;
    const db = getDb(), now = appNow();
    setMeta(db, "focusRun", "");
    unstartSession(db, run.sessionId, now);
    get().load();
    get().say({ text: copy.focus.resetDone, state: "quiet", kind: "system", feel: "light" });
  },
  setFocusCfg: (patch) => {
    const cfg = { ...get().prefs.focus, ...patch };
    setMeta(getDb(), "focusCfg", JSON.stringify(cfg));
    set({ prefs: { ...get().prefs, focus: cfg } });
    const run = get().focusRun;
    if (run) saveRun(get, reshapeRun(run, cfg, appNow()));
  },
  chooseFit: (taskId, opt) => {
    const db = getDb(), now = appNow();
    const t = get().tasks.find((x) => x.id === taskId);
    if (!t || opt.acceptRisk) return false;
    set({ halo: null });
    const undo = takeSnapshot(db);
    const started = applyFit(db, taskId, opt, now);
    get().load();
    const title = quote(t.title);
    if (started) { get().startFocus(started.id); return true; }
    const text = opt.deadline ? copy.fit.doneDeadline(title, `${WD[weekday(opt.deadline - 1)]} ${fmtDate(opt.deadline - 1)}`) : opt.id === "rest" ? copy.fit.doneRest(title) : copy.fit.doneLonger(title);
    get().say({ text, state: "happy", kind: "change", undo, feel: "planned" });
    return false;
  },
  runBlock: (c, useNextFree) => {
    const db = getDb(), now = appNow();
    set({ halo: null });
    const undo = takeSnapshot(db, true);
    const r = applyBlock(db, c, useNextFree, now);
    get().load();
    const when = `${WD_LONG[weekday(new Date(c.date + "T12:00").getTime())]}`;
    // "Thursday", or "Thursday evening" when only part of the day is busy
    const part = (["morning", "afternoon", "evening"] as const).find((k) => PART_HOURS[k][0] === c.start && PART_HOURS[k][1] === c.end);
    showChange(get, copy.dayChange.marked(part ? `${when} ${part}` : when, c.title), r, undo);
    if (!r.moved.length || r.restDay != null) {
      get().say({ text: [copy.cmd.blocked(c.title, when), r.restDay != null ? copy.cmd.restUsed(WD_LONG[weekday(r.restDay)]) : ""].filter(Boolean).join(" "), state: "happy", kind: "change", undo, feel: "planned" });
    }
  },
  runMove: (sessionId, start, longer) => {
    const db = getDb(), now = appNow();
    const s = get().sessions.find((x) => x.id === sessionId), t = s && get().tasks.find((x) => x.id === s.taskId);
    if (!s || !t) return;
    set({ halo: null });
    const undo = takeSnapshot(db);
    if (!applyMove(db, sessionId, start, now, longer)) return;
    get().load();
    get().say({ text: copy.move.pinnedTo(quote(t.title), `${relSessionLower(start, now)} ${fmtTime(start)}`), state: "explaining", kind: "change", undo, feel: "planned" });
  },
  freshStart: () => {
    const db = getDb();
    set({ halo: null, change: null });
    const undo = takeSnapshot(db);
    changeAndReplan(db, appNow(), "Fresh start", () => {}, true);
    get().load();
    get().say({ text: copy.review.freshDone, state: "happy", kind: "change", undo, feel: "planned" });
  },
  saveFixed: (c, replaces) => {
    const { profile, commitments } = get();
    if (profile) {
      const hit = wouldClash(bookings(profile, commitments), bookings(profile, [...commitments.filter((x) => x.id !== replaces && x.id !== c.id), c]), [c.id]);
      if (hit) { get().say({ text: copy.halo.clashRefused(quote(hit)), state: "quiet", kind: "chat", feel: "removed" }); return false; }
    }
    const db = getDb(), now = appNow();
    set({ halo: null });
    const undo = takeSnapshot(db, true);
    const r = changeAndReplan(db, now, `${c.title} ${replaces ? "changed" : "added"}`, (tx) => { if (replaces) deleteCommitment(tx, replaces); saveCommitment(tx, c, now); savePlan(tx, { sessions: unpinInside(listSessions(tx), busyIntervalsFor(c, now)) }, now); }, false, allowFor(get()));
    get().load();
    if (r.moved.length) showChange(get, `${c.title} was ${replaces ? "changed" : "added"}`, r, undo);
    else get().say({ text: copy.halo.fixedSaved(quote(c.title)), state: "happy", kind: "chat", feel: "planned" });

    return true;
  },
  answer: (ask, o) => {
    if (o.remind) {
      if (o.remind.off) get().setPref("remindSessions", false);
      if (o.remind.lead) get().setPref("remindLead", o.remind.lead);
      if (o.remind.scope) get().setPref("remindScope", o.remind.scope);
    }
    if (o.patch || o.confirms) get().updateProfile(o.patch ?? {}, o.confirms ? [ask.id] : []);
    const text = answered(ask, o);
    if (text) get().say({ text, state: "happy", kind: "chat", feel: "light" });
    else get().hideHalo(false);
  },
  hideHalo: (auto) => set({ haloView: auto ? "unread" : "seen" }),
  newVisit: () => set({ spoke: false }),
  setTodayScrolled: (on) => set({ todayScrolled: on }),
  tellAdded: (r, taskId, title) => {
    const { welcome, tasks, sessions, say, voice } = get();
    if (welcome !== "done") return;   // the first run shows the plan itself
    const moved = new Set(r.moved.map((m) => m.oldId)).size;
    const t = tasks.find((x) => x.id === taskId);
    // a question that matters now takes the place of the note (one message per visit); never when there is an Undo to offer
    const input = planInputOf(get());
    const ask = t && input && voice === "chatty" && !moved && !r.unplaced ? askAfterAdd(input, t.id, askedSet()) : null;
    if (ask) { markAsked(ask.id); say({ text: ask.text, state: "explaining", kind: "chat", ask, feel: "planned" }); }
    else if (t?.factor && !moved && !r.unplaced) say({ text: (t.factor >= 1 ? copy.focus.learnedMore : copy.focus.learnedLess)(fmtDur(corrected(t))), state: "explaining", kind: "chat", feel: "planned" });
    else if (t) say(addedMsg(t, sessions, r.unplaced, moved, appNow(), r.undo && moved ? { tasks: [], sessions: r.undo } : undefined));
    else if (moved || r.pending) return;   // the change card shows what moved, or asks first
    else say({ text: copy.halo.fixedSaved(quote(title)), state: "happy", kind: "chat", feel: "planned" });
  },

  undo: () => {
    const u = get().halo?.undo;
    if (!u) return;
    restoreSnapshot(getDb(), u, appNow());
    get().load();
    get().say({ text: copy.halo.undone, state: "quiet", kind: "system", feel: "light" });
  },
  deleteTask: (id) => {
    const title = quote(get().tasks.find((t) => t.id === id)?.title);
    withUndo(get, () => removeTask(getDb(), id, appNow()), () => ({ text: copy.halo.deleted(title), state: "quiet", kind: "system", feel: "removed" }));
  },
  finishTask: (id, done) => {
    const title = quote(get().tasks.find((t) => t.id === id)?.title);
    withUndo(get, () => { setTaskDone(getDb(), id, done, appNow()); const t = done && getTask(getDb(), id); if (t) learnFrom(getDb(), t, listSessions(getDb())); }, () => done
      ? { text: copy.halo.taskDone(title), state: "happy", kind: "chat", feel: "taskDone" } : { text: copy.halo.taskOpen(title), state: "explaining", kind: "system" });
  },
  finishSession: (id, done) => {
    const x = get().sessions.find((k) => k.id === id);
    const task = () => get().tasks.find((t) => t.id === x?.taskId);
    const future = !!x && x.end > appNow();
    withUndo(get, () => setSessionDone(getDb(), id, done, appNow()), (undo) => {
      const t = task();
      if (done && t) return sessionDoneMsg(t, undo);
      return { text: (future ? copy.halo.backInPlan : copy.halo.notDone)(quote(t?.title)), state: "explaining", kind: "system" };
    });
  },
  pinSession: (id, pinned) => { set({ halo: null }); setSessionPinned(getDb(), id, pinned); get().load(); },
  editTask: (id, e) => {
    if (e.priority === undefined && e.sessions === undefined) { editTask(getDb(), id, e, appNow()); get().load(); }
    else withUndo(get, () => editTask(getDb(), id, e, appNow()), () => ({ text: copy.halo.planUpdated, state: "quiet", kind: "system" }));
  },

  travel: (ms) => {
    travelTo(ms);
    setMeta(getDb(), "clockOffset", String(clockOffset()));
    get().load();
  },

  demoWeek: () => {
    set({ halo: null });
    seedDemo(getDb(), appNow());
    get().load();
  },

  demoMeeting: () => {
    set({ halo: null });
    const now = appNow();
    const next = get().sessions.filter((s) => isActive(s) && s.start > now + 60 * 60_000).sort((a, b) => a.start - b.start)[0];
    if (!next) return null;
    const d = new Date(next.start);
    const start = d.getHours() * 60 + d.getMinutes();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const undo = takeSnapshot(getDb(), true);
    const result = addCommitment(getDb(), { id: newCommitmentId(), title: "Team meeting", days: [], date: day, start, end: Math.min(1440, start + 60) }, now, allowFor(get()));
    get().load();
    showChange(get, "A team meeting was added", result, undo);
    return result;
  },

  demoReset: () => {
    set({ halo: null });
    wipeAll(getDb());
    travelTo(null);
    get().load();
  },
}));

const readJson = <T,>(raw: string | undefined, fallback: T): T => { try { return raw ? { ...fallback, ...JSON.parse(raw) } : fallback; } catch { return fallback; } };

/** The saved focus timer, if its session is still waiting or under way. */
function liveRun(db: ReturnType<typeof getDb>): FocusRun | null {
  const raw = getMeta(db, "focusRun");
  if (!raw) return null;
  try {
    const run = JSON.parse(raw) as FocusRun;
    const s = listSessions(db).find((x) => x.id === run.sessionId);
    if (s && isActive(s)) return run;
  } catch { /* old value */ }
  setMeta(db, "focusRun", "");
  return null;
}

function saveRun(get: () => PlanState, run: FocusRun): void {
  setMeta(getDb(), "focusRun", JSON.stringify(run));
  usePlan.setState({ focusRun: run });
  syncNow(get());
}

/** "Thu 18:00": when a task's next planned session starts. */
function nextOf(s: PlanState, taskId: string): string | null {
  const now = appNow();
  const n = s.sessions.filter((x) => x.taskId === taskId && x.state === "planned" && x.start > now).sort((a, b) => a.start - b.start)[0];
  return n ? `${relSessionLower(n.start, now)} ${fmtTime(n.start)}` : null;
}

/** The focus timer for reminders: announced while it runs (not when paused or over). */
function focusOf(s: PlanState): { run: FocusRun; title: string } | null {
  const run = s.focusRun;
  if (!run || run.pausedAt != null || runState(run, s.now).finished) return null;
  const ses = s.sessions.find((x) => x.id === run.sessionId);
  const t = ses && s.tasks.find((x) => x.id === ses.taskId);
  return t ? { run, title: t.title } : null;
}

/** Schedule the reminders for the plan as it is now (Blueprint S5: after every change and every app start). */
function syncNow(s: PlanState): void {
  const input = planInputOf(s);
  const on = s.welcome === "done" && (s.prefs.remindSessions || s.prefs.remindCheckin || !!s.focusRun);
  if (!input || !on) { void syncReminders([]); return; }
  let snooze: { sessionId: string; at: number } | null = null;
  try { snooze = JSON.parse(getMeta(getDb(), "snooze") ?? "null"); } catch { /* old value */ }
  const list = planReminders(input, s.now, { sessions: s.prefs.remindSessions, checkin: s.prefs.remindCheckin, checkinAt: s.prefs.checkinAt, checkedIn: s.prefs.checkedIn, snooze, focus: focusOf(s), lead: s.prefs.remindLead, scope: s.prefs.remindScope });
  // with the demo clock moved, the phone still counts real time: shift each reminder by the same amount
  const shift = clockOffset();
  void syncReminders(shift ? list.map((r) => ({ ...r, at: r.at - shift })).filter((r) => r.at > Date.now()) : list);
}

export interface ChangeCard { trigger: string; moves: Move[]; /** set while it waits for the user's OK */ pending: Session[] | null; undo: Snapshot }

/** What the Rescheduling setting lets HALO move without asking (Ask me: nothing; Balanced: up to 3, today or tomorrow). */
const allowFor = (s: PlanState) => (moved: Move[]) => mayMove(s.boldness, moved, appNow());

/** Show what a change moved, or ask about it first. */
function showChange(get: () => PlanState, trigger: string, r: AddResult, undo: Snapshot): void {
  if (!r.moved.length) return;
  usePlan.setState({ change: { trigger, moves: r.moved, pending: r.pending ?? null, undo }, halo: null });
  feel(r.pending ? "warn" : "planned");
}

/** What changed about the user's day, in words, for the change card and the history ("Thursday is now a rest day"). */
function describeDayChange(p: Profile, patch: Partial<Profile>): string {
  const added = (a: number[] = [], b: number[] = []) => b.filter((d) => !a.includes(d));
  if (patch.restDays) {
    const on = added(p.restDays, patch.restDays), off = added(patch.restDays, p.restDays);
    if (on.length === 1) return copy.dayChange.restOn(WD_LONG[on[0]]);
    if (off.length === 1) return copy.dayChange.restOff(WD_LONG[off[0]]);
  }
  if (patch.workDays) {
    const on = added(p.workDays, patch.workDays), off = added(patch.workDays, p.workDays);
    if (on.length === 1) return copy.dayChange.workOn(WD_LONG[on[0]]);
    if (off.length === 1) return copy.dayChange.workOff(WD_LONG[off[0]]);
  }
  if (patch.dailyLimit != null) return copy.dayChange.limit(fmtDur(patch.dailyLimit));
  if (patch.sleep != null || patch.wake != null) return copy.dayChange.sleep;
  if (patch.workStart != null || patch.workEnd != null) return copy.dayChange.workHours;
  if (patch.chronotype) return copy.dayChange.focus;
  if (patch.reservePct != null) return copy.dayChange.reserve(Math.round(patch.reservePct * 100));
  return copy.dayChange.other;
}

const askedSet = () => new Set((getMeta(getDb(), "asked") ?? "").split(",").filter(Boolean) as AskId[]);
const markAsked = (id: AskId) => setMeta(getDb(), "asked", [...askedSet(), id].join(","));

/** Do something to the plan, keeping a snapshot so the message can offer Undo. */
function withUndo(get: () => PlanState, act: () => void, msg: (undo: Snapshot) => HaloMsg): void {
  const undo = takeSnapshot(getDb());
  act();
  get().load();
  get().say({ ...msg(undo), undo });
}

/** The current plan in the engine's input shape (for the Today and Week models). */
export function planInputOf(s: Pick<PlanState, "now" | "profile" | "tasks" | "sessions" | "commitments">): PlanInput | null {
  return s.profile ? { now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments, overrides: getOverrides(getDb()) } : null;
}
