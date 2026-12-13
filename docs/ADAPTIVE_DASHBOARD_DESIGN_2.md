# Tableau de bord adaptatif Design 2.0

Le tableau de bord ouvre l’espace actif et affiche les indicateurs, actions et applications disponibles. Le compte personnel conserve ses invitations, consentements, notifications, abonnement et support. Les événements du calendrier sont limités aux événements possédés ou aux invitations acceptées.

## Composition et permissions

- La session identifie le compte. `resolveDashboardContext` recharge le membership actif pour tout espace d’organisation. Un rôle de plateforme ne donne aucun droit supplémentaire dans une entreprise. Les compositions personnelles, communautaires et DTSC interne utilisent les services personnels et collaboratifs applicables.
- `getEnterpriseShellNavigation` fournit les modules navigables après application du registre canonique, de ses overrides, du plan, du secteur, des dépendances et des droits. Le tableau de bord réutilise ce résultat pour la navigation du shell et les applications.
- `lib/dashboard/registry.ts` associe les widgets aux codes de modules, au domaine, à la priorité et à la prise en charge du filtre temporel. Les sous-secteurs SHOP, couture et gaming passent par la sélection canonique. Le catalogue générique d’applications reste disponible dans tous les secteurs qui disposent de modules actifs.
- Chaque projection revalide le contexte et le module côté serveur. Les vues restreintes par boutique utilisent les affectations du domaine. Les projections à périmètre entreprise sont indisponibles lorsqu’une restriction boutique empêche de calculer un total sûr. Les consultations exigent la permission clinique et ne comptent que les consultations du professionnel connecté.
- Les rôles direction, finance, RH, opérations, collaborateur et métiers spécialisés obtiennent la même interface composée à partir de leurs modules autorisés. La configuration personnelle peut modifier l’ordre des cartes et des sections.

## Sources des widgets

| Widgets | Source et unité |
|---|---|
| Tâches, demandes, validations, réunions | Modèles ERP Core v2 et filtres de visibilité du domaine. Compteurs d’objets. |
| File ERP | Tâches et demandes actives assignées, validations attribuées. Nombre total calculé en base et aperçu limité à 12. Les destinations reprennent les liens profonds ERP. |
| Finance opérationnelle, créances, dettes, paiements | Projections existantes de Finance. Les objets ouverts et échéances restent des nombres d’objets. |
| Compte de résultat | Service des états financiers, grand livre et devise fonctionnelle. Les produits, charges et résultat suivent le même calcul que le compte de résultat. |
| Effectifs, temps, paie, projets et maintenance | Modèles dédiés RH, projets et actifs. Les minutes des relevés approuvés et les compteurs de lots de paie suivent le périmètre RH canonique. Les montants salariaux restent dans le domaine RH. |
| Pipeline, commandes et stock | Opportunités ouvertes, commandes confirmées dans la période et positions de stock à quantité physique nulle ou négative. Une position correspond au niveau d’agrégation du solde, avec entrepôt, emplacement ou lot selon la configuration. |
| Retail | Ventes au comptoir finalisées par devise et boutique, panier moyen en décimal, Mobile Money selon le périmètre de la caisse, recharges dans le périmètre entreprise et clôtures soumises selon les droits de clôture. |
| Santé et pharmacie | Comptages de rendez-vous, consultations du professionnel, patients actifs sous permission clinique et dispensations sous autorisation du domaine. Les lots expirés ou à échéance dans les 30 jours sont comptés uniquement s’il reste du stock. |
| Industrie, couture, gaming, éducation | Ordres créés, contrôles enregistrés, lots de vêtements mis à jour, capacité et sessions actives gaming, candidatures soumises et inscriptions actives. Les applications complémentaires viennent du registre actif. |
| ONG/ASBL | Socle ERP accessible dans `main`. Les codes supplémentaires proposés par #1274 restent liés à cette PR. |

Une période est un intervalle semi-ouvert fondé sur les dates civiles de l’organisation. Les écritures comptables et les clôtures sont converties en dates métier. Le filtre boutique cible les ventes au comptoir. Le filtre département s’applique aux tâches, demandes et réunions et conserve leur visibilité métier. La comparaison utilise la même durée en jours civils avant la période sélectionnée. Les montants de devises différentes restent distincts.

## Guide utilisateur

1. Choisir une période ou saisir les dates. Pour les ventes au comptoir, sélectionner une boutique disponible. Pour les tâches, demandes et réunions, sélectionner un département disponible. Les cartes qui affichent la situation actuelle gardent leur périmètre.
2. Utiliser la flèche d’une carte pour consulter le détail dans son module. La file de travail ouvre chaque tâche, demande ou validation concernée.
3. Chercher une application par son nom ou son groupe. L’étoile place le module dans les favoris. Les préférences suivent le compte et l’espace.
4. Dans **Personnaliser**, déplacer une carte ou utiliser les flèches pour modifier son ordre au clavier et sur mobile. Masquer les cartes facultatives, choisir leur largeur ou restaurer les réglages. Sélectionner **Enregistrer** pour appliquer la disposition.

## Persistance et contrôle de concurrence

La migration additive crée `DashboardPreference`. La clé associe le compte et l’espace actif. Le document JSON porte sa version. Une révision empêche deux fenêtres de s’écraser. Les préférences sont réconciliées côté serveur avec la visibilité courante, au chargement et à l’écriture. Une alerte de renouvellement obligatoire reste visible indépendamment de la disposition.

## Lectures et performance

- `GET /api/account/preferences?widget=…` renvoie uniquement la projection autorisée pour le widget. Les états sont renseignés, vide, indisponible, accès refusé ou configuration requise. Le zéro provient d’une requête réussie.
- `PATCH /api/account/preferences?view=dashboard` exige la même origine, la session, l’espace actif et un payload validé. À la suite d’un changement de révision, la réponse 409 invite à actualiser. Les deux routes utilisent des limites par compte et des réponses privées sans stockage.
- Le chargement des cartes démarre près de la zone visible. Les changements de filtre ne relancent que les lectures dépendantes. L’agenda et la file ERP sont suspendus séparément. Il n’y a ni polling global ni cache de projection partagé ajouté.

## Recette

| Parcours | Vérification |
|---|---|
| Personnel, DTSC interne et entreprise | Comparer la composition en changeant d’espace dans une session. Contrôler le contexte, les favoris et la disposition à la reconnexion. |
| ERP par rôle | À partir de la source, comparer un total de file supérieur à 12, les accès profonds, les KPI Finance et la révocation d’un droit. |
| Retail avec deux boutiques | Vérifier les ventes et le panier moyen sur chaque boutique. Soumettre un filtre hors périmètre via le test de route. Révoquer la dernière affectation et répéter la lecture. |
| Secteurs | Vérifier SHOP contre RETAIL général, santé clinique contre Finance, pharmacie, industrie, couture, gaming, éducation et ONG avec les modules réellement actifs. |
| Mobile, tablette et desktop | Vérifier 320, 360, 375, 390, 414, 768, 1024, 1280 et 1440 px, FR/EN, clair/sombre, clavier, libellés longs et navigation PWA. |
| Persistance | Enregistrer une disposition, vérifier la nouvelle révision, simuler deux fenêtres et vérifier le rejet de la version périmée. |

Le scénario E2E authentifié doit tourner sur une instance de test et une base isolée préchargée. Le propriétaire donne la validation finale sur la PR. La migration et la CI doivent être prouvées sur le SHA proposé.

## Couverture à compléter

La couverture des agrégats spécialisés reste partielle, notamment les flux de trésorerie, la consommation des budgets, les congés, les présences, les parcours santé et pharmacie complémentaires et les services collaboratifs avancés. La file ERP regroupe les tâches, demandes et validations, avec les actions du compte à côté. Le détail métier s’ouvre dans le module canonique. Les graphiques avancés et les mesures comparatives de performance restent à qualifier.

## Retour arrière et ONG/ASBL

Revenir à la version applicative antérieure par une PR de revert. Conserver la table additive pour préserver les réglages et permettre un redéploiement. Une fois le Dashboard livré et la production vérifiée, actualiser #1274 depuis `main`, raccorder les widgets ONG aux modules devenus navigables et rejouer la recette RBAC et secteurs.
