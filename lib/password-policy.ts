/** Same rule on the screen and on the server. No import: a client component reads it. */
export function passwordPolicyError(password: string) {
  if (password.length < 12) return "Le mot de passe doit contenir au moins 12 caractères.";
  if (!/[a-z]/.test(password)) return "Ajoutez au moins une lettre minuscule.";
  if (!/[A-Z]/.test(password)) return "Ajoutez au moins une lettre majuscule.";
  if (!/[0-9]/.test(password)) return "Ajoutez au moins un chiffre.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Ajoutez au moins un caractère spécial.";
  return null;
}
