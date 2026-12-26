import type { ComponentType } from "react";
import { usePlan } from "../state/store";

/**
 * Re-draw a screen when the 12/24-hour setting changes. Times are formatted outside React, so the compiler's caching
 * can't see the setting change; keying the screen on it re-draws every time on it. Done per screen, not on the tabs,
 * so changing the setting doesn't send you back to the first tab.
 */
export function withClock(Screen: ComponentType) {
  return function ClockKeyed() {
    const clock = usePlan((st) => st.prefs.clock);
    return <Screen key={clock} />;
  };
}
