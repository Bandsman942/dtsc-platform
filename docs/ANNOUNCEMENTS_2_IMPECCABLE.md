# Annonces 2.0 — chantier éditorial et performance
Date : 2026-12-15. Base vérifiée : 25688f504227d25ca1fd3c47d332c19f3994a45d.
Statut : DRAFT — première tranche, aucune certification ni mise en production.

## Direction graphique (Impeccable)
Référence : https://github.com/pbakaus/impeccable (méthode de design, pas une dépendance runtime).
Le produit est un espace professionnel de communication, non un formulaire ERP. Conserver les tokens DTSC, clair/sombre, police existante, primitives accessibles et navigation globale. Bleu = action principale, cyan = information, émeraude = réussite/média, violet = éditorial, ambre = brouillon/attention, rose = action destructive. Vérifier le contraste; ne jamais utiliser la couleur seule pour exprimer un état. Une surface par publication, séparateurs légers, priorité au contenu, pas de boîtes décoratives emboîtées. Sur mobile, éditeur dédié avec clavier/safe areas, actions courtes et média à ratio préservé. Desktop : navigation contextuelle, fil centré, informations secondaires facultatives. Pas de nouveaux compteurs inventés. Transitions CSS d'abord, Framer Motion à la demande, respect de prefers-reduced-motion.
Impeccable : critique, layout, polish, harden, audit responsive/accessibilité/performance avant recette. Skill non installé/exécuté dans cette tranche; principes documentés d'après le dépôt officiel.

## Lots et portes de validation
1. Publication : erreurs compréhensibles FR/EN, limites communes, verrou de soumission, brouillon préservé, idempotence serveur et notification hors chemin critique.
2. Sécurité : politique d'audience canonique, droits actifs par contexte, copy/transfer, médias privés, confidentialité des brouillons et archives, contrôles négatifs inter-tenant.
3. Design System 2.0 : fil plat, composer dédié, hiérarchie responsive, navigation claire, icônes sémantiques.
4. Éditeur : Tiptap/ProseMirror derrière un profil partagé, import HTML assaini, sélection, liens, listes, tableaux et médias compatibles, sauvegarde serveur, aperçu identique au rendu réel.
5. Fil : pagination serveur par curseur stable, recherche globale, extrait/lire la suite, commentaires à la demande.
6. Interactions : réactions optimistes avec rollback, commentaires, mentions, partage, favoris et liens profonds.
7. Éditorial : brouillons privés, versions, mes publications, archives, droits et modération.
8. Calendrier : programmation uniquement si worker durable activé et certifié; fuseaux horaires et transitions serveur explicites.
9. Indicateurs : impressions/vues/partages réellement enregistrés, pas de métriques fictives.
10. Certification : type-check, lint, QA standard, regression, build, tests négatifs PostgreSQL, navigateur FR/EN clair/sombre à 320/360/375/390/414/768/1024/1440px, E2E propriétaire.
11. Performance : Tiptap chargé seulement en édition; bundle analyzer dev-only aligné sur la version Next.js, budget CI après baseline, CSS avant animations JS, miniatures et médias privés, pas de requêtes globales supplémentaires. TanStack Query/Virtual, dnd-kit, Recharts uniquement sur preuve d'un besoin. Aucun changement de dépendances avant génération du lockfile et contrôle des versions, licences, advisories et compatibilité React 19. Ne pas ajouter Impeccable au bundle client.

## Première tranche
- Plafonds provisoires : titre 160, texte 30 000, HTML 180 000; les formats différenciés et média seul restent à implémenter.
- Retours de création FR/EN, verrou local, traitement réseau, reset par remontage éditeur, formulaire élargi, compteur, surface inline et couleur sémantique.
- Contrôles complémentaires copy/transfer, décompte de partages selon créations. Les audiences historiques GLOBAL_PRIVATE sont à qualifier avant migration; transfert de ce scope refusé par prudence.
- Reste à traiter : idempotence serveur, notifications durables (y compris transferts partiellement répétés), contrôle global des audiences, stockage privé, brouillons, pagination, nouvelles dépendances/lockfile, éditeur, programmation, statistiques, QA.
- Vérifier que le bouton n'est pas actif pendant upload et que la validation considère le contenu effectivement assaini. Les tests existants ne sont pas neutralisés.
- La première tranche n'est ni une preuve de résolution de l'incident en production, ni une certification de sécurité globale.

## Dépendances cibles
Documentation : https://tiptap.dev/docs/editor/getting-started/install/nextjs ; https://nextjs.org/docs/app/guides/package-bundling.
Familles : @tiptap/react, @tiptap/pm, @tiptap/starter-kit, extensions strictement requises ; @next/bundle-analyzer en devDependency (version alignée Next). Générer pnpm-lock.yaml via pnpm de la version du dépôt; aucun lockfile inventé ou installation --no-frozen-lockfile en CI de livraison.

## Livraison
Aucun merge avant E2E propriétaire. Aucun preview ou déploiement manuel de branche. Production uniquement depuis main.
