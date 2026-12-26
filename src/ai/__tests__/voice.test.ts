import { loudness, problemOf, pushLevel, tidy, joinSpeech } from "../voice";

test("spoken words become a sentence", () => {
  expect(tidy("  essay by friday   about three hours ")).toBe("Essay by friday about three hours");
  expect(tidy("")).toBe("");
});

test("each recogniser error has one meaning for the user; cancelling is not an error", () => {
  expect(problemOf("aborted")).toBeNull();
  expect(problemOf("not-allowed")).toBe("denied");
  expect(problemOf("no-speech")).toBe("no-speech");
  expect(problemOf("speech-timeout")).toBe("no-speech");
  expect(problemOf("language-not-supported")).toBe("unavailable");
  expect(problemOf("network")).toBe("other");
});

test("loudness: silence is 0, a loud voice reaches 1", () => {
  expect(loudness(-2)).toBe(0);
  expect(loudness(0)).toBe(0);
  expect(loudness(4)).toBe(0.5);
  expect(loudness(10)).toBe(1);
});

test("the wave keeps a fixed length of recent moments, newest last", () => {
  let h: number[] = [];
  for (let i = 1; i <= 50; i++) h = pushLevel(h, i, 40);
  expect(h).toHaveLength(40);
  expect(h[39]).toBe(50);
  expect(h[0]).toBe(11);
});

describe("joinSpeech (continuous listening)", () => {
  it("joins the pieces of one sentence, dropping the piece's capital", () => {
    expect(joinSpeech("", "Essay by Friday")).toBe("Essay by Friday");
    expect(joinSpeech("Essay by Friday", "About three hours")).toBe("Essay by Friday about three hours");
  });
  it("keeps what was said when a piece is empty", () => {
    expect(joinSpeech("Call the bank", "")).toBe("Call the bank");
  });
});
