import { useEffect, useState } from "react";
import { appNow } from "../state/clock";

/** The app clock, refreshed every `ms` while the screen using it is shown (for timers). */
export function useClock(ms = 1000, on = true): number {
  const [now, setNow] = useState(appNow);
  useEffect(() => {
    if (!on) return;
    setNow(appNow());
    const id = setInterval(() => setNow(appNow()), ms);
    return () => clearInterval(id);
  }, [ms, on]);
  return now;
}
