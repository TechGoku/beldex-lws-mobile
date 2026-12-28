import { Box, Typography, useMediaQuery, useTheme } from "@mui/material";
import BackButton from "../../../components/backButton/BackButton";
import { useNavigate } from "react-router-dom";
import AddressBook from "./index";

export default function AddressBookPage() {
  const navigate = useNavigate();
  const theme: any = useTheme();
  const isMobileMode = useMediaQuery(theme.breakpoints.down("sm"));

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
        <Box sx={{ width: "100%", marginTop: "30px" }}>
          <AddressBook />
        </Box>
      </Box>
    </Box>
  );
}
