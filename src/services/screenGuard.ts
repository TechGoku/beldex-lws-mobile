import { Capacitor, registerPlugin } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";

// "Screen protection": on Android, blocks screenshots / screen recording and
// blanks the app in the recent-apps switcher (FLAG_SECURE, via the native
// ScreenGuard plugin). On iOS the app delegate covers the window while the app
// is in the switcher and reads the same stored setting; iOS offers no way to
// refuse screenshots. On by default - a wallet shows seeds and balances.

interface ScreenGuardNative {
  set(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
}

const ScreenGuard = registerPlugin<ScreenGuardNative>("ScreenGuard");

// Read natively on iOS as "CapacitorStorage.beldex_screen_guard" - keep in step
// with ios/App/App/AppDelegate.swift.
const SCREEN_GUARD_KEY = "beldex_screen_guard";

export async function isScreenGuardEnabled(): Promise<boolean> {
  try {
    const { value } = await Preferences.get({ key: SCREEN_GUARD_KEY });
    return value !== "false";
  } catch {
    return true;
  }
}

async function applyToNative(enabled: boolean): Promise<void> {
  if (Capacitor.getPlatform() !== "android") return;
  try {
    await ScreenGuard.set({ enabled });
  } catch (e) {
    console.error("[ScreenGuard] failed to apply:", (e as Error)?.message);
  }
}

export async function setScreenGuardEnabled(enabled: boolean): Promise<void> {
  await Preferences.set({ key: SCREEN_GUARD_KEY, value: String(enabled) });
  await applyToNative(enabled);
}

// Called once at startup. The native side already starts protected, so this
// only has work to do when the user switched protection off.
export async function applyScreenGuardFromStorage(): Promise<void> {
  if (!(await isScreenGuardEnabled())) await applyToNative(false);
}
