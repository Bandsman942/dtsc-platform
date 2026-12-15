// This allowlist governs the new authenticated profile surface only.
export const PROFILE_SHARED_FIELDS = ["name", "handle", "avatar", "cover", "jobTitle", "companyName", "bio", "location", "website", "posts"] as const;
export type ProfileSharedField = typeof PROFILE_SHARED_FIELDS[number];
