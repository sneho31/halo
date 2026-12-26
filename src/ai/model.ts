/*
  The AI model's file (806 MB): here, on its way, or neither. On Android a background job fetches it (modules/halo-live,
  ModelDownload.kt): it goes on with HALO closed, shows its progress in a notification, waits for Wi-Fi and always goes on
  where it stopped. Where that isn't there (an older build), HALO fetches it itself and has to stay open. All of it lives
  outside the settings page: leaving that changes nothing.
*/
import { File, Paths, type DownloadTask } from "expo-file-system";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { dropDownload, lookDownload, startDownload } from "../../modules/halo-live";
import * as copy from "../copy";

const NAME = "gemma-3-1b-it-Q4_K_M.gguf";
// pinned to one revision, so everyone gets exactly the same file
const URL = `https://huggingface.co/ggml-org/gemma-3-1b-it-GGUF/resolve/f9c28bcd85737ffc5aef028638d3341d49869c27/${NAME}`;
export const MODEL_BYTES = 806_058_240;
const SHA256 = "8ccc5cd1f1b3602548715ae25a66ed73fd5dc68a210412eea643eb20eb75a135";
/** Free room the phone keeps on top of the model. */
const SPARE = 300_000_000;

export type ModelState =
  | { at: "none" }
  /** `by`: the phone (goes on with HALO closed) or HALO (has to stay open). `wait`: it stands still, and what for. */
  | { at: "getting"; got: number; by: "phone" | "halo"; wait: "wifi" | "network" | "turn" | null }
  | { at: "here"; uri: string }
  /** `got`: what is kept, so the next try goes on from there */
  | { at: "failed"; got: number; why: "space" | "stopped" };

/** HALO's own download, and why the last try ended early. */
let own: { got: number; task: DownloadTask } | null = null;
let trouble: "space" | "stopped" | null = null;

const ownFile = () => new File(Paths.document, NAME);
const ownPart = () => new File(Paths.document, "gemma.part");

function read(): ModelState {
  if (own) return { at: "getting", got: own.got, by: "halo", wait: null };
  const f = ownFile();
  if (f.exists && f.size === MODEL_BYTES) return { at: "here", uri: f.uri };
  const l = lookDownload(NAME), got = l.got ?? 0;
  if (l.state === "running") return { at: "getting", got, by: "phone", wait: null };
  if (l.state === "waiting") return { at: "getting", got, by: "phone", wait: l.why === "wifi" || l.why === "network" ? l.why : "turn" };
  if (trouble) return { at: "failed", got, why: trouble };
  return l.state === "failed" ? { at: "failed", got, why: l.why === "space" ? "space" : "stopped" } : { at: "none" };
}

// null: nobody has looked yet. The name has to start with "use": the React Compiler knows a hook by its name, and one it
// doesn't know is not called on every render, which breaks the screen
const useModelStore = create<{ m: ModelState | null }>(() => ({ m: null }));

/** Look where the model is now. */
export function checkModel(): void {
  const m = read();
  if (JSON.stringify(m) !== JSON.stringify(useModelStore.getState().m)) useModelStore.setState({ m });
}

/** Where the model is, for a screen that shows it. */
export function useModel(): ModelState {
  const known = useModelStore((s) => s.m);
  const [first] = useState(() => known ?? read());
  return known ?? first;
}

/** Follows the model while HALO is open: a look when it starts, then every second while a download is on its way. */
export function useModelWatch(on: boolean): ModelState["at"] | undefined {
  const at = useModelStore((s) => s.m?.at);
  useEffect(() => {
    if (!on) return;
    if (!own && ownPart().exists) ownPart().delete();   // half a file, from before HALO was closed: it can't go on
    checkModel();
  }, [on]);
  useEffect(() => {
    if (at !== "getting") return;
    const t = setInterval(checkModel, 1000);
    return () => clearInterval(t);
  }, [at]);
  return at;
}

const now = () => useModelStore.getState().m ?? read();
export const hasModel = (): boolean => now().at === "here";
export function modelUri(): string | null { const m = now(); return m.at === "here" ? m.uri : null; }

/** Whether fetching it now would cost mobile data (or someone's hotspot). */
export const costsData = (): boolean => lookDownload(NAME).metered === true;

/**
 * Fetch the model, or what is missing of it. One that is on its way is left alone, unless it waits for Wi-Fi and
 * `mobile` says mobile data is fine too. True: it goes on in the background, with a notification.
 */
export function getModel(mobile = false): boolean {
  const m = read();
  let phone = m.at === "getting" && m.by === "phone";
  if (m.at !== "here" && (m.at !== "getting" || (mobile && m.wait === "wifi"))) {
    const missing = MODEL_BYTES - (m.at === "none" ? 0 : m.got);
    trouble = Paths.availableDiskSpace < missing + SPARE ? "space" : null;
    phone = !trouble && startDownload({ url: URL, name: NAME, bytes: MODEL_BYTES, sha256: SHA256, mobile, link: "halo://settings/halo", words: copy.ai.phone });
    if (!trouble && !phone) void fetchHere();
  }
  checkModel();
  return phone;
}

async function fetchHere(): Promise<void> {
  const part = ownPart();
  const job = { got: 0, task: File.createDownloadTask(URL, part, { onProgress: (p) => { job.got = p.bytesWritten; } }) };
  own = job;
  try {
    if (part.exists) part.delete();
    await job.task.downloadAsync();
    if (own !== job) return;
    if (part.size !== MODEL_BYTES) throw new Error(`${part.size} of ${MODEL_BYTES} bytes`);
    const f = ownFile();
    if (f.exists) f.delete();
    part.move(f);
  } catch (e) {
    if (own !== job) return;   // cancelled: nothing went wrong
    console.warn("The AI model could not be downloaded", e);
    trouble = "stopped";
    if (part.exists) part.delete();
  }
  own = null;
  checkModel();
}

/** Cancel a download, or delete the model. */
export function deleteModel(): void {
  const job = own;
  own = null; trouble = null;
  job?.task.cancel();
  dropDownload(NAME);
  for (const f of [ownFile(), ownPart()]) if (f.exists) f.delete();
  checkModel();
}
