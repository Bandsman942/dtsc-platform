# Tableau de bord adaptatif Design 2.0

Le tableau de bord ouvre l'espace actif et affiche les indicateurs, actions et applications disponibles. Le compte personnel conserve ses invitations, consentements, notifications, abonnement et support. L'agenda combine les événements de calendrier possédés ou acceptés et les réunions ERP où l'utilisateur est organisateur ou participant. La collaboration présente les conversations récentes de l'espace actif, avec les messages et mentions non lus par conversation.

## Présentation (#1363)

L’écran suit cet ordre par défaut : actions attendues, indicateurs, applications, agenda et collaboration, compte et abonnement. L’ordre enregistré par chaque personne prime. Les actions montrent cinq lignes, les indicateurs et les applications six, puis la liste complète à la demande. Les filtres sont rattachés aux indicateurs. Une mesure listée dans `dashboardMetricAttention` prend sa couleur d’état dès qu’elle dépasse zéro. L’heure d’actualisation est affichée une fois, pour la lecture la plus récente.

## Composition et permissions

- La session identifie le compte. `resolveDashboardContext` recharge le membership actif pour tout espace d'organisation. Un rôle de plateforme ne donne aucun droit supplémentaire dans une entreprise. Les compositions personnelles, communautaires et DTSC interne utilisent le registre des applications standard. Le contexte communautaire a ses propres préférences et met en premier ses conversations et ses contacts autorisés. Les activités internes exigent un dossier collaborateur et la console exige le rôle d'administration DTSC.
- `getEnterpriseShellNavigation` fournit les modules navigables après application du registre canonique, de ses overrides, du plan, du secteur, des dépendances et des droits. Le tableau de bord réutilise ce résultat pour la navigation du shell et les applications.
- `lib/dashboard/registry.ts` associe les widgets aux codes de modules, au domaine, à la priorité et à la prise en charge du filtre temporel. Les sous-secteurs SHOP, couture et gaming passent par la sélection canonique. Le catalogue générique d’applications reste disponible dans tous les secteurs qui disposent de modules actifs.
- Chaque projection revalide le contexte et le module côté serveur. Les vues restreintes par boutique utilisent les affectations du domaine. La révocation de la dernière affectation autorisant les ventes retire la carte POS et son sélecteur au prochain chargement. Les projections à périmètre entreprise sont indisponibles lorsqu'une restriction boutique empêche de calculer un total sûr. Les consultations exigent la permission clinique et ne comptent que les consultations du professionnel connecté.
- Les rôles direction, finance, RH, opérations, collaborateur et métiers spécialisés obtiennent la même interface composée à partir de leurs modules autorisés. Les postes métiers font remonter leurs cartes autorisées, par exemple le laboratoire ou les consultations. La configuration personnelle peut modifier l’ordre des cartes et des sections.

| Profil | Composition et périmètre à vérifier |
|---|---|
| Compte personnel | Invitations, relations, notification, support, historique privé et consommation du compte. Un widget d'organisation doit répondre 403 dans cet espace. |
| Direction d'entreprise | Ensemble des domaines réellement disponibles pour la direction et l'abonnement actif. La direction Retail peut comparer les boutiques accessibles. |
| Finance et RH | Priorités d'affichage spécialisées par poste. Les règlements, soldes et budgets suivent les droits Finance. La paie, les congés et les contrats utilisent leurs périmètres RH. |
| Opérations ou collaborateur | File des objets affectés et liens vers les applications autorisées. Le filtre département renvoie 403 hors du périmètre du sélecteur. |
| Collaborateur Retail | Le sélecteur propose uniquement les boutiques autorisées à la vente. Une boutique tierce et la dernière affectation révoquée sont testées sur la base isolée. |
| Équipe de soins et administration santé | La composition vérifie les droits clinique, laboratoire et rapport avec les mêmes résolveurs que la lecture des agrégats. Les droits administratifs et cliniques sont distincts. |
| DTSC interne et communautaire | Les services personnels et collaboratifs dépendent de l'espace actif. Les droits globaux DTSC n'accordent aucune visibilité ERP client. |

## Sources des widgets

| Widgets | Source et unité |
|---|---|
| Tâches, demandes, validations, réunions | Modèles ERP Core v2 et filtres de visibilité du domaine. Compteurs d’objets. |
| Workflows | Exécutions démarrées dans la période, filtrées par accès au type source et aux réunions visibles. Le périmètre suit l'auteur ou l'affectation d'étape lorsque la lecture de toutes les exécutions est interdite. |
| File ERP | Tâches et demandes actives assignées, validations attribuées, réunions en cours ou prévues dans les 24 heures, factures approuvées à émettre et paiements approuvés à confirmer sous les droits Finance concernés, avec les sessions de caisse ouvertes du caissier qu'il peut soumettre à clôture. Les alertes de péremption signalent les lots communs avec stock physique dont la date est passée ou tombe dans les 30 prochains jours, dans les entrepôts autorisés. Le total est calculé en base et l'aperçu est limité à 12. Chaque type d'action est paginé côté serveur avec le même périmètre. Les destinations reprennent les liens profonds ERP et le lot s'ouvre dans le registre Stock. |
| Finance opérationnelle, créances, dettes, paiements | Projections existantes de Finance. Les objets ouverts et échéances restent des nombres d’objets. |
| Flux des paiements | Mouvements confirmés liés à un paiement confirmé ou rapproché, groupés par sens et devise de transaction sur des comptes de caisse, banque ou Mobile Money. Les virements internes et financements en capital sont exclus. En Retail, le périmètre des comptes suit les boutiques habilitées pour l'encaissement. |
| Compte de résultat | Service des états financiers, grand livre et devise fonctionnelle. Les produits, charges et résultat suivent le même calcul que le compte de résultat. Le chiffre d'affaires et le coût des ventes utilisent les sous-types comptables explicites. La marge brute exige les deux classifications. |
| Performance comptable Retail | Projection du grand livre Retail par devise historique. Les ventes et le coût des ventes utilisent les classifications du rapport Retail. La vue globale agrège les écritures affectées ou non. Lorsqu'une boutique est sélectionnée, seules les écritures explicitement affectées à cette boutique entrent dans ses résultats. La projection exige les droits de lecture des états financiers et de la comptabilité ainsi qu'une visibilité entreprise. |
| Rapprochements et clôture financière | Compteurs par statut des registres Finance. La période sélectionnée et sa comparaison s'appliquent aux dossiers terminés, selon leur date de finalisation. Les dossiers ouverts, soumis ou bloqués décrivent la situation actuelle. Les rapprochements Retail suivent les comptes financiers des boutiques autorisées. |
| Budgets | Budgets actifs sur la période et dépenses approuvées imputées, par date de dépense et par devise. Le planifié, les engagements restant à réaliser et le disponible viennent du service canonique des lignes budgétaires. Ils représentent la situation des budgets actifs sélectionnés, avec les droits du registre. |
| Effectifs, temps, congés, contrats et paie | Modèles RH. Les présences et contrats arrivant à échéance suivent le périmètre personnel ou gestionnaire. Les congés et relevés de temps suivent le périmètre personnel, gestionnaire ou approbateur. Les lots de paie suivent le périmètre RH canonique. |
| Projets, livrables, actifs et maintenance | Compteurs des projets actifs ou en cours, budgets indicatifs par devise, échéances dépassées, soumissions et acceptations de livrables, actifs du registre, maintenances et incidents ouverts. |
| CRM, commerce et stock | Clients et prospects actifs, devis envoyés ou acceptés, contrats actifs ou arrivant à échéance, fournisseurs actifs ou suspendus, opportunités ouvertes et commandes confirmées. Les positions de stock physique nulles ou négatives sont comptées au niveau du solde, avec entrepôt, emplacement ou lot selon la configuration. Les projections commerciales globales ne s'affichent que lorsque le périmètre Retail l'autorise. |
| Retail | Ventes au comptoir finalisées par devise et boutique, panier moyen en décimal et volumes quotidiens des sept derniers jours de la période. Mobile Money présente les mouvements nets de caisse et de float, les commissions et le nombre de transactions par opérateur, selon le périmètre de la caisse. Les recharges suivent le périmètre de l'entreprise et les clôtures leurs droits propres. |
| Santé et pharmacie | Rendez-vous, consultations du professionnel et patients actifs sous permission clinique. Les demandes de laboratoire suivent le périmètre du demandeur ou du technicien affecté. La qualité des soins reprend les droits de lecture et de confidentialité du registre d'incidents. Le droit de rapport autorise les compteurs de prises en charge et le solde actuel par devise des factures de la période. Les droits de pharmacie s'appliquent aux dispensations, ordonnances et incidents. Les lots expirés ou à échéance sous 30 jours sont comptés s'il reste du stock. Les ruptures et seuils comparent le total des quantités disponibles au seuil du produit actif suivi dans le registre de stock. |
| Industrie et couture | Ordres créés, ordres en cours, centres actifs, besoins matières, besoins en rupture, nomenclatures actives, contrôles et rebuts. La couture ajoute les lots, les mensurations, les styles, les tissus et fournitures, les plans de coupe, les essayages, les retouches et les finitions. |
| Gaming | Capacité des postes, disponibilité, occupation et sessions actives du tableau de bord Gaming. Les modules dédiés donnent les réservations, les minutes facturables, les forfaits actifs et les clôtures autorisées. Les clôtures exigent aussi l'accès aux paiements, à la trésorerie et à la caisse. |
| Éducation | Candidatures soumises, inscriptions actives, parents et tuteurs actifs, campus et classes actifs et événements qui commencent pendant la période. |
| ONG/ASBL | Socle ERP accessible dans `main`. Les codes supplémentaires proposés par #1274 restent liés à cette PR. |

Une période est un intervalle semi-ouvert fondé sur les dates civiles de l'organisation. Les écritures comptables et les clôtures sont converties en dates métier. Le filtre boutique cible les ventes au comptoir. Le filtre entrepôt cible les stocks et mouvements autorisés. Le filtre département s'applique aux tâches, demandes et réunions et conserve leur visibilité métier. La comparaison utilise la même durée en jours civils avant la période sélectionnée. Les montants de devises différentes restent distincts.

## Guide utilisateur

1. Dans Indicateurs, choisir une période, ou ouvrir **Filtres** pour les autres périodes et les dates. Pour les ventes au comptoir, sélectionner une boutique disponible. Pour les tâches, demandes et réunions, sélectionner un département disponible. Les cartes qui affichent la situation actuelle gardent leur périmètre.
2. Toucher une carte pour consulter le détail dans son module. Dans les actions métier, choisir une catégorie pour parcourir ses pages et ouvrir chaque tâche, demande ou validation concernée, ainsi que les factures à émettre, paiements à confirmer et sessions de caisse à clôturer lorsque les droits le permettent.
3. Chercher une application par son nom ou son groupe. L’étoile place le module dans les favoris. Les préférences suivent le compte et l’espace.
4. Dans **Personnaliser**, en bas de page, déplacer une carte ou utiliser les flèches pour modifier son ordre au clavier et sur mobile. Masquer les cartes facultatives, choisir leur largeur ou restaurer les réglages. Sélectionner **Enregistrer** pour appliquer la disposition.

## Persistance et contrôle de concurrence

La migration additive crée `DashboardPreference`. La clé associe le compte et l’espace actif. Le document JSON porte sa version. Une révision empêche deux fenêtres de s’écraser. Les préférences sont réconciliées côté serveur avec la visibilité courante, au chargement et à l’écriture. Une alerte de renouvellement obligatoire reste visible indépendamment de la disposition.

## Lectures et performance

- `GET /api/account/preferences?widget=…` renvoie uniquement la projection autorisée pour le widget. Les états sont renseignés, vide, indisponible, accès refusé ou configuration requise. Le zéro provient d’une requête réussie.
- `PATCH /api/account/preferences?view=dashboard` exige la même origine, la session, l’espace actif et un payload validé. À la suite d’un changement de révision, la réponse 409 invite à actualiser. Les deux routes utilisent des limites par compte et des réponses privées sans stockage.
- Le chargement des cartes démarre près de la zone visible. Les changements de filtre ne relancent que les lectures dépendantes. L’agenda et la file ERP sont suspendus séparément. Il n’y a ni polling global ni cache de projection partagé ajouté.
- Le scénario Retail joint un relevé Chromium pris après la première carte POS disponible, avec délai de réponse initiale, taille transférée et durées des projections terminées. Cette mesure sur instance isolée sert de point de départ pour une comparaison reproductible.

## Recette

| Parcours | Vérification |
|---|---|
| Personnel, DTSC interne et entreprise | Comparer la composition en changeant d’espace dans une session. Contrôler le contexte, les favoris et la disposition à la reconnexion. |
| ERP par rôle | À partir de la source, comparer un total de file supérieur à 12, parcourir deux pages de tâches ou demandes, ouvrir la fiche depuis la deuxième page, les KPI Finance et la révocation d'un droit. |
| Retail avec deux boutiques | Vérifier les ventes et le panier moyen sur chaque boutique. Enregistrer sa boutique par défaut et la retrouver au rechargement. Soumettre un filtre hors périmètre via le test de route. Révoquer la dernière affectation, vérifier le refus de la lecture et la disparition de la carte et du sélecteur. |
| Finance | Sur la base de recette, comparer les rapprochements terminés à deux dates et vérifier la distinction entre une clôture bloquée et une clôture terminée. Ouvrir le registre depuis le lien de la carte et contrôler le résultat à 390 px. |
| Secteurs | Vérifier SHOP contre RETAIL général, santé clinique contre Finance, pharmacie, industrie, couture, Gaming, éducation et ONG avec les modules réellement actifs. La suite Gaming #645 compare les widgets Gaming et Retail avec le tenant Gaming isolé. |
| Mobile, tablette et desktop | Vérifier 320, 360, 375, 390, 414, 768, 1024, 1280 et 1440 px, FR/EN, clair/sombre, clavier, libellés longs et navigation PWA. |
| Persistance | Enregistrer une disposition, vérifier la nouvelle révision, simuler deux fenêtres et vérifier le rejet de la version périmée. |

Le scénario E2E authentifié doit tourner sur une instance de test et une base isolée préchargée. Le propriétaire donne la validation finale sur la PR. La migration et la CI doivent être prouvées sur le SHA proposé.

La commande commune `pnpm type-check` réserve un plafond de 8 Gio au compilateur. Le scénario Playwright teste Retail et le passage à l'espace personnel sur la même session. La suite de régression conserve les tests historiques, y compris les modes de densité et de section du Design System.

## Couverture à compléter

Les plans comptables sans sous-types explicites pour les comptes de ventes ou de coût des ventes présentent les totaux du compte de résultat et les indicateurs disponibles. La file ERP couvre les tâches, demandes, validations, réunions imminentes, la péremption de lots communs et trois étapes Finance. Les seuils de stock, clôtures sectorielles et autres événements restent accessibles depuis leur carte ou module. L'agenda signale les appels actifs auxquels l'utilisateur participe. Le détail métier s'ouvre dans le module canonique. Les graphiques avancés et les mesures comparatives de performance restent à qualifier.

## Retour arrière et ONG/ASBL

Revenir à la version applicative antérieure par une PR de revert. Conserver la table additive pour préserver les réglages et permettre un redéploiement. Une fois le Dashboard livré et la production vérifiée, actualiser #1274 depuis `main`, raccorder les widgets ONG aux modules devenus navigables et rejouer la recette RBAC et secteurs.
