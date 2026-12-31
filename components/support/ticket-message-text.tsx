import { ProfessionalMentionActions } from "@/components/people/professional-mention-actions";

export type MentionCandidate = { id: string; name: string };

/** The text of a message, with the people it names. */
export function TicketMessageText({ content, candidates }: { content: string; candidates: MentionCandidate[] }) {
  const sortedCandidates = [...candidates].sort((left, right) => right.name.length - left.name.length);
  const parts: Array<string | { candidate: MentionCandidate; key: string } | { all: true; key: string }> = [];
  let remaining = content;
  let sequence = 0;

  while (remaining.length > 0) {
    const allMatch = /@(?:tous|all)\b/i.exec(remaining);
    const candidateMatches = sortedCandidates
      .map((candidate) => ({
        candidate,
        index: remaining.toLocaleLowerCase().indexOf(`@${candidate.name.toLocaleLowerCase()}`),
      }))
      .filter((match) => match.index >= 0)
      .sort((left, right) => left.index - right.index);
    const candidateMatch = candidateMatches[0];
    const nextIndex = Math.min(
      allMatch?.index ?? Number.POSITIVE_INFINITY,
      candidateMatch?.index ?? Number.POSITIVE_INFINITY,
    );
    if (!Number.isFinite(nextIndex)) {
      parts.push(remaining);
      break;
    }
    if (nextIndex > 0) parts.push(remaining.slice(0, nextIndex));
    if (allMatch && allMatch.index === nextIndex) {
      parts.push({ all: true, key: `all-${sequence++}` });
      remaining = remaining.slice(nextIndex + allMatch[0].length);
    } else if (candidateMatch) {
      parts.push({
        candidate: candidateMatch.candidate,
        key: `user-${candidateMatch.candidate.id}-${sequence++}`,
      });
      remaining = remaining.slice(nextIndex + candidateMatch.candidate.name.length + 1);
    }
  }

  return (
    <>
      {parts.map((part, index) =>
        typeof part === "string" ? (
          <span key={`text-${index}`}>{part}</span>
        ) : "all" in part ? (
          <strong key={part.key}>@tous</strong>
        ) : (
          <ProfessionalMentionActions key={part.key} userId={part.candidate.id} name={part.candidate.name} />
        ),
      )}
    </>
  );
}
