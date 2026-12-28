import React, { useCallback, useEffect } from "react";
import { Box, Typography, useTheme } from "@mui/material";
import LogoDark from "../../icons/LogoDark";
import LogoWhite from "../../icons/LogoWhite";
import PinPad from "../../components/pinPad/PinPad";
import { usePinEntry } from "../../components/pinPad/usePinEntry";
import { authenticateBiometric } from "../../services/biometric";
import { unlockAfterBiometric } from "../../services/appLockStorage";
import { useAppDispatch, useAppSelector } from "../../stores/hooks";
import { securitySelector, unlockApp } from "../../stores/features/securitySlice";

// Full-screen gate shown whenever the app is locked. Unlock via PIN, or via
// biometrics if the user enabled them.
export default function LockScreen() {
  const theme: any = useTheme();
  const dispatch = useAppDispatch();
  const security = useAppSelector(securitySelector);
  const canUseBiometric = security.biometricEnabled && security.biometryAvailable;

  // PIN entry with the shared attempt limit (growing waits after 5 misses).
  const { pin, setPin, error, disabled, hint, setMessage } = usePinEntry(
    true,
    () => dispatch(unlockApp()),
    "Enter your PIN"
  );

  const runBiometric = useCallback(async () => {
    if (!canUseBiometric) return;
    const result = await authenticateBiometric("Unlock your wallet");
    if (result.success) {
      // The saved wallets are encrypted under the PIN; a biometric match can
      // open them only through the stored key copy. Without one, ask for the PIN.
      if (await unlockAfterBiometric()) dispatch(unlockApp());
      else setMessage("Enter your PIN to unlock your wallets");
    } else if (result.reason === "error") {
      setMessage("Biometric unavailable - enter your PIN");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseBiometric, dispatch]);

  // Offer biometrics automatically on mount.
  useEffect(() => {
    runBiometric();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: (t) => t.zIndex.modal + 10,
        background: theme.palette.background.default,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflowY: "auto",
        padding: "24px",
        paddingBottom: "calc(24px + env(safe-area-inset-bottom))",
      }}
    >
      <Box sx={{ mb: 3 }}>
        {theme.palette.mode === "dark" ? (
          <LogoDark sx={{ width: "3.5em", height: "3.5em" }} />
        ) : (
          <LogoWhite sx={{ width: "3.5em", height: "3.5em" }} />
        )}
      </Box>
      <Typography
        component="h1"
        sx={{
          fontFamily: "'Michroma', 'Poppins', sans-serif",
          textTransform: "uppercase",
          letterSpacing: "1px",
          fontSize: "1.05rem",
          mb: 1,
        }}
      >
        Wallet Locked
      </Typography>
      <Typography
        sx={{
          color: error ? "#ff5c5c" : theme.palette.text.secondary,
          mb: 4,
          fontSize: "0.9rem",
          textAlign: "center",
          minHeight: "1.4em",
        }}
        aria-live="polite"
      >
        {hint}
      </Typography>

      <PinPad
        value={pin}
        onChange={setPin}
        error={error}
        disabled={disabled}
        onBiometric={canUseBiometric ? runBiometric : undefined}
      />
    </Box>
  );
}
