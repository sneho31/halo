export type TaskType = "focus" | "routine" | "learning";
export type Priority = "low" | "normal" | "high";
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
}

export interface Commitment {
  id: string;
  title: string;
  days: number[];          // repeating weekdays
  date?: string;           // or one date (yyyy-mm-dd)
  start: number;           // minutes of day
  end: number;
}

export interface Task {
  id: string;
  title: string;
  source: string;          // the user's sentence
  deadline: number;        // ms
  estimate: number;        // minutes, as the user (or AI) gave it
  effortSource: FieldSource;
  type: TaskType;
  priority: Priority;
  urgent?: boolean;
  firstStep?: string;
  sessions?: number;        // user-chosen number of sessions; undefined = Auto
  createdAt: number;
  doneMin: number;
  done?: boolean;
  /** learned correction for tasks like this one (effort calibration); replaces the default margin */
  factor?: number;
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
}
