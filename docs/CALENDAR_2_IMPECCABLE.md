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
