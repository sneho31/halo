import { keyWords, recall, remember } from "../learned";

test("a corrected length is offered for tasks like it", () => {
  let book = remember([], "Write the client report", 480, 1);
  expect(keyWords("Write the client report")).toEqual(["client", "report"]);
  expect(recall(book, "Lab report")?.minutes).toBe(480);
  expect(recall(book, "Finish the reports")?.minutes).toBe(480);
  expect(recall(book, "Call the bank")).toBeNull();
  // more words in common wins; then the newest
  book = remember(book, "Lab report", 120, 2);
  expect(recall(book, "lab report for chemistry")?.minutes).toBe(120);
  expect(recall(book, "client report v2")?.minutes).toBe(480);
  book = remember(book, "write the client report", 360, 3);
  expect(book.filter((e) => e.words.join() === "client,report")).toHaveLength(1);
  expect(recall(book, "client report")?.minutes).toBe(360);
  // nothing to go on
  expect(remember(book, "do the thing", 0, 4)).toBe(book);
});
