import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgriVibe — Farm advisor",
  description: "Agricultural advice grounded in field, weather and crop knowledge.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
