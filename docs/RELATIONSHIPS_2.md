# Relations entreprise 2.0 — #1292

Baseline main 8667e74d6f471e93e0eeaeee21e6e5cbdc000012, v1.35.0 READY. Candidat v1.36.0. Autorisation propriétaire 16/12/2026. Refs #81 #1164 #785 #886 #920 #921.

## Audit initial (inspection statique)
- app/enterprise-links/page.tsx : route globale, requireUser, recherche invitation liée au compte. Le spread de preview transmettait digest e-mail et références internes inutilisées. Projection explicite désormais.
- components/enterprise/identity-links/enterprise-identity-user-panel.tsx : 4 vues existantes, détail plein écran, snapshot de ligne susceptible d'être périmé après refresh ; détail désormais sélectionné par ID et résolu depuis les props courantes. Vue explicite après décision. FR/EN partiel, dates FR fixes, navigation et requêtes à consolider.
- lib/enterprise/identity-links/service.ts : listUserIdentityLinks plafonné à 200, compteur UI limité à cette fenêtre, tri non stable pour dates égales. Pagination, recherche et totaux serveur à implémenter sans casser le contrat historique de l'API compte/ONG. Références par organisation et identité à auditer.
- API account decision/cancel : session, origine, rate limit, révision et audit existants. Schémas/transition USER_CONSENT_REQUIRED à réconcilier avec services, ne pas ajouter d'action sans preuve. Aucune modification de ces mutations dans cette tranche.
- Overview entreprise : service scoped, historique déjà paginé, CRM et adaptateurs à réconcilier. Aucun accès ERP implicite.

## Réconciliation
#785 : référentiel historique 22 devenu 23 types (contracts.ts), #916 QA 23 x 15; preuves distinctes des opérations économiques. #886 : adaptateurs existants POS/Omni/Gaming/loyalty/cashback/credit/delivery à auditer et tester par effet réel. #920 : sécurité et UX par route, tests cross-tenant. #921 : dernier lot, reste ouvert jusqu'à preuves des dépendances #917–#920. Aucune fermeture de parent ni promotion commerciale.

## Maquette fonctionnelle
Compte global : en-tête compact + action demander une relation, quatre indicateurs exhaustifs, barre recherche et filtres, rail À traiter / Actives / Demandes / Historique, liste plate paginée, détail plein écran sur mobile avec actions autorisées et preuves. Onglets résumé/avantages/historique réutilisent les sources canoniques. ONG existant préservé. Pas de nouvel annuaire.

## Livraison
L1 audit initial partiel ; L2–L8 non certifiés. Première tranche L3/L4 et complément Annonces : extrait 320 caractères environ, 4 lignes, lien détail autorisé, pas de rendu riche dans le fil publié. Tests historiques préservés, #1283 renforcé. Aucun schéma ni dépendance, rollback par PR. OWNER_E2E distinct requis avant fusion, CI NOT_EXECUTED. Aucun Preview, aucun déploiement manuel.

## Tranche 2 — liste serveur
Lecture paginée par vue (20), recherche littérale bornée à 120 caractères sur nom entreprise/personne et finalité, compteurs exhaustifs du filtre, tri date + id, transaction RepeatableRead. Deep link rechargé dans le même userId même hors page. Projection personne et références fournisseur vérifient la paire organisation/identité. Ancienne API liste et ONG conservées ; aucun nouveau handler ni migration. Navigation URL et pagination, compteurs indiquent recherche active. Tests à ajouter et CI NOT_EXECUTED.

## Recette tranche 2
Tests synthétiques #1292 : 41 résultats sur trois pages, 20/20/1, ordre stable pour dates égales, caractères LIKE littéraux, faux positif et lien tiers exclus, deep link hors page, projection invitation sans condensat d'e-mail ou token, huit largeurs. Exécution via Quality gates sur PostgreSQL CI isolé. NOT_EXECUTED avant résultat réel.

## Qualification — correctif QA historique #636
Le workflow 49821041174 échoue sur le marqueur statique `setDetailTarget({ kind: "link", link })` alors que le détail est désormais résolu par identifiant depuis la projection courante. Assertion remplacée par cinq contrôles (ouverture par ID, données courantes, deep link autorisé, disparition de la fiche et interdiction de snapshot). Recette #1292 renforcée par ouverture réelle de la ligne. Les gardes de décision révisionnée, révocation, isolation et consentement ne sont pas modifiées. Migration et gouvernance réussies sur bbb2644 ; nouvelle tête à certifier, aucun E2E revendiqué.

## Tranche 3 — correction TypeScript et UX
CI 49821876919 : gouvernance et migrations SUCCESS ; Type check bloqué uniquement par TS2739, aperçu du composeur Annonces ne recevant pas les nouvelles propriétés de fil. Le contrat preview devient un objet optionnel contenant les deux propriétés requises ensemble ; aperçu intégral sans preview, fil compact avec preview. Relations : traduction FR/EN des vues, formulaires, actions, statuts et détail principal, dates selon langue (fuseau non modifié), verrou synchrone de mutation et refresh sur conflit. Aucun changement de permission ou de transaction métier ; CI et navigateur à qualifier. Les parcours ONG et avantages restent à auditer séparément.

## Tranche 4 — avantages : quotas et affichage
Audit : le snapshot compte utilisations depuis une fenêtre 1 000 et ne distingue pas historique tronqué ; le panneau conserve parfois le snapshot antérieur pendant la lecture. Le snapshot utilise désormais un agrégat SQL paramétré sur le registre complet (organisation + lien + compte + avantage, statuts non rejetés/annulés, fenêtre glissante 24h par jour), fourni au résolveur canonique. Historique borné 100 + indicateur de suite ; aucune modification de consommation, annulation, posting ou adaptateurs. Test Shop2 #786 étendu avec 1 001 lignes annulées masquant une utilisation active, limites totale et période vérifiées sur base jetable. UI : effacement pendant refresh, invalidation des réponses obsolètes, clé par relation/révision, refus visible, erreur récupérable et verrou de mutation. Restent à auditer : plafonds des listes avantages/assignations, quotas des chemins de mutation/adaptateurs, notification post-commit et certification financière #886/#921. CI non exécutée sur nouvelle tête.

## Tranche 5 — convergence du calcul de quotas
Le calcul transactionnel ne doit pas lire un sous-ensemble arbitraire de 100 000 écritures. Nouveau helper SQL paramétré `countRelationshipBenefitUsages` sur client/transaction courant, filtre organisation+lien+utilisateur+avantage, exclut REJECTED/CANCELLED, préserve exclusion de la réservation en cours et même instant de calcul. Utilisé par évaluation générique, demande, POS, Omnicanal, Gaming, fidélité, cashback POS/Omni, livraison et crédit manuel. Preview POS agrège par paire avantage/lien avec jointure d'identité. Aucun changement de montant, verrou existant, idempotence, statut de consommation, écriture ni inverse métier. Test #786 étendu au refus réel de demande quota épuisé et absence de nouvelle utilisation. Les plafonds de candidats/assignations, la convergence des verrous entre adaptateurs, les tests concurrents et la certification des effets réels demeurent à auditer. CI nouvelle tête NOT_EXECUTED ; preuve historique Shop2 étape POS/finance/relations SUCCESS sur 31a936eb.
