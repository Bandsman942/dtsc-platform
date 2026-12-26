import { createHash, randomBytes } from "node:crypto";

export { passwordPolicyError } from "@/lib/password-policy";

export const PASSWORD_RESET_TTL_MINUTES = 30;

export function normalizeAccountEmail(value: string) {
  return value.trim().toLowerCase();
}

export function createPasswordResetToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashPasswordResetToken(token) };
}

export function hashPasswordResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
