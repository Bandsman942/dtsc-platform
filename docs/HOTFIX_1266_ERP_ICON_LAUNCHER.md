# Hotfix #1266 — libellés entiers et catalogue ERP direct

Base main : `6e07cd16a4d690db4ec933dcd0bd805642d92d05`. Version candidate v1.28.2. P1/high.

## Contrat D2-01/02
- Le composant partagé ModuleNavigationGrid utilise des mots indivisibles et un flux adaptatif avec largeur minimale intrinsèque. Deux colonnes si espace étroit, trois dès 20rem de largeur de conteneur, davantage sur desktop; la tuile peut s'élargir pour un mot long. Aucun libellé tronqué, aucun changement du registre.
- ERP : groupes canoniques directement visibles, Finance subdivisée selon FINANCE_NAVIGATION_SECTIONS, liens et ordre conservés. Pas de panneau à ouvrir. Les favoris, recherche et palette restent en place. Mon espace RH reste un seul raccourci réel (les sous-actions de la maquette ne créent pas de routes ou d'autorisations fictives).
- Aucun changement de route métier, API, Prisma, permission, entitlement, facture ni données. D2-03 à D2-06 non concernés. D2-07 : QA et OWNER_E2E distincts.

## Validation
QA #783, #1055, standard experience et UX-06 réconciliées avec le nouveau contrat sans retirer les assertions métier. Suite #1264 enrichie sur les deux hubs : chaque mot possède un rectangle unique dans sa tuile, libellé intégral, absence de doublons et d'accordéon, lien interne réel, absence de débordement global aux huit largeurs 320–1440px; Chromium/WebKit. QA Finance #738 et RH #1029/#1036 restent actives. Le workflow existant area:mobile lance les deux moteurs et isole Redis CI avant les autres suites.

OWNER_E2E : ouvrir les quatre groupes en FR/EN, clair/sombre; vérifier Administration entreprise et Abonnement, mots entiers; entrer dans Modules ERP, Opérations, Ventes, Achats, RH, Finance et secteurs autorisés, vérifier les liens, les sous-groupes Finance, Mon espace RH et le retour. Tester membre restreint, Safari/PWA et Android, desktop, zoom. Aucune preuve déclarée avant exécution. Aucun preview, merge ou déploiement avant validation propriétaire. Rollback : revert sans restauration de données.

## En-tête Relations avec les entreprises (extension du périmètre demandée)
La route /enterprise-links ne produit plus de deuxième titre : EnterpriseIdentityUserPanel porte l'unique ModuleHeader compact, Compte global, compteur, Guide des Relations, retour et actualisation partagés. Les KPI, onglets, invitations, liens profonds et consentements ne changent pas. Le test #1264 vérifie l'unicité de l'en-tête et le lien Guide sur les huit largeurs; le test historique d'identité exige désormais un titre unique même après expiration. OWNER_E2E : confirmer l'en-tête unique et le guide accessible en FR/EN, avec retour mobile.
