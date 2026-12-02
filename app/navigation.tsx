"use client";

import { Box, Button, Drawer, Flex, Heading, IconButton, Link as ChakraLink, Portal, Stack, Text } from "@chakra-ui/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { Page } from "./scheduler-app";
import { Select } from "./select";

const paletteKey = "smart-scheduler-palette";
const palettes = [
  { id: "blue", label: "paletteBlue" },
  { id: "forest", label: "paletteForest" },
  { id: "plum", label: "palettePlum" },
  { id: "terracotta", label: "paletteTerracotta" },
  { id: "lime", label: "paletteLime" },
  { id: "sunset", label: "paletteSunset" }
] as const;
type Palette = typeof palettes[number]["id"];

function isPalette(value: string | null): value is Palette {
  return palettes.some(palette => palette.id === value);
}

const pages: { id: Page; href: string }[] = [
  { id: "qualifications", href: "/qualifications" },
  { id: "shifts", href: "/shifts" },
  { id: "positions", href: "/positions" },
  { id: "employees", href: "/employees" },
  { id: "schedule", href: "/" },
  { id: "help", href: "/help" },
];

export function Navigation({ page, ready, working, canLeave, onExport, onRestore }: {
  page: Page;
  ready: boolean;
  working: boolean;
  canLeave: () => boolean;
  onExport: () => void;
  onRestore: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { locale, setLocale, t } = useI18n();
  const [palette, setPalette] = useState<Palette>("blue");
  const [paletteError, setPaletteError] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(paletteKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (isPalette(saved)) setPalette(saved);
    } catch { setPaletteError(true); }
  }, []);

  useEffect(() => { document.documentElement.dataset.palette = palette; }, [palette]);

  function changePalette(value: string) {
    if (!isPalette(value)) {
      console.error("Invalid color palette:", value);
      return;
    }
    setPalette(value);
    try { localStorage.setItem(paletteKey, value); setPaletteError(false); }
    catch { setPaletteError(true); }
  }

  const links = <Flex direction="column" flex="1" minH="0">
    <Stack as="nav" aria-label={t("navigation")} gap="1">
      {pages.map(item => <ChakraLink asChild key={item.id} display="block" px="4" py="3" borderRadius="md"
        color={page === item.id ? "white" : "primary.100"} bg={page === item.id ? "primary.600" : "transparent"}
        fontWeight="semibold" textDecoration="none" _hover={{ bg: "primary.700", color: "white", textDecoration: "none" }}>
        <Link href={item.href} aria-current={page === item.id ? "page" : undefined} onClick={event => {
          if (item.id !== page && !canLeave()) event.preventDefault();
          else setOpen(false);
        }}>{t(item.id)}</Link>
      </ChakraLink>)}
      <Box borderTopWidth="1px" borderColor="primary.600" my="3" />
      <Button justifyContent="start" textAlign="start" variant="ghost" color="primary.100" _hover={{ bg: "primary.700", color: "white" }} disabled={!ready || working} textWrap="wrap" height={"3.5rem"} onClick={onExport}>{t("exportBackup")}</Button>
      <Button justifyContent="start" textAlign="start" variant="ghost" color="primary.100" _hover={{ bg: "primary.700", color: "white" }} disabled={working}  textWrap="wrap" height={"3.5rem"} onClick={() => { setOpen(false); onRestore(); }}>{t("restoreBackup")}</Button>
    </Stack>
    <Box mt="auto" pt="4">
      <Text as="label" display="block" fontSize="sm" fontWeight="semibold" color="primary.100" mb="2">
        {t("colorPalette")}
        <Select aria-label={t("colorPalette")} display="block" w="full" mt="2" value={palette} onChange={event => changePalette(event.target.value)}>
          {palettes.map(option => <option key={option.id} value={option.id}>{t(option.label)}</option>)}
        </Select>
      </Text>
      {paletteError && <Text role="alert" color="white" fontSize="sm" mb="2">{t("paletteStorageFailed")}</Text>}
    </Box>
    <Box role="group" aria-label={t("language")} pt="4">
      <Text fontSize="sm" fontWeight="semibold" color="primary.100" mb="2">{t("language")}</Text>
      <Flex gap="2">
        <Button flex="1" size="sm" aria-pressed={locale === "en"} bg={locale === "en" ? "primary.600" : "transparent"}
          color="white" borderWidth="1px" borderColor={locale === "en" ? "primary.600" : "primary.700"}
          _hover={{ bg: "primary.700" }} onClick={() => setLocale("en")}>🇬🇧 English</Button>
        <Button flex="1" size="sm" aria-pressed={locale === "el"} bg={locale === "el" ? "primary.600" : "transparent"}
          color="white" borderWidth="1px" borderColor={locale === "el" ? "primary.600" : "primary.700"}
          _hover={{ bg: "primary.700" }} onClick={() => setLocale("el")}>🇬🇷 Ελληνικά</Button>
      </Flex>
    </Box>
  </Flex>;

  return <>
    <Box as="aside" display={{ base: "none", md: "flex" }} flexDirection="column" position="fixed" insetY="0" left="0" w="256px" overflowY="auto" bg="primary.900" p="6">
      <Heading as="p" size="lg" color="white" mb="1">Smart Scheduler</Heading>
      <Text color="primary.100" fontSize="sm" mb="8">{t("tagline")}</Text>
      {links}
    </Box>
    <Flex as="header" display={{ base: "flex", md: "none" }} align="center" justify="space-between" bg="primary.900" color="white" px="4" py="3">
      <Heading as="p" size="md">Smart Scheduler</Heading>
      <Drawer.Root open={open} onOpenChange={details => setOpen(details.open)} placement="start" size="full">
        <Drawer.Trigger asChild><IconButton aria-label={t("openNavigation")} variant="ghost" color="white" _hover={{ bg: "primary.700" }}><span aria-hidden="true">☰</span></IconButton></Drawer.Trigger>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content bg="primary.900" color="white">
              <Drawer.Header justifyContent="space-between">
                <Drawer.Title>Smart Scheduler</Drawer.Title>
                <Drawer.CloseTrigger asChild><IconButton aria-label={t("closeNavigation")} variant="ghost" color="white" _hover={{ bg: "primary.700" }}>✕</IconButton></Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body display="flex" flexDirection="column">{links}</Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </Flex>
  </>;
}
