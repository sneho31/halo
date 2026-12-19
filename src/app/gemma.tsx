import { Redirect, router, useLocalSearchParams } from "expo-router";
import { X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { askGemma, deleteModel, downloadModel, hasModel, loadModel, unloadModel, type GemmaRun } from "../ai/gemma";
import { MESSY, passes, score, total, type Answer } from "../ai/messyCases";
import { parseTask } from "../ai/ruleParser";
import { DEMO_TOOLS } from "../state/demo";
import type { TaskType } from "../engine/types";
import { Pill } from "../ui/kit";
import { useTheme } from "../ui/ThemeProvider";
import { radius, space, TOUCH } from "../ui/theme";

/** What we expect for each sentence (null = the text gives no effort, so Gemma must not invent one). */
const CASES: { text: string; type: TaskType; minutes: number | null }[] = [
  { text: "Finish the quarterly report by Friday, about 6 hours", type: "focus", minutes: 360 },
  { text: "Call the bank tomorrow, 20 minutes", type: "routine", minutes: 20 },
  { text: "Study for the econ exam on 10 December, 3 hours", type: "learning", minutes: 180 },
  { text: "Do laundry 45m", type: "routine", minutes: 45 },
  { text: "Write a 2000 word essay by Wednesday", type: "focus", minutes: null },
  { text: "read chapter five before sunday, an hour and a half", type: "learning", minutes: 90 },
  { text: "pick up mom's medicine on the way home", type: "routine", minutes: null },
  { text: "fix the login bug on the website, half an hour tops", type: "focus", minutes: 30 },
];

/** The same sentences through the rules alone: Gemma only earns its place where it beats this. */
const RULES = CASES.map((k) => {
  const p = parseTask(k.text, Date.now());
  return { type: p.type, minutes: p.effortState === "solid" ? p.estimate ?? null : null };
});

const MESSY_RULES = MESSY.map<Answer>((k) => {
  const p = parseTask(k.text, Date.now());
  return { title: p.title, type: p.type, minutes: p.effortState === "solid" ? p.estimate ?? null : null };
});

/** Gemma test (development builds): can the phone run the model, how fast, and how often is it right? */
/** A demo tool: production builds send a deep link here to Today. */
export default function GemmaRoute() {
  return DEMO_TOOLS ? <GemmaTest /> : <Redirect href="/" />;
}

function GemmaTest() {
  const { c } = useTheme();
  const [ready, setReady] = useState(hasModel);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [runs, setRuns] = useState<GemmaRun[]>([]);
  const [messy, setMessy] = useState<GemmaRun[]>([]);
  useEffect(() => () => { void unloadModel(); }, []);

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    try { await job(); } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const download = () => run(async () => {
    let last = -1;
    await downloadModel((f) => { const p = Math.floor(f * 100); if (p !== last) { last = p; setStatus(`Downloading… ${p}%`); } });
    setReady(true);
    setStatus("Downloaded. Run the test next.");
  });
  const test = () => run(async () => {
    setRuns([]);
    setMessy([]);
    setStatus("Loading the model…");
    const load = await loadModel();
    const out: GemmaRun[] = [];
    for (const k of CASES) {
      setStatus(`Testing ${out.length + 1} of ${CASES.length}…`);
      out.push(await askGemma(k.text));
      setRuns([...out]);
    }
    const avg = (f: (r: GemmaRun) => number) => out.reduce((a, r) => a + f(r), 0) / out.length;
    const ok = (f: (r: GemmaRun, i: number) => boolean) => out.filter(f).length;
    setStatus([
      `Load ${(load / 1000).toFixed(1)} s`,
      `average ${(avg((r) => r.ms) / 1000).toFixed(1)} s per task`,
      `${avg((r) => r.tokensPerSecond).toFixed(1)} tokens/s`,
      `valid ${ok((r) => !!r.answer)}/${out.length}`,
      `type ${ok((r, i) => r.answer?.type === CASES[i].type)}/${out.length}`,
      `minutes ${ok((r, i) => !!r.answer && r.answer.minutes === CASES[i].minutes)}/${out.length}`,
      `rules alone: type ${RULES.filter((r, i) => r.type === CASES[i].type).length}/${out.length}, minutes ${RULES.filter((r, i) => r.minutes === CASES[i].minutes).length}/${out.length}`,
    ].join(" · "));
  });
  const messyTest = () => run(async () => {
    setRuns([]);
    setMessy([]);
    setStatus("Loading the model…");
    await loadModel();
    const out: GemmaRun[] = [];
    for (const k of MESSY) {
      setStatus(`Messy test ${out.length + 1} of ${MESSY.length}…`);
      out.push(await askGemma(k.text));
      setMessy([...out]);
    }
    const g = total(out.map((x) => x.answer)), u = total(MESSY_RULES);
    const line = (n: string, t: typeof g) => `${n}: ${t.points}/60 (type ${t.type}, minutes ${t.minutes}, title ${t.title}, invented ${t.invented})`;
    console.log("MESSY " + JSON.stringify({ gemma: g, rules: u, pass: passes(g, u) }));
    out.forEach((x, i) => console.log("MESSY " + JSON.stringify({ i, text: MESSY[i].text, raw: x.raw, a: x.answer, ms: x.ms, pMs: x.promptMs, pN: x.promptN, aMs: x.answerMs, aN: x.answerN, rules: MESSY_RULES[i] })));
    setStatus(`${line("Gemma", g)} · ${line("Rules", u)} · valid ${out.filter((x) => x.answer).length}/20 · ${passes(g, u) ? "Gemma passes" : "Gemma does not pass"}`);
  });
  // development: halo://gemma?auto=messy runs the messy test by itself (results go to the log)
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  useEffect(() => { if (__DEV__ && auto === "messy" && ready) void messyTest(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const remove = () => run(async () => { await unloadModel(); deleteModel(); setReady(false); setRuns([]); setStatus("Model deleted."); });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={s.wrap}>
      <View style={s.head}>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Gemma test</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}><X size={22} color={c.ink2} /></Pressable>
      </View>
      <Text style={[s.txt, { color: c.ink2 }]}>Gemma 3 1B, 806 MB. Use Wi-Fi and keep this screen open while it downloads. Gemma is provided under the Gemma Terms of Use.</Text>
      <View style={s.pills}>
        {!ready && <Pill onPress={busy ? undefined : download}>Download model</Pill>}
        {ready && <Pill pressed onPress={busy ? undefined : test}>Run the test</Pill>}
        {ready && <Pill onPress={busy ? undefined : messyTest}>Messy test</Pill>}
        {ready && <Pill onPress={busy ? undefined : remove}>Delete model</Pill>}
      </View>
      {status !== "" && <Text selectable style={[s.status, { color: c.onPrimarySoft, backgroundColor: c.primarySoft }]}>{status}</Text>}
      {runs.map((r, i) => (
        <View key={CASES[i].text} style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Text style={[s.case, { color: c.ink }]}>{CASES[i].text}</Text>
          <Text selectable style={[s.txt, { color: c.ink2 }]}>{r.answer ? `${r.answer.title} · ${r.answer.type} · ${r.answer.minutes ?? "no"} min` : `Not valid: ${r.raw}`}</Text>
          <Text style={[s.txt, { color: c.ink3 }]}>Expected {CASES[i].type} · {CASES[i].minutes ?? "no"} min · took {(r.ms / 1000).toFixed(1)} s</Text>
          <Text style={[s.txt, { color: c.ink3 }]}>Rules alone: {RULES[i].type} · {RULES[i].minutes ?? "no"} min</Text>
        </View>
      ))}
      {messy.map((x, i) => {
        const mark = (a: Answer | null) => { const v = score(MESSY[i], a); return `${v.type ? "✓" : "✗"} type ${v.minutes ? "✓" : "✗"} min ${v.title ? "✓" : "✗"} title`; };
        const show = (a: Answer | null) => (a ? `${a.title} · ${a.type} · ${a.minutes ?? "no"} min` : "not valid");
        return (
          <View key={MESSY[i].text} style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
            <Text style={[s.case, { color: c.ink }]}>{MESSY[i].text}</Text>
            <Text style={[s.txt, { color: c.ink2 }]}>Gemma: {show(x.answer)} ({mark(x.answer)})</Text>
            <Text style={[s.txt, { color: c.ink2 }]}>Rules: {show(MESSY_RULES[i])} ({mark(MESSY_RULES[i])})</Text>
            <Text style={[s.txt, { color: c.ink3 }]}>Expected {MESSY[i].type} · {MESSY[i].minutes ?? "no"} min</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: space.screen, paddingTop: space[10], paddingBottom: space[10], gap: space[3] },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 22, lineHeight: 28, fontFamily: "PlusJakartaSans_800ExtraBold" },
  close: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10 },
  txt: { fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  status: { padding: space[3], borderRadius: radius.md, overflow: "hidden", fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  card: { padding: space[3], gap: 2, borderRadius: radius.md, borderWidth: 1 },
  case: { fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
});
