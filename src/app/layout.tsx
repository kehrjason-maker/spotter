import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { BRAND } from "@/config/brand";
import { ServiceWorkerRegistrar } from "@/components/pwa/sw-registrar";
import { ErrorListener } from "@/components/telemetry/telemetry";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  appleWebApp: { capable: true, title: BRAND.shortName, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: BRAND.colors.background },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f6" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android Chrome: Tastatur verkleinert das Layout, damit fixe Leisten nicht über Eingabefeldern liegen.
  interactiveWidget: "resizes-content",
};

/** Setzt das Farbschema vor dem ersten Paint (verhindert Aufblitzen). */
const themeScript = `try{var t=localStorage.getItem('spotter-theme');document.documentElement.dataset.theme=(t==='light'||t==='dark')?t:'system'}catch(e){document.documentElement.dataset.theme='system'}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="de" data-theme="system" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        {/* v1: Grün nach Rot, Graustufen und Alpha bleiben erhalten. */}
        <svg width="0" height="0" className="absolute" aria-hidden>
          <filter id="anatomy-red" colorInterpolationFilters="sRGB">
            <feColorMatrix values="0 1 0 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 1 0" />
          </filter>
          {/* Ältere WebPs haben einen schwarzen Hintergrund. Nur sehr dunkle Pixel ausblenden. */}
          <filter id="anatomy-cutout" colorInterpolationFilters="sRGB">
            <feColorMatrix values="0 1 0 0 0  0 0 1 0 0  0 0 1 0 0  0 20 0 0 -0.3" />
          </filter>
        </svg>
        {children}
        {/* liest den Pfad → eigene Suspense-Grenze */}
        <Suspense fallback={null}>
          <ServiceWorkerRegistrar />
        </Suspense>
        <ErrorListener />
      </body>
    </html>
  );
}
