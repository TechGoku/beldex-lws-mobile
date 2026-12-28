/** @jest-environment node */
jest.mock("@capacitor/preferences", () => ({
  Preferences: { get: async () => ({ value: null }), set: async () => undefined, remove: async () => undefined },
}));
jest.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));

import { networkLabel, tokensEnabled } from "../network";

test("privacy tokens are on for testnet only", () => {
  expect(tokensEnabled(0)).toBe(false); // mainnet
  expect(tokensEnabled(1)).toBe(true); // testnet
  expect(tokensEnabled(2)).toBe(false); // stagenet
});

test("network labels", () => {
  expect(networkLabel(0)).toBe("Mainnet");
  expect(networkLabel(1)).toBe("Testnet");
  expect(networkLabel(2)).toBe("Stagenet");
});
