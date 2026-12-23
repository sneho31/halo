/* The web preview has no Google sign-in: connecting there uses the demo calendar (see sync.ts). */
import { CalError, type CalendarSource } from "./source";

export const READ_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
export const WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const no = async (): Promise<never> => { throw new CalError("notSetUp", "Google sign-in is only in the phone app"); };

export const googleSource: CalendarSource = {
  signIn: no, resume: async () => false, signOut: async () => {}, calendars: no, events: no,
  makeCalendar: no, removeCalendar: no, insert: no, patch: no, remove: no,
};
