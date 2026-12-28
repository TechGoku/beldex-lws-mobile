// Exact comparison of plain decimal strings ("12.5", "0.000000001", "7").
//
// Balances and amounts were compared as JavaScript numbers, which cannot hold
// every 9-decimal BDX value exactly: two different amounts can compare equal
// and "send everything" detection can misfire by one atomic unit. Comparing
// the digits themselves has no such rounding.

const PLAIN_DECIMAL = /^\d*\.?\d*$/;

function split(value: string): { whole: string; frac: string } | null {
  const v = value.trim();
  if (!v || v === "." || !PLAIN_DECIMAL.test(v)) return null;
  const [whole = "", frac = ""] = v.split(".");
  return { whole: whole.replace(/^0+(?=\d)/, "") || "0", frac: frac.replace(/0+$/, "") };
}

// Returns -1, 0 or 1 like a sort comparator. Inputs that are not plain
// non-negative decimals (exponents, signs, separators) fall back to numeric
// comparison, which is what the callers did before.
export function compareDecimal(a: string, b: string): number {
  const x = split(String(a));
  const y = split(String(b));
  if (!x || !y) {
    const na = Number(a);
    const nb = Number(b);
    return na === nb ? 0 : na > nb ? 1 : -1;
  }
  if (x.whole.length !== y.whole.length) return x.whole.length > y.whole.length ? 1 : -1;
  if (x.whole !== y.whole) return x.whole > y.whole ? 1 : -1;
  const width = Math.max(x.frac.length, y.frac.length);
  const fx = x.frac.padEnd(width, "0");
  const fy = y.frac.padEnd(width, "0");
  return fx === fy ? 0 : fx > fy ? 1 : -1;
}

export function isZeroDecimal(value: string): boolean {
  return compareDecimal(value, "0") === 0;
}
