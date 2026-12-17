# Abonnement 2.0 — #1299

Base `main` b14d6469a9040c710db8d2841820b09fbcd188d1 (1.37.1), candidat 1.38.0. Impeccable D2-08 : shape/critique, layout, typeset, colorize, adapt, harden, optimize, polish et audit. Méthode appliquée manuellement ; aucune commande skill exécutée. D2-01 à D2-07 restent opposables.

## Audit initial et première tranche
- `app/billing/page.tsx` : en-tête volumineux, sections en tiroirs et accordéons, duplication offre/capacité, KPI factures mélangeant deux scopes, 10 résultats par liste, libellés FR techniques et bouton retour flottant. En-tête compact, état nommé, métriques non mélangées, jauges avec limites comparables, liens réels et retour du header.
- Message(role=user) est le compteur utilisé par les routes Chat ; UsageLog fournit la somme des jetons. Période : minuit serveur identique au contrat Chat existant. Les mesures sont individuelles, non collectives ; les sources de connaissance de l'organisation ne sont pas comparées à un plafond collectif. DTSC interne : aucun ratio, limites administrées par utilisateur à qualifier séparément. Le seuil de proximité de 80 % est un signal UX, pas un seuil d'enforcement.
- Catalogue publié, `resolvePersonalCommercialContext`, `getOrganizationEntitlements`, `getCanonicalAiUsageLimits` inspectés ; les prix et quotas viennent de la base, jamais des maquettes. Facturation historique : contrôle membership actif avant requêtes organisation ; billing records réservés OWNER/ADMIN ; factures du propriétaire ou OWNER/ADMIN. Route `/api/invoices/[id]/pdf` inspectée ; politique historique ADMIN et propriétaire de facture non modifiée. Vérifier l’ensemble des routes, la sémantique des factures et l'isolation en CI avant enrichissement.
- Préserver composants BillingPlans, OrganizationBillingPlans, SubscriptionRenewalActions, ManualSubscriptionPaymentsAdmin et ancres. Ne pas activer de PSP ou auto-renouvellement non certifié. Aucune somme de devises, aucun historique estimé. Ne pas mélanger quota sources IA, documents ERP, stockage ou support.

## Suite des lots pondérés
L1 audit 10 ; L2 overview 20 ; L3 catalogue 15 ; L4 facturation 15 ; L5 renouvellement 10 ; L6 graphiques 15 ; L7 UX/accessibilité 10 ; L8 QA 5. Progression estimée au commit : L1 60%, L2 35%, L3 0%, L4 10%, L5 0%, L6 25%, L7 10%, L8 10% = 19,75% pondéré ; aucun lot certifié.

## Recette à exécuter (NOT_EXECUTED)
- Contrôle des accès membre actif/retiré, OWNER/ADMIN, membre ordinaire, deux organisations, compte personnel et DTSC interne ; absence de fuite factures/records, deep link de validation manuelle et PDF autorisé/refus.
- Exactitude message/jeton et limites zéro, inconnues, dépassement ; scope, période, locale, nombres longs ; rapprochement du catalogue et de l'interface de paiement réelle.
- Huit largeurs 320/360/375/390/414/768/1024/1440, zoom 200%, FR/EN, clair/sombre, clavier, Axe, navigation, safe areas ; aucun débordement global. Préserver QA historiques. Diff check, Prisma, type-check, lint, regression, build, Quality Gates, tests PostgreSQL/navigateur. Aucun test local exécuté via connecteur.
- OWNER_E2E explicite avant squash main ; Vercel READY et release native après fusion. Rollback par revert de PR (aucune migration, aucun changement environnement).

## Tranche 2 — 17/12/2026
- CI précédente : 10/10 workflows échec ; Quality gates bloqué sur labels PR et case CONTRIBUTING exacte. Métadonnées corrigées sans neutraliser les gates.
- Comparateur interactif deux offres, audience personnel/organisation, USD formaté et limites du catalogue. Pas de lien de souscription organisation sans contexte client. Actions existantes préservées.
- Répartition des factures par statut issue d'un groupBy serveur dans le périmètre autorisé, toutes pages, sans sommer les devises. Historiques encore bornés à 10 ; filtres/pagination et agrégats monétaires restent ouverts.
- Sections inline, raccourcis vers factures/paiements, suppression des accordéons historiques ; ancres de renouvellement conservées. Nouveaux libellés FR/EN ; historique résiduel à traduire.
- Estimation L1 70%, L2 65%, L3 55%, L4 40%, L5 15%, L6 45%, L7 25%, L8 15% : 45,75% pondéré. Aucun lot certifié, tests locaux non exécutés, aucun merge ni déploiement.

## Tranche 3 — 17/12/2026
- CI afe26706 : échec gouvernance sur milestone actif absent de la PR, rattachement au milestone 1 effectué. Aucun résultat de compilation à ce SHA.
- Historique SaaS unifié, filtres serveur par périmètre/type/statut/référence/période UTC, pagination stable 10 lignes, plafond de navigation 1000 pages annoncé ; agrégats par devise/statut sur toutes les lignes filtrées, sans confusion entre montants en attente et reçus. Payment est la source canonique ; BillingRecord reste registre historique séparé (10 entrées, pas de total). Non-admin organisation : factures dont il est propriétaire, paiements personnels uniquement. Les anciennes routes restent inchangées.
- Échéance effective et jours restants, couleurs sémantiques, lien vers renouvellement personnel ; aucun prélèvement automatique. QA statiques historiques alignées sur les nouveaux libellés i18n et composants, sans retirer le contrôle de présence de la fonction métier.
- Progression estimative L1 80%, L2 75%, L3 55%, L4 70%, L5 55%, L6 55%, L7 45%, L8 25% = 61,25% pondéré. Tests locaux non exécutés, pas de certification. Restent graphiques temporels, quotas collectifs vérifiables, checkout et historique legacy, FR/EN complet, recette et CI.

## Tranche 4 — 17/12/2026
- CI 7a4bdf39 : 10/10 workflows success, Quality gates success ; recette navigateur authentifiée skipped. Aucun OWNER_E2E.
- Graphique des paiements PAID datés, six mois calendaires UTC, par devise, somme Decimal exacte, mois courant partiel. Requête agrégée paramétrée avec contrôle membership OWNER/ADMIN dans SQL ; aucun rapprochement PSP présumé. Zéro sur mois sans paiement seulement pour devises observées. Pas d'historique inventé.
- Jauges collectives des adhésions actives et modules activés pour gestionnaires, depuis membership et entitlements ; autres quotas sans consommation certifiée non simulés. Renouvellement : échéance essai/abonnement effectif, sans attribuer une ancienne échéance payante à un plan gratuit. Comparateur organisation : lien de souscription réservé aux gestionnaires.
- Cartes offres compactes, textes de paiement FR/EN, garde anti-double clic local, récupération erreur réseau et état pending. Aucun changement du protocole fournisseur ; idempotence serveur à certifier séparément. Pas de nouvelle dépendance. Restent parité des libellés historiques, capacités IA collectives et stockage métier à qualifier, QA ciblée et navigateur.
- Estimation L1 85%, L2 85%, L3 80%, L4 80%, L5 65%, L6 75%, L7 65%, L8 45% = 76,00% pondéré. Nouvelle CI et OWNER_E2E non certifiés.

## Tranche 5 — 17/12/2026
- Capacités IA Entreprise : extraction du compteur canonique en lecture seule partagé avec le service IA ; rôle gestionnaire canonique, accès module read, assistant déjà présent et configuration non désactivée. Aucune création ni réactivation de module/assistant. Messages/jetons mensuels UTC, sources et stockage IA actuels ; distincts de l'usage individuel et du stockage métier.
- Primitive jauge partagée entre individuel/organisation/IA, zéro distinct de plafond inconnu. Libellés historiques du module bilingues, date/stockage localisés, jargon commercial remplacé par une note concise. Les descriptions d'offres administrées restent celles du catalogue (pas de champ EN dans le contrat actuel). Registre historique séparé ; montant Decimal. Validation dates erronées et réponse de checkout entreprise sans référence non déclarée succès.
- Reste : mesure consolidée stockage/documents ERP et appels non certifiée (plafonds seuls, aucun chiffre inventé), registre legacy borné, recette navigateur/ACL/PSP réelle, tests fonctionnels ciblés et CI finale. Progression estimée L1 90%, L2 95%, L3 85%, L4 85%, L5 75%, L6 90%, L7 85%, L8 55% = 85.75% pondéré. Aucun OWNER_E2E. Aucun déploiement.
- Ajout de contrôles statiques à la QA catalogue déjà intégrée à la régression : parité FR/EN, clés utilisées, jauges, cloisonnement, compteur IA partagé et paiements par devise. Exécution CI encore à vérifier ; pas un test fonctionnel.

## Tranche 6 — 17/12/2026
- Suivi renouvellement : recherches indépendantes des demandes ouvertes et dernières demandes personnelles/organisationnelles, sans limite arbitraire commune. Protection locale contre double soumission, ticket existant et autorisation ; verrou serveur historique conservé. Présentation inline colorée, date invalide traitée comme inconnue.
- Plafonds métier non mesurés explicitement identifiés. Audit : EnterpriseDocument et ses versions ne couvrent pas à eux seuls les documents sectoriels, stockage partagé ou les appels (durée de salle et chevauchement mensuel non assimilables à facturation). Pas de ratio ERP trompeur. Pas de modification de contrat commercial.
- Fonctions pures partagées pour dates, échéance et jauges ; assertions exécutables sur seuils et dates dans la QA catalogue, en plus de contrôles statiques. Test historique #1001 aligné sur le contrôle renforcé paymentAvailable && canManage.
- Estimation L1 95%, L2 95%, L3 85%, L4 85%, L5 90%, L6 90%, L7 90%, L8 65% = 88,75% pondéré. Recette navigateur authentifiée, tests PostgreSQL d'isolation et CI du commit restent à confirmer ; aucun OWNER_E2E, merge ou déploiement.

## Tranche 7 — 17/12/2026
- CI 2357dd94 : gouvernance/migrations OK, Type check TS2322 (days nullable). Correction explicite du narrowing et de la date invalide. Comparateur : labels sur une ligne séparée aux petites largeurs, stockage Mo/Go, formulaire historique resynchronisé après navigation.
- Recette Playwright dédiée #1299 ajoutée au job authentifié existant, sans déploiement. Fixtures exclusivement PostgreSQL CI : propriétaire/membre, factures et paiements USD/CDF, pagination, PDF autorisé/refusé, comparaison clavier, huit largeurs, thèmes et FR/EN, Axe et captures. Aucun appel PSP réel. Exécution à confirmer ; zoom natif 200% et test multi-tenant distinct à compléter si non couverts.
- Estimation L1 95%, L2 95%, L3 95%, L4 90%, L5 95%, L6 90%, L7 95%, L8 75% = 92,50% pondéré. Aucun OWNER_E2E, aucune fusion ni déploiement.

## Tranche 8 — 17/12/2026
- CI 085aba87 : 9 workflows historiques réussis, Quality (TypeScript, lint, QA et build), gouvernance, migrations et Calendar HTTPS réussis. Seul job navigateur authentifié échoué avant le test #1299 : #1264 attendait l'ancien dialogue de renouvellement. Contrat adapté à la nouvelle section inline et lien d'ancre ; test de retour du dialogue conservé sur Support (section new-ticket encore en workspace). Aucun contournement des gates.
- Recette #1299 enrichie : deuxième organisation synthétique avec factures/paiements étrangers, refus PDF, changement FR/EN via API canonique et zoom natif Chromium 200% selon la méthode calendrier déjà présente. Nettoyage des fixtures et interdiction environnement non isolé. Tests non encore exécutés sur nouveau SHA.
- Estimation L1 100%, L2 95%, L3 95%, L4 95%, L5 95%, L6 90%, L7 95%, L8 80% = 94,00% pondéré. Reste certification navigateur, contrôles fonctionnels et limites métier documentées ; pas de paiement PSP réel ni OWNER_E2E. Aucun merge/déploiement.

## Tranche 9 — 17/12/2026
- Inspection de 64e1cf6a : la fixture étrangère est insérée avant les factures locales ; invoiceIds[0] désignait donc la facture étrangère également dans le test de succès PDF. Correction par identifiant local explicite, contrôle séparé de la facture appartenant au membre, décompte exact, test du périmètre personnel et de la date UTC invalide. Aucun assouplissement de RBAC ni de gate. CI 64e1cf6a en cours avant remplacement, gouvernance et migration réussies ; nouvelle CI à certifier.
- Estimation maintenue à 94% : correction et extension de recette, sans déclarer les tests exécutés ni augmenter artificiellement l'avancement. Aucun OWNER_E2E, merge ou déploiement.

## Tranche 10 — 17/12/2026
- CI 37a6a9a9 : 9/10 workflows réussis ; Quality, Governance, Migration, Calendar HTTPS réussis. Recette authentifiée : #1264 et tests précédant #1299 réussis ; #1299 atteint Axe après isolation deux organisations, PDF, filtres, pagination, deux devises, sélection clavier et huit largeurs. Échec color-contrast sur premier bouton du comparateur (job 154406669329, ligne 114). Les contrôles postérieurs, dont zoom natif 200%, ne sont pas encore certifiés.
- Correction locale : rail sur surface canonique, texte actif bleu foncé/blanc en clair, ciel/ardoise foncée en sombre, texte inactif ink (au lieu de muted) sur surface. Focus avec décalage, sélection aria-pressed conservée. Axe WCAG inchangé, deux états testés par clavier dans les deux thèmes, diagnostic détaillé en cas d'échec. Aucun changement PSP, aucune migration ni dépendance. Nouvelle CI à certifier. Estimation maintenue à 94% jusqu'aux preuves complètes ; OWNER_E2E NOT_EXECUTED.
