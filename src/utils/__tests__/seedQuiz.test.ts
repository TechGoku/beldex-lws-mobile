/** @jest-environment node */
import { webcrypto } from "crypto";
import { describePositions, pickQuizPositions, quizPassed } from "../seedQuiz";

beforeAll(() => {
  if (!(globalThis as any).crypto?.getRandomValues) (globalThis as any).crypto = webcrypto;
});

test("picks distinct, ascending positions inside the phrase", () => {
  for (let run = 0; run < 200; run++) {
    const positions = pickQuizPositions(25, 7);
    expect(positions).toHaveLength(7);
    expect(new Set(positions).size).toBe(7);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(positions[0]).toBeGreaterThanOrEqual(0);
    expect(positions[6]).toBeLessThan(25);
  }
});

test("reaches beyond the first seven words", () => {
  let sawLate = false;
  for (let run = 0; run < 50 && !sawLate; run++) {
    sawLate = pickQuizPositions(25, 7).some((p) => p >= 7);
  }
  expect(sawLate).toBe(true);
});

test("short phrases ask for every word", () => {
  expect(pickQuizPositions(3, 7)).toEqual([0, 1, 2]);
  expect(pickQuizPositions(0, 7)).toEqual([]);
});

test("is deterministic for a given random source", () => {
  expect(pickQuizPositions(10, 3, () => 0)).toEqual([0, 1, 2]);
});

test("describes positions 1-based", () => {
  expect(describePositions([2, 6, 24])).toBe("3, 7 and 25");
  expect(describePositions([0])).toBe("1");
});

test("passes only for the asked positions in order", () => {
  const asked = [2, 6, 11];
  expect(quizPassed(["2", "6", "11"], asked)).toBe(true);
  expect(quizPassed(["6", "2", "11"], asked)).toBe(false);
  expect(quizPassed(["2", "6"], asked)).toBe(false);
  expect(quizPassed(["2", "6", "12"], asked)).toBe(false);
});
