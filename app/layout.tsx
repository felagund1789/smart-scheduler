import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Smart Scheduler",
  description: "Create and manage staff schedules locally.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
