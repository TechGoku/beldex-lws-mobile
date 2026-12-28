import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { removeSecure, setSecure } from "./secureStore";

// PIN-bound encryption for the saved wallets ("the vault").
//
// Without this, saved wallets sit in Keystore/Keychain-backed secure storage
// and the PIN is only a screen in front of them: anything that can read the
// app's secure storage gets the keys without knowing the PIN. With the vault,
// the wallet list is stored only as AES-256-GCM ciphertext under a random
// 256-bit data key, and that data key is itself stored only wrapped under a
// key derived from the PIN (PBKDF2-HMAC-SHA256). Reading the wallets therefore
// needs BOTH the device's secure storage AND the PIN.
//
// AES-256 and SHA-256 are symmetric primitives, so this layer is not weakened
// in any practical way by quantum computers (Grover's algorithm leaves ~128
// bits of strength). Honest limit: a 6-digit PIN has only a million values, so
// the PIN-derived key is as strong as the device's secure storage plus the
// attempt limit make it - not as strong as a 256-bit secret on its own.
//
// Biometric unlock: a fingerprint/face match yields no PIN to derive the key
// from, and the secure-storage plugin cannot release a key only after a
// biometric match. So while the user has biometric unlock switched ON, a copy
// of the data key is kept in secure storage ("biometric slot"). That is the
// same protection the wallets had before the vault existed; switching
// biometric unlock off removes the copy and makes the PIN mandatory.

export const PLAINTEXT_WALLETS_KEY = "beldex_wallets";
const VAULT_META_KEY = "beldex_vault_meta";
const VAULT_DATA_KEY = "beldex_vault_data";
const VAULT_BIOMETRIC_SLOT_KEY = "beldex_vault_bio_key";

const VAULT_VERSION = 1;
export const VAULT_PBKDF2_ITERATIONS = 600000;
const AAD = new TextEncoder().encode("beldex-wallet-vault-v1");

export class VaultLockedError extends Error {
  constructor() {
    super("Wallet vault is locked");
    this.name = "VaultLockedError";
  }
}

interface VaultMeta {
  v: number;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string; // hex
  wrapIv: string; // hex
  wrappedKey: string; // hex, AES-GCM(KEK, data key)
}

interface VaultData {
  v: number;
  iv: string; // hex
  ct: string; // hex, AES-GCM(data key, wallets JSON)
}

// Raw data key for this app session; null until the user unlocks.
let sessionKey: Uint8Array | null = null;

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < view.length; i++) out += view[i].toString(16).padStart(2, "0");
  return out;
}

function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error("bad hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function randomBytes(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

// Reads that must tell "nothing stored" (null) apart from "storage failed"
// (throws). Migration decisions depend on that difference: treating a failed
// read as "no wallets" would create an empty vault over real data.
async function readStrict(key: string): Promise<string | null> {
  return SecureStorage.getItem(key);
}

async function deriveKek(pin: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function wrapDataKey(pin: string, dataKey: Uint8Array): Promise<VaultMeta> {
  const salt = randomBytes(16);
  const wrapIv = randomBytes(12);
  const kek = await deriveKek(pin, salt, VAULT_PBKDF2_ITERATIONS);
  const wrapped = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: wrapIv, additionalData: AAD },
    kek,
    dataKey
  );
  return {
    v: VAULT_VERSION,
    kdf: "PBKDF2-SHA256",
    iterations: VAULT_PBKDF2_ITERATIONS,
    salt: toHex(salt),
    wrapIv: toHex(wrapIv),
    wrappedKey: toHex(wrapped),
  };
}

async function encryptPayload(dataKey: Uint8Array, plaintext: string): Promise<VaultData> {
  const iv = randomBytes(12);
  const key = await importDataKey(dataKey);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: AAD },
    key,
    new TextEncoder().encode(plaintext)
  );
  return { v: VAULT_VERSION, iv: toHex(iv), ct: toHex(ct) };
}

async function decryptPayload(dataKey: Uint8Array, data: VaultData): Promise<string> {
  const key = await importDataKey(dataKey);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromHex(data.iv), additionalData: AAD },
    key,
    fromHex(data.ct)
  );
  return new TextDecoder().decode(plain);
}

async function readMeta(): Promise<VaultMeta | null> {
  const raw = await readStrict(VAULT_META_KEY);
  if (!raw) return null;
  const meta = JSON.parse(raw) as VaultMeta;
  if (!meta || meta.v !== VAULT_VERSION || !meta.salt || !meta.wrapIv || !meta.wrappedKey) {
    throw new Error("Unsupported wallet vault format");
  }
  return meta;
}

export async function vaultExists(): Promise<boolean> {
  return !!(await readStrict(VAULT_META_KEY));
}

export function isVaultUnlocked(): boolean {
  return sessionKey !== null;
}

// Forget the data key held in memory (tests, and any future "lock hard" path).
export function forgetVaultKey(): void {
  sessionKey = null;
}

// Try a PIN against the vault. A correct PIN unwraps the data key (AES-GCM
// authenticates it, so a wrong PIN can never yield a usable key) and leaves
// the vault unlocked for this session.
export async function unlockVaultWithPin(pin: string): Promise<boolean> {
  const meta = await readMeta();
  if (!meta) return false;
  try {
    const kek = await deriveKek(pin, fromHex(meta.salt), meta.iterations);
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromHex(meta.wrapIv), additionalData: AAD },
      kek,
      fromHex(meta.wrappedKey)
    );
    sessionKey = new Uint8Array(raw);
    return true;
  } catch {
    return false;
  }
}

// Unlock after a successful biometric match, using the stored copy of the data
// key. Returns false when no copy exists (biometric unlock is off) - the
// caller must then ask for the PIN.
export async function unlockVaultWithBiometricSlot(): Promise<boolean> {
  if (sessionKey) return true;
  const slot = await readStrict(VAULT_BIOMETRIC_SLOT_KEY);
  if (!slot) return false;
  try {
    const candidate = fromHex(slot);
    // Prove the copy really opens the vault before trusting it.
    const rawData = await readStrict(VAULT_DATA_KEY);
    if (rawData) await decryptPayload(candidate, JSON.parse(rawData));
    sessionKey = candidate;
    return true;
  } catch {
    return false;
  }
}

export async function setBiometricSlot(enabled: boolean): Promise<void> {
  if (!enabled) {
    await removeSecure(VAULT_BIOMETRIC_SLOT_KEY);
    return;
  }
  if (!(await vaultExists())) return;
  if (!sessionKey) throw new VaultLockedError();
  await setSecure(VAULT_BIOMETRIC_SLOT_KEY, toHex(sessionKey));
}

export async function readVault(): Promise<string> {
  if (!sessionKey) throw new VaultLockedError();
  const raw = await readStrict(VAULT_DATA_KEY);
  if (!raw) return "[]";
  return decryptPayload(sessionKey, JSON.parse(raw));
}

export async function writeVault(plaintext: string): Promise<void> {
  if (!sessionKey) throw new VaultLockedError();
  const data = await encryptPayload(sessionKey, plaintext);
  await setSecure(VAULT_DATA_KEY, JSON.stringify(data));
}

// Move the plaintext wallet list into a new vault protected by `pin`.
// Ordering is what makes this safe against a crash or a failed write: the
// plaintext copy is deleted only after the vault has been written, read back
// and decrypted to exactly the same content.
export async function createVaultFromPlaintext(pin: string): Promise<void> {
  if (await vaultExists()) throw new Error("Wallet vault already exists");
  const plaintext = (await readStrict(PLAINTEXT_WALLETS_KEY)) ?? "[]";
  const dataKey = randomBytes(32);
  const data = await encryptPayload(dataKey, plaintext);
  const meta = await wrapDataKey(pin, dataKey);
  await setSecure(VAULT_DATA_KEY, JSON.stringify(data));
  await setSecure(VAULT_META_KEY, JSON.stringify(meta));

  sessionKey = null;
  const reopened = await unlockVaultWithPin(pin);
  const roundTrip = reopened ? await readVault() : null;
  if (roundTrip !== plaintext) {
    // Leave the plaintext copy in place and remove the half-made vault.
    sessionKey = null;
    await removeSecure(VAULT_META_KEY);
    await removeSecure(VAULT_DATA_KEY);
    throw new Error("Wallet vault verification failed - wallets left unchanged");
  }
  await removeSecure(PLAINTEXT_WALLETS_KEY);
}

// Change the PIN: the data key (and so the encrypted wallets) stay the same,
// only its wrapping changes. One storage write, so it cannot be left half done.
export async function rewrapVault(newPin: string): Promise<void> {
  if (!sessionKey) throw new VaultLockedError();
  const meta = await wrapDataKey(newPin, sessionKey);
  await setSecure(VAULT_META_KEY, JSON.stringify(meta));
}

// Remove the vault (app lock switched off): wallets go back to plain secure
// storage, exactly as before the vault existed. The vault is deleted only
// after the plaintext copy has been written and read back intact.
export async function dissolveVault(): Promise<void> {
  if (!(await vaultExists())) return;
  const plaintext = await readVault();
  await setSecure(PLAINTEXT_WALLETS_KEY, plaintext);
  if ((await readStrict(PLAINTEXT_WALLETS_KEY)) !== plaintext) {
    throw new Error("Could not restore wallets from the vault - lock left on");
  }
  await removeSecure(VAULT_BIOMETRIC_SLOT_KEY);
  await removeSecure(VAULT_META_KEY);
  await removeSecure(VAULT_DATA_KEY);
  sessionKey = null;
}
