import { allowed, endAt, isWhole, nearestFree, placeEnd, placeStart, readTime, startAt, typeTime } from "../timeText";

/** What the box shows after every key: digits, ":" or "<" for backspace at the end. */
const keys = (typed: string, h12 = false, from = ""): string[] => {
  let t = from;
  return [...typed].map((k) => (t = typeTime(k === "<" ? t.slice(0, -1) : t + k, t, h12)));
};
const last = (typed: string, h12 = false, from = "") => keys(typed, h12, from).at(-1);

describe("typing a time", () => {
  it("puts the colon in by itself", () => {
    expect(keys("1830")).toEqual(["1", "18", "18:3", "18:30"]);
    expect(keys("930")).toEqual(["9", "9:3", "9:30"]);
    expect(keys("0915")).toEqual(["0", "09", "09:1", "09:15"]);
    expect(last("951")).toBe("9:51");       // to the minute, not only quarters
    expect(last("2400")).toBe("24:00");
  });

  it("reads three digits the way they make a time", () => {
    expect(last("123")).toBe("12:3");       // on the way to 12:30
    expect(last("127")).toBe("1:27");       // 12:7… is no time
    expect(last("243")).toBe("2:43");
    expect(keys("1230", true)).toEqual(["1", "12", "1:23", "12:30"]);
    expect(last("145", true)).toBe("1:45");
    expect(last("1830", true)).toBe("18:30");
    expect(last("1005", true)).toBe("10:05");
  });

  it("ignores a key that can't belong to a time", () => {
    expect(last("67")).toBe("6");
    expect(last("196")).toBe("19");
    expect(last("18305")).toBe("18:30");
    expect(last("9305")).toBe("9:30");
    expect(last("2401")).toBe("24:0");
    expect(last("ab")).toBe("");
  });

  it("takes a colon, a dot or a space too", () => {
    expect(last("1:23")).toBe("1:23");
    expect(last("9.05")).toBe("9:05");
    expect(last("12:3", true)).toBe("12:3");
    expect(typeTime("18 30", "", false)).toBe("18:30");
    expect(typeTime("1830", "", false)).toBe("18:30");
  });

  it("goes back one digit at a time, colon included", () => {
    expect(keys("<<<<", false, "18:30")).toEqual(["18:3", "18", "1", ""]);
    expect(keys("<<<", true, "12:30")).toEqual(["12:3", "12", "1"]);
    expect(last("<<45", false, "18:30")).toBe("18:45");
  });

  it("changes one digit in the middle", () => {
    expect(typeTime("18:0", "18:30", false)).toBe("18:0");
    expect(typeTime("1:30", "18:30", false)).toBe("1:30");
    expect(typeTime("19:30", "1:30", false)).toBe("19:30");
  });

  it("knows when nothing can follow, so the time is taken in at once", () => {
    for (const t of ["18:30", "9:30", "09:30", "2:45"]) expect(isWhole(t, false)).toBe(true);
    for (const t of ["", "1", "18", "18:", "18:3", "1:23"]) expect(isWhole(t, false)).toBe(false);   // 1:23 can become 12:3…
    expect(isWhole("1:30", true)).toBe(true);
    expect(isWhole("1:00", true)).toBe(false);     // 10:0…
  });

  it("every time of the day can be typed on both clocks, with or without a zero in front", () => {
    for (let m = 0; m < 1440; m++) {
      const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0");
      expect(readTime(last(String(h).padStart(2, "0") + mm)!, false, false)).toBe(m);
      const h12 = String(h % 12 || 12);
      expect(readTime(last(h12.padStart(2, "0") + mm, true)!, true, h >= 12)).toBe(m);
      // without the zero the short way works wherever it can't be read as another time
      if (h12.length === 1) expect(readTime(last(h12 + mm, true)!, true, h >= 12)).toBe(m);
      if (h >= 3 && h <= 9) expect(readTime(last(`${h}${mm}`)!, false, false)).toBe(m);
    }
  });
});

test("what a time means: an hour alone, one digit of the minutes, both halves of the day", () => {
  expect(readTime("", false, false)).toBeNull();
  expect(readTime("6", false, true)).toBe(360);
  expect(readTime("18:3", false, false)).toBe(1110);
  expect(readTime("24", false, false)).toBe(1440);
  expect(readTime("6", true, true)).toBe(1080);
  expect(readTime("12:15", true, false)).toBe(15);
  expect(readTime("12:15", true, true)).toBe(735);
  expect(readTime("18:30", true, false)).toBe(1110);    // 13 and up are clear by themselves
});

test("a new start leaves the end alone, unless it would come first", () => {
  const gym = { start: 1080, end: 1140 };
  expect(startAt(gym, 1050)).toEqual({ start: 1050, end: 1140 });
  expect(startAt(gym, 1200)).toEqual({ start: 1200, end: 1260 });
  expect(startAt(gym, 540, true)).toEqual({ start: 540, end: 600 });
  expect(startAt(gym, 1410)).toEqual({ start: 1410, end: 1470 });    // on into the night
  expect(startAt(gym, 1440)).toEqual({ start: 0, end: 1140 });
  expect(startAt({ start: 540, end: 1440 }, 600)).toEqual({ start: 600, end: 1440 });
});

test("a new start of a time that runs past midnight keeps its end, unless that would be most of a day away", () => {
  const work = { start: 1260, end: 1500 };   // 21:00 to 1:00
  expect(startAt(work, 1320)).toEqual({ start: 1320, end: 1500 });
  expect(startAt(work, 1080)).toEqual({ start: 1080, end: 1500 });
  expect(startAt(work, 30)).toEqual({ start: 30, end: 60 });          // after midnight it is a morning
  expect(startAt(work, 480)).toEqual({ start: 480, end: 720 });
  expect(startAt(work, 1140, true)).toEqual({ start: 1140, end: 1380 });
});

test("a new end: 0:00 is midnight, and one before the start is the other half of the day or moves the start", () => {
  const gym = { start: 1080, end: 1140 }, job = { start: 780, end: 840 };
  expect(endAt(gym, 1210)).toEqual({ start: 1080, end: 1210 });
  for (const how of ["dragged", "typed", "exact"] as const) expect(endAt(gym, 0, how)).toEqual({ start: 1080, end: 1440 });
  expect(endAt(job, 300, "typed")).toEqual({ start: 780, end: 1020 });   // 13:00 to "5"
  expect(endAt(job, 300)).toEqual({ start: 240, end: 300 });             // dragged there: they mean it
  expect(endAt(gym, 1020, "exact")).toEqual({ start: 960, end: 1020 });
});

test("a new end after midnight: typed, with AM pressed, or dragged there", () => {
  const work = { start: 1260, end: 1320 }, day = { start: 540, end: 1020 };   // 21:00 to 22:00, 9:00 to 17:00
  expect(endAt(work, 60, "exact")).toEqual({ start: 1260, end: 1500 });       // 1:00
  expect(endAt(work, 780, "typed")).toEqual({ start: 1260, end: 1500 });      // "1" in a box that said PM
  expect(endAt(work, 60)).toEqual({ start: 1260, end: 1500 });
  expect(endAt({ start: 1080, end: 1140 }, 30, "exact")).toEqual({ start: 1080, end: 1470 });
  expect(endAt({ start: 1260, end: 1500 }, 660, "typed")).toEqual({ start: 1260, end: 1380 });   // "11" in a box that said AM
  expect(endAt({ start: 1260, end: 1500 }, 1410)).toEqual({ start: 1260, end: 1410 });           // dragged back before midnight
  expect(endAt(day, 60, "exact")).toEqual({ start: 1020, end: 1500 });        // 9:00 to 1:00 is most of a day: the hours move
  expect(endAt({ start: 1410, end: 1440 }, 1395)).toEqual({ start: 1365, end: 1395 });
  expect(endAt({ start: 15, end: 75 }, 0)).toEqual({ start: 1380, end: 1440 });                  // back over midnight: late that day
});

describe("a time on a day with things booked", () => {
  // night to 7:00, work 9:00 – 17:00, class 18:00 – 19:30, night from 23:00
  const free = [{ start: 420, end: 540 }, { start: 1020, end: 1080 }, { start: 1170, end: 1380 }];
  const run = { start: 450, end: 510 };   // 7:30 – 8:30

  it("goes to the nearest free place that is long enough, also round midnight", () => {
    expect(nearestFree(free, 700, 60)).toEqual({ start: 480, end: 540 });
    expect(nearestFree(free, 800, 60)).toEqual({ start: 1020, end: 1080 });
    expect(nearestFree(free, 820, 90)).toEqual({ start: 1170, end: 1260 });
    expect(nearestFree(free, 60, 60)).toEqual({ start: 1320, end: 1380 });
    expect(nearestFree(free, 800, 300)).toBeNull();
  });

  it("takes a free start as it is, cut short by what comes next", () => {
    expect(placeStart(run, 435, free)).toEqual({ start: 435, end: 495 });
    expect(placeStart(run, 500, free)).toEqual({ start: 500, end: 540 });
    expect(placeStart(run, 530, free)).toEqual({ start: 480, end: 540 });    // ten minutes are not worth it
  });

  it("moves a booked start to the nearest free place, past the thing once that is nearer", () => {
    expect(placeStart(run, 600, free)).toEqual({ start: 480, end: 540 });
    expect(placeStart(run, 840, free)).toEqual({ start: 1020, end: 1080 });
    expect(placeStart({ start: 420, end: 900 }, 840, free)).toEqual({ start: 1020, end: 1080 });   // nothing that long: it fills the nearest
    expect(placeStart(run, 840, [])).toBeNull();
  });

  it("stops an end at the next thing, and takes the whole time past it once that is nearer", () => {
    expect(placeEnd(run, 525, free)).toEqual({ start: 450, end: 525 });
    expect(placeEnd(run, 660, free)).toEqual({ start: 450, end: 540 });
    expect(placeEnd(run, 900, free)).toEqual({ start: 1020, end: 1080 });
    expect(placeEnd(run, 900, free, "typed")).toEqual({ start: 450, end: 540 });   // typed: the start they gave stays
  });

  it("keeps the start when an end is dragged past midnight", () => {
    expect(placeEnd({ start: 1200, end: 1320 }, 30, free)).toEqual({ start: 1200, end: 1380 });
    expect(placeEnd({ start: 1380, end: 1410 }, 20, [{ start: 1200, end: 1440 }])).toEqual({ start: 1380, end: 1440 });
  });

  it("goes on into the night when it is free, up to bedtime", () => {
    const night = [{ start: 540, end: 1560 }];   // bed at 2:00, up at 9:00
    expect(placeEnd({ start: 1260, end: 1320 }, 60, night, "exact")).toEqual({ start: 1260, end: 1500 });
    expect(placeEnd({ start: 1260, end: 1320 }, 180, night, "exact")).toEqual({ start: 1260, end: 1560 });
    expect(placeStart({ start: 1140, end: 1380 }, 1260, night)).toEqual({ start: 1260, end: 1500 });
    expect(placeStart({ start: 1260, end: 1500 }, 1200, night, true)).toEqual({ start: 1200, end: 1500 });
    expect(nearestFree(night, 30, 60)).toEqual({ start: 540, end: 600 });      // 0:30 to 1:30 would be the day after
    expect(nearestFree(night, 1425, 60)).toEqual({ start: 1425, end: 1485 });
  });
});

test("a typed time that isn't allowed can mean the other half of the day", () => {
  const evening = (m: number) => Math.min(Math.max(m, 1020), 1410);   // 17:00 to 23:30
  expect(allowed(540, evening)).toBe(1260);     // "9" is 21:00
  expect(allowed(1260, evening)).toBe(1260);
  expect(allowed(780, evening)).toBe(1020);     // 13:00 has no other half that fits: the nearest
});
