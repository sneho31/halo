import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether TalkBack or VoiceOver is on, also when it is switched while HALO is open. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", (v) => { live = false; setOn(v); });
    AccessibilityInfo.isScreenReaderEnabled().then((v) => { if (live) setOn(v); }, () => {});
    return () => { live = false; sub?.remove(); };
  }, []);
  return on;
}
