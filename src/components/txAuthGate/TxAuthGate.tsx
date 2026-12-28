import React, { useCallback, useEffect } from "react";
import { Box, Button, Modal, Typography, useTheme } from "@mui/material";
import PinPad from "../pinPad/PinPad";
import { usePinEntry } from "../pinPad/usePinEntry";
import { authenticateBiometric } from "../../services/biometric";
import { useSelector } from "react-redux";
import { rf } from "../../utils/responsiveFont";

interface TxAuthGateProps {
  open: boolean;
  // Called exactly once per open: true = authenticated, false = canceled/failed.
  onResult: (ok: boolean) => void;
  // Heading and prompts; default to the transaction-confirmation wording.
  title?: string;
  pinHint?: string;
  biometricReason?: string;
  // Require the app-lock PIN itself - no biometric shortcut. Used for changes
  // to the lock (disable / change PIN), where a borrowed unlocked phone or a
  // sleeping owner's finger must not be enough.
  pinOnly?: boolean;
}

// Authentication gate shown before a sensitive action: signing a transaction,
// revealing the recovery seed, or changing the app lock. Reuses the app-lock
// credentials: biometrics when enabled (or when the device has them and no PIN
// is set), and the app-lock PIN otherwise. PIN entry goes through the shared
// attempt limit, so this prompt cannot be used to guess the PIN freely.
export default function TxAuthGate({
  open,
  onResult,
  title = "Confirm transaction",
  pinHint = "Enter your PIN to confirm",
  biometricReason = "Confirm sending funds",
  pinOnly = false,
}: TxAuthGateProps) {
  const theme: any = useTheme();
  const security = useSelector((state: any) => state.securityReducer);
  const hasPin: boolean = !!security?.hasPin;
  const biometryAvailable: boolean = !!security?.biometryAvailable;
  // For confirming a spend, any enrolled biometric is acceptable even if the
  // user hasn't switched it on for app unlock — the device verifies identity.
  const canUseBiometric =
    !pinOnly && biometryAvailable && (security?.biometricEnabled || !hasPin);

  const { pin, setPin, error, disabled, hint, setMessage } = usePinEntry(
    open && hasPin,
    () => onResult(true),
    hasPin ? pinHint : "Verify to confirm"
  );

  const runBiometric = useCallback(async () => {
    const result = await authenticateBiometric(biometricReason);
    if (result.success) {
      onResult(true);
    } else if (result.reason === "error") {
      setMessage(
        hasPin
          ? "Biometric unavailable - enter your PIN"
          : "Biometric verification failed"
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPin, onResult, biometricReason]);

  // Offer biometrics automatically when the gate opens.
  useEffect(() => {
    if (open && canUseBiometric) runBiometric();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Modal open={open} onClose={() => onResult(false)}>
      <Box
        sx={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: 340,
          maxWidth: "92vw",
          maxHeight: "94vh",
          overflowY: "auto",
          bgcolor: theme.palette.background.paper,
          border: `1px solid ${theme.palette.divider}`,
          borderRadius: "0px",
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <Typography
          sx={{
            fontFamily: "'Michroma', 'Poppins', sans-serif",
            textTransform: "uppercase",
            letterSpacing: "1px",
            fontSize: rf(15),
            mb: 1,
            textAlign: "center",
          }}
        >
          {title}
        </Typography>
        <Typography
          aria-live="polite"
          sx={{
            color: error ? theme.palette.error.main : theme.palette.text.secondary,
            fontSize: "0.85rem",
            mb: 3,
            textAlign: "center",
            minHeight: "1.4em",
          }}
        >
          {hint}
        </Typography>

        {hasPin ? (
          <PinPad
            value={pin}
            onChange={setPin}
            error={error}
            disabled={disabled}
            onBiometric={canUseBiometric ? runBiometric : undefined}
          />
        ) : (
          <Button variant="contained" color="primary" fullWidth onClick={runBiometric}>
            Verify with biometrics
          </Button>
        )}

        <Button
          variant="outlined"
          fullWidth
          sx={{ mt: 2 }}
          onClick={() => onResult(false)}
        >
          Cancel
        </Button>
      </Box>
    </Modal>
  );
}
