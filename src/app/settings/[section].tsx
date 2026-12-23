import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { SECTIONS, type SectionId } from "../../ui/settings/Sections";
import { TallPage } from "../../ui/TallPage";

/** One group of settings on its own page, reached from You (the title matches the row that opened it). */
export default function SettingsSection() {
  // from a block on Today: `pick` is the one to show
  const { section, pick } = useLocalSearchParams<{ section: SectionId; pick?: string }>();
  const page = SECTIONS[section] ?? SECTIONS.fixed;
  const Body: (p: { pick?: string }) => ReactNode = page.Body;
  // the ring needs the room: the whole day is in view without scrolling
  return <TallPage title={page.title} folded={page === SECTIONS.fixed}><Body pick={pick} /></TallPage>;
}
