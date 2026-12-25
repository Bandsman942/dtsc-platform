import Image from "next/image";
import { RuledList } from "@/components/public/public-section";
import type { MemberView } from "@/lib/public-content/site-content";
import type { aboutCopy } from "@/lib/public-i18n/about";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

const initials = (name: string) => name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("");

/** The people of DTSC, entered in the Console with their agreement. Until then, the functions of the company. */
export function Team({ members, copy, locale }: { members: MemberView[]; copy: (typeof aboutCopy)["fr"]["team"]; locale: PublicLocale }) {
  if (!members.length) return <RuledList items={copy.roles} className="mt-8 gap-x-14 md:grid md:grid-cols-2 md:border-b-0 lg:mt-10 lg:grid-cols-3" />;
  return (
    <ul data-team className={cn("mt-9 grid gap-x-12 gap-y-12 lg:mt-12", members.length > 1 && "md:grid-cols-2", members.length > 2 && members.length !== 4 && "xl:grid-cols-3")}>
      {members.map((member) => (
        <li key={member.id} lang={member.lang} className="min-w-0">
          <article className="grid grid-cols-[auto_1fr] items-start gap-x-5 sm:gap-x-6">
            <span className="dtsc-portrait h-36 [--dtsc-portrait-frame:5px] sm:h-44">
              {member.portrait
                ? <Image src={member.portrait} alt={copy.portrait.replace("{0}", member.name)} fill sizes="150px" unoptimized className="object-cover object-[50%_20%]" />
                : <span aria-hidden="true" className="dtsc-cloth grid h-full place-items-center text-3xl font-semibold !text-dtsc-gold-action">{initials(member.name)}</span>}
            </span>
            <div className="min-w-0 break-words">
              <h3 className="text-xl font-semibold leading-7 sm:text-2xl sm:leading-8">{member.name}</h3>
              <p className="font-semibold leading-6 text-dtsc-gold-text">{member.role}</p>
              <Bio member={member} className="max-sm:hidden" />
            </div>
            {/* On a phone the presentation takes the full width, under the portrait. */}
            <Bio member={member} className="col-span-2 sm:hidden" />
            {member.profile ? (
              <a lang={locale} href={member.profile} target="_blank" rel="noopener noreferrer" className="max-sm:col-span-2 sm:col-start-2 mt-2 inline-flex min-h-11 items-center justify-self-start font-semibold text-dtsc-blue underline underline-offset-4 hover:text-dtsc-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus">
                {copy.profile}<span className="sr-only">{` : ${member.name} (${copy.newTab})`}</span>
              </a>
            ) : null}
          </article>
        </li>
      ))}
    </ul>
  );
}

function Bio({ member, className }: { member: MemberView; className: string }) {
  if (!member.bio.length) return null;
  return <div className={cn("mt-3 space-y-2 text-dtsc-muted", className)}>{member.bio.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>;
}
