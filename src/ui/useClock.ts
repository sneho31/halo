import { useEffect, useState } from "react";
import { appNow } from "../state/clock";

/** The app clock, refreshed every `ms` while the screen using it is shown (for timers). */
export function useClock(ms = 1000, on = true): number {
  const [now, setNow] = useState(appNow);
  useEffect(() => {
    if (!on) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a clock that was off is behind: catch up at once, not a tick later
    setNow(appNow());
    const id = setInterval(() => setNow(appNow()), ms);
    return () => clearInterval(id);
  }, [ms, on]);
  return now;
}
