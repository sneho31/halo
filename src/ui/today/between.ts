import { useWindowDimensions } from "react-native";

/**
 * What stands between a title and its time in a block on Today: a dot where both fit on one line, else a new line, because
 * the dot would be left hanging at the end of the first. Counted in letters of about 7 dp; 185 dp of the screen is not text.
 */
export function useBetween(title: string, when: string): " · " | "\n" {
  const { width, fontScale } = useWindowDimensions();
  const room = (width - 185) / (7.2 * fontScale);
  return title.length <= room && title.length + when.length > room ? "\n" : " · ";
}
