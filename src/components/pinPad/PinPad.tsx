import React from "react";
import { Box, ButtonBase, Typography } from "@mui/material";
import BackspaceOutlinedIcon from "@mui/icons-material/BackspaceOutlined";
import FingerprintIcon from "@mui/icons-material/Fingerprint";
import { rf } from "../../utils/responsiveFont";
import { hapticTap } from "../../services/haptics";

export const PIN_LENGTH = 6;

interface PinPadProps {
  value: string;
  onChange: (next: string) => void;
  // Shows a biometric key in the bottom-left when provided.
  onBiometric?: () => void;
  // Shakes / recolors the dots to indicate a wrong entry.
  error?: boolean;
  disabled?: boolean;
}

// Numeric keypad + progress dots, reused by the lock screen and PIN setup.
export default function PinPad({ value, onChange, onBiometric, error, disabled }: PinPadProps) {
  const press = (digit: string) => {
    if (disabled) return;
    if (value.length >= PIN_LENGTH) return;
    hapticTap();
    onChange(value + digit);
  };

  const backspace = () => {
    if (disabled) return;
    hapticTap();
    onChange(value.slice(0, -1));
  };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <Box sx={{ width: "100%", maxWidth: 320, mx: "auto" }}>
      {/* progress dots */}
      <Box
        role="img"
        aria-label={`${value.length} of ${PIN_LENGTH} digits entered`}
        sx={{
          display: "flex",
          justifyContent: "center",
          gap: "18px",
          mb: 5,
          animation: error ? "pinShake 0.4s" : "none",
          "@keyframes pinShake": {
            "0%, 100%": { transform: "translateX(0)" },
            "25%": { transform: "translateX(-8px)" },
            "75%": { transform: "translateX(8px)" },
          },
        }}
      >
        {Array.from({ length: PIN_LENGTH }).map((_, i) => {
          const filled = i < value.length;
          return (
            <Box
              key={i}
              sx={{
                width: 14,
                height: 14,
                boxSizing: "border-box",
                borderRadius: "50%",
                transition: "all 0.15s",
                backgroundColor: error
                  ? "#ff5c5c"
                  : filled
                  ? "#3ec745"
                  : "transparent",
                border: (theme) =>
                  `1.5px solid ${error ? "#ff5c5c" : filled ? "#3ec745" : theme.palette.text.secondary}`,
              }}
            />
          );
        })}
      </Box>

      {/* keypad */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: "14px 20px",
          justifyItems: "center",
        }}
      >
        {keys.map((k) => (
          <PadButton key={k} label={`Digit ${k}`} onClick={() => press(k)} disabled={disabled}>
            {k}
          </PadButton>
        ))}

        {/* bottom-left: biometric or blank */}
        {onBiometric ? (
          <PadButton label="Unlock with biometrics" onClick={onBiometric} disabled={disabled} variant="icon">
            <FingerprintIcon sx={{ fontSize: rf(30), color: "#3ec745" }} />
          </PadButton>
        ) : (
          <Box />
        )}

        <PadButton label="Digit 0" onClick={() => press("0")} disabled={disabled}>
          0
        </PadButton>

        <PadButton label="Delete last digit" onClick={backspace} disabled={disabled} variant="icon">
          <BackspaceOutlinedIcon sx={{ fontSize: rf(26) }} />
        </PadButton>
      </Box>
    </Box>
  );
}

interface PadButtonProps {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: "digit" | "icon";
}

function PadButton({ children, label, onClick, disabled, variant = "digit" }: PadButtonProps) {
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      centerRipple
      sx={{
        // A true circle that still fits three across on a 320px phone.
        width: "min(76px, 20vw)",
        height: "min(76px, 20vw)",
        borderRadius: "50%",
        opacity: disabled ? 0.4 : 1,
        // Digit keys sit on a panel-coloured disc; the two icon keys stay bare.
        ...(variant === "digit"
          ? {
              backgroundColor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
            }
          : {}),
        // Material ripple gives real touch feedback; keep a subtle pressed
        // tint as well so it reads even on slow devices.
        "&:active": {
          backgroundColor: (theme) => (theme.palette.mode === "dark" ? "#222222" : "#E8E8E8"),
        },
        "& .MuiTouchRipple-child": {
          backgroundColor: "#3ec745",
        },
      }}
    >
      <Typography
        component="span"
        sx={{
          fontSize: rf(28),
          fontWeight: 400,
          lineHeight: 1,
          color: "text.primary",
          fontVariantNumeric: "tabular-nums",
          display: "flex",
        }}
      >
        {children}
      </Typography>
    </ButtonBase>
  );
}
