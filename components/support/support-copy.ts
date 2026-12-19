export type SupportLocale = "fr" | "en";
const labels: Record<string, [string, string]> = {
  OPEN: ["Ouvert", "Open"],
  IN_PROGRESS: ["En traitement", "In progress"],
  RESOLVED: ["Résolu", "Resolved"],
  CLOSED: ["Clos", "Closed"],
  LOW: ["Faible", "Low"],
  MEDIUM: ["Normale", "Normal"],
  HIGH: ["Haute", "High"],
  URGENT: ["Urgente", "Urgent"],
  GENERAL: ["Général", "General"],
  ACCOUNT: ["Compte", "Account"],
  ERP: ["Gestion d’entreprise", "Business operations"],
  BILLING: ["Facturation", "Billing"],
  AI: ["Intelligence artificielle", "Artificial intelligence"],
  TECHNICAL: ["Incident technique", "Technical issue"],
  ADMIN: ["Administration", "Administration"],
  SUPPORT: ["Support", "Support"],
  CLIENT: ["Client", "Customer"],
  MANAGER: ["Responsable", "Manager"],
};
export const categories = ["GENERAL", "ACCOUNT", "ERP", "BILLING", "AI", "TECHNICAL"];
export const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
export const priorities = ["URGENT", "HIGH", "MEDIUM", "LOW"];
export function label(code: string | null, locale: SupportLocale) {
  return (labels[code || "GENERAL"] ?? labels.GENERAL)[locale === "en" ? 1 : 0];
}
export const control =
  "w-full min-w-0 min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm font-normal text-dtsc-ink focus-visible:outline-2 focus-visible:outline-cyan-500";
export const mainAction = "min-h-11 rounded-xl bg-[var(--dtsc-brand-secondary)] hover:bg-[var(--dtsc-brand-secondary-hover)] dark:text-[#001736] px-4 font-semibold text-white hover:opacity-90";
export function errorCopy(status: number, en: boolean, code?: string) {
  if (code === "RESOLUTION_REQUIRED")
    return en ? "Enter a resolution first." : "Indiquez la résolution avant de terminer.";
  if (status === 409)
    return en
      ? "The ticket has changed. Refresh and check its status."
      : "Le ticket a changé. Actualisez et vérifiez son statut.";
  if (status === 403 || status === 401)
    return en ? "Check your session and access." : "Vérifiez votre connexion et vos droits.";
  if (status === 429) return en ? "Too many attempts. Try again later." : "Trop de tentatives. Réessayez plus tard.";
  if (status === 400 || status === 413 || status === 415)
    return en ? "Review the fields and file limits." : "Vérifiez les champs et les limites de fichiers.";
  return en
    ? "Unable to confirm. Check the connection and refresh before retrying."
    : "Confirmation impossible. Vérifiez la connexion et actualisez avant de réessayer.";
}
