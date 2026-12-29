/* The words for days and months, typos included. Used by the rule parser and by plainTimes.ts. */

export const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
  // common misspellings, so "by wensday" is still a date
  mondy: 1, monady: 1, tuseday: 2, tusday: 2, teusday: 2, wensday: 3, wendsday: 3, wednsday: 3, wedensday: 3, wednesay: 3,
  thurday: 4, thrusday: 4, thursady: 4, firday: 5, fridy: 5, saterday: 6, satuday: 6, saturaday: 6, sundy: 0,
};
export const WD_RE = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");
/** Short and misspelled ways to say today, tonight and tomorrow. */
export const REL: Record<string, "today" | "tonight" | "tomorrow"> = {
  today: "today", tdy: "today", "2day": "today", tonight: "tonight", tonite: "tonight", "2nite": "tonight",
  tomorrow: "tomorrow", tmrw: "tomorrow", tmr: "tomorrow", tmrow: "tomorrow", tmw: "tomorrow", tomorow: "tomorrow",
  tommorow: "tomorrow", tommorrow: "tomorrow", tomorrrow: "tomorrow", "2moro": "tomorrow", "2morrow": "tomorrow",
};
export const REL_RE = [...Object.keys(REL), "yesterday"].sort((a, b) => b.length - a.length).join("|");

export const MONTH: Record<string, number> = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5, july: 6, jul: 6,
  august: 7, aug: 7, september: 8, sept: 8, sep: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
};
export const MON_RE = "january|february|march|april|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
