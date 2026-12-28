import { useEffect, useState } from "react";
import { PIN_LENGTH } from "./PinPad";
import { checkPin, getPinAttemptState } from "../../services/appLockStorage";
import { hapticError, hapticSuccess } from "../../services/haptics";

function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

// Shared PIN-entry behaviour for every screen that asks for the app-lock PIN
// (lock screen, transaction confirmation, security changes, seed reveal):
// verifies once six digits are in, shakes on a wrong entry, and enforces the
// attempt limit with a visible countdown while entry is refused.
export function usePinEntry(active: boolean, onSuccess: () => void, idleHint: string) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Fresh state each time the prompt opens, including any wait already in
  // force from an earlier screen or a previous launch.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setPin("");
    setError(false);
    setChecking(false);
    setMessage("");
    setNow(Date.now());
    getPinAttemptState().then((state) => {
      if (!cancelled) setLockedUntil(state.lockedUntil);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  // Tick the countdown only while a wait is in force.
  useEffect(() => {
    if (!active || lockedUntil <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [active, lockedUntil]);

  const waitSeconds = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const lockedOut = waitSeconds > 0;

  useEffect(() => {
    if (!active || lockedOut || pin.length !== PIN_LENGTH || checking) return;
    let cancelled = false;
    setChecking(true);
    checkPin(pin).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        hapticSuccess();
        onSuccess();
        return;
      }
      hapticError();
      setError(true);
      setLockedUntil(result.lockedUntil);
      setNow(Date.now());
      setMessage(
        result.lockedUntil
          ? ""
          : result.attemptsLeft === 1
          ? "Incorrect PIN - 1 attempt left before a wait"
          : result.attemptsLeft <= 2
          ? `Incorrect PIN - ${result.attemptsLeft} attempts left before a wait`
          : "Incorrect PIN, try again"
      );
      window.setTimeout(() => {
        if (cancelled) return;
        setPin("");
        setError(false);
        setChecking(false);
      }, 600);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, active, lockedOut]);

  const hint = lockedOut
    ? `Too many wrong attempts. Try again in ${formatWait(waitSeconds)}`
    : message || idleHint;

  return {
    pin,
    setPin,
    error: error || lockedOut,
    disabled: checking || lockedOut,
    lockedOut,
    hint,
    setMessage,
  };
}
