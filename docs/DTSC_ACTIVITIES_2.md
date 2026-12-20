# Activités DTSC 2.0 · #1314 · v1.42.0

## Architecture et limites

La page serveur vérifie la session, l’adhésion interne active et la fiche RH non sortie. Le poste est une relation ou un code officiel. Le texte du métier ne confère aucun droit de supervision. Les espaces clients conservent EnterpriseTask et leurs circuits propres. Les activités internes continuent à utiliser les tables COO, les demandes collaboratives et les objets des départements. Aucun abonnement, fournisseur, secret ou paramètre à ajouter.

La projection de lecture est une union SQL paramétrée de sources explicitement admises. La vue générale exclut la paie. Le filtre personnel privilégie les affectations, les objets créés et les partages. Le périmètre élargi suit le rôle. Les listes historiques de participants sont découpées en identifiants entiers. Une mention par nom seul doit être rapprochée par le responsable dans la source. Les champs de détail et pièces des demandes sont lus à l’ouverture. Les liens task, request, entityType avec itemId ou entityId utilisent la même visibilité, y compris au-delà de la première page. Un refus donne un message générique.

D2-01 à D2-05 et D2-08/09. ModuleWorkspace, ModuleHeader, ModuleMetrics paired, ModuleToolbar, BusinessList, ContextActions, Dialog et retour de route natif. Recherche et filtres côté serveur, 20 lignes, six par page du jour, six par colonne puis liste de la colonne complète. Une vue peut être mémorisée localement par compte, y compris son texte de recherche. Les sélecteurs historiques des formulaires restent bornés à 250 collaborateurs actifs et 200 opérations. Le Kanban propose les mêmes transitions par menu et à la souris avec confirmation. Un déplacement refusé ne produit aucune mutation visuelle.

## Données et opérations

- GET /activities. Les paramètres view, group, mode, scope, q, owner, priority, status, lane, start, end et page sont normalisés. Les dates civiles sont inclusives, sur la date métier de chaque source ou sa modification en l’absence de date. L’agenda exclut les objets non datés. Les compteurs de tâches restent distincts des signalements de blocage. Les prestations hebdomadaires viennent des entrées réelles et de la soumission approuvée, du lundi au dimanche du compte. Aucune écriture de paie.
- GET /api/activities/tasks/[id]?q=… réservé au COO interne habilité. Recherche bornée à trente libellés de tâches, hors tâche courante et tâches annulées ou archivées. Une tâche non modifiable renvoie 409. Réponses 403 ou 429 si refus ou limite atteinte.
- PATCH /api/activities/tasks/[id]. Session, origine, limite, schéma strict, visibilité par objet, poste, attribution et révision ISO obligatoire. Une transition contient status et le cas échéant blockerReason. Une planification porte estimatedMinutes et prerequisiteId, tous deux effaçables. Une tâche peut avoir un prérequis direct et plusieurs dépendants. Détection récursive des cycles et isolation Serializable. Les validations portent sur tous les résultats réellement cochés et le prérequis validé. Le COO habilité peut renvoyer avec motif ou valider après soumission, sauf auto-validation. Les statuts et l’audit restent historisés. Réponse ok, 400 charge invalide, 401/403 accès ou étape, 409 conflit, dépendance ou checklist, 429 fréquence.
- Les mutations de checklist verrouillent la tâche avec le recalcul. Les commentaires, demandes liées et notifications réutilisent les identifiants de la source. Les notifications restent génériques. Les récurrences et les procédures sont consultées depuis leurs définitions existantes. La gestion des règles reste dans Administration.
- D2-06. La synthèse de pilotage PDF et Excel porte sur les comptes par statut de toutes les pages filtrées. Le retard compte les tâches encore ouvertes après leur date prévue. Le taux de ponctualité compare la date de clôture enregistrée à la date prévue des tâches validées possédant ces deux dates. Les anciennes clôtures peuvent précéder la décision. Les dates de tâches sont des jours civils, les temps sont exprimés en minutes. Les données RH ne sont jamais intégrées à ces exports.

## Mise en service et retour

Migration additive 20261220000100_internal_task_planning, deux champs optionnels, clé réflexive et index. Aucun backfill. Application par le pipeline habituel depuis main. En cas d’incident restaurer le code précédent en laissant les données et l’index. Vérifier les prérequis déjà saisis avant de reprendre les décisions depuis une ancienne version.

## D2-07 · recette

1. Contrôler les listes, les compteurs, la recherche, le clavier et le retour en français et en anglais sur les huit largeurs, clair/sombre et zoom 200 %. Tester une connexion perdue au moment de confirmer.
2. Avec un exécutant et un COO distinct, vérifier l’accès au-delà de 120 tâches, le refus externe et la perte d’adhésion. Essayer une modification concurrente, une validation personnelle et une soumission sans résultat. Créer A puis B dépendant de A, refuser le cycle inverse et valider A avant de démarrer B.
3. Bloquer avec motif, reprendre, soumettre, corriger et faire valider. Vérifier le lien de notification, l’historique et les commentaires. Tester les demandes, les procédures partagées, une réunion, l’agenda et le retour au filtre initial.
4. Comparer la semaine déclarée à la prestation validée. Contrôler le bulletin personnel et l’absence des données RH dans les exports filtrés. Rejouer qa-activities-1314 et le scénario Playwright issue-1314-activities sur la base CI isolée. OWNER_E2E distinct avant fusion.
