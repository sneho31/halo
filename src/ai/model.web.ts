/* The web preview has no on-phone AI. Same shape as model.ts. */
import type { ModelState } from "./model";

export type { ModelState } from "./model";
export const MODEL_BYTES = 806_058_240;
const none: ModelState = { at: "none" };
export const checkModel = (): void => {};
export const useModel = (): ModelState => none;
export const useModelWatch = (_on: boolean): ModelState["at"] | undefined => undefined;
export const hasModel = (): boolean => false;
export const modelUri = (): string | null => null;
export const costsData = (): boolean => false;
export const getModel = (_mobile = false): boolean => false;
export const deleteModel = (): void => {};
