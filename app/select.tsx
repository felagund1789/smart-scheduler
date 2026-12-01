"use client";

import { chakra } from "@chakra-ui/react";

export const Select = chakra("select", {
  base: {
    borderWidth: "1px",
    borderColor: "secondary.200",
    borderRadius: "md",
    bg: "white",
    color: "secondary.900",
    minH: "10",
    px: "3",
    maxW: "100%",
    _focusVisible: { outline: "2px solid", outlineColor: "accent.500", outlineOffset: "2px" },
  },
});
