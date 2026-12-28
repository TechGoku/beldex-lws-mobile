import { Preferences } from "@capacitor/preferences";
import { getSecure, setSecure, removeSecure } from "./secureStore";
import {
  createVaultFromPlaintext,
  dissolveVault,
  isVaultUnlocked,
  rewrapVault,
  setBiometricSlot,
  unlockVaultWithBiometricSlot,
  unlockVaultWithPin,
  vaultExists,
  VaultLockedError,
} from "./keyVault";

// App-lock persistence. The PIN itself is never stored. It is checked by
// trying to open the PIN-encrypted wallet vault (keyVault.ts), which lives in
// hardware-backed SECURE storage. Installs from before the vault kept a salt
// plus PBKDF2(pin, salt, 100k) hash instead; that hash is still understood so
// those PINs keep working, and is deleted the first time the PIN is entered.
// The non-secret flags (enabled, biometric, auto-lock) stay in Preferences.

const PIN_HASH_KEY = "beldex_pin_hash";
const PIN_SALT_KEY = "beldex_pin_salt";
const LOCK_ENABLED_KEY = "beldex_lock_enabled";
const BIOMETRIC_ENABLED_KEY = "beldex_biometric_enabled";
const AUTOLOCK_KEY = "beldex_autolock_seconds";
// Wrong-PIN bookkeeping. Kept in secure storage so it survives a restart and
// cannot be reset by editing the plaintext preferences file.
const FAILED_ATTEMPTS_KEY = "beldex_pin_failed_attempts";
const LOCKED_UNTIL_KEY = "beldex_pin_locked_until";

// A 6-digit PIN has only a million values, so unlimited guessing defeats it.
// The first FREE_ATTEMPTS wrong entries cost nothing; every one after that
// forces a wait that grows with each further failure.
export const FREE_ATTEMPTS = 5;
const LOCKOUT_STEPS_SECONDS = [30, 60, 300, 900, 3600];

// Wait (seconds) imposed after the given number of consecutive failures.
export function lockoutSecondsFor(failures: number): number {
  if (failures < FREE_ATTEMPTS) return 0;
  const step = Math.min(failures - FREE_ATTEMPTS, LOCKOUT_STEPS_SECONDS.length - 1);
  return LOCKOUT_STEPS_SECONDS[step];
}

// 0 = lock immediately on background only (no idle timer); a positive value is
// the idle timeout in seconds; the UI maps a large sentinel to "Never".
export const AUTOLOCK_NEVER = 0;
const AUTOLOCK_DEFAULT = 60;
const PBKDF2_ITERATIONS = 100000;

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return toHex(bits);
}

// Remove any PIN hash left in plaintext Preferences by older versions.
async function cleanupLegacyPin(): Promise<void> {
  await Preferences.remove({ key: PIN_HASH_KEY });
  await Preferences.remove({ key: PIN_SALT_KEY });
}

export interface AppLockState {
  lockEnabled: boolean;
  hasPin: boolean;
  biometricEnabled: boolean;
  autoLockSeconds: number;
}

export async function loadAppLockState(): Promise<AppLockState> {
  await cleanupLegacyPin();
  const [enabled, biometric, autolock, secureHash, vault] = await Promise.all([
    Preferences.get({ key: LOCK_ENABLED_KEY }),
    Preferences.get({ key: BIOMETRIC_ENABLED_KEY }),
    Preferences.get({ key: AUTOLOCK_KEY }),
    getSecure(PIN_HASH_KEY),
    vaultExists().catch(() => false),
  ]);
  const parsedAutolock = autolock.value != null ? parseInt(autolock.value, 10) : NaN;
  const hasPin = !!secureHash || vault;
  return {
    // Only consider the lock enabled if a PIN actually exists in secure storage.
    // A PIN-encrypted wallet vault always means "locked", even if the plain
    // preference flag was lost (e.g. iOS keeps the Keychain across a reinstall
    // but not the preferences) - the wallets cannot be read without the PIN.
    lockEnabled: hasPin && (enabled.value === "true" || vault),
    hasPin,
    biometricEnabled: biometric.value === "true",
    autoLockSeconds: Number.isFinite(parsedAutolock) ? parsedAutolock : AUTOLOCK_DEFAULT,
  };
}

export async function setAutoLockSeconds(seconds: number): Promise<void> {
  await Preferences.set({ key: AUTOLOCK_KEY, value: String(seconds) });
}

export async function setPin(pin: string): Promise<void> {
  // Bind the saved wallets to the PIN first. If this fails nothing else has
  // changed, so the previous PIN (or the absence of one) still stands.
  if (await vaultExists()) {
    if (!isVaultUnlocked()) throw new VaultLockedError();
    await rewrapVault(pin);
  } else {
    await createVaultFromPlaintext(pin);
    const { value } = await Preferences.get({ key: BIOMETRIC_ENABLED_KEY });
    if (value === "true") await setBiometricSlot(true);
  }
  // The vault is now the only thing a PIN is checked against. A separate PIN
  // hash would be a second, cheaper way to test guesses (100k rounds against
  // the vault's 600k), so none is kept.
  await dropPinHash();
  await Preferences.set({ key: LOCK_ENABLED_KEY, value: "true" });
  await clearPinAttempts();
}

async function dropPinHash(): Promise<void> {
  await Promise.all([removeSecure(PIN_HASH_KEY), removeSecure(PIN_SALT_KEY)]);
}

export interface PinAttemptState {
  failures: number;
  // Epoch ms until which PIN entry is refused; 0 when not locked out.
  lockedUntil: number;
}

export async function getPinAttemptState(): Promise<PinAttemptState> {
  const [failed, until] = await Promise.all([
    getSecure(FAILED_ATTEMPTS_KEY),
    getSecure(LOCKED_UNTIL_KEY),
  ]);
  const failures = parseInt(failed || "0", 10);
  const lockedUntil = parseInt(until || "0", 10);
  return {
    failures: Number.isFinite(failures) && failures > 0 ? failures : 0,
    lockedUntil: Number.isFinite(lockedUntil) && lockedUntil > 0 ? lockedUntil : 0,
  };
}

async function clearPinAttempts(): Promise<void> {
  await Promise.all([removeSecure(FAILED_ATTEMPTS_KEY), removeSecure(LOCKED_UNTIL_KEY)]);
}

export interface PinCheckResult {
  ok: boolean;
  // Epoch ms until which further attempts are refused; 0 when none.
  lockedUntil: number;
  // Wrong entries still allowed before a wait is imposed.
  attemptsLeft: number;
}

// The only way UI code should test a PIN: it enforces the attempt limit.
// While locked out the PIN is not even hashed, so a correct guess during the
// wait tells an attacker nothing.
export async function checkPin(pin: string, now: number = Date.now()): Promise<PinCheckResult> {
  const state = await getPinAttemptState();
  if (state.lockedUntil > now) {
    return { ok: false, lockedUntil: state.lockedUntil, attemptsLeft: 0 };
  }
  if (await verifyPin(pin)) {
    await clearPinAttempts();
    return { ok: true, lockedUntil: 0, attemptsLeft: FREE_ATTEMPTS };
  }
  const failures = state.failures + 1;
  const waitSeconds = lockoutSecondsFor(failures);
  const lockedUntil = waitSeconds > 0 ? now + waitSeconds * 1000 : 0;
  await setSecure(FAILED_ATTEMPTS_KEY, String(failures));
  if (lockedUntil) await setSecure(LOCKED_UNTIL_KEY, String(lockedUntil));
  else await removeSecure(LOCKED_UNTIL_KEY);
  return { ok: false, lockedUntil, attemptsLeft: Math.max(0, FREE_ATTEMPTS - failures) };
}

// Raw comparison with no attempt limit - use checkPin() from UI code.
// When the wallet vault exists it is the single source of truth: the PIN is
// right exactly when it unwraps the vault key (which also unlocks the vault
// for this session). The stored hash is only consulted for installs that set a
// PIN before the vault existed; those are upgraded on their next correct entry.
export async function verifyPin(pin: string): Promise<boolean> {
  if (await vaultExists()) return unlockVaultWithPin(pin);
  const ok = await verifyPinHash(pin);
  if (ok) {
    try {
      await createVaultFromPlaintext(pin);
      const { value } = await Preferences.get({ key: BIOMETRIC_ENABLED_KEY });
      if (value === "true") await setBiometricSlot(true);
      // Upgraded: from here the vault verifies the PIN, so the old hash goes.
      await dropPinHash();
    } catch (e) {
      // Upgrade is best-effort: the wallets stay readable as before and the
      // next correct PIN entry tries again.
      console.error("[AppLock] could not move wallets into the PIN vault:", (e as Error)?.message);
    }
  }
  return ok;
}

async function verifyPinHash(pin: string): Promise<boolean> {
  const [salt, hash] = await Promise.all([
    getSecure(PIN_SALT_KEY),
    getSecure(PIN_HASH_KEY),
  ]);
  if (!salt || !hash) return false;
  const candidate = await hashPin(pin, salt);
  // Constant-time-ish compare (lengths are fixed hex strings).
  if (candidate.length !== hash.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) diff |= candidate.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  // Keep (or remove) the copy of the vault key that biometric unlock needs.
  await setBiometricSlot(enabled);
  await Preferences.set({ key: BIOMETRIC_ENABLED_KEY, value: String(enabled) });
}

// Call after a successful biometric match on the lock screen. False means the
// wallets are PIN-encrypted and no biometric copy of the key exists, so the
// PIN must be entered instead.
export async function unlockAfterBiometric(): Promise<boolean> {
  try {
    if (!(await vaultExists())) return true;
    return await unlockVaultWithBiometricSlot();
  } catch {
    return false;
  }
}

// Fully disable the lock: clears PIN, salt, and both flags.
export async function disableAppLock(): Promise<void> {
  // Decrypt the wallets back to plain secure storage BEFORE dropping the PIN;
  // if that fails this throws and the lock stays on with nothing lost.
  await dissolveVault();
  await Promise.all([
    removeSecure(PIN_HASH_KEY),
    removeSecure(PIN_SALT_KEY),
    clearPinAttempts(),
    Preferences.set({ key: LOCK_ENABLED_KEY, value: "false" }),
    Preferences.set({ key: BIOMETRIC_ENABLED_KEY, value: "false" }),
  ]);
}
