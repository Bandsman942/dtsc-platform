import fs from "node:fs";
import process from "node:process";
import { hrScreens, payrollScreens, timeScreens } from "./lib/hr-screens.mjs";

const read = (path) => fs.readFileSync(path, "utf8");
const parse = (path) => JSON.parse(read(path));
const fail = (message) => { console.error(`FAIL ${message}`); process.exitCode = 1; };
const assert = (condition, message) => { if (!condition) fail(message); };

const fr = parse("locales/professional-erp-people.fr.json");
const en = parse("locales/professional-erp-people.en.json");
const frKeys = Object.keys(fr).sort();
const enKeys = Object.keys(en).sort();
assert(frKeys.length >= 350, `catalogue People trop petit: ${frKeys.length} clés`);
assert(JSON.stringify(frKeys) === JSON.stringify(enKeys), "parité stricte des clés People FR/EN absente");
for (const key of frKeys) {
  assert(typeof fr[key] === "string" && fr[key].trim(), `valeur FR vide: ${key}`);
  assert(typeof en[key] === "string" && en[key].trim(), `valeur EN vide: ${key}`);
}

for (const key of [
  "employmentContractType.EMPLOYMENT",
  "employmentContractType.FIXED_TERM",
  "employmentContractType.INDEFINITE",
  "employmentContractType.CONSULTING",
  "employmentContractType.INTERNSHIP",
]) {
  assert(fr[key] && fr[key] !== fr["common.valueToReview"], `type de contrat FR non humanisé: ${key}`);
  assert(en[key] && en[key] !== en["common.valueToReview"], `type de contrat EN non humanisé: ${key}`);
}

const i18n = read("lib/i18n.ts");
assert(i18n.includes("professional-erp-people.fr.json"), "catalogue People FR non enregistré dans lib/i18n.ts");
assert(i18n.includes("professional-erp-people.en.json"), "catalogue People EN non enregistré dans lib/i18n.ts");
assert(i18n.includes("...professionalErpPeopleFr"), "catalogue People FR absent de translateProfessionalErp");
assert(i18n.includes("...professionalErpPeopleEn"), "catalogue People EN absent de translateProfessionalErp");

const helper = read("components/enterprise/professional/professional-erp-i18n.ts");
for (const group of ["employmentContractStatus", "employmentContractType", "payFrequency", "employmentStatus", "employmentType", "timeStatus", "leaveType", "payrollStatus"]) {
  assert(helper.includes(`| \"${group}\"`), `groupe enum People absent du helper: ${group}`);
}
assert(helper.includes("professionalErpDateTime"), "format date+heure locale-aware absent");
assert(helper.includes("useAppLocale"), "ERP professionnel: locale applicative canonique non consommée");
assert(!helper.includes("document.documentElement.lang"), "ERP professionnel: langue HTML encore utilisée comme source de vérité");
assert(!helper.includes("MutationObserver"), "ERP professionnel: observation DOM de langue encore active");
assert(helper.includes("SELF_APPROVAL_FORBIDDEN") && helper.includes("APPROVER_PERMISSION_DENIED"), "ERP professionnel: messages d’éligibilité approbateur FR/EN absents");

const sharedUi = read("components/enterprise/professional/professional-erp-ui.tsx");
assert(sharedUi.includes("useAppLocale"), "ERP professionnel partagé: locale applicative non consommée");
assert(sharedUi.includes('userGuide: "User guide"'), "ERP professionnel partagé: guide EN absent");
assert(sharedUi.includes('contactSupport: "Contact support"'), "ERP professionnel partagé: support EN absent");
assert(sharedUi.includes('permissions: "Permissions and configuration"'), "ERP professionnel partagé: permissions EN absentes");
assert(sharedUi.includes('search: "Search…"'), "ERP professionnel partagé: recherche EN absente");

const targets = [
  "components/enterprise/professional/enterprise-human-resources-workspace.tsx",
  "components/enterprise/professional/enterprise-employees-identity-workspace.tsx",
  "components/enterprise/professional/enterprise-time-attendance-workspace.tsx",
  "components/enterprise/professional/enterprise-payroll-operations-workspace.tsx",
  "components/enterprise/professional/professional-workflow-comments.tsx",
  "components/enterprise/identity-links/identity-link-choice.tsx",
];
for (const path of targets) {
  const source = read(path);
  assert(source.includes("professionalErpT") || source.includes("hrText(locale)") || source.includes("translateProfessionalErp"), `${path}: source canonique People absente`);
  assert(!source.includes('toLocaleDateString("fr-FR")'), `${path}: date fr-FR hardcodée`);
  assert(!source.includes('toLocaleString("fr-FR")'), `${path}: date+heure fr-FR hardcodée`);
}

// #1416: views, forms and records have their own files.
const hr = hrScreens();
assert(hr.includes('professionalErpEnumLabel(locale, "employmentContractStatus"'), "RH: statuts contrat non projetés");
assert(hr.includes('professionalErpEnumLabel(locale, "employmentContractType"'), "RH: types contrat non projetés");
assert(hr.includes('professionalErpEnumLabel(locale, "payFrequency"'), "RH: fréquence non projetée");
assert(hr.includes('labelEn?: string | null') || hr.includes('labelEn: string | null'), "RH: départements EN absents du contrat UI");
assert(!hr.includes("positionTitle || member.role"), "RH: rôle brut encore utilisé en fallback membre");
assert(hr.includes('professionalErpEnumLabel(locale, "role", approver.role)'), "RH: fallback rôle approbateur non humanisé");
assert(hr.includes('"Contrat contrôlé"') && hr.includes('required={kind !== "APPROVE"} minLength={kind === "APPROVE" ? undefined : 3}'), "RH: commentaire d’audit d’approbation modifié, ou refus possible sans motif");
assert(hr.includes("useToastMessage("), "RH: retours transitoires non remontés par toast");
assert(!hr.includes('{message ? <div role="status"'), "RH: message transitoire encore persisté dans le corps du module");
assert(hr.includes("hr-payroll-lookups?module=HUMAN_RESOURCES") && hr.includes("lookups.approvers"), "RH: approbateurs préfiltrés par capacité absents");
assert(hr.includes('"PATCH"'), "RH: modification du contrat par le créateur absente");
assert(hr.includes("contract.canEdit"), "RH: action Modifier non conditionnée à la capacité créateur");
for (const id of ["EMPLOYMENT", "FIXED_TERM", "INDEFINITE", "CONSULTING", "INTERNSHIP"]) assert(hr.includes(`\"${id}\"`), `RH: type contrat canonique absent du formulaire: ${id}`);
assert(hr.includes("applyCollaboratorSelection") && hr.includes("selectedPositionCode") && hr.includes("selectedDepartmentId") && hr.includes("selectedSiteId"), "RH: préremplissage de l’affectation depuis le collaborateur absent");
assert(hr.includes("selectedOrganizationMemberId") && hr.includes("contractCandidateItems") && fr["hr.form.withoutRecord"].includes("Administration entreprise"), "RH: membres actifs Administration entreprise absents du parcours contrat");
assert(hr.includes("membersWithoutHrRecord"), "RH: distinction membre entreprise / dossier RH absent");
assert(!hr.includes("Employés et collaborateurs"), "RH: ancienne remédiation vers un module inexistant encore visible");
assert(!hr.includes('contractType: String(data.get("contractType") || "EMPLOYEE")'), "RH: ancienne catégorie contrat non canonique encore utilisée à la création");

const identity = `${read(targets[1])}\n${read("components/enterprise/professional/enterprise-employee-dossier-dialog.tsx")}\n${read("components/enterprise/professional/hr-parts.tsx")}`;
assert(identity.includes('professionalErpEnumLabel(locale, "employmentStatus"'), "Identité: statut emploi non projeté");
assert(identity.includes('professionalErpEnumLabel(locale, "identityStatus"'), "Identité: statut de liaison non projeté");
assert(identity.includes("labelEn?: string | null"), "Identité: labels EN des référentiels absents");
assert(!identity.includes("positionTitle || member.role"), "Identité: rôle brut encore utilisé en fallback membre");
assert(identity.includes('professionalErpEnumLabel(locale, "role", item.role)'), "Identité: fallback rôle membre non humanisé");
assert(identity.includes("purpose: `Permettre à cette personne"), "Identité: purpose persisté d’invitation modifié silencieusement");

const time = timeScreens();
assert(time.includes('professionalErpEnumLabel(locale, "timeStatus"'), "Temps: statuts non projetés");
assert(time.includes('professionalErpEnumLabel(locale, "leaveType"'), "Temps: types de congé non projetés");
assert(!time.includes("positionTitle || member.role"), "Temps: rôle brut encore utilisé en fallback approbateur");
assert(time.includes('professionalErpEnumLabel(locale, "role", entry.role)'), "Temps: fallback rôle approbateur non humanisé");
assert(time.includes('const needsReason = kind !== "APPROVE";') && time.includes("required={needsReason}"), "Temps: refus possible sans motif");
assert(time.includes('"SCHEDULES"') && time.includes('"ATTENDANCE"'), "Temps: séparation planning / présence absente de l’interface");
assert(time.includes("lookups.employees.find((entry) => entry.id === person)?.siteId)?.timezone") && time.includes("setSiteId(lookups.employees.find((entry) => entry.id === id)?.siteId"), "Temps: préremplissage site/fuseau depuis le dossier RH absent");
assert(hr.includes('useToastMessage(notice, "success")') && time.includes("useHrSaver(onChanged)") && !time.includes("useToastMessage(message)"), "Temps: succès et erreurs encore confondus dans le toast");

const payroll = payrollScreens();
assert(payroll.includes('professionalErpEnumLabel(locale, "payrollStatus"'), "Paie: statuts non projetés");
assert(payroll.includes('name="approverUserId"'), "Paie: sélecteur d’approbateur absent");
assert(!payroll.includes("Identifiant de l’approbateur sélectionné"), "Paie: saisie d’identifiant brut encore visible");
assert(payroll.includes('"Paie contrôlée"') && payroll.includes('const needsReason = kind === "REJECT" || kind === "CANCEL";'), "Paie: commentaire d’audit d’approbation modifié, ou refus possible sans motif");
assert(payroll.includes("bonusReason_") && payroll.includes("deductionReason_"), "Paie: motifs distincts des variables absents");
assert(!payroll.includes('value="Variable de paie"'), "Paie: raison générique cachée encore utilisée dans le formulaire");
assert(payroll.includes("useHrSaver(onChanged)") && !payroll.includes("useToastMessage(message)"), "Paie: succès et erreurs encore confondus dans le toast");
assert(payroll.includes("pr.nobody") && payroll.includes("pr.noApprover") && payroll.includes("pr.noOpenPeriod"), "Paie: états vides guidés absents");

const comments = read(targets[4]);
assert(comments.includes("professionalErpDateTime"), "Workflow comments: date+heure locale-aware absente");
assert(comments.includes("comment.content"), "Workflow comments: contenu utilisateur perdu");
assert(comments.includes("canEdit") && comments.includes("canDelete"), "Workflow comments: permissions perdues");

const choice = read(targets[5]);
assert(choice.includes('t("identityChoice.legend")'), "Identity link choice: copie canonique absente");
assert(choice.includes("aria-pressed"), "Identity link choice: contrat accessible perdu");

if (!process.exitCode) console.log(`PASS Professional ERP People i18n #332/#364/#562/#564/#566 — ${frKeys.length} clés FR/EN + formulaires guidés, référentiels canoniques, confidentialité et workflows préservés.`);