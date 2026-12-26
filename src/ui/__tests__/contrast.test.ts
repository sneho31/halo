import { Platform } from "react-native";
import { contrast, mix } from "../color";
import { PALETTES, THEME_KEYS, paletteFor, type Mode } from "../theme";
import { SELECTED, UNDERSTOOD, typingColors, wordTint } from "../typing";

test("contrast follows WCAG: black on white is 21:1, a colour on itself is 1:1", () => {
  expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
  expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 1);
  expect(contrast("#17797A", "#17797A")).toBe(1);
  expect(contrast("#767676", "#FFFFFF")).toBeCloseTo(4.54, 1);   // the well-known lightest AA grey on white
});

test("every theme keeps text at 4.5:1 and control outlines at 3:1 (the design system screen shows the same pairs)", () => {
  for (const [mode, c] of Object.entries(PALETTES)) {
    const text = [[c.ink, c.bg], [c.ink2, c.surface], [c.ink3, c.bg], [c.ink3, c.surface], [c.onPrimary, c.primary], [c.onPrimarySoft, c.primarySoft], [c.onAccentSoft, c.accentSoft], [c.onNeutralSoft, c.neutralSoft]];
    for (const [fg, bg] of text) expect({ mode, fg, bg, ok: contrast(fg, bg) >= 4.5 }).toMatchObject({ ok: true });
    for (const bg of [c.bg, c.surface]) expect({ mode, bg, ok: contrast(c.lineStrong, bg) >= 3 }).toMatchObject({ ok: true });
  }
});

test("every colour theme keeps the same pairs readable, in light and dark, plus the ones only themes change", () => {
  for (const theme of THEME_KEYS) for (const mode of ["light", "dark", "black"] as Mode[]) {
    const c = paletteFor(theme, mode);
    const text = [[c.ink, c.bg], [c.ink, c.surface], [c.ink2, c.bg], [c.ink2, c.surface], [c.ink3, c.bg], [c.ink3, c.surface],
      [c.onPrimary, c.primary], [c.onPrimarySoft, c.primarySoft], [c.onAccentSoft, c.accentSoft], [c.onNeutralSoft, c.neutralSoft],
      [c.onAccent, c.accent], [c.onHero, c.heroA], [c.onHero, c.heroB], [c.onHero2, c.heroA], [c.onPale, c.pale], [c.paleAction, c.pale], [c.onOkSoft, c.okSoft]];
    for (const [fg, bg] of text) expect({ theme, mode, fg, bg, ok: contrast(fg, bg) >= 4.5 }).toMatchObject({ ok: true });
    for (const bg of [c.bg, c.surface]) expect({ theme, mode, bg, ok: contrast(c.lineStrong, bg) >= 3 }).toMatchObject({ ok: true });
    // the primary is a button colour and a "now" colour on the page: 3:1 at least, like any control
    expect({ theme, mode, ok: contrast(c.primary, c.surface) >= 3 }).toMatchObject({ ok: true });
    if (mode !== "black") expect({ theme, mode, ok: contrast(c.accentPale, c.heroA) >= 4.5 && contrast(c.onRiskHero, c.heroA) >= 4.5 }).toMatchObject({ ok: true });
  }
});

test("selected text and highlighted words stay readable while typing, in every theme", () => {
  for (const theme of THEME_KEYS) for (const mode of ["light", "dark", "black"] as Mode[]) {
    const c = paletteFor(theme, mode);
    for (const under of [c.bg, c.surface]) {
      const word = mix(under, c.primary, UNDERSTOOD);
      const text = [[c.ink, mix(under, c.primary, SELECTED)], [c.onPrimarySoft, word]];
      for (const [fg, bg] of text) expect({ theme, mode, fg, bg, ok: contrast(fg, bg) >= 4.5 }).toMatchObject({ ok: true });
    }
  }
});

test("on Android the selection and the highlight are see-through and the cursor is solid", () => {
  const os = Platform.OS;
  Platform.OS = "android";
  try {
    const c = PALETTES.black, t = typingColors(c);
    for (const see of [t.selectionColor, wordTint(c)]) expect(see).toMatch(/^#[0-9A-F]{6}[0-9a-f]{2}$/i);
    expect(t.cursorColor).toBe(c.primary);
  } finally { Platform.OS = os; }
});
