import type { Metadata, Viewport } from "next";
import { baseUrl } from "@/lib/orders";
import "./globals.css";
import "./theme.css";

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl()),
  title: {
    default: "RupeeDesk — UPI payment gateway with automatic verification",
    template: "%s · RupeeDesk",
  },
  description:
    "Accept UPI payments on any website with a hosted checkout and automatic payment verification from your bank's SMS or email alerts. Signed webhooks, refunds and a merchant dashboard. Money settles to your own UPI ID.",
  applicationName: "RupeeDesk",
  openGraph: {
    type: "website",
    siteName: "RupeeDesk",
    locale: "en_IN",
    title: "RupeeDesk — UPI payment gateway with automatic verification",
    description:
      "Hosted UPI checkout, automatic verification from bank SMS or email alerts, signed webhooks and a merchant dashboard.",
  },
  twitter: {
    card: "summary_large_image",
    title: "RupeeDesk — UPI payment gateway",
    description: "Accept UPI payments on any website. Confirmed automatically, settled to your own UPI ID.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#6d28d9",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
