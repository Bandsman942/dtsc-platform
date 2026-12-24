import fs from "node:fs";

const files = [
  "enterprise-customers-workspace.tsx",
  "enterprise-catalog-workspace.tsx",
  "enterprise-sites-workspace.tsx",
  "enterprise-crm-workspace.tsx",
  "enterprise-contracts-workspace.tsx",
];
const failures = [];
for (const name of files) {
  const content = fs.readFileSync(`components/enterprise/professional/${name}`, "utf8");
  // #1370: the band of figures gave way to the list. Its counts are now those of the views or of the quick filters.
  const listFirst = name !== "enterprise-sites-workspace.tsx";
  if (!listFirst && !content.includes("ModuleMetrics")) failures.push(`${name}: rail KPI absent`);
  if (listFirst && (!content.includes("knownTotal(") || !content.includes("<ErpDesign2RegisterSection") || !content.includes("folded={{"))) failures.push(`${name}: totaux, liste ou filtres repliés absents`);
  if (!content.includes("data-responsive-actions") && !content.includes("sticky bottom-0") && !content.includes('presentation="editor"')) failures.push(`${name}: actions mobiles absentes`);
  if (content.includes("w-screen")) failures.push(`${name}: w-screen interdit`);
}
const sites = fs.readFileSync("components/enterprise/professional/enterprise-sites-workspace.tsx", "utf8");
if (!sites.includes("<details")) failures.push("La hiérarchie mobile doit utiliser une liste imbriquée.");
if (failures.length) {
  console.error(failures.map((failure) => `❌ ${failure}`).join("\n"));
  process.exit(1);
}
console.log("✅ Contrat mobile vérifié : KPI, dialogs editor/actions responsives et hiérarchie imbriquée.");