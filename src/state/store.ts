import * as copy from "../copy";
/*
  The app's live state: what the screens show. It is a copy of the database, refreshed after every action,
  plus the current time. Screens read from here; actions write to the database through service.ts.
*/
import { create } from "zustand";
import { parseTask, type Parsed } from "../ai/ruleParser";
import { getDb } from "../db/client";
import { askQueued } from "../ai/useGemma";
import { nameOnly } from "../ai/refine";
import { remember, type Learned } from "../ai/learned";
import { deleteCommitment, dropGuessedWork, pruneChangeSets, saveCommitment, getMeta, getMine, setMine, newId, getOverrides, getTask, saveTask, getSettings, listCommitments, listSessions, listTasks, savePlan, saveSettings, setMeta, setOverrides, wipeAll, wipePlan, calendarBlocks, clearCal, getCal, getCalChoices, getCalEvents, getCalLater, setCal, setCalChoices, setCalLater } from "../db/repo";
import { busyIntervalsFor, corrected, isActive, ownShort, unpinInside } from "../engine/planner";
import { appNow, clockOffset, setClockOffset, travelTo } from "./clock";
import { seedDemo } from "./demo";
import { startStep, type Step } from "../onboarding/steps";
import { addedMsg, firstView, newWeek, quote, sessionDoneMsg, UNDO_FRESH_MS, type HaloMsg, type HaloView } from "./voice";
import { editTask, missedOf, removeTask, settleMissed, restoreSnapshot, setSessionDone, setSessionPinned, setTaskDone, takeSnapshot, mineSnapshot, type PlanEdit, type Snapshot } from "./taskActions";
import { ignoredRun, shouldAskAboutReminders } from "./ignored";
import { addToLog, readLog } from "./haloLog";
import { answered, askAboutPlan, askFirstStep, askLaterNight, askOnNewDay, LATER, remindAsk, weekAsk, type Ask, type AskId, type Option } from "./questions";
import { atMinutes, dayKey, fmtDate, fmtDur, fmtTime, planDay, WD, WD_LONG, weekday, relDayLower, relSessionLower, setClock12, setNight, whole } from "../engine/time";
import { feel, setFeel } from "../ui/feel";
import { isTheme, type Mode, type ThemeKey } from "../ui/theme";
import type { Commitment, FitOption, Mine, Move, PlanInput, Profile, Session, Task } from "../engine/types";
import { notifyAllowed, syncReminders, type ReminderResponse } from "./notify";
import { planReminders } from "./reminders";
import { kept, ringsAt, whenLower } from "./mine";
import { learnedFactor, learnFrom, readBook } from "./calibration";
import { applyBlock, applyMove, PART_HOURS } from "./commands";
import { DEFAULT_FOCUS, type FocusCfg } from "../engine/focus";
import { elapsedMs, pauseRun, reshapeRun, totalMs, resumeRun, runState, skipRun, startRun, type FocusRun } from "../engine/focusRun";
import { bookings, clashesOf, totalOverlap, upcoming, type Booking } from "../engine/dayClash";
import { Platform } from "react-native";
import { demoSource } from "../calendar/demo";
import { googleSource } from "../calendar/google";
import { keyOf, pendingEvents } from "../calendar/rules";
import { codeOf, type CalendarSource, type CalErrorCode } from "../calendar/source";
import { listCalendars, newlyBusy, oneChange, READ_EVERY_MS, readCalendar, sameSig, saveSig, savedSig, serial, sigOf, writeCalendar } from "../calendar/sync";
import { NO_CALENDAR, type CalendarInfo, type CalEvent, type CalSettings, type Choices, type Later, type ShowMode } from "../calendar/types";
import { replanForCalendar, unstartSession, applyFit, approvePlan, keepSessions, mayMove, undoOneMove, addCommitment, addTask, carryForward, rollOpenTasks, checkIn, endFocus, type FocusEnd, moveSession, moveSessionTo, startSession, changeAndReplan, commitmentFromParsed, newCommitmentId, taskFromParsed, type AddResult, type TaskEdit } from "./service";

/** Small app preferences, kept in the database's app_meta table. */
export interface Prefs { clock: "24h" | "12h"; mode: Mode | null; /** minutes of the day when the check-in card appears */ checkinAt: number; /** the day (key) the check-in was last done or skipped */ checkedIn: string | null; /** a reminder before each session */ remindSessions: boolean; /** every session, or only the first of each day (HALO switches it when reminders go unused) */ remindScope: "all" | "first"; /** a notification at check-in time */ remindCheckin: boolean; /** focus rounds and breaks */ focus: FocusCfg; /** demo tools: how fast the focus timer runs (1 = real time) */ focusSpeed: number; /** the on-phone AI reads new tasks (when its model is downloaded) */ gemma: boolean; /** small vibrations */ haptics: boolean; /** a chime when something is done */ sounds: boolean; /** the colour theme */ theme: ThemeKey }

interface PlanState {
  ready: boolean;
  now: number;
  profile: Profile | null;
  prefs: Prefs;
  tasks: Task[];
  sessions: Session[];
  commitments: Commitment[];
  /** the reminders the user set (not tasks) */
  mine: Mine[];
  /** Set a reminder. `quiet`: whoever asked shows it itself (the add sheet over the home screen). */
  addMine: (r: Pick<Mine, "title" | "at" | "lead">, quiet?: boolean) => void;
  editMine: (id: string, patch: Partial<Pick<Mine, "title" | "at" | "lead">>) => void;
  finishMine: (id: string, done: boolean) => void;
  deleteMine: (id: string) => void;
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
  /** lengths the user corrected, remembered for tasks like them */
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
  /** Today is a rest day, but the user can work: today gets the usual daily limit, once, and the work is planned again. */
  workToday: () => void;
  /** The first run: which step it is on (saved, so closing the app continues there), and its first task. */
  welcome: Step;
  firstTask: string | null;
  setWelcome: (step: Step) => void;
  setFirstTask: (id: string) => void;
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
  /** Focus mode: start a session's timer, pause or resume it, skip to the next part, and finish. */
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
  /** Plan commands, after the preview: make a time busy, or move a session there. */
  runBlock: (c: Commitment, useNextFree: boolean) => void;
  runMove: (sessionId: string, start: number, longer?: { day: number; cap: number }) => void;
  /** "Plan my week fresh": everything not pinned or done is planned again from now, with Undo. */
  freshStart: () => void;
  /** Add or change a fixed time from the form; what it moves is shown (or asked first) in the change card. */
  /** false when it would sit on top of something (nothing is saved then) */
  saveFixed: (c: Commitment, replaces?: string) => boolean;
  /** The user's answer to a question HALO asked. */
  answer: (ask: Ask, o: Option) => void;
  /** auto = it went away by itself, so it waits as the dot */
  hideHalo: (auto: boolean) => void;
  newVisit: () => void;
  /** Opening HALO, or coming back to it: a question the plan raises, or what a first step is (for the first two bigger tasks). */
  askLater: () => void;
  setTodayScrolled: (on: boolean) => void;
  /** HALO says what "Plan it" did. Called once the Add sheet has closed. */
  tellAdded: (r: AddResult, taskId: string | null, title: string) => void;
  undo: () => void;
  deleteTask: (id: string) => void;
  finishTask: (id: string, done: boolean) => void;
  finishSession: (id: string, done: boolean) => void;
  pinSession: (id: string, pinned: boolean) => void;
  editTask: (id: string, edit: PlanEdit) => void;
  /** a task to ask about: it got a new due date or length, and has sessions from earlier today that nobody marked */
  missedAsk: string | null;
  /** the sessions asked about already: closing the question means no, not "ask me again" */
  missedSeen: string[];
  /** The answer: which of the sessions asked about were done; the others are planned again. True when it all fits. */
  answerMissed: (id: string, asked: string[], did: string[]) => boolean;

  /* ---- demo tools (time travel and scenarios) ---- */
  /** Move the app clock to `ms`, or back to the real time with null. Saved, so a reload keeps it. */
  travel: (ms: number | null) => void;
  /** Fill in the sample week (only when there are no tasks yet). */
  demoWeek: () => void;
  /** A one-hour meeting lands on top of the next session; the plan repairs itself. Returns what moved. */
  demoMeeting: () => AddResult | null;
  /** Delete everything and start as a new user. */
  demoReset: () => void;
  /** One step to a ready demo phone: clear the plan (settings stay), back to the real time, add the busy week. */
  demoFresh: () => void;

  /* ---- calendar connection (User Setup > Calendar) ---- */
  cal: CalSettings;
  calEvents: CalEvent[];
  calChoices: Choices;
  calLater: Later;
  /** busy calendar events as fixed blocks: planInputOf adds them to the user's own fixed times */
  calBlocks: Commitment[];
  calSyncing: boolean;
  /** signed in but not connected yet: the account and calendars the connect sheet shows */
  calDraft: CalDraft | null;
  /** connecting: the first re-plan waits for the answers to "Can I plan here?", so the plan changes once */
  calFresh: boolean;
  /** Google's sign-in (or the demo calendar), then the list of calendars. Null when it worked. */
  calStart: (demo: boolean) => Promise<CalErrorCode | null>;
  /** The connect sheet closed before "Connect": forget the sign-in, so nothing is left half connected. */
  calCancel: () => void;
  /** Connect with the chosen calendars and what to show. `ask`: unclear events wait for the user's answer. */
  calConnect: (use: Record<string, boolean>, show: ShowMode) => Promise<{ ask: number } | { error: CalErrorCode }>;
  /** Answers to "Can I plan here?" (and the ones put off), all applied in one re-plan. */
  calAnswer: (answers: Choices, later: string[]) => void;
  /** Read the calendar again (at most every few minutes unless forced) and re-plan if it changed. */
  calSync: (force?: boolean) => Promise<void>;
  calUse: (id: string, on: boolean) => Promise<void>;
  calShow: (mode: ShowMode) => void;
  calDisconnect: (removeHalo: boolean) => Promise<void>;
  /** Sign in again after access ran out; null when it worked. */
  calReconnect: () => Promise<CalErrorCode | null>;
}

/** Signed in, choosing calendars: not saved until "Connect". */
export interface CalDraft { account: string; calendars: CalendarInfo[]; canWrite: boolean; demo: boolean; haloCalId?: string }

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
  prefs: { clock: "12h", checkinAt: 21 * 60 + 30, checkedIn: null, remindSessions: false, remindScope: "all", remindCheckin: false, focus: DEFAULT_FOCUS, focusSpeed: 1, gemma: true, mode: null, haptics: true, sounds: false, theme: "teal" },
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
  mine: [],
  cal: NO_CALENDAR,
  calEvents: [],
  calChoices: {},
  calLater: {},
  calBlocks: [],
  calSyncing: false,
  calDraft: null,
  calFresh: false,
  focusRun: null,
  missedAsk: null,
  missedSeen: [],
  tidying: [],
  learned: [],
  forgetLearned: () => { setMeta(getDb(), "learned", "[]"); setMeta(getDb(), "calibration", "{}"); set({ learned: [] }); },   // both ways HALO learns lengths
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
        const title = r.answer ? nameOnly(r.answer.title, parseTask(text, appNow())) : "";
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
    dropGuessedWork(db, now);
    const settings = getSettings(db, now);
    setNight(settings.profile);
    // a new day: yesterday's unmarked sessions move forward quietly before anything is shown
    carryForward(db, now);
    rollOpenTasks(db, now);   // tasks with no deadline keep their two-week window
    pruneChangeSets(db, now);   // the change history keeps 7 days
    const prefs: Prefs = { checkinAt: Number(getMeta(db, "checkinAt")) || 21 * 60 + 30, checkedIn: getMeta(db, "checkedIn") ?? null, remindSessions: getMeta(db, "remindSessions") === "true", remindScope: getMeta(db, "remindScope") === "first" ? "first" : "all", remindCheckin: getMeta(db, "remindCheckin") === "true", focus: { ...readJson(getMeta(db, "focusCfg"), DEFAULT_FOCUS), longEvery: DEFAULT_FOCUS.longEvery, longMin: DEFAULT_FOCUS.longMin }, focusSpeed: Number(getMeta(db, "focusSpeed")) || 1, gemma: getMeta(db, "gemma") !== "false", clock: getMeta(db, "clock") === "24h" ? "24h" : "12h", mode: (getMeta(db, "mode") as Mode | undefined) || null, haptics: getMeta(db, "haptics") !== "false", sounds: getMeta(db, "sounds") === "true", theme: isTheme(getMeta(db, "theme")) ? (getMeta(db, "theme") as ThemeKey) : "teal" };
    setFeel(prefs);
    setClock12(prefs.clock === "12h");
    const tasks = listTasks(db);
    set({
      welcome: startStep(getMeta(db, "welcome"), tasks.length > 0), firstTask: getMeta(db, "firstTask") ?? null,
      ready: true, now, profile: settings.profile, prefs,
      tasks, sessions: listSessions(db), commitments: listCommitments(db), mine: kept(getMine(db), now), focusRun: liveRun(db),
      cal: getCal(db), calEvents: getCalEvents(db), calChoices: getCalChoices(db), calLater: getCalLater(db), calBlocks: calendarBlocks(db), learned: readJson<{ list: Learned[] }>(`{"list":${getMeta(db, "learned") || "[]"}}`, { list: [] }).list,
    });
    syncNow(get());
    writeSoon(get);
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
      const ask = week ? null : askOnNewDay(settings.profile, now, last, hasOpen, askedSet());
      if (last !== today) setMeta(db, "lastDay", today);
      if (ask) { markAsked(ask.id); setMeta(db, "askedDay", today); get().say({ text: ask.text, state: "explaining", kind: "chat", ask }); }
      // the reminders aren't helping: count the ones that went by unused since last time
      if (prefs.remindSessions) {
        const since = Number(getMeta(db, "remindSeen")) || now;
        const run = ignoredRun(get().sessions, since, now, Number(getMeta(db, "ignoredRun")) || 0);
        setMeta(db, "remindSeen", String(now)); setMeta(db, "ignoredRun", String(run));
        const lastAsked = Number(getMeta(db, "remindAsked")) || null;
        if (!week && !ask && shouldAskAboutReminders(run, lastAsked, now)) {
          setMeta(db, "remindAsked", String(now)); setMeta(db, "ignoredRun", "0");
          // every session → only the first of each day, said with a way back; already fewer → ask about turning them off
          const q = remindAsk(prefs.remindScope);
          if (prefs.remindScope === "all") get().setPref("remindScope", "first");
          get().say({ text: q.text, state: "explaining", kind: "chat", ask: q });
        }
      }
    }
  },

  tick: () => set({ now: appNow() }),

  plan: (p, text, edit) => {
    const db = getDb();
    const now = appNow();
    // the user picked the length: remember it for tasks like this one
    if (p.kind === "task" && edit?.estimate != null) {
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
    const result = task ? addTask(db, task, now) : addCommitment(db, commitment!, now, allowFor());
    get().load();
    if (!task) showChange(get, `${commitment!.title} was added`, result, undo);
    return { ...result, kind: task ? "task" : "commitment", title: task?.title ?? commitment!.title, taskId: task?.id ?? null, fixed: commitment?.id };
  },

  workToday: () => {
    const { profile, now } = get();
    if (!profile) return;
    set({ halo: null });
    const undo = takeSnapshot(getDb(), true);
    const trigger = copy.dayChange.workToday;
    const key = dayKey(planDay(now));
    const r = changeAndReplan(getDb(), appNow(), trigger, (tx) => setOverrides(tx, { ...getOverrides(tx), [key]: profile.dailyLimit }), false, undefined, true);   // the tap is the OK: no second question
    get().load();
    if (r.moved.length) showChange(get, trigger, r, undo);
    else get().say({ text: copy.today.workedToday, state: "happy", kind: "chat", undo });
  },

  updateProfile: (patch, confirmed = [], fresh = false) => {
    const { profile } = get(), commitments = upcoming(get().commitments, get().now);
    if (!profile) return;
    if (!fresh && ["sleep", "wake", "workStart", "workEnd", "workDays", "restDays"].some((k) => k in patch)) {
      const moved = "sleep" in patch || "wake" in patch ? "sleep" : "work";
      const hit = wouldClash(bookings(profile, commitments), bookings({ ...profile, ...patch }, commitments), [moved, "sleep", "work"]);
      if (hit) { get().say({ text: copy.halo.clashRefused(quote(hit)), state: "quiet", kind: "chat", feel: "removed" }); return; }
    }
    const next = { ...profile, ...patch, assumed: profile.assumed.filter((a) => !confirmed.includes(a)) };
    set({ halo: null });
    const undo = takeSnapshot(getDb(), true);
    const trigger = describeDayChange(profile, patch);
    const r = changeAndReplan(getDb(), appNow(), trigger, (tx) => saveSettings(tx, { profile: next, voice: "chatty" }), fresh, fresh ? undefined : allowFor());
    get().load();
    if (!fresh) showChange(get, trigger, r, undo);
  },



  removeCommitment: (id) => {
    const title = get().commitments.find((c) => c.id === id)?.title ?? "Fixed time";
    set({ halo: null });
    const undo = takeSnapshot(getDb(), true);
    const r = changeAndReplan(getDb(), appNow(), `${title} removed`, (tx) => deleteCommitment(tx, id), false, allowFor());
    get().load();
    showChange(get, `${title} was removed`, r, undo);
  },

  setPref: (key, value) => {
    const db = getDb();
    const remind = key === "remindSessions" || key === "remindCheckin" || key === "checkinAt" || key === "remindScope" || key === "clock";
    if (value == null) setMeta(db, key, ""); else setMeta(db, key, String(value));
    if (key === "clock") setClock12(value === "12h");
    const prefs = { ...get().prefs, [key]: value };
    setFeel(prefs);
    set({ prefs });
    if (remind) syncNow(get());
  },

  setWelcome: (step) => { setMeta(getDb(), "welcome", step); set({ welcome: step }); if (step === "done") syncNow(get()); },
  setFirstTask: (id) => { setMeta(getDb(), "firstTask", id); set({ firstTask: id }); },

  say: (m) => {
    if (m.feel) feel(m.feel);   // felt even when the message itself stays quiet
    try { const db = getDb(); setMeta(db, "haloLog", JSON.stringify(addToLog(readLog(getMeta(db, "haloLog")), m, appNow()))); } catch { /* the log is extra: never stop HALO talking */ }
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
    if (r.kind === "mine" && r.mineId) {
      if (r.action === "done") get().finishMine(r.mineId, true);
      else if (r.action === "snooze") {
        const at = now + 15 * 60_000;
        setMine(db, getMine(db).map((x) => (x.id === r.mineId ? { ...x, snoozed: at } : x)));
        get().load();
        get().say({ text: copy.mine.snoozed(fmtTime(at)), state: "quiet", kind: "system", feel: "light" });
      }
      return;
    }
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
  addMine: (r, quiet = false) => {
    const db = getDb(), made: Mine = { ...r, id: newId() };
    const undo = mineSnapshot(db);
    setMine(db, [...getMine(db), made]);
    set({ halo: null });
    get().load();
    // the phone's own question comes the first time; without notifications HALO says so instead of promising
    void (Platform.OS === "web" ? Promise.resolve(true) : notifyAllowed(true)).then((ok) => {
      if (quiet) return;
      get().say(ok ? { text: copy.mine.saved(quote(made.title), whenLower(ringsAt(made), appNow())), state: "happy", kind: "chat", undo, feel: "planned" }
        : { text: copy.mine.silent(quote(made.title)), state: "explaining", kind: "system", undo });
    });
  },
  editMine: (id, patch) => {
    const db = getDb();
    setMine(db, getMine(db).map((x) => (x.id === id ? { ...x, ...patch, ...(("at" in patch || "lead" in patch) && { snoozed: undefined }) } : x)));
    get().load();
  },
  finishMine: (id, done) => {
    const db = getDb(), r = getMine(db).find((x) => x.id === id);
    if (!r) return;
    const undo = mineSnapshot(db);
    setMine(db, getMine(db).map((x) => (x.id === id ? { ...x, done, snoozed: undefined } : x)));
    get().load();
    get().say(done ? { text: copy.mine.doneMsg(quote(r.title)), state: "happy", kind: "chat", undo, feel: "taskDone" } : { text: copy.mine.openMsg(quote(r.title)), state: "explaining", kind: "system", undo });
  },
  deleteMine: (id) => {
    const db = getDb(), r = getMine(db).find((x) => x.id === id);
    if (!r) return;
    const undo = mineSnapshot(db);
    setMine(db, getMine(db).filter((x) => x.id !== id));
    get().load();
    get().say({ text: copy.mine.deleted(quote(r.title)), state: "quiet", kind: "system", undo, feel: "removed" });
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
    const undo = takeSnapshot(db, true);   // with the day: Undo takes back longer days and a late night too
    const started = applyFit(db, taskId, opt, now);
    get().load();
    const title = quote(t.title), left = opt.left ? fmtDur(opt.left) : null;
    if (started) { get().startFocus(started.id); return true; }
    const text = opt.margin != null ? (opt.margin ? copy.fit.doneTrim(title, fmtDur(t.estimate), fmtDur(opt.margin)) : copy.fit.doneBare(title, fmtDur(t.estimate))) : opt.deadline ? copy.fit.doneDeadline(title, `${WD[weekday(opt.deadline - 1)]} ${fmtDate(opt.deadline - 1)}`) : opt.moves ? copy.fit.doneRoom(title, opt.moves.length, left) : opt.id === "rest" ? copy.fit.doneRest(title, left) : opt.late ? copy.fit.doneLate(title, fmtTime(atMinutes(new Date(`${opt.late.day}T12:00`).getTime(), opt.late.until))) : copy.fit.doneLonger(title);
    get().say({ text, state: opt.left ? "explaining" : "happy", kind: "change", undo, feel: "planned" });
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
    const { profile } = get(), commitments = upcoming(get().commitments, get().now);
    if (profile) {
      const hit = wouldClash(bookings(profile, commitments), bookings(profile, [...commitments.filter((x) => x.id !== replaces && x.id !== c.id), c]), [c.id]);
      if (hit) { get().say({ text: copy.halo.clashRefused(quote(hit)), state: "quiet", kind: "chat", feel: "removed" }); return false; }
    }
    const db = getDb(), now = appNow();
    set({ halo: null });
    const undo = takeSnapshot(db, true);
    const r = changeAndReplan(db, now, `${c.title} ${replaces ? "changed" : "added"}`, (tx) => { if (replaces) deleteCommitment(tx, replaces); saveCommitment(tx, c, now); savePlan(tx, { sessions: unpinInside(listSessions(tx), busyIntervalsFor(c, now)) }, now); }, false, allowFor());
    get().load();
    if (r.moved.length) showChange(get, `${c.title} was ${replaces ? "changed" : "added"}`, r, undo);
    else get().say({ text: copy.halo.fixedSaved(quote(c.title)), state: "happy", kind: "chat", feel: "planned" });

    return true;
  },
  answer: (ask, o) => {
    if (o.remind) {
      if (o.remind.off) get().setPref("remindSessions", false);
      if (o.remind.scope) get().setPref("remindScope", o.remind.scope);
    }
    if (o.step) get().editTask(o.step.taskId, { firstStep: o.step.text });
    if (o.patch || o.confirms) get().updateProfile(o.patch ?? {}, o.confirms ? [ask.id] : []);
    const text = answered(ask, o);
    if (text) get().say({ text, state: "happy", kind: "chat", feel: "light" });
    else get().hideHalo(false);
  },
  hideHalo: (auto) => set({ haloView: auto ? "unread" : "seen" }),
  newVisit: () => set({ spoke: false }),
  askLater: () => {
    const { welcome, halo, haloView, tasks, sessions, now } = get(), db = getDb(), today = dayKey(planDay(now));
    if (welcome !== "done" || (halo?.ask && haloView !== "seen") || getMeta(db, "askedDay") === today) return;   // one question at a time, one a day
    const speak = (ask: Ask) => { setMeta(db, "askedDay", today); set({ spoke: false }); get().say({ text: ask.text, state: "explaining", kind: "chat", ask }); };   // opening HALO is a new visit
    const input = planInputOf(get());
    for (const t of input ? tasks.filter((x) => !x.done && now - x.createdAt >= LATER) : []) {
      const ask = askAboutPlan(input!, t.id, askedSet());
      if (ask) { markAsked(ask.id); speak(ask); return; }
    }
    const shown = (getMeta(db, "stepLessons") ?? "").split(",").filter(Boolean);
    const ask = askFirstStep(tasks, sessions, now, shown), id = ask?.options[0].step?.taskId;
    if (!ask || !id) return;
    setMeta(db, "stepLessons", [...shown, id].join(","));
    speak(ask);
  },
  setTodayScrolled: (on) => set({ todayScrolled: on }),
  tellAdded: (r, taskId, title) => {
    const { welcome, tasks, sessions, say } = get();
    if (welcome !== "done") return;   // the first run shows the plan itself
    const moved = new Set(r.moved.map((m) => m.oldId)).size;
    const t = tasks.find((x) => x.id === taskId);
    // only where the task went, and no questions: those wait for a later visit (askLater). What he learned is said once.
    if (t?.factor && t.margin == null && !moved && !r.unplaced && !r.trimmed && !getMeta(getDb(), "learnedTold")) { setMeta(getDb(), "learnedTold", "true"); say({ text: (t.factor >= 1 ? copy.focus.learnedMore : copy.focus.learnedLess)(fmtDur(corrected(t))), state: "explaining", kind: "chat", feel: "planned" }); }
    else if (t) say(addedMsg(t, sessions, r.unplaced, moved, appNow(), r.undo && (moved || r.trimmed) ? { tasks: [], sessions: r.undo } : undefined, r.trimmed?.map((x) => tasks.find((y) => y.id === x)?.title ?? "")));
    else if (moved || r.pending) return;   // the change card shows what moved, or asks first
    else {
      const { profile, commitments, now } = get();
      const later = r.fixed && profile ? askLaterNight(profile, bookings(profile, upcoming(commitments, now)), r.fixed) : null;
      say(later ? { text: later.text, state: "explaining", kind: "chat", ask: later, feel: "planned" } : { text: copy.halo.fixedSaved(quote(title)), state: "happy", kind: "chat", feel: "planned" });
    }
  },

  undo: () => {
    const u = get().halo?.undo;
    if (!u) return;
    restoreSnapshot(getDb(), u, appNow());
    set({ missedSeen: [] });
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
    const t = get().tasks.find((x) => x.id === id);
    // the user corrected the length: remember it for tasks like this one, as the Add sheet does
    if (t && e.estimate !== undefined && e.estimate !== t.estimate) {
      const book = remember(get().learned, e.title ?? t.title, e.estimate, appNow());
      setMeta(getDb(), "learned", JSON.stringify(book));
      set({ learned: book });
    }
    if (e.urgent === undefined && e.sessions === undefined && e.deadline === undefined && e.estimate === undefined && e.margin === undefined) { editTask(getDb(), id, e, appNow()); get().load(); }
    else withUndo(get, () => editTask(getDb(), id, e, appNow()), () => {
      const n = e.deadline !== undefined && !e.open ? getTask(getDb(), id) : undefined;
      if (!n) return { text: copy.halo.planUpdated, state: "quiet", kind: "system" };
      const short = ownShort(n, get().sessions), day = whole(relDayLower(n.deadline - 1, appNow()));
      return { text: short > 0 ? copy.halo.dueShort(quote(n.title), day, whole(fmtDur(short))) : copy.halo.dueMoved(quote(n.title), day), state: short > 0 ? "explaining" : "quiet", kind: "system" };
    });
    if (e.deadline === undefined && e.estimate === undefined) return;
    const missed = missedFor(get(), id).map((s) => s.id);
    if (missed.some((x) => !get().missedSeen.includes(x))) set({ missedAsk: id, missedSeen: missed });
  },
  answerMissed: (id, asked, did) => {
    let fits = true;
    withUndo(get, () => settleMissed(getDb(), id, asked, did, appNow()), () => {
      const now = appNow(), t = getTask(getDb(), id), moved = asked.length - did.length;
      const short = t ? ownShort(t, get().sessions) : 0;
      if (t && short > 0) { fits = false; return { text: copy.halo.dueShort(quote(t.title), whole(relDayLower(t.deadline - 1, now)), whole(fmtDur(short))), state: "explaining", kind: "system" }; }
      if (!moved) return { text: copy.missed.marked(did.length), state: "happy", kind: "system", feel: "done" };
      const next = get().sessions.filter((s) => s.taskId === id && isActive(s) && s.start > now).sort((a, b) => a.start - b.start)[0];
      return { text: did.length ? copy.missed.both(did.length, moved) : copy.missed.moved(moved, next ? whenLower(next.start, now) : null), state: "quiet", kind: "system", feel: "planned" };
    });
    return fits;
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
    const result = addCommitment(getDb(), { id: newCommitmentId(), title: "Team meeting", days: [], date: day, start, end: start + 60 }, now, allowFor());
    get().load();
    showChange(get, "A team meeting was added", result, undo);
    return result;
  },

  demoReset: () => {
    set({ halo: null, calDraft: null, calFresh: false });
    const was = getCal(getDb());
    if (was.connected && !was.demo) void googleSource.signOut();
    wipeAll(getDb());
    travelTo(null);
    get().load();
  },

  demoFresh: () => {
    set({ halo: null });
    const db = getDb();
    wipePlan(db);
    travelTo(null);
    setMeta(db, "clockOffset", String(clockOffset()));
    setOverrides(db, {});
    setMeta(db, "focusRun", "");
    setMeta(db, "welcome", "done");
    seedDemo(db, appNow());
    get().load();
  },

  calStart: async (demo) => {
    const src = sourceFor(demo);
    try {
      const r = await src.signIn();
      const found = await listCalendars(src, NO_CALENDAR);
      set({ calDraft: { account: r.account, canWrite: r.canWrite, demo: demo || Platform.OS === "web", calendars: found.calendars, ...(found.haloCalId ? { haloCalId: found.haloCalId } : {}) } });
      return null;
    } catch (e) {
      return codeOf(e);
    }
  },

  calCancel: () => {
    const d = get().calDraft;
    if (!d) return;
    set({ calDraft: null });
    if (!getCal(getDb()).connected) void sourceFor(d.demo).signOut().catch(() => {});
  },

  calConnect: async (use, show) => {
    const d = get().calDraft;
    if (!d) return { error: "other" };
    const db = getDb();
    setCal(db, {
      ...NO_CALENDAR, connected: true, account: d.account, demo: d.demo, status: "ok",
      calendars: d.calendars.map((c) => ({ ...c, use: use[c.id] ?? c.use })),
      show: d.canWrite ? show : "off", ...(d.canWrite ? {} : { noWrite: true }), ...(d.haloCalId ? { haloCalId: d.haloCalId } : {}),
    });
    set({ calFresh: true, calSyncing: true });
    const err = await serial(() => readCalendar(db, sourceFor(d.demo), appNow()));
    set({ calSyncing: false });
    if (err && err !== "gone") {
      // the first read did not work: nothing is connected, so the user can simply try again
      clearCal(db);
      set({ calFresh: false });
      get().load();
      return { error: err };
    }
    set({ calDraft: null });
    get().load();
    // calendars the user left on that Google would not give: said once the connection is done
    skippedNames = get().cal.calendars.filter((c) => c.unreadable && (use[c.id] ?? d.calendars.find((x) => x.id === c.id)?.use)).map((c) => c.name);
    const ask = pendingEvents(get().calEvents, get().cal, get().calChoices, get().calLater, appNow()).length;
    if (!ask) finishConnect(get);
    return { ask };
  },

  calAnswer: (answers, later) => {
    const db = getDb(), now = appNow();
    const fresh = get().calFresh;
    const keys = Object.keys(answers);
    if (keys.length) setCalChoices(db, { ...getCalChoices(db), ...answers });
    if (later.length) {
      // asked again tomorrow
      const at = startOfTomorrow(now);
      setCalLater(db, { ...getCalLater(db), ...Object.fromEntries(later.map((k) => [k, at])) });
    }
    if (fresh) { finishConnect(get); return; }
    get().load();
    if (!keys.length) return;
    const ev = keys.length === 1 ? get().calEvents.find((e) => keyOf(e) === keys[0]) : undefined;
    const title = ev?.title || copy.calendar.untitled;
    const trigger = ev ? (answers[keys[0]] === "busy" ? copy.calendar.trigger.keep(title) : copy.calendar.trigger.open(title)) : copy.calendar.trigger.answers;
    const r = calReplan(get, trigger);
    if (!r?.moved.length) get().say({ text: copy.calendar.answered, state: "happy", kind: "system", feel: "light" });
  },

  calSync: async (force = false) => {
    const db = getDb();
    const s = getCal(db);
    if (!s.connected || get().calFresh || get().welcome !== "done") return;
    // coming back to the app often reads the calendar at most every few minutes
    if (!force && s.triedAt && Date.now() - s.triedAt < READ_EVERY_MS) { calReplan(get); return; }
    set({ calSyncing: true });
    const err = await serial(() => readCalendar(db, sourceFor(!!s.demo), appNow()));
    set({ calSyncing: false });
    get().load();
    if (err === "gone") get().say({ text: copy.calendar.haloGone, state: "explaining", kind: "system" });
    calReplan(get);
  },

  calUse: async (id, on) => {
    const db = getDb();
    const s = getCal(db);
    const name = s.calendars.find((c) => c.id === id)?.name ?? copy.calendar.section;
    setCal(db, { ...s, calendars: s.calendars.map((c) => (c.id === id ? { ...c, use: on } : c)) });
    get().load();
    // a calendar turned on is read at once; one turned off simply stops counting
    if (on) {
      set({ calSyncing: true });
      await serial(() => readCalendar(db, sourceFor(!!s.demo), appNow()));
      set({ calSyncing: false });
      get().load();
    }
    calReplan(get, on ? copy.calendar.trigger.calOn(name) : copy.calendar.trigger.calOff(name));
  },

  calShow: (mode) => {
    const db = getDb();
    setCal(db, { ...getCal(db), show: mode });
    get().load();
    writeSoon(get, 0);
  },

  calDisconnect: async (removeHalo) => {
    const db = getDb();
    const s = getCal(db);
    if (!s.connected) return;
    if (writeTimer) clearTimeout(writeTimer);
    set({ calSyncing: true });
    const src = sourceFor(!!s.demo);
    await serial(async () => {
      if (removeHalo && s.haloCalId) await src.removeCalendar(s.haloCalId).catch(() => {});
      await src.signOut().catch(() => {});
    });
    // the calendar stops counting first, so the plan is made again around the fixed times alone
    setCal(db, { ...s, connected: false });
    calReplan(get, copy.calendar.trigger.disconnected);
    clearCal(db);
    set({ calSyncing: false, calDraft: null, calFresh: false });
    get().load();
    get().say({ text: copy.calendar.disconnected, state: "quiet", kind: "system", feel: "light" });
  },

  calReconnect: async () => {
    const db = getDb();
    const s = getCal(db);
    try {
      const r = await sourceFor(!!s.demo).signIn();
      setCal(db, { ...getCal(db), account: r.account, status: "ok", ...(r.canWrite ? { noWrite: false } : { noWrite: true, show: "off" as const }) });
      get().load();
      await get().calSync(true);
      return null;
    } catch (e) {
      return codeOf(e);
    }
  },
}));

/* ---------------- calendar helpers ---------------- */

/** Google on the phone; the demo calendar in the web preview and when the user picks it in the demo tools. */
function sourceFor(demo: boolean): CalendarSource {
  if (demo || Platform.OS === "web") {
    const db = getDb();
    return demoSource({ read: () => getMeta(db, "calDemo"), write: (v) => setMeta(db, "calDemo", v) }, appNow);
  }
  return googleSource;
}

const startOfTomorrow = (now: number) => { const d = new Date(now); d.setHours(24, 0, 0, 0); return d.getTime(); };

/**
 * If the busy calendar time differs from what the plan was last made around, make the plan again and show what
 * moved (or ask first, by the Rescheduling setting). Named after the one event that changed, when only one did.
 */
function calReplan(get: () => PlanState, trigger?: string): AddResult | null {
  const db = getDb();
  if (get().welcome !== "done" || get().calFresh) return null;
  const before = savedSig(db), after = sigOf(calendarBlocks(db));
  if (sameSig(before, after)) return null;
  const one = oneChange(before, after);
  const why = trigger ?? (one ? copy.calendar.trigger[one.kind](one.title || copy.calendar.untitled) : copy.calendar.trigger.changed);
  const undo = takeSnapshot(db);
  const r = replanForCalendar(db, appNow(), why, newlyBusy(before, after), allowFor());
  saveSig(db, after);
  get().load();
  showChange(get, why, r, undo);
  return r;
}

/** After connecting (and the answers, if any): the plan is made around the calendar once, and HALO says so. */
let skippedNames: string[] = [];
function finishConnect(get: () => PlanState): void {
  usePlan.setState({ calFresh: false });
  const r = calReplan(get, copy.calendar.trigger.connected);
  const n = new Set(get().calBlocks.map((b) => b.cal)).size;
  const skipped = skippedNames.length ? ` ${copy.calendar.skipped(skippedNames)}` : "";
  skippedNames = [];
  if (!r?.moved.length) get().say({ text: (n ? copy.calendar.connected(n) : copy.calendar.connectedNone) + skipped, state: skipped ? "explaining" : "happy", kind: "system", feel: "planned" });
  else if (skipped) get().say({ text: skipped.trim(), state: "explaining", kind: "system" });
  writeSoon(get, 0);
}

let writeTimer: ReturnType<typeof setTimeout> | undefined;
/**
 * Bring HALO's calendar in step with the plan a moment after it changes (several quick changes make one write).
 * Failures are quiet: the next change or sync tries again with the whole calendar.
 */
function writeSoon(get: () => PlanState, delay = 4000): void {
  const s = get().cal;
  if (!s.connected || (s.show === "off" && !s.haloCalId) || get().calFresh) return;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    const db = getDb();
    const before = getCal(db);
    void serial(() => writeCalendar(db, sourceFor(!!before.demo), get().tasks, get().sessions, appNow(), copy.calendar.write)).then((err) => {
      if (err === "gone") { get().load(); get().say({ text: copy.calendar.haloGone, state: "explaining", kind: "system" }); }
      else if (err === "noAccess" && !before.noWrite) { get().load(); get().say({ text: copy.calendar.writeOff, state: "quiet", kind: "system" }); }
    });
  }, delay);
}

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

/** Schedule the reminders for the plan as it is now (after every change and every app start). */
function syncNow(s: PlanState): void {
  const input = planInputOf(s);
  const on = s.welcome === "done" && (s.prefs.remindSessions || s.prefs.remindCheckin || !!s.focusRun || s.mine.some((r) => !r.done));
  if (!input || !on) { void syncReminders([]); return; }
  let snooze: { sessionId: string; at: number } | null = null;
  try { snooze = JSON.parse(getMeta(getDb(), "snooze") ?? "null"); } catch { /* old value */ }
  const list = planReminders(input, s.now, { sessions: s.prefs.remindSessions, checkin: s.prefs.remindCheckin, checkinAt: s.prefs.checkinAt, checkedIn: s.prefs.checkedIn, snooze, focus: focusOf(s), scope: s.prefs.remindScope, mine: s.mine });
  // with the demo clock moved, the phone still counts real time: shift each reminder by the same amount
  const shift = clockOffset();
  void syncReminders(shift ? list.map((r) => ({ ...r, at: r.at - shift })).filter((r) => r.at > Date.now()) : list);
}

export interface ChangeCard { trigger: string; moves: Move[]; /** set while it waits for the user's OK */ pending: Session[] | null; undo: Snapshot }

/** What the Rescheduling setting lets HALO move without asking (Ask me: nothing; Balanced: up to 3, today or tomorrow). */
const allowFor = () => (moved: Move[]) => mayMove(moved, appNow());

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

/** The sessions "Did you do these?" is about. The one the focus timer is still on isn't over yet. */
export const missedFor = (s: Pick<PlanState, "now" | "sessions" | "focusRun">, id: string): Session[] =>
  missedOf(s.sessions, id, appNow()).filter((x) => x.id !== s.focusRun?.sessionId);

/** The current plan in the engine's input shape (for the Today and Week models). */
export function planInputOf(s: Pick<PlanState, "now" | "profile" | "tasks" | "sessions" | "commitments"> & { calBlocks?: Commitment[] }): PlanInput | null {
  return s.profile ? { now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: [...s.commitments, ...(s.calBlocks ?? [])], overrides: getOverrides(getDb()) } : null;
}
