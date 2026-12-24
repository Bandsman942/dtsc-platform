import Link from "next/link";
import type { ComponentProps } from "react";
import type { PublicLocale } from "@/lib/public-locale";
import { publicHref } from "@/lib/public-urls";

/** Link inside the public website: keeps the visitor in the language of the page. */
export function PublicLink({ href, locale, ...props }: Omit<ComponentProps<typeof Link>, "href" | "locale"> & { href: string; locale: PublicLocale }) {
  return <Link href={publicHref(href, locale)} {...props} />;
}
