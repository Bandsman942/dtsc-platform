#!/usr/bin/env node
// QA #1550 — écran « Accès partenaires » de l'administration entreprise (lot 3b de #1537).
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const panel = read("components/enterprise/enterprise-partner-access-panel.tsx");
const admin = read("components/enterprise/enterprise-administration-module.tsx");
const activator = read("components/enterprise/enterprise-admin-section-activator.tsx");
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks += 1; };

check(panel.startsWith('"use client"'), "le panneau est un composant client");
check(panel.includes("/api/enterprise/${organizationId}/partner-access") || panel.includes("`/api/enterprise/${organizationId}/partner-access`"), "le panneau appelle la route du lot 3");
check(/action:\s*"grant"/.test(panel) && /action:\s*"revoke"/.test(panel), "accorder et retirer passent par la même route");
check(panel.includes("confirmSensitiveAction") && /reason:\s*\{/.test(panel), "le retrait demande une confirmation et un motif");
check(panel.includes("consentTexts.length > 0"), "sans texte de consentement publié, le formulaire n'est pas affiché");
check(panel.includes("grantableScopes.length > 0"), "un secteur sans portée accordable n'a pas de formulaire");
check(!/<select[\s>]/.test(panel), "aucun <select> natif : composant Select partagé");
check(!/dtsc_(test|live)_|secretHash|keyPrefix/.test(panel), "le panneau n'affiche jamais de clé partenaire");
check(!/PARTNER_CONSENT_TEXTS\s*=/.test(panel), "aucun texte de consentement dans l'écran");
const tx = [...panel.matchAll(/tx\(locale, "([^"]*)", "([^"]*)"\)/g)];
check(tx.length >= 20 && tx.every(([, fr, en]) => fr && en), "chaque libellé existe en français et en anglais");

check(admin.includes('{ code: "partners", fr: "Accès partenaires", en: "Partner access" }'), "section « Accès partenaires » dans le menu de l'administration");
check(admin.includes('id="enterprise-admin-partners"') && admin.includes("<EnterprisePartnerAccessPanel organizationId={organization.id}"), "bloc de section branché sur l'organisation affichée");
check(/"partners",/.test(activator), "la section est accessible par l'adresse");

console.log(`QA1550 · ${checks} contrôles de l'écran Accès partenaires passés`);
