import { getNetType } from "./runtimeConfig";

// One place for "which network is this, and what is allowed on it".

export const NETTYPE_MAINNET = 0;
export const NETTYPE_TESTNET = 1;
export const NETTYPE_STAGENET = 2;

export function networkLabel(nettype: number = getNetType()): string {
  if (nettype === NETTYPE_TESTNET) return "Testnet";
  if (nettype === NETTYPE_STAGENET) return "Stagenet";
  return "Mainnet";
}

// Privacy tokens are a testnet feature for now: registering, holding and
// sending them is switched off everywhere else. Every token entry point in the
// UI and the token balance refresh ask this one function, so moving tokens to
// mainnet later is a one-line change here.
export function tokensEnabled(nettype: number = getNetType()): boolean {
  return nettype === NETTYPE_TESTNET;
}
