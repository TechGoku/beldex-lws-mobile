/** @jest-environment node */
import { webcrypto } from "crypto";

// In-memory stand-ins for the two native stores. Plain functions, not
// jest.fn(): the project's jest config resets mock implementations per test.
const mockSecure = new Map<string, string>();
const mockPrefs = new Map<string, string>();
const mockFlags = { failSecureRead: false };

jest.mock("@aparajita/capacitor-secure-storage", () => ({
  SecureStorage: {
    getItem: (async (key: string) => {
      if (mockFlags.failSecureRead) throw new Error("secure storage unavailable");
      return mockSecure.has(key) ? mockSecure.get(key) : null;
    }),
    setItem: (async (key: string, value: string) => {
      mockSecure.set(key, value);
    }),
    removeItem: (async (key: string) => {
      mockSecure.delete(key);
    }),
  },
}));

jest.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: (async ({ key }: { key: string }) => ({
      value: mockPrefs.has(key) ? mockPrefs.get(key) : null,
    })),
    set: (async ({ key, value }: { key: string; value: string }) => {
      mockPrefs.set(key, value);
    }),
    remove: (async ({ key }: { key: string }) => {
      mockPrefs.delete(key);
    }),
  },
}));

import {
  checkPin,
  disableAppLock,
  FREE_ATTEMPTS,
  loadAppLockState,
  lockoutSecondsFor,
  setBiometricEnabled,
  setPin,
  unlockAfterBiometric,
} from "../appLockStorage";
import { forgetVaultKey, isVaultUnlocked, vaultExists, VaultLockedError } from "../keyVault";
import {
  clearActiveWalletId,
  getActiveWalletId,
  loadWallets,
  registerWallet,
  walletFitsNetwork,
} from "../walletStore";

const ADDRESS = "bxdTESTADDRESSsample0000000000000000000000000000000000000000000000000000000000000000000000000000";
const SEED = {
  address_string: ADDRESS,
  sec_viewKey_string: "viewkey-secret-0123456789abcdef",
  sec_spendKey_string: "spendkey-secret-0123456789abcdef",
  mnemonic_string: "alpha bravo charlie delta echo foxtrot golf",
};

beforeAll(() => {
  if (!(globalThis as any).crypto?.subtle) (globalThis as any).crypto = webcrypto;
});

beforeEach(() => {
  mockSecure.clear();
  mockPrefs.clear();
  mockFlags.failSecureRead = false;
  forgetVaultKey();
});

jest.setTimeout(60000);

describe("PIN attempt limit", () => {
  test("wait schedule grows after the free attempts", () => {
    expect(lockoutSecondsFor(FREE_ATTEMPTS - 1)).toBe(0);
    expect(lockoutSecondsFor(FREE_ATTEMPTS)).toBe(30);
    expect(lockoutSecondsFor(FREE_ATTEMPTS + 1)).toBe(60);
    expect(lockoutSecondsFor(FREE_ATTEMPTS + 2)).toBe(300);
    expect(lockoutSecondsFor(FREE_ATTEMPTS + 50)).toBe(3600);
  });

  test("wrong PINs count down, then entry is refused even for the right PIN", async () => {
    await setPin("123456");
    const t0 = 1_000_000;
    for (let i = 1; i < FREE_ATTEMPTS; i++) {
      const r = await checkPin("000000", t0);
      expect(r).toEqual({ ok: false, lockedUntil: 0, attemptsLeft: FREE_ATTEMPTS - i });
    }
    const fifth = await checkPin("000000", t0);
    expect(fifth.ok).toBe(false);
    expect(fifth.lockedUntil).toBe(t0 + 30_000);

    // Correct PIN during the wait is refused.
    const during = await checkPin("123456", t0 + 10_000);
    expect(during.ok).toBe(false);
    expect(during.lockedUntil).toBe(t0 + 30_000);

    // A further miss after the wait escalates to the next step.
    const sixth = await checkPin("999999", t0 + 31_000);
    expect(sixth.lockedUntil).toBe(t0 + 31_000 + 60_000);

    // Correct PIN after the wait works and clears the counter.
    const ok = await checkPin("123456", t0 + 31_000 + 61_000);
    expect(ok).toEqual({ ok: true, lockedUntil: 0, attemptsLeft: FREE_ATTEMPTS });
    const fresh = await checkPin("000000", t0 + 200_000);
    expect(fresh.attemptsLeft).toBe(FREE_ATTEMPTS - 1);
  });

  test("the counter survives an app restart (it is stored, not in memory)", async () => {
    await setPin("123456");
    for (let i = 0; i < FREE_ATTEMPTS; i++) await checkPin("000000", 5_000);
    forgetVaultKey(); // simulate a fresh process
    const r = await checkPin("123456", 6_000);
    expect(r.ok).toBe(false);
    expect(r.lockedUntil).toBe(5_000 + 30_000);
  });
});

describe("PIN-bound wallet vault", () => {
  test("setting a PIN encrypts existing wallets and removes the plaintext copy", async () => {
    await registerWallet(SEED, "Main", 0);
    expect(mockSecure.get("beldex_wallets")).toContain(SEED.sec_spendKey_string);

    await setPin("123456");

    expect(mockSecure.has("beldex_wallets")).toBe(false);
    const everything = Array.from(mockSecure.values()).join("\n");
    expect(everything).not.toContain(SEED.sec_spendKey_string);
    expect(everything).not.toContain(SEED.mnemonic_string);
    expect(everything).not.toContain(ADDRESS);

    const wallets = await loadWallets();
    expect(wallets).toHaveLength(1);
    expect(wallets[0].sec_spendKey_string).toBe(SEED.sec_spendKey_string);
    expect(wallets[0].nettype).toBe(0);
  });

  test("a locked vault refuses to read instead of reporting 'no wallets'", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");
    forgetVaultKey();
    expect(isVaultUnlocked()).toBe(false);
    await expect(loadWallets()).rejects.toBeInstanceOf(VaultLockedError);
    // ...and so adding a wallet cannot overwrite the encrypted list.
    await expect(registerWallet({ ...SEED, address_string: "other" }, "X", 0)).rejects.toBeInstanceOf(
      VaultLockedError
    );
  });

  test("only the right PIN opens the vault", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");
    forgetVaultKey();
    expect((await checkPin("654321", 1)).ok).toBe(false);
    expect(isVaultUnlocked()).toBe(false);
    expect((await checkPin("123456", 2)).ok).toBe(true);
    expect(isVaultUnlocked()).toBe(true);
    expect(await loadWallets()).toHaveLength(1);
  });

  test("wallets added after the PIN is set are stored encrypted too", async () => {
    await setPin("123456");
    await registerWallet(SEED, "Main", 1);
    expect(mockSecure.has("beldex_wallets")).toBe(false);
    expect(Array.from(mockSecure.values()).join("\n")).not.toContain(SEED.sec_viewKey_string);
    forgetVaultKey();
    await checkPin("123456", 1);
    const wallets = await loadWallets();
    expect(wallets.map((w) => w.name)).toEqual(["Main"]);
    expect(wallets[0].nettype).toBe(1);
  });

  test("changing the PIN keeps the wallets; the old PIN stops working", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");
    await setPin("222222");
    forgetVaultKey();
    expect((await checkPin("123456", 1)).ok).toBe(false);
    expect((await checkPin("222222", 2)).ok).toBe(true);
    expect((await loadWallets())[0].mnemonic_string).toBe(SEED.mnemonic_string);
  });

  test("changing the PIN while the vault is locked changes nothing", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");
    forgetVaultKey();
    await expect(setPin("222222")).rejects.toBeInstanceOf(VaultLockedError);
    expect((await checkPin("123456", 1)).ok).toBe(true);
  });

  test("disabling the lock returns wallets to plain secure storage intact", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");
    await disableAppLock();
    expect(await vaultExists()).toBe(false);
    forgetVaultKey();
    const wallets = await loadWallets();
    expect(wallets[0].sec_spendKey_string).toBe(SEED.sec_spendKey_string);
    const state = await loadAppLockState();
    expect(state.lockEnabled).toBe(false);
    expect(state.hasPin).toBe(false);
  });

  test("biometric unlock works only while it is switched on", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");

    forgetVaultKey();
    expect(await unlockAfterBiometric()).toBe(false); // off: PIN required

    await checkPin("123456", 1);
    await setBiometricEnabled(true);
    forgetVaultKey();
    expect(await unlockAfterBiometric()).toBe(true);
    expect(await loadWallets()).toHaveLength(1);

    await setBiometricEnabled(false);
    forgetVaultKey();
    expect(await unlockAfterBiometric()).toBe(false);
  });

  test("biometric unlock passes straight through when there is no vault", async () => {
    expect(await unlockAfterBiometric()).toBe(true);
  });

  test("a storage failure while creating the vault leaves the wallets untouched", async () => {
    await registerWallet(SEED, "Main", 0);
    const before = mockSecure.get("beldex_wallets");
    mockFlags.failSecureRead = true;
    await expect(setPin("123456")).rejects.toThrow();
    mockFlags.failSecureRead = false;
    expect(mockSecure.get("beldex_wallets")).toBe(before);
    expect(await vaultExists()).toBe(false);
    expect((await loadAppLockState()).hasPin).toBe(false);
  });

  test("a PIN set before the vault existed is upgraded on the next correct entry", async () => {
    await registerWallet(SEED, "Main", 0);
    // Reproduce the old on-disk format: salt + PBKDF2(pin, salt, 100k) hash only.
    const salt = "00112233445566778899aabbccddeeff";
    const enc = new TextEncoder();
    const material = await crypto.subtle.importKey("raw", enc.encode("123456"), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" },
      material,
      256
    );
    const hash = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
    mockSecure.set("beldex_pin_salt", salt);
    mockSecure.set("beldex_pin_hash", hash);
    mockPrefs.set("beldex_lock_enabled", "true");

    expect((await loadAppLockState()).lockEnabled).toBe(true);
    expect((await checkPin("000000", 1)).ok).toBe(false);
    expect(await vaultExists()).toBe(false);

    expect((await checkPin("123456", 2)).ok).toBe(true);
    expect(await vaultExists()).toBe(true);
    expect(mockSecure.has("beldex_wallets")).toBe(false);
    // The old, cheaper-to-guess hash is gone once the vault verifies the PIN.
    expect(mockSecure.has("beldex_pin_hash")).toBe(false);
    expect(mockSecure.has("beldex_pin_salt")).toBe(false);
    forgetVaultKey();
    expect((await checkPin("123456", 3)).ok).toBe(true);
    expect((await loadWallets())[0].address_string).toBe(ADDRESS);
  });

  test("setting a PIN leaves no separate PIN hash beside the vault", async () => {
    await registerWallet(SEED, "Main", 0);
    await setPin("123456");
    expect(await vaultExists()).toBe(true);
    expect(mockSecure.has("beldex_pin_hash")).toBe(false);
    expect(mockSecure.has("beldex_pin_salt")).toBe(false);
    const state = await loadAppLockState();
    expect(state.hasPin).toBe(true);
    expect(state.lockEnabled).toBe(true);
    forgetVaultKey();
    expect((await checkPin("654321", 1)).ok).toBe(false);
    expect((await checkPin("123456", 2)).ok).toBe(true);
  });

  test("a vault means 'locked' even if the preference flag is gone", async () => {
    await setPin("123456");
    mockPrefs.clear(); // e.g. iOS reinstall: Keychain kept, preferences lost
    const state = await loadAppLockState();
    expect(state.hasPin).toBe(true);
    expect(state.lockEnabled).toBe(true);
  });
});

describe("saved wallets", () => {
  test("logging out forgets the active wallet but keeps it saved", async () => {
    const { active } = await registerWallet(SEED, "Main", 0);
    expect(await getActiveWalletId()).toBe(active.id);
    await clearActiveWalletId();
    expect(await getActiveWalletId()).toBeNull();
    expect(await loadWallets()).toHaveLength(1);
  });

  test("a wallet opens only on the network it was saved for", () => {
    const tagged = { address_string: ADDRESS, nettype: 0 };
    expect(walletFitsNetwork(tagged, 0)).toBe(true);
    expect(walletFitsNetwork(tagged, 1)).toBe(false);

    // Untagged (older) wallets are judged by decoding the address.
    const legacy = { address_string: ADDRESS };
    const mainnetOnly = (_a: string, n: number) => {
      if (n !== 0) throw new Error("Invalid address");
    };
    expect(walletFitsNetwork(legacy, 0, mainnetOnly)).toBe(true);
    expect(walletFitsNetwork(legacy, 1, mainnetOnly)).toBe(false);
    expect(walletFitsNetwork(legacy, 1)).toBe(true); // no decoder: unchanged behaviour
  });
});
