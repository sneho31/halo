/*
  Keeps the home-screen widgets in step with the plan and the theme. HALO runs it, and so does the add sheet over the
  home screen (QuickAddRoot): HALO is often closed then, and a task added there has to show on the widgets at once.
*/
import { useEffect } from "react";
import { setWidgets, widgetsSupported } from "../../modules/halo-live";
import { palFor } from "../mascot/pal";
import { appNow } from "../state/clock";
import { usePlan } from "../state/store";
import { widgetSnapshot } from "../state/widgets";
import { paletteFor } from "../ui/theme";
import { useTheme } from "../ui/ThemeProvider";

/** What the widgets were sent last: only a change is sent, also when HALO and the add sheet are both open. */
let last = "";

export function useWidgets(): void {
  const { c, mode, theme } = useTheme();
  const follows = usePlan((s) => !s.prefs.mode);   // no mode chosen: HALO goes light and dark with the phone, and so do the widgets
  useEffect(() => {
    if (!widgetsSupported) return;
    const look = follows
      ? { c: paletteFor(theme, "light"), mode: "light" as const, pal: palFor(theme, "light"), night: { c: paletteFor(theme, "dark"), pal: palFor(theme, "dark") } }
      : { c, mode, pal: palFor(theme, mode) };
    const push = () => {
      const s = usePlan.getState();
      // timed calendar events show on the widget like fixed times (all-day ones would fill it)
      const snap = widgetSnapshot({ now: appNow(), realNow: Date.now(), tasks: s.tasks, sessions: s.sessions, commitments: [...s.commitments, ...s.calBlocks.filter((b) => !b.allDay)], ...look });
      const json = JSON.stringify(snap);
      if (json !== last) { last = json; setWidgets(snap); }
    };
    push();
    return usePlan.subscribe(push);
  }, [c, mode, theme, follows]);
}
