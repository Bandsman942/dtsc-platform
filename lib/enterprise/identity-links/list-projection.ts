import type { EnterpriseIdentityLink } from "@prisma/client";

/** Preserve existing public list fields but never serialize invitation credentials. */
export function omitIdentityInvitationSecrets<T extends EnterpriseIdentityLink>(link: T) {
  const { invitationTokenDigest, invitationEmailDigest, ...publicLink } = link;
  void invitationTokenDigest;
  void invitationEmailDigest;
  return publicLink;
}
