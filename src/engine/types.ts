export type TaskType = "focus" | "routine" | "learning";
export type Chronotype = "morning" | "intermediate" | "evening" | null;
export type FieldSource = "words" | "guess" | "assumed" | "learned" | "check";

export interface Profile {
  wake: number;            // minutes of day
  sleep: number;           // minutes of day (≤ 1440)
  workDays: number[];      // 0 = Sunday
  workStart: number;
  workEnd: number;
  dailyLimit: number;      // minutes of planned work per day
  restDays: number[];
  reservePct: number;      // share of free time kept unplanned
  chronotype: Chronotype;
  assumed: string[];       // profile fields still on defaults
  late?: LateNight;        // one night up later than usual (not saved with the profile: kept in app_meta "late")
}

/**
 * One late night: on the waking day `day` (yyyy-mm-dd) bedtime moves to `until`, in minutes from that day's 0:00
 * (1440 + 90 = 1:30 the next morning). The next day starts later by the same amount and is planned lighter.
 */
export interface LateNight { day: string; until: number }

export interface Commitment {
  id: string;
  title: string;
  days: number[];          // repeating weekdays
  date?: string;           // or one date (yyyy-mm-dd)
  start: number;           // minutes of day
  end: number;
  /** set when the block comes from the user's calendar: the event's id (never saved in the commitments table) */
  cal?: string;
  /** a calendar event that lasts all day (shown above the timeline, not on it) */
  allDay?: boolean;
}

export interface Task {
  id: string;
  title: string;
  source: string;          // the user's sentence
  deadline: number;        // ms
  /** "No deadline": the deadline above is only a planning window, kept two weeks ahead (rolled forward on each app start) */
  open?: boolean;
  estimate: number;        // minutes, as the user (or AI) gave it
  effortSource: FieldSource;
  type: TaskType;
  urgent?: boolean;
  firstStep?: string;
  sessions?: number;        // user-chosen number of sessions; undefined = Auto
  createdAt: number;
  doneMin: number;
  done?: boolean;
  /** learned correction for tasks like this one (effort calibration); replaces the default margin */
  factor?: number;
  /** minutes of margin the user chose to keep (0 = none); not set = HALO's usual margin */
  margin?: number;
}

/** A reminder the user set: a name and a time. Not a task: the planner never sees it. */
export interface Mine {
  id: string;
  title: string;
  at: number;              // ms: when the thing itself is
  lead: number;            // minutes before it that the phone rings (0 = at the time)
  snoozed?: number;        // "In 15 min": rings again then
  done?: boolean;
}

export type SessionState = "planned" | "started" | "done" | "part" | "moved";

export interface Session {
  id: string;
  taskId: string;
  start: number;
  end: number;
  state: SessionState;
  pinned?: boolean;
  movedFrom?: number;
  worked?: number;          // minutes this session added to the task when marked done or part done (so it can be undone)
  timed?: number;           // minutes the focus timer measured (effort calibration learns only from these)
  reason: string;
  more: string[];
}

export interface PlanInput {
  now: number;
  profile: Profile;
  commitments: Commitment[];
  tasks: Task[];
  sessions: Session[];
  overrides: Record<string, number>; // dayKey -> minimum capacity (minutes)
}

export interface PlanResult {
  sessions: Session[];
  unplaced: Record<string, number>; // taskId -> minutes that did not fit
}

export interface Move {
  taskId: string;
  title: string;
  oldId: string;
  newId?: string;
  from: number;
  fromEnd: number;
  to?: number;
  toEnd?: number;
  why: string;
}

export interface FitOption {
  id: string;
  title: string;
  cost: string;
  recommended?: boolean;
  overrides?: Record<string, number>;
  acceptRisk?: boolean;
  deadline?: number;       // "Move the deadline": the new deadline (ms)
  startNow?: boolean;      // "Do it now": start a session this minute (see startNowSession)
  late?: LateNight;        // "Stay up tonight": a later bedtime for one night
  margin?: number;         // "Trim the margin": the minutes of margin to keep (0 = leave it out)
  moves?: Move[];          // "Move 9 sessions to make room": the sessions of other tasks that move, and where to
  left?: number;           // minutes that still won't fit after this one (it helps, but is not enough by itself)
}
