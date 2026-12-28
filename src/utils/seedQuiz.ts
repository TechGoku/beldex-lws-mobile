// Seed-backup check: which words of the recovery phrase the user is asked for.
//
// The check used to ask for the first seven words, so writing down only the
// first line of a 25-word phrase passed it. Asking for seven positions spread
// over the whole phrase, different each time, can only be answered from a
// complete copy.

export const QUIZ_WORDS = 7;

// `count` distinct positions (0-based) out of `total`, in ascending order.
// `random` returns an integer in [0, n); the default draws from the platform's
// cryptographic generator with rejection sampling (no modulo bias).
export function pickQuizPositions(
  total: number,
  count: number = QUIZ_WORDS,
  random: (n: number) => number = secureRandomInt
): number[] {
  const n = Math.max(0, Math.floor(total));
  const k = Math.min(count, n);
  const pool = Array.from({ length: n }, (_, i) => i);
  // Partial Fisher-Yates: the first k slots end up a uniform random sample.
  for (let i = 0; i < k; i++) {
    const j = i + random(n - i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, k).sort((a, b) => a - b);
}

function secureRandomInt(n: number): number {
  if (n <= 1) return 0;
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

// "3, 7, 12 and 25" - positions shown to the user are 1-based.
export function describePositions(positions: number[]): string {
  const shown = positions.map((p) => String(p + 1));
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

// True when the picked position ids, in the order tapped, are exactly the
// asked positions in ascending order.
export function quizPassed(picked: Array<string | number>, positions: number[]): boolean {
  return (
    picked.length === positions.length &&
    picked.every((id, index) => Number(id) === positions[index])
  );
}
