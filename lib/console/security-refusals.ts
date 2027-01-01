const SENTENCES: Record<number, readonly [string, string]> = {
  403: ["Refusé. Vérifiez votre mot de passe et votre code, ou laissez une autre personne autorisée décider.", "Refused. Check your password and your code, or let another authorized person decide."],
  404: ["Cette connexion est déjà fermée.", "This connection is already closed."],
  409: ["Cette demande a déjà reçu une réponse, ou elle a expiré.", "This request was already answered, or it has expired."],
  429: ["Trop d’essais. Réessayez dans quelques minutes.", "Too many attempts. Try again in a few minutes."],
};

/** Why a security route said no, in the language of the reader. */
export function securityRefusal(status: number, locale: "fr" | "en") {
  return (SENTENCES[status] ?? ["Rien n’a été enregistré. Réessayez.", "Nothing was saved. Try again."])[locale === "en" ? 1 : 0];
}
