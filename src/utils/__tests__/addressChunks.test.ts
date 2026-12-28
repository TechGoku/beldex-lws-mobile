import { chunkAddress } from "../addressChunks";

describe("chunkAddress", () => {
  it("keeps every character, in order", () => {
    const address = "bxbw" + "A".repeat(89) + "wxyz";
    expect(chunkAddress(address).map((c) => c.text).join("")).toBe(address);
  });

  it("groups in fours and marks two groups at each end", () => {
    const chunks = chunkAddress("abcdefghijklmnopqrstuvwxyz012345");
    expect(chunks.map((c) => c.text)).toEqual([
      "abcd", "efgh", "ijkl", "mnop", "qrst", "uvwx", "yz01", "2345",
    ]);
    expect(chunks.map((c) => c.marked)).toEqual([true, true, false, false, false, false, true, true]);
  });

  it("handles a length that does not divide by four", () => {
    const chunks = chunkAddress("abcdefghijklmnopq");
    expect(chunks[chunks.length - 1].text).toBe("q");
    expect(chunks.map((c) => c.text).join("")).toBe("abcdefghijklmnopq");
  });

  it("returns nothing for an empty address", () => {
    expect(chunkAddress("")).toEqual([]);
    expect(chunkAddress(undefined as any)).toEqual([]);
  });
});
