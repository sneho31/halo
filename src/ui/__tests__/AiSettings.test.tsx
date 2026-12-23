/** The on-phone AI's row in the settings, in each state its download can be in. */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as copy from "../../copy";
import type { ModelState } from "../../ai/model";

const mockModel = { m: { at: "none" } as ModelState, costs: false, phone: true, asked: [] as boolean[], deleted: 0, allowed: 0, show: (_: ModelState) => {} };
jest.mock("../../ai/gemma", () => ({ unloadModel: async () => {} }));
jest.mock("../../state/notify", () => ({ ...jest.requireActual("../../state/notify"), notifyAllowed: async () => { mockModel.allowed++; return true; } }));
jest.mock("../../ai/model", () => {
  const { useState } = require("react");
  return {
    MODEL_BYTES: 806_058_240,
    useModel: () => { const [m, set] = useState(mockModel.m); mockModel.show = set; return m; },
    costsData: () => mockModel.costs,
    getModel: (mobile = false) => { mockModel.asked.push(mobile); return mockModel.phone; },
    deleteModel: () => { mockModel.deleted++; mockModel.show({ at: "none" }); },
  };
});
import { AiSettings } from "../AiSettings";
import { ThemeProvider } from "../ThemeProvider";

const open = async (m: ModelState, costs = false) => {
  Object.assign(mockModel, { m, costs, phone: true, asked: [], deleted: 0, allowed: 0 });
  await render(<ThemeProvider><AiSettings /></ThemeProvider>);
};
const tap = async (label: string) => { await act(async () => { fireEvent.press(screen.getByText(label)); }); };

test("on Wi-Fi one tap starts it, and the phone may ask about notifications", async () => {
  await open({ at: "none" });
  expect(mockModel.allowed).toBe(0);
  await tap("Download (806 MB)");
  expect(mockModel.asked).toEqual([false]);
  expect(mockModel.allowed).toBe(1);
});

test("on mobile data it asks first, and does what the user picks", async () => {
  await open({ at: "none" }, true);
  await tap("Download (806 MB)");
  expect(mockModel.asked).toEqual([]);
  expect(mockModel.allowed).toBe(0);
  expect(screen.getByText(copy.ai.askData(806))).toBeTruthy();
  await tap(copy.ai.waitWifi);
  expect(mockModel.asked).toEqual([false]);
  await tap("Download (806 MB)");
  await tap(copy.ai.useData);
  expect(mockModel.asked).toEqual([false, true]);
});

test("on its way: how far, that HALO may be closed, and Cancel", async () => {
  await open({ at: "getting", got: 340_000_000, by: "phone", wait: null });
  expect(screen.getByText("Downloading… 42%")).toBeTruthy();
  expect(screen.getByText("340 of 806 MB")).toBeTruthy();
  expect(screen.getByText(copy.ai.away)).toBeTruthy();
  expect(screen.queryByText(copy.ai.useData)).toBeNull();
  await tap(copy.ai.cancel);
  expect(mockModel.deleted).toBe(1);
  expect(screen.getByText("Download (806 MB)")).toBeTruthy();
});

test("waiting for Wi-Fi: it says so, and mobile data is one tap away", async () => {
  await open({ at: "getting", got: 0, by: "phone", wait: "wifi" });
  expect(screen.getByText("Waiting for Wi-Fi")).toBeTruthy();
  expect(screen.getByText(copy.ai.later.wifi(false))).toBeTruthy();
  await act(async () => { mockModel.show({ at: "getting", got: 340_000_000, by: "phone", wait: "wifi" }); });
  expect(screen.getByText(copy.ai.later.wifi(true))).toBeTruthy();
  await tap(copy.ai.useData);
  expect(mockModel.asked).toEqual([true]);
});

test("where HALO fetches it itself, it says to stay open and asks for nothing", async () => {
  await open({ at: "none" });
  mockModel.phone = false;
  await tap("Download (806 MB)");
  expect(mockModel.allowed).toBe(0);
  await act(async () => { mockModel.show({ at: "getting", got: 340_000_000, by: "halo", wait: null }); });
  expect(screen.getByText(copy.ai.stay)).toBeTruthy();
  expect(screen.queryByText(copy.ai.away)).toBeNull();
});

test("after a stop: why, what is kept, and one tap to try again", async () => {
  await open({ at: "failed", got: 340_000_000, why: "stopped" });
  expect(screen.getByText("The download stopped at 42%. Try again, it goes on from there.")).toBeTruthy();
  await tap(copy.ai.tryAgain);
  expect(mockModel.asked).toEqual([false]);
  await act(async () => { mockModel.show({ at: "failed", got: 0, why: "space" }); });
  expect(screen.getByText(copy.ai.noRoom)).toBeTruthy();
});

test("downloaded: use it or delete it", async () => {
  await open({ at: "here", uri: "file:///x" });
  expect(screen.getByRole("switch")).toBeTruthy();
  await tap(copy.ai.remove);
  expect(mockModel.deleted).toBe(1);
  expect(screen.getByText(copy.ai.removed)).toBeTruthy();
});
