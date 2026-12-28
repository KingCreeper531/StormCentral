import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";
import { NOT_STARTED_SCRIPT } from "@/lib/not-started";
import { OPENING_BOOT_SCRIPT } from "@/lib/opening-boot";
import { IS_STATIC_BUNDLE, PUBLIC_APP_URL } from "@/lib/platform";
import { FRAME_COLOR, THEME_BOOT_SCRIPT } from "@/lib/theme-boot";
import { Providers } from "./providers";
import "./globals.css";

/**
 * `geist/font/mono`, except that a page doesn't fetch it (71 KB) before it knows whether it has anything to show in it:
 * Daily usually has nothing, and the other modes ask for it before they show (shell/mode-parts).
 */
const GeistMono = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Roboto Mono", "Menlo", "Monaco", "Liberation Mono", "DejaVu Sans Mono", "Courier New", "monospace"],
  weight: "100 900",
});

const TITLE = "Storm Central — Open-data weather, radar & spotter network";
const DESCRIPTION =
  "Immersive forecasts, live NEXRAD radar, severe-weather warnings, drone & angler modes, air quality, and a community spotter network — built entirely on open data.";
/** The landing site's share card. */
const SHARE_IMAGE = { url: "https://www.stormcentralwx.com/assets/og-4.jpg", width: 1280, height: 640, alt: "Storm Central" };

export const metadata: Metadata = {
  // Canonical and Open Graph URLs resolve against the hosted app, whichever copy (desktop, a preview) serves the page.
  metadataBase: new URL(PUBLIC_APP_URL),
  title: {
    default: TITLE,
    template: "%s · Storm Central",
  },
  description: DESCRIPTION,
  applicationName: "Storm Central",
  // Each page sets its own canonical (alternates.canonical): a canonical here would point every page at the home page.
  openGraph: { type: "website", siteName: "Storm Central", title: TITLE, description: DESCRIPTION, images: [SHARE_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [SHARE_IMAGE.url] },
  // The Android app bundle has no manifest route (and doesn't need one).
  manifest: IS_STATIC_BUNDLE ? undefined : "/manifest.webmanifest",
};

const SKIP_SCRIPT = `document.addEventListener("click",function(e){var m=document.getElementById("main");if(m&&e.target.closest&&e.target.closest(".skip-link")){e.preventDefault();m.focus()}})`;

export const viewport: Viewport = {
  // The frame's colour; the client keeps it in step with the theme and with what is at the top of the page (lib/theme.ts).
  themeColor: FRAME_COLOR.dark,
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The boot script sets data-theme before hydration, so the attribute differs from the server markup.
    <html lang="en" data-theme="dark" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Says so when the page's code doesn't come. First: it has to be there before one of those files fails. */}
        {!IS_STATIC_BUNDLE && <script dangerouslySetInnerHTML={{ __html: NOT_STARTED_SCRIPT }} />}
        {/* Applies the saved light/dark choice before first paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* The first paint shows the mode and the place that open, and the radar's data is asked for at once. */}
        <script dangerouslySetInnerHTML={{ __html: OPENING_BOOT_SCRIPT }} />
      </head>
      <body className="font-sans">
        {/* The first stop of the Tab key, seen only then: past the menu to the page, whose first words are the warning's. In
            both languages, as it's no part of the app's code. */}
        <a href="#main" className="skip-link">
          <span lang="en">Skip to the page</span>
          <span lang="es">Ir a la página</span>
        </a>
        {/* Without the address: that has Settings' open tab in it. */}
        <script dangerouslySetInnerHTML={{ __html: SKIP_SCRIPT }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
