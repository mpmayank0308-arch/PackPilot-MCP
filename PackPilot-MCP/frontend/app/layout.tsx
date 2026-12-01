import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PackPilot | Travel Command Center",
  description: "Plan, monitor, and prepare for every trip in one place.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
