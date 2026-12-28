import React from "react";
import { Box } from "@mui/material";
import { chunkAddress } from "../../utils/addressChunks";
import { rf } from "../../utils/responsiveFont";

// The full recipient address, grouped in fours with both ends highlighted, for
// the review step before a send. Nothing is truncated: this is exactly what
// receives the funds.
export default function AddressReview({ address }: { address: string }) {
  const chunks = chunkAddress(address);
  return (
    <Box
      aria-label={`Recipient address ${address}`}
      sx={{
        fontFamily: "'Space Mono', monospace",
        fontSize: rf(13),
        lineHeight: 1.7,
        letterSpacing: "0.3px",
        color: "text.primary",
        display: "flex",
        flexWrap: "wrap",
        columnGap: "0.6em",
      }}
    >
      {chunks.map((chunk, i) => (
        <Box
          component="span"
          key={i}
          aria-hidden="true"
          sx={{ color: chunk.marked ? "primary.main" : "inherit", fontWeight: chunk.marked ? 700 : 400 }}
        >
          {chunk.text}
        </Box>
      ))}
    </Box>
  );
}
