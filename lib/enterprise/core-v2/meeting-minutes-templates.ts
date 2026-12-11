export type MeetingMinutesTemplate = "STANDARD" | "DECISIONS" | "FOLLOW_UP";
const labels = {
  fr: { opening: "Contexte et objectif", agenda: "Ordre du jour", discussion: "Synthèse des échanges", decisions: "Décisions adoptées (à confirmer)", actions: "Actions — responsable — échéance", next: "Prochaine étape", pending: "Points à arbitrer" },
  en: { opening: "Context and objective", agenda: "Agenda", discussion: "Discussion summary", decisions: "Adopted decisions (to confirm)", actions: "Actions — owner — due date", next: "Next step", pending: "Open questions" },
} as const;
export function meetingMinutesTemplate(kind: MeetingMinutesTemplate, locale: string | null | undefined, agenda: { title: string; status: string }[]) {
  const t = labels[locale?.toLowerCase().startsWith("en") ? "en" : "fr"];
  const headings = kind === "STANDARD" ? [t.opening,t.agenda,t.discussion,t.decisions,t.actions,t.next] : kind === "DECISIONS" ? [t.opening,t.discussion,t.decisions,t.pending,t.actions] : [t.opening,t.actions,t.pending,t.next];
  return headings.map(heading => heading + "\n" + (heading === t.agenda ? agenda.filter(item=>item.status!=="CANCELLED").slice(0,100).map(item=>"• "+item.title.replace(/[\r\n]+/g," ")).join("\n") : "")).join("\n\n");
}
