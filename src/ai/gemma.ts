/*
  Gemma 3 1B on the phone, through llama.rn. Needs a development or release build: Expo Go has no llama.rn.
  llama.rn is loaded only when used, so the rest of the app still runs in Expo Go.
*/
import { File, Paths } from "expo-file-system";
import type { LlamaContext } from "llama.rn";
import { buildPrompt, PREFIX, readAnswer, SCHEMA, type GemmaAnswer } from "./gemmaFormat";

// pinned to one revision, so everyone tests exactly the same file
const URL = "https://huggingface.co/ggml-org/gemma-3-1b-it-GGUF/resolve/f9c28bcd85737ffc5aef028638d3341d49869c27/gemma-3-1b-it-Q4_K_M.gguf";
export const MODEL_BYTES = 806_058_240;

const modelFile = () => new File(Paths.document, "gemma-3-1b-it-Q4_K_M.gguf");
const partFile = () => new File(Paths.document, "gemma.part");

/** The file is there and complete (a half download has a different name and size). */
export function hasModel(): boolean {
  const f = modelFile();
  return f.exists && f.size === MODEL_BYTES;
}

export async function downloadModel(onProgress: (fraction: number) => void): Promise<void> {
  if (Paths.availableDiskSpace < MODEL_BYTES + 300_000_000) throw new Error("The phone needs about 1.1 GB free.");
  const part = partFile();
  if (part.exists) part.delete();
  await File.createDownloadTask(URL, part, { onProgress: (p) => onProgress(p.bytesWritten / MODEL_BYTES) }).downloadAsync();
  if (part.size !== MODEL_BYTES) {
    const got = part.size;
    part.delete();
    throw new Error(`The download is incomplete (${got} of ${MODEL_BYTES} bytes). Please try again.`);
  }
  const done = modelFile();
  if (done.exists) done.delete();
  part.move(done);
}

export function deleteModel(): void {
  for (const f of [modelFile(), partFile()]) if (f.exists) f.delete();
}

let ctx: LlamaContext | null = null;

/** Load the model into memory. CPU only: the safe baseline on every phone. Returns the load time in ms. */
export async function loadModel(): Promise<number> {
  if (ctx) return 0;
  const { initLlama } = await import("llama.rn");
  const t0 = Date.now();
  ctx = await initLlama({ model: modelFile().uri, n_ctx: 1024, n_threads: 4, n_gpu_layers: 0 });
  // read the instructions now, while the user is still typing: llama.rn keeps them, so each sentence only reads its own words
  await ctx.completion({ prompt: PREFIX, n_predict: 1, temperature: 0 });
  return Date.now() - t0;
}

export async function unloadModel(): Promise<void> {
  await ctx?.release();
  ctx = null;
}

export type { GemmaAnswer } from "./gemmaFormat";
export interface GemmaRun { answer: GemmaAnswer | null; raw: string; ms: number; tokensPerSecond: number; /** where the time went: reading the prompt, writing the answer */ promptMs?: number; promptN?: number; answerMs?: number; answerN?: number }

/** Ask Gemma about one sentence. Output that isn't in our format gives answer = null, never a guess. */
export async function askGemma(text: string): Promise<GemmaRun> {
  if (!ctx) throw new Error("Load the model first.");
  const t0 = Date.now();
  const r = await ctx.completion({
    prompt: buildPrompt(text),
    response_format: { type: "json_schema", json_schema: { strict: true, schema: SCHEMA } },
    stop: ["<end_of_turn>"],
    n_predict: 96,
    temperature: 0,
  });
  const tm = r.timings;
  return { answer: readAnswer(r.text, text), raw: r.text, ms: Date.now() - t0, tokensPerSecond: tm.predicted_per_second, promptMs: Math.round(tm.prompt_ms), promptN: tm.prompt_n, answerMs: Math.round(tm.predicted_ms), answerN: tm.predicted_n };
}
