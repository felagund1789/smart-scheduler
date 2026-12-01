"use client";

import { Box, Button, Drawer, Flex, Heading, IconButton, Link as ChakraLink, Portal, Stack, Text } from "@chakra-ui/react";
import Link from "next/link";
import { useState } from "react";
import type { Page } from "./scheduler-app";

const pages: { id: Page; label: string; href: string }[] = [
  { id: "qualifications", label: "Qualifications", href: "/qualifications" },
  { id: "shifts", label: "Shifts", href: "/shifts" },
  { id: "positions", label: "Positions", href: "/positions" },
  { id: "employees", label: "Employees", href: "/employees" },
  { id: "schedule", label: "Schedule", href: "/" },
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
  const links = <Stack as="nav" aria-label="Main navigation" gap="1">
    {pages.map(item => <ChakraLink asChild key={item.id} display="block" px="4" py="3" borderRadius="md"
      color={page === item.id ? "white" : "primary.100"} bg={page === item.id ? "primary.600" : "transparent"}
      fontWeight="semibold" textDecoration="none" _hover={{ bg: "primary.700", color: "white", textDecoration: "none" }}>
      <Link href={item.href} aria-current={page === item.id ? "page" : undefined} onClick={event => {
        if (item.id !== page && !canLeave()) event.preventDefault();
        else setOpen(false);
      }}>{item.label}</Link>
    </ChakraLink>)}
    <Box borderTopWidth="1px" borderColor="primary.600" my="3" />
    <Button justifyContent="start" variant="ghost" color="primary.100" _hover={{ bg: "primary.700", color: "white" }} disabled={!ready || working} onClick={onExport}>Export backup</Button>
    <Button justifyContent="start" variant="ghost" color="primary.100" _hover={{ bg: "primary.700", color: "white" }} disabled={working} onClick={() => { setOpen(false); onRestore(); }}>Restore backup</Button>
  </Stack>;

  return <>
    <Box as="aside" display={{ base: "none", md: "block" }} position="fixed" insetY="0" left="0" w="256px" overflowY="auto" bg="primary.900" p="6">
      <Heading as="p" size="lg" color="white" mb="1">Smart Scheduler</Heading>
      <Text color="primary.100" fontSize="sm" mb="8">Local-first staff planning</Text>
      {links}
    </Box>
    <Flex as="header" display={{ base: "flex", md: "none" }} align="center" justify="space-between" bg="primary.900" color="white" px="4" py="3">
      <Heading as="p" size="md">Smart Scheduler</Heading>
      <Drawer.Root open={open} onOpenChange={details => setOpen(details.open)} placement="start" size="full">
        <Drawer.Trigger asChild><IconButton aria-label="Open navigation" variant="ghost" color="white" _hover={{ bg: "primary.700" }}><span aria-hidden="true">☰</span></IconButton></Drawer.Trigger>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content bg="primary.900" color="white">
              <Drawer.Header justifyContent="space-between">
                <Drawer.Title>Smart Scheduler</Drawer.Title>
                <Drawer.CloseTrigger asChild><IconButton aria-label="Close navigation" variant="ghost" color="white" _hover={{ bg: "primary.700" }}>✕</IconButton></Drawer.CloseTrigger>
              </Drawer.Header>
              <Drawer.Body>{links}</Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </Flex>
  </>;
}
