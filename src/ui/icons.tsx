import Svg, { Circle, Path, Rect } from "react-native-svg";

export type TabId = "today" | "week" | "tasks" | "you";

/**
 * HALO's tab icons: a sunrise, a week of bars, a check card and a person.
 * The active icon is thicker and softly filled, so the state never relies on colour alone.
 */
export function TabIcon({ id, on, color, size = 22 }: { id: TabId; on: boolean; color: string; size?: number }) {
  const tint = on ? { fill: color, fillOpacity: 0.22 } : { fill: "none" };
  const sw = on ? 2.3 : 1.9;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
      {id === "today" && (
        <>
          <Path d="M6.5 17a5.5 5.5 0 0 1 11 0Z" {...tint} />
          <Path d="M3 17h18" /><Path d="M12 5v2.5" /><Path d="m5.8 8.3 1.7 1.7" /><Path d="m18.2 8.3-1.7 1.7" /><Path d="M8.5 20.5h7" />
        </>
      )}
      {id === "week" && [[5, 7], [8.5, 11], [12, 8], [15.5, 13], [19, 5]].map(([x, h]) => (
        <Path key={x} d={`M${x} 19.5V${19.5 - h}`} strokeWidth={on ? 2.6 : 2.2} />
      ))}
      {id === "tasks" && (
        <>
          <Rect x="4" y="4" width="16" height="16" rx="4.5" {...tint} />
          <Path d="m8.4 12.2 2.5 2.5 4.8-5" />
        </>
      )}
      {id === "you" && (
        <>
          <Circle cx="12" cy="8.2" r="3.7" {...tint} />
          <Path d="M4.8 20c.9-3.7 3.7-5.9 7.2-5.9s6.3 2.2 7.2 5.9" {...tint} />
        </>
      )}
    </Svg>
  );
}

export function PlusIcon({ color, size = 28 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round">
      <Path d="M12 5v14" /><Path d="M5 12h14" />
    </Svg>
  );
}
