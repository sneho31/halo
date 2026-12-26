import { Platform } from "react-native";
import { alpha } from "./color";
import type { Palette } from "./theme";

/** How strong the main colour is behind selected text, and behind the words HALO understood. */
export const SELECTED = 0.35, UNDERSTOOD = 0.15;

/** Cursor and selection of a text field. Android paints the selection exactly as given, so a solid colour would hide the text; iOS thins it out by itself. */
export const typingColors = (c: Pick<Palette, "primary">) => ({
  selectionColor: Platform.OS === "android" ? alpha(c.primary, SELECTED) : c.primary,
  cursorColor: c.primary,
  selectionHandleColor: c.primary,
});

/** Behind a highlighted word in a field: see-through, because Android draws the cursor and the selection under it. */
export const wordTint = (c: Pick<Palette, "primary">) => alpha(c.primary, UNDERSTOOD);
