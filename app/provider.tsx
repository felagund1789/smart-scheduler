"use client";

import { ChakraProvider, createSystem, defaultConfig, defineConfig } from "@chakra-ui/react";
import { LocaleProvider } from "@/lib/i18n";

const config = defineConfig({
  theme: {
    tokens: {
      colors: {
        primary: { 50: { value: "#eaf1f8" }, 100: { value: "#d5e2f0" }, 500: { value: "#315b85" }, 600: { value: "#244a70" }, 700: { value: "#193b5b" }, 800: { value: "#122f4b" }, 900: { value: "#0d233a" } },
        secondary: { 50: { value: "#f4f7f9" }, 100: { value: "#e6edf2" }, 200: { value: "#cbd8e1" }, 500: { value: "#627789" }, 700: { value: "#344c5e" }, 900: { value: "#172d3e" } },
        accent: { 50: { value: "#e5f6f3" }, 100: { value: "#c6eae4" }, 500: { value: "#138b80" }, 600: { value: "#0c7068" }, 700: { value: "#095a54" } },
      },
    },
  },
});

const system = createSystem(defaultConfig, config);

export function Provider({ children }: { children: React.ReactNode }) {
  return <ChakraProvider value={system}><LocaleProvider>{children}</LocaleProvider></ChakraProvider>;
}
