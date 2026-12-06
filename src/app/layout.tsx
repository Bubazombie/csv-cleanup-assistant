import type { Metadata } from "next";
import { Schibsted_Grotesk, Spline_Sans_Mono } from "next/font/google";
import "./globals.css";

const interfaceFont = Schibsted_Grotesk({
  variable: "--font-schibsted-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const valueFont = Spline_Sans_Mono({
  variable: "--font-spline-sans-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Galley",
  description:
    "Proofread a CSV file: find duplicates, inconsistent values, missing data and suspicious records, review every suggested change, and export a clean file with a log of the changes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${interfaceFont.variable} ${valueFont.variable} antialiased`}
    >
      <body>{children}</body>
    </html>
  );
}
