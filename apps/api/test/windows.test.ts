import { describe, expect, it } from "vitest";
import { windows } from "../src/indexer/sync";

describe("getLogs windows", () => {
  it("covers the range exactly, with no gaps or overlaps", () => {
    const w = windows(100n, 549n, 200n);
    expect(w).toEqual([
      [100n, 299n],
      [300n, 499n],
      [500n, 549n],
    ]);
  });
  it("handles a single block and an exact multiple", () => {
    expect(windows(7n, 7n, 200n)).toEqual([[7n, 7n]]);
    expect(windows(0n, 399n, 200n)).toEqual([
      [0n, 199n],
      [200n, 399n],
    ]);
  });
  it("rejects a non-positive size", () => {
    expect(() => windows(0n, 10n, 0n)).toThrow();
  });
});
