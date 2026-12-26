/*
  Gemma 3 1B on the phone, through llama.rn. Needs a development or release build: Expo Go has no llama.rn.
  llama.rn is loaded only when used, so the rest of the app still runs in Expo Go. The model's file: model.ts.
*/
import type { LlamaContext } from "llama.rn";
import { buildPrompt, PREFIX, readAnswer, SCHEMA, type GemmaAnswer } from "./gemmaFormat";
import { modelUri } from "./model";

let ctx: LlamaContext | null = null;

/** Load the model into memory. CPU only: the safe baseline on every phone. Returns the load time in ms. */
export async function loadModel(): Promise<number> {
  if (ctx) return 0;
  const model = modelUri();
  if (!model) throw new Error("The model isn't on this phone.");
  const { initLlama } = await import("llama.rn");
  const t0 = Date.now();
  ctx = await initLlama({ model, n_ctx: 1024, n_threads: 4, n_gpu_layers: 0 });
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
