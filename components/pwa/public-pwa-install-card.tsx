import Link from "next/link";
import { getAppBaseUrl } from "@/lib/domains";

/**
 * Marketing site CTA only: never prompt installation on dtsc-platform.com.
 * The browser's install permission belongs to the APP origin and its manifest.
 * Placed on the navy cloth of the home page.
 */
export function PublicPWAInstallCard({ locale = "fr" }: { locale?: "fr" | "en" }) {
  const english = locale === "en";
  return (
    <p id="installer-dtsc-platform" className="mt-5">
      {english
        ? "You install it from your browser, on a phone or a computer, without an app store. "
        : "Vous l’installez depuis le navigateur, sur téléphone ou sur ordinateur, sans magasin d’applications. "}
      <Link href={`${getAppBaseUrl()}/install`} className="inline-flex min-h-11 items-center font-semibold underline decoration-dtsc-gold underline-offset-4 transition-colors hover:text-dtsc-gold-action focus-visible:outline-2 focus-visible:outline-dtsc-focus">
        {english ? "Install DTSC Platform" : "Installer DTSC Platform"}
      </Link>
    </p>
  );
}
