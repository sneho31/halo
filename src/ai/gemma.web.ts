/* The web preview has no on-device model. Same shape as gemma.ts. */
import type { GemmaRun } from "./gemma";

export type { GemmaAnswer, GemmaRun } from "./gemma";
export const MODEL_BYTES = 806_058_240;
const no = () => Promise.reject(new Error("Gemma only runs on a phone."));
export const hasModel = () => false;
export const downloadModel = (_onProgress: (fraction: number) => void): Promise<void> => no();
export const deleteModel = () => {};
export const loadModel = (): Promise<number> => no();
export const unloadModel = () => Promise.resolve();
export const askGemma = (_text: string): Promise<GemmaRun> => no();
