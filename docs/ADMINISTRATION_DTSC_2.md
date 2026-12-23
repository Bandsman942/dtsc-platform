# Administration DTSC 2.0

Version candidate 1.43.0 · Issue #1316 · Audit du 21 décembre 2026 sur 98b6c67c.

## Guide de prise en main

Ouvrir Administration dans le contexte interne DTSC. Commencer par les décisions en attente. La fiche ouverte depuis une alerte permet de vérifier la pièce et la personne appelée à agir. Si le poste n’autorise pas la décision, revenir à sa propre file. Pour consulter les activités courantes, suivre le lien Activités.

- **Entreprises**. Rechercher le client, ouvrir sa fiche et distinguer les membres actifs du total. Choisir explicitement la transition souhaitée et renseigner son motif. En cas de conflit, relire la fiche avant toute nouvelle tentative.
- **Abonnements**. Comparer les indicateurs sur l’ensemble du filtre, puis ouvrir l’historique depuis la ligne du client. La dernière souscription détermine le statut courant. Un tarif historique manquant reste inconnu. La file des paiements manuels possède sa propre pagination.
- **Direction**. Conserver le même intervalle pour comparer les flux. Lire chaque devise séparément. Distinguer les ventes, les apports et les autres entrées. Une ligne sans classement fiable ne doit pas devenir une vente par déduction.
- **Registres**. Renseigner au moins deux caractères du titre ou de l’identifiant pour chercher au-delà des références récentes dans les formulaires SCO et juridiques. Les suggestions sont limitées à 25 résultats par source autorisée. Affiner la recherche si nécessaire.
- **Sécurité**. Choisir le journal, le résultat et la période avant l’export. Si une demande échoue, lire le message et vérifier la sélection avant de réessayer.

## Rattachement des lots à l’audit

Les numéros définissent le périmètre de revue. Une couverture de code ne constitue pas une recette manuelle des 509 champs.

| Lot | Constats | Vérification attendue |
|---|---|---|
| Priorités métier | 01, 02, 08, 29, 30 | Enregistrer et relire les 17 blocs, refuser une transition sans motif, garder le total filtré sur deux pages, séparer devises et natures. |
| Filtres et calculs | 03–07, 09–14, 20–21, 23–26 | Comparer état courant, membres, historiques, listes, total et export. Rejouer la dernière page après réduction du filtre. |
| Navigation et pilotage | 15–19, 22, 27–28, 46, 49–51, 54–55 | Vérifier les destinations des compteurs, les visites sur 200 jours, le retour, la maturité en attente et les services sans mesure. |
| Gestion | 43–45, 47–48, 52–53, 56 | Vérifier archives, programmation, usage IA, recherche au-delà des premières lignes, erreurs et reprise. |
| Sept postes | 31–42 | Tester CEO, COO, HR & CFO, SCO, MPO, CTO et juridique. Vérifier référence interservice, dossier exact, facture ancienne et conservation du brouillon. |
| Recette | 01–56 | Croiser tests automatiques, revue visuelle, autorisations réelles et décision du propriétaire. |

## Compatibilité des routes

Les exports sans version conservent leurs quatre gestionnaires d’origine. Les liens de la console ajoutent `version=2` pour demander le CSV correspondant aux filtres de la page. Les recherches de candidats, de factures, de références et de contrats réutilisent `/api/admin/internal-registers/console/[datasetId]`. Chaque lecture vérifie la session interne et les droits propres aux données. Tout identifiant de registre inconnu renvoie une erreur 404.

## Contrôles reproductibles

Utiliser les données jetables du job navigateur de Quality Gates. Le scénario refuse les bases distantes. Ne jamais utiliser une session de production.

```sh
pnpm type-check
pnpm lint
pnpm qa:responsive-ui
pnpm qa:standard-experience
node scripts/run-regression-qa-ci.mjs
pnpm qa:routing-scalability
pnpm build
pnpm exec playwright test tests/e2e/issue-1316-administration.spec.mjs --browser=chromium --workers=1
```

Le test crée des identifiants propres à l’exécution. Il vérifie les dimensions 320, 360, 375, 390, 414, 768, 1024 et 1440 px, les libellés de pilotage en français et en anglais, la séparation des files et les contrôles métier. Les captures 390 et 1440 sont produites dans le répertoire de résultats Playwright.

## Recette propriétaire avant fusion

1. Sur mobile et ordinateur, parcourir la console au clavier et au toucher en clair et en sombre. Vérifier le retour et les intitulés longs en français et en anglais.
2. Comparer un administrateur, un profil en lecture seule, un profil sans rubrique et un compte client. Vérifier aussi une URL directe après retrait d’un droit.
3. Rapprocher le total de 21 abonnements actifs à 10 USD avec les deux pages et le fichier exporté. Vérifier qu’une sauvegarde de coordonnées ne renouvelle aucun abonnement.
4. Ouvrir une prestation et une paie depuis leurs alertes. Vérifier que le mauvais poste ne peut pas décider. Simuler une coupure à l’enregistrement d’un formulaire puis reprendre la saisie.
5. Contrôler une référence SCO et une pièce juridique avec puis sans accès à leur service d’origine. Vérifier la facture la plus ancienne et le rapport de direction par devise.

Le scénario Chromium isolé ne reproduit ni la charge de production ni toutes les combinaisons de rôles, langues, terminaux et erreurs réseau. La validation propriétaire reste distincte de la CI.

## Fiabilité des totaux et des envois · #1318 · v1.43.1

- **Totaux des directions.** Les compteurs et les montants viennent de requêtes d’agrégation sur toutes les lignes et toutes les périodes. Les filtres d’un registre ne les modifient pas. « Actifs » exclut les statuts terminés. « À traiter » retient les statuts qui demandent une action ; la priorité seule ne compte plus. Le taux d’exécution apparaît seulement lorsqu’il existe des tâches.
- **HR & CFO.** Les encaissements d’abonnements, les entrées, les sorties et les soldes suivent la définition de la synthèse CEO. Un compte sans devise ou à rapprocher sort du solde et entre dans « Comptes à vérifier ». Le restant d’un budget dépassé vaut zéro. La paie validée ou payée, toujours vide auparavant, est maintenant renseignée. Aucune addition entre devises ; « ? » signale une devise manquante.
- **Diffusions.** Les deux envois de masse demandent une confirmation. Un contenu de newsletter identique est refusé pendant dix minutes avec le statut 409 et le motif `NEWSLETTER_REPEAT_BLOCKED`, y compris après un envoi non confirmé. Sans Redis, ce blocage reste local à une instance du serveur.
- **Erreurs.** Une coupure pendant l’enregistrement des paramètres ou des droits affiche un message et garde la saisie.
- **Période.** Abonnements et Sécurité montrent l’intervalle reçu de l’accueil. Les heures de l’accueil suivent le fuseau du compte.

### Recette propriétaire #1318

1. Ouvrir HR & CFO, puis Opérations. Comparer trois compteurs avec le total affiché dans leur registre.
2. Déplier les indicateurs financiers. Rapprocher au moins une devise et la paie validée avec vos chiffres.
3. Depuis l’accueil, ouvrir Paiements échoués. Vérifier la période affichée, puis la retirer.
4. Couper le réseau, enregistrer les droits d’accès, puis lire l’erreur. Rétablir le réseau et recommencer.
5. Lancer une diffusion, puis choisir Annuler dans la confirmation. Vérifier que rien ne part et que le texte reste en place.
6. Comparer l’heure d’un incident récent avec l’heure de Kinshasa.

## Lisibilité, anglais, mobile et retour · #1320 · v1.44.0

- **Libellés.** Les filtres, cartes, incidents, fonctionnalités et droits montrent un libellé dans la langue du compte. Les codes restent dans les adresses et les exports. L’accueil nomme ses sources en clair, par exemple « Paiements ».
- **Anglais.** Le texte français sert de clé dans `locales/console-admin-copy.en.json`, lu par `useConsoleCopy` ou `consoleCopy`. `scripts/qa-administration-1320.mjs` refuse un texte visible sans version anglaise. Restent dans leur langue d’origine : les contenus saisis, les messages renvoyés par les API et les noms techniques des panneaux IA et ERP.
- **Mobile.** Sous 768 px, le tableau des utilisateurs devient une liste. La fiche plein écran garde le rôle, le statut et les limites.
- **Retour.** Chaque surface plein écran ajoute une entrée d’historique. Le bouton Retour ferme la surface du dessus. Si une fenêtre est ouverte par-dessus, rien ne se ferme et la saisie reste en place.
- **Mode sombre.** Les actions principales de la Console utilisent les tokens `--dtsc-action`, `--dtsc-action-hover` et `--dtsc-action-text`.
- **Permissions individuelles.** Après un enregistrement, la liste se recharge et le bouton redevient actif. La révocation demande un motif dans une fenêtre de confirmation.

### Recette propriétaire #1320

1. Ouvrir Utilisateurs, Entreprises et Abonnements. Lire les listes des filtres : aucun code en majuscules.
2. Sur téléphone, ouvrir Utilisateurs, toucher un compte, modifier une limite, enregistrer, puis appuyer sur Retour. La liste revient.
3. Ouvrir HR & CFO, Opérations, puis un registre. Appuyer deux fois sur Retour : le registre se ferme, puis le panneau.
4. Dans un registre, toucher Nouveau, saisir un texte, puis appuyer sur Retour. Le texte reste en place.
5. Passer en mode sombre. Vérifier les boutons Appliquer, Enregistrer et Nouveau.
6. Passer le compte en anglais. Parcourir l’accueil, Utilisateurs, Abonnements, Contenus, Accès et Paramètres.
7. Dans Accès, accorder une permission à un compte de test, vérifier la liste, puis la révoquer avec un motif.

## Composants communs et couleurs · #1322 · v1.44.1

- **États.** Toute pastille passe par `StatusBadge`. `consoleStatusTone` donne la même couleur au même statut sur tous les écrans : un compte inactif n’est plus vert, un abonnement ou un contrat expiré est ambre partout.
- **Écrans vides.** Les listes sans résultat utilisent `EmptyState`.
- **Contrôles.** Boutons, champs, listes et filtres mesurent au moins 44 px. Les liens placés dans une phrase suivent le texte.
- **Couleurs.** Les survols et le focus de la Console s’affichent. Les intitulés cyan atteignent un contraste de 4,5.

### Recette propriétaire #1322

1. En mode clair et déconnecté, ouvrir Ressources et Documentation. Les boutons Consultation, Rechercher et Accéder à l’application sont visibles.
2. Ouvrir Calendrier et Activités. Les boutons de création sont visibles en clair et en sombre.
3. Ouvrir la page d’accueil publique. L’assistant et le menu « … » sont séparés et répondent tous les deux.
4. Dans Administration, passer la souris sur les filtres et les listes : le survol est visible.
5. Comparer les pastilles dans Utilisateurs, Entreprises, Abonnements, Incidents et Fonctionnalités.
6. Sur téléphone, parcourir Utilisateurs, Abonnements et Sécurité : aucun bouton trop petit ni débordement.

## Livraison et retour arrière

Aucune migration, réécriture d’historique, nouvelle dépendance ou variable de production. En cas de régression, annuler le changement applicatif via une PR de retour arrière. Les décisions métier déjà enregistrées restent conservées. Seule la fusion validée dans `main` peut déclencher la production.
