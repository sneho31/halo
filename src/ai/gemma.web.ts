/* The web preview has no on-device model. Same shape as gemma.ts. */
import type { GemmaRun } from "./gemma";

export type { GemmaAnswer, GemmaRun } from "./gemma";
const no = () => Promise.reject(new Error("Gemma only runs on a phone."));
export const loadModel = (): Promise<number> => no();
export const unloadModel = () => Promise.resolve();
export const askGemma = (_text: string): Promise<GemmaRun> => no();
