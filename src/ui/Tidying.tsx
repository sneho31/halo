import * as copy from "../copy";
import { usePlan } from "../state/store";
import { DotPulse } from "./DotPulse";
import { useTheme } from "./ThemeProvider";

/** Beside a task's title while Gemma is still tidying it. */
export function Tidying({ id, onHero }: { id: string; onHero?: boolean }) {
  const { c } = useTheme();
  const on = usePlan((s) => s.tidying.includes(id));
  return on ? <DotPulse size={18} color={onHero ? c.onHero2 : c.primary} label={copy.ai.tidying} /> : null;
}
