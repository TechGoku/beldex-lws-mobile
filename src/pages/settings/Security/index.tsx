import React, { useEffect, useRef, useState } from "react";
import {
  Box,
  Typography,
  Switch,
  Modal,
  Button,
  Select,
  MenuItem,
  useTheme,
  useMediaQuery,
} from "@mui/material";
import BackButton from "../../../components/backButton/BackButton";
import FingerprintIcon from "@mui/icons-material/Fingerprint";
import PinOutlinedIcon from "@mui/icons-material/PinOutlined";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import TimerOutlinedIcon from "@mui/icons-material/TimerOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import { useNavigate } from "react-router-dom";
import PinSetup from "./PinSetup";
import ToastMsg, { ToastMsgRef } from "../../../components/snackbar/ToastMsg";
import { useAppDispatch, useAppSelector } from "../../../stores/hooks";
import {
  securitySelector,
  initSecurity,
  refreshSecurity,
  toggleBiometric,
  disableLock,
  pinConfigured,
  setAutoLock,
} from "../../../stores/features/securitySlice";
import { authenticateBiometric } from "../../../services/biometric";
import TxAuthGate from "../../../components/txAuthGate/TxAuthGate";
import ScreenshotMonitorOutlinedIcon from "@mui/icons-material/ScreenshotMonitorOutlined";
import { isScreenGuardEnabled, setScreenGuardEnabled } from "../../../services/screenGuard";

const AUTO_LOCK_OPTIONS = [
  { value: 0, label: "Only on exit" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 300, label: "5 minutes" },
  { value: 900, label: "15 minutes" },
];

export default function SecuritySettings() {
  const theme: any = useTheme();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const isMobileMode = useMediaQuery(theme.breakpoints.down("sm"));
  const security = useAppSelector(securitySelector);
  const toastRef = useRef<ToastMsgRef>(null);

  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const [screenGuard, setScreenGuard] = useState(true);

  useEffect(() => {
    isScreenGuardEnabled().then(setScreenGuard);
  }, []);

  const handleScreenGuardToggle = async (checked: boolean) => {
    setScreenGuard(checked);
    await setScreenGuardEnabled(checked);
    toast(checked ? "Screen protection on" : "Screen protection off");
  };
  // Turning the lock off or replacing the PIN first asks for the CURRENT PIN,
  // so someone holding an already-unlocked phone cannot remove the lock.
  const [pinGateFor, setPinGateFor] = useState<null | "disable" | "change">(null);

  const handlePinGateResult = (ok: boolean) => {
    const purpose = pinGateFor;
    setPinGateFor(null);
    if (!ok) return;
    if (purpose === "disable") setConfirmDisableOpen(true);
    if (purpose === "change") setPinSetupOpen(true);
  };

  useEffect(() => {
    if (!security.loaded) dispatch(initSecurity());
  }, [security.loaded, dispatch]);

  const toast = (msg: string, ok = true) => toastRef.current?.showAlert(msg, ok ? "success" : "error");

  const handleLockToggle = (checked: boolean) => {
    if (checked) {
      setPinSetupOpen(true);
    } else {
      setPinGateFor("disable");
    }
  };

  const handlePinSetupDone = () => {
    setPinSetupOpen(false);
    dispatch(pinConfigured());
    dispatch(refreshSecurity());
    toast("App lock enabled");
  };

  const handleDisable = async () => {
    try {
      await dispatch(disableLock()).unwrap();
      toast("App lock disabled");
    } catch {
      // Nothing was removed: the wallets are still PIN-encrypted.
      toast("Couldn't disable App Lock - nothing was changed", false);
    }
    setConfirmDisableOpen(false);
  };

  const handleBiometricToggle = async (checked: boolean) => {
    if (checked) {
      // Verify the user actually owns the biometric before enabling.
      const result = await authenticateBiometric("Confirm to enable biometric unlock");
      if (!result.success) {
        toast("Biometric not enabled", false);
        return;
      }
    }
    try {
      await dispatch(toggleBiometric(checked)).unwrap();
      toast(checked ? "Biometric unlock enabled" : "Biometric unlock disabled");
    } catch {
      toast("Couldn't change biometric unlock", false);
    }
  };

  const rowSx = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    minHeight: "64px",
    padding: "10px 0",
    borderBottom: (t: any) => `1px solid ${t.palette.divider}`,
  };
  const rowTitleSx = { fontWeight: 700, fontSize: "0.9rem" };

  const modalStyle = {
    position: "absolute" as const,
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    width: isMobileMode ? 320 : 440,
    maxWidth: "92vw",
    bgcolor: theme.palette.background.paper,
    boxShadow: 24,
    p: 4,
    borderRadius: "0px",
  };

  return (
    <Box
      className="appWrapper"
      sx={{
        minWidth: isMobileMode ? "100%" : "calc(100% - 250px)",
        background: isMobileMode ? "unset" : theme.palette.background.paper,
        borderRadius: "0px",
      }}
    >
      <Box sx={{ padding: isMobileMode ? "0" : "25px" }}>
        <BackButton onClick={() => navigate(-1)} />

        <Box sx={{ maxWidth: 560, mx: "auto", mt: isMobileMode ? 2.5 : 4 }}>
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
            Security
          </Typography>
          <Typography sx={{ color: theme.palette.text.secondary, fontSize: "0.8rem", lineHeight: 1.5, mb: 2 }}>
            Protect access to your wallet with a PIN and biometrics.
          </Typography>

          <Box
            sx={{
              backgroundColor: theme.palette.background.paper,
              border: `1px solid ${theme.palette.divider}`,
              padding: "0 14px",
            }}
          >

          {/* App lock */}
          <Box sx={rowSx}>
            <Box display="flex" alignItems="center" gap={2}>
              <PinOutlinedIcon sx={{ color: "#3ec745" }} />
              <Box>
                <Typography sx={rowTitleSx}>App Lock (PIN)</Typography>
                <Typography sx={{ color: theme.palette.text.secondary, fontSize: "0.75rem", lineHeight: 1.45 }}>
                  Require a 6-digit PIN to open the app
                </Typography>
              </Box>
            </Box>
            <Switch
              checked={security.lockEnabled}
              onChange={(e) => handleLockToggle(e.target.checked)}
              inputProps={{ "aria-label": "App lock" }}
            />
          </Box>

          {/* Change PIN */}
          {security.lockEnabled && (
            <Box sx={rowSx}>
              <Box display="flex" alignItems="center" gap={2}>
                <KeyOutlinedIcon sx={{ color: "#3ec745" }} />
                <Box>
                  <Typography sx={rowTitleSx}>Change PIN</Typography>
                  <Typography sx={{ color: theme.palette.text.secondary, fontSize: "0.75rem", lineHeight: 1.45 }}>
                    Asks for your current PIN first
                  </Typography>
                </Box>
              </Box>
              <Button
                variant="outlined"
                sx={{ borderRadius: "0px", minHeight: "40px", flexShrink: 0 }}
                onClick={() => setPinGateFor("change")}
              >
                Change
              </Button>
            </Box>
          )}

          {/* Biometric */}
          <Box sx={{ ...rowSx, opacity: security.lockEnabled && security.biometryAvailable ? 1 : 0.5 }}>
            <Box display="flex" alignItems="center" gap={2}>
              <FingerprintIcon sx={{ color: "#3ec745" }} />
              <Box>
                <Typography sx={rowTitleSx}>{security.biometryLabel} Unlock</Typography>
                <Typography sx={{ color: theme.palette.text.secondary, fontSize: "0.75rem", lineHeight: 1.45 }}>
                  {!security.biometryAvailable
                    ? "No biometrics enrolled on this device"
                    : !security.lockEnabled
                    ? "Enable App Lock first"
                    : `Unlock with ${security.biometryLabel}`}
                </Typography>
              </Box>
            </Box>
            <Switch
              checked={security.biometricEnabled}
              disabled={!security.lockEnabled || !security.biometryAvailable}
              onChange={(e) => handleBiometricToggle(e.target.checked)}
              inputProps={{ "aria-label": `${security.biometryLabel} unlock` }}
            />
          </Box>

          {/* Auto-lock timeout */}
          <Box sx={{ ...rowSx, opacity: security.lockEnabled ? 1 : 0.5 }}>
            <Box display="flex" alignItems="center" gap={2} sx={{ minWidth: 0 }}>
              <TimerOutlinedIcon sx={{ color: "#3ec745" }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={rowTitleSx}>Auto-Lock</Typography>
                <Typography sx={{ color: theme.palette.text.secondary, fontSize: "0.75rem", lineHeight: 1.45 }}>
                  Lock when idle, on any screen
                </Typography>
              </Box>
            </Box>
            <Select
              size="small"
              variant="standard"
              disableUnderline
              disabled={!security.lockEnabled}
              IconComponent={KeyboardArrowDownIcon}
              value={security.autoLockSeconds}
              onChange={(e) => dispatch(setAutoLock(Number(e.target.value)))}
              sx={{
                minWidth: 0,
                flexShrink: 0,
                px: 1.25,
                py: 0.5,
                minHeight: "40px",
                fontSize: "0.85rem",
                borderRadius: "0px",
                color: theme.palette.text.primary,
                border: `1px solid ${theme.palette.divider}`,
                backgroundColor: theme.palette.mode === "dark" ? "#0a0a0a" : "#f4f4f4",
                "& .MuiSelect-icon": { color: theme.palette.text.primary },
              }}
            >
              {AUTO_LOCK_OPTIONS.map((o) => (
                <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
              ))}
            </Select>
          </Box>

          {/* Screenshot / app-switcher protection (independent of the PIN) */}
          <Box sx={{ ...rowSx, borderBottom: "none" }}>
            <Box display="flex" alignItems="center" gap={2} sx={{ minWidth: 0 }}>
              <ScreenshotMonitorOutlinedIcon sx={{ color: "#3ec745" }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={rowTitleSx}>Screen Protection</Typography>
                <Typography sx={{ color: theme.palette.text.secondary, fontSize: "0.75rem", lineHeight: 1.45 }}>
                  Block screenshots and hide the app in the app switcher
                </Typography>
              </Box>
            </Box>
            <Switch
              checked={screenGuard}
              onChange={(e) => handleScreenGuardToggle(e.target.checked)}
              inputProps={{ "aria-label": "Screen protection" }}
            />
          </Box>
          </Box>

          {/* What the lock does whatever the switches above say. */}
          <Box
            sx={{
              mt: 2,
              mb: 3,
              border: `1px solid ${theme.palette.divider}`,
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: 1,
              color: theme.palette.text.secondary,
              fontSize: "0.78rem",
              lineHeight: 1.5,
            }}
          >
            <Box>
              <Box component="b" sx={{ color: theme.palette.text.primary }}>With a PIN or biometrics set:</Box>{" "}
              sending funds and showing your recovery seed ask for them again.
            </Box>
            <Box>Five wrong PINs, then a growing wait: 30{"\u00a0"}s, 1{"\u00a0"}min, 5{"\u00a0"}min, 15{"\u00a0"}min, 1{"\u00a0"}h.</Box>
            <Box>
              Saved wallets are encrypted under your PIN (AES-256). A copied seed or key
              clears from the clipboard after 60{"\u00a0"}s.
            </Box>
          </Box>
        </Box>
      </Box>

      {/* PIN setup / change */}
      <Modal open={pinSetupOpen} onClose={() => setPinSetupOpen(false)}>
        <>
          <PinSetup onDone={handlePinSetupDone} onCancel={() => setPinSetupOpen(false)} />
        </>
      </Modal>

      {/* Disable confirmation */}
      <Modal open={confirmDisableOpen} onClose={() => setConfirmDisableOpen(false)}>
        <Box sx={modalStyle}>
          <Typography textAlign="center" sx={{ fontWeight: 700, fontSize: "1.2rem" }}>
            Disable App Lock?
          </Typography>
          <Typography textAlign="center" sx={{ mt: 1, color: theme.palette.text.secondary }}>
            Your PIN and biometric unlock will be removed.
          </Typography>
          <Box display="flex" justifyContent="center" flexWrap="wrap" mt={4} gap={2}>
            <Button
              variant="contained"
              color="secondary"
              sx={{ borderRadius: "0px", width: 140, color: theme.palette.text.primary }}
              onClick={() => setConfirmDisableOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              color="error"
              sx={{ borderRadius: "0px", width: 140 }}
              onClick={handleDisable}
            >
              Disable
            </Button>
          </Box>
        </Box>
      </Modal>

      <TxAuthGate
        open={pinGateFor !== null}
        onResult={handlePinGateResult}
        title={pinGateFor === "change" ? "Change PIN" : "Disable App Lock"}
        pinHint="Enter your current PIN"
        pinOnly
      />

      <ToastMsg ref={toastRef} />
    </Box>
  );
}
