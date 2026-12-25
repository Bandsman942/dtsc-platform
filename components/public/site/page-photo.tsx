import Image from "next/image";
import type { PhotoView } from "@/lib/public-content/site-content";
import { cn } from "@/lib/utils";

/** A photo entered in the Console. A page without one keeps its text and shows no empty frame. */
export function PagePhoto({ photo, sizes, className }: { photo: PhotoView; sizes: string; className?: string }) {
  return (
    <figure lang={photo.lang} data-page-photo className="min-w-0">
      <div className={cn("relative overflow-hidden rounded-label border border-dtsc-gold bg-dtsc-soft", className)}>
        <Image src={photo.picture} alt={photo.alt} fill sizes={sizes} unoptimized className="object-cover" />
      </div>
      {photo.caption ? <figcaption className="mt-2.5 break-words text-base leading-6 text-dtsc-muted">{photo.caption}</figcaption> : null}
    </figure>
  );
}
