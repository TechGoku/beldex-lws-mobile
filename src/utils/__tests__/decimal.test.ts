import { compareDecimal, isZeroDecimal } from "../decimal";

describe("compareDecimal", () => {
  test("orders plain decimals", () => {
    expect(compareDecimal("1", "2")).toBe(-1);
    expect(compareDecimal("10", "9")).toBe(1);
    expect(compareDecimal("1.50", "1.5")).toBe(0);
    expect(compareDecimal("007.0", "7")).toBe(0);
    expect(compareDecimal(".5", "0.5")).toBe(0);
    expect(compareDecimal("5.", "5")).toBe(0);
    expect(compareDecimal("0.000000001", "0")).toBe(1);
  });

  test("tells apart amounts that are equal as floating-point numbers", () => {
    const a = "9007199254740993.000000001";
    const b = "9007199254740993.000000002";
    expect(Number(a) === Number(b)).toBe(true); // the old comparison
    expect(compareDecimal(a, b)).toBe(-1);
    expect(compareDecimal("123456789.123456789", "123456789.123456788")).toBe(1);
  });

  test("falls back to numeric comparison for other formats", () => {
    expect(compareDecimal("1e3", "999")).toBe(1);
    expect(compareDecimal("abc", "1")).toBe(-1);
  });

  test("isZeroDecimal", () => {
    expect(isZeroDecimal("0")).toBe(true);
    expect(isZeroDecimal("0.000")).toBe(true);
    expect(isZeroDecimal("0.0001")).toBe(false);
  });
});
