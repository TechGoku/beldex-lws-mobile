import React from "react";
import { Box, ButtonBase, Typography } from "@mui/material";
import ArrowBackIosNewIcon from "@mui/icons-material/ArrowBackIosNew";
import { rf } from "../../utils/responsiveFont";

interface BackButtonProps {
  onClick: () => void;
  // Screen name shown centred in the bar (Send, Receive). Without it the bar
  // reads "Back" beside the button, as on the settings pages.
  title?: string;
}

// One back control for every inner screen: a 44px square, hairline-bordered
// button (a comfortable touch target) in the app's panel style.
export default function BackButton({ onClick, title }: BackButtonProps) {
  const button = (
    <ButtonBase
      onClick={onClick}
      aria-label="Back"
      sx={{
        width: 44,
        height: 44,
        flexShrink: 0,
        border: "1px solid",
        borderColor: "divider",
        backgroundColor: "background.paper",
        color: "text.primary",
        "&:active": { backgroundColor: "#1a1a1a" },
      }}
    >
      <ArrowBackIosNewIcon sx={{ fontSize: "1rem" }} />
    </ButtonBase>
  );

  if (title) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
        {button}
        <Typography
          component="h1"
          sx={{
            fontFamily: "'Michroma', 'Poppins', sans-serif",
            textTransform: "uppercase",
            letterSpacing: "1px",
            fontSize: rf(13),
            margin: 0,
          }}
        >
          {title}
        </Typography>
        {/* spacer keeps the title centred against the button */}
        <Box sx={{ width: 44, flexShrink: 0 }} />
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: "10px", minHeight: 44 }}>
      {button}
      <Typography onClick={onClick} sx={{ fontWeight: 700, fontSize: rf(14), cursor: "pointer" }}>
        Back
      </Typography>
    </Box>
  );
}
