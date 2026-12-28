import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

// Small touch feedback for the moments that matter: a keypad press, a wrong
// PIN, a completed send. No-ops in the browser, and never throws - feedback
// must not be able to break the action it accompanies.

const native = () => Capacitor.isNativePlatform();

export function hapticTap(): void {
  if (!native()) return;
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}

export function hapticSuccess(): void {
  if (!native()) return;
  Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
}

export function hapticError(): void {
  if (!native()) return;
  Haptics.notification({ type: NotificationType.Error }).catch(() => undefined);
}
