# Calendrier 2.0 — #1294
Candidat v1.37.0. Base main 54fbdc0c19501cb402df9e919b3c4c53048a2925. Statut DRAFT.

## Contrats conservés et audit initial
Les événements, invitations, ressources, disponibilités, exceptions, réunions, projections ERP et permissions existants restent canoniques. Les lectures historiques de la page sont bornées à 300 événements, 100 invitations et l'agenda ERP à -14/+60 jours. Le formulaire datetime-local dépend encore du navigateur; la synchronisation complète et les périodes exactes ERP restent à qualifier. Les données RH privées et les prestations/paies ne sont pas assimilées aux disponibilités.

## Tranche 1
- Design D2-08 : méthode Impeccable permanente, documentation, aucun paquet runtime ajouté. Référence officielle 4.13.16 consultée; exécution du skill et audit rendu NOT_EXECUTED. Lucide, Button/Input, Radix via primitives, cn, tokens, CSS; animation JS non nécessaire.
- Calendrier principal : navigation jour, semaine, mois, année, agenda 30 jours, date précise, aujourd'hui; grille hebdomadaire/mensuelle desktop et liste responsive, détail existant à la demande et actions autorisées; calendrier placé avant les panneaux de planning et d'outils. Pas de grille horaire, glisser-déposer ou récurrences nouvelles à ce stade.
- Projection GET /api/calendar?projection=events : même session, tenant, ACL, entitlement et portée mine/team que GET historique. Enveloppe UTC bornée à 370 jours, filtre civil exact côté client, lecture 301 maximum, 300 résultats et indicateur hasMore. Pas de disponibilité/collaborateurs rechargés à chaque navigation. Les recherches et totaux sont explicitement limités aux événements chargés; pagination exhaustive et recherche serveur restent à faire. Annulation des lectures obsolètes, erreur distincte de zéro résultat. Aucune migration, aucun élargissement de droit.
- QA de dates civiles (DST, année bissextile, fin exclusive à minuit, période invalide), contrat FR/EN et vérifications statiques de projection intégrées à qa:regression. Tests HTTP/DB et navigateur à ajouter et exécuter. Pas de preuve locale complète déclarée.

## Restant avant clôture
L1 audit complet; L2 polish et détail plein écran mobile; L3 grille horaire et limites/pagination; L4 récurrences/rappels et conversion civil/UTC; L5 sources ERP/déduplication; L6 disponibilité/conflits; L7 réunions; L8 confidentialité/agendas; L9 recherche serveur et mesure performance; L10 recette complète. Aucun pourcentage de certification acquis avant preuve. Règles #1164 et P0 conservées.
Rollback : revert de la PR après validation, aucun changement de schéma ou de données. Production depuis main uniquement.

## Tranche 2 — grille horaire et mutations civiles
- Jour/semaine : grille de 24 heures, en-têtes de jour/heure persistants, scroll local, événements concurrents empilés dans l'heure de début, continuation multijour explicite, ajout prérempli à partir d'une case. La hauteur d'une case n'exprime pas la durée; les heures exactes sont libellées. Aucun statut libre/occupé inféré.
- Formulaire événement : timezone utilisateur explicite, conversion civile → UTC ISO, rejet heures inexistantes/ambiguës (DST), maintien exact des instants historiques inchangés, validation début/fin, verrou de soumission et erreurs réseau. Aucun changement du contrat API ni des droits.
- Tests purs ajoutés pour Kinshasa, DST de New York, instants historiques, dates invalides et continuation; CI et audit rendu encore requis. Grille proportionnelle/drag-and-drop, récurrences, rappels, synchronisation ERP et parcours mobile complet non certifiés.

## Tranche 3 — agenda ERP
- Une seule autorisation des sources dans loadUnifiedWorkCalendar pour la page et GET /api/calendar/unified. Les droits calendrier ne suffisent plus pour les tâches, demandes, validations, réunions, documents ou workflows : contrôles canoniques de module, visibilité d'objet, documents selon ACL détail et workflows selon types lisibles et réunions visibles. Un lien historique reconnu ne remplace plus une source canonique inaccessible/archivée/hors période. Les objets calendrier originaux restent disponibles selon leurs ACL; projections unifiées en lecture seule.
- Agenda unifié mensuel, précédent/suivant/aujourd'hui/actualiser, filtre civil exact, recherche locale et filtres source avec compteurs bornés, chargement/erreur séparés, abandon des requêtes obsolètes, liens métier inchangés. Pas de duplication persistée.
- Reste : fusion de la représentation ERP dans la grille horaire, projets, autorisations fines complémentaires (notamment autres objets polymorphes), tests négatifs HTTP/PostgreSQL, localisation de tous les libellés, pagination exhaustive, mesure de latence. Les limites 500 par source restent explicites. Aucune promotion de maturité.

## Tranche 4 — projections ERP dans le calendrier principal
Jour/semaine/mois/agenda : lecture ERP distincte et bornée, filtre par source, liens directs en lecture seule, échéances journée entière sur rail dédié, accents accompagnés de libellés. Aucune conversion en événement modifiable. Déduplication des copies uniquement lorsqu'une projection canonique autorisée est effectivement retournée. En cas d'échec ERP le calendrier reste utilisable, état explicite. Année : calendrier seul (limite serveur 93 jours), ouvrir un mois pour ERP. L'agenda ERP autonome demeure disponible. Périmètre mine/team appliqué aux droits de visibilité par source; documents dans leur ACL canonique, pas de promesse de confidentialité supplémentaire. Tests HTTP/DB et rendu restent nécessaires.
