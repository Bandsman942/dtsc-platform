import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { PWARegister } from "@/components/pwa/pwa-register";
import { ProductScopedProfessionalToolbox } from "@/components/productivity/product-scoped-professional-toolbox";
import { FloatingActionHubProvider } from "@/components/floating-actions/floating-action-hub";
import { SensitiveActionConfirmationProvider } from "@/components/ui/sensitive-action-confirmation-provider";
import { ToastProvider } from "@/components/ui/toast-provider";
import { identityStructuredData, jsonLd } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getCurrentHostType } from "@/lib/domains";
import { getProductBaseUrl, getProductDefinition } from "@/lib/product-registry";
import { servicesCopy } from "@/lib/public-i18n/services";
import { publicSiteMetadata } from "@/lib/public-i18n/site-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import "./globals.css";
import "./design-system.css";
import "./public-site.css";
import "./mobile-stability.css";
import "./desktop-sidebar.css";
import "./assistant-design2.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const [requestHeaders, locale, identity] = await Promise.all([headers(), getPublicLocale(), getDtscIdentity()]);
  const siteCopy = publicSiteMetadata[locale];
  const hostType = getCurrentHostType(requestHeaders.get("host"));
  const product = getProductDefinition(hostType);
  const baseUrl = getProductBaseUrl(hostType);
  const isPublic = product.code === "PUBLIC";
  const isDocumentation = product.code === "DOCS";
  const isIndexable = isPublic || isDocumentation;
  const title = isDocumentation ? "Documentation officielle DTSC" : isPublic ? siteCopy.title : `${product.label.fr} | DTSC`;
  const description = isDocumentation ? "Guides utilisateurs DTSC et informations pour les futurs développeurs et intégrateurs." : isPublic ? siteCopy.description : product.description.fr;
  return {
    metadataBase: new URL(baseUrl),
    applicationName: product.code === "APP" ? "DTSC Platform" : product.label.fr,
    manifest: product.pwa === "disabled" ? undefined : "/manifest.webmanifest",
    title: { default: title, template: isPublic ? siteCopy.template : `%s | ${product.label.fr}` },
    description,
    keywords: isPublic ? siteCopy.keywords : undefined,
    authors: isPublic ? [{ name: identity.fullName, url: baseUrl }] : undefined,
    creator: identity.fullName,
    publisher: identity.fullName,
    openGraph: isPublic ? { type: "website", locale: siteCopy.openGraphLocale, url: baseUrl, siteName: identity.name, title, description, images: [{ url: "/dtsc-logo.png", width: 1536, height: 864, alt: siteCopy.logo }] } : undefined,
    twitter: isPublic ? { card: "summary_large_image", title, description, images: ["/dtsc-logo.png"] } : undefined,
    robots: isIndexable ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } } : { index: false, follow: false, nocache: true },
    icons: { icon: [{ url: "/favicon.ico" }, { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" }, { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" }], apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
    appleWebApp: product.pwa === "disabled" ? undefined : { capable: true, title: product.label.fr, statusBarStyle: "black-translucent" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f9f9f7" }, { media: "(prefers-color-scheme: dark)", color: "#0d0f12" }] };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [requestHeaders, locale, identity] = await Promise.all([headers(), getPublicLocale(), getDtscIdentity()]);
  const hostType = getCurrentHostType(requestHeaders.get("host"));
  const product = getProductDefinition(hostType);
  const isPublic = product.code === "PUBLIC";
  const publicUrl = getProductBaseUrl("public");
  return (
    <html lang={locale} className={`${geistSans.variable} ${geistMono.variable}`} data-dtsc-product={product.code.toLowerCase()} suppressHydrationWarning>
      <body data-dtsc-responsive-root className="min-w-0 max-w-full overflow-x-clip antialiased">
        {isPublic ? <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": ["Organization", "ProfessionalService"], ...identityStructuredData(identity, locale), url: publicUrl, areaServed: ["RDC", "Afrique"], serviceType: servicesCopy[locale].items.map(({ name }) => name) })} /> : null}
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <PWARegister enabled={product.pwa !== "disabled"} />
          <ToastProvider />
          <SensitiveActionConfirmationProvider />
          <FloatingActionHubProvider>
            {children}
            <ProductScopedProfessionalToolbox />
          </FloatingActionHubProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
