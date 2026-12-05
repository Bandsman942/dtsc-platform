# Hotfix #1245 — Studio et recherche (DRAFT)

Base main vérifiée : `1ef5715ebd39e7dae2190ae70b13a0b076d631e4`, Hotfix 2 fusionné, production Vercel READY. Version candidate 1.26.0 ; pas de preview ni de déploiement manuel.

## Tranche 1 — studio textuel privé
- Entrée explicite depuis une réponse assistant persistée dans chacun des deux harnais. Copie de travail distincte de la réponse source ; aucune réécriture du message et aucun partage automatique.
- Une seule table de versions immuables, FK vers exactement un message source et suppression en cascade lors de la suppression physique du message. Le scope organisationnel initial est conservé et doit correspondre au contexte actif. Les conversations et messages entreprise supprimés logiquement ne sont pas lisibles. Les archives restent en lecture seule.
- Sessions actives, appartenance et accès canonique IA Entreprise ; propriétaire du fil et org vérifiés sur chaque lecture/écriture ; le client ne fournit pas organizationId. Same-origin et rate limit ; révision attendue, transaction sérialisable et unicité par source/révision. Audit des identifiants et révisions sans contenu. Limites : 30 versions par réponse, titre 160 caractères, contenu 100 000 caractères.
- Sélection historique en lecture seule ; export exact de la version enregistrée (Markdown, texte ou JSON). Aucun HTML/code exécuté. Pas de revendication de DOCX/PDF/XLSX/PPTX natifs, ni de partage ou d'édition collaborative.
- UI FR/EN, dialogue éditeur existant, brouillon préservé en cas d'erreur, confirmation avant abandon, pas de localStorage. QA ciblée et recette navigateur/API isolée. Tous les contrôles restent NOT_EXECUTED à la publication.

## Prochaines tranches
Evidence Engine à partir de citations et reçus outils canoniques ; Deep Research explicite avec sources, limites et statut réel, sans requêtes externes simulées ni nouvelle autorité. Exports structurés et autres types, branding, collaboration autorisée et mémoire distincte restent dans #1245. OWNER_E2E obligatoire, migration additive ; rollback par PR revert compatible avec la table additive conservée (ne pas supprimer de versions utilisateur).

## Correctifs OWNER Mes collaborateurs (05/12/2026)
- Remplacement du champ Input monoligne par un dialogue d'édition multiligne et aperçu du renderer canonique. Éditeur riche DTSC pour les textes dont la conversion est réversible à l'identique ; sinon source éditable et aperçu exact (pas de normalisation silencieuse). Aucun trim lors de l'enregistrement, conservation des mentions existantes encore présentes, sauvegarde protégée contre double clic, fermeture conditionnée à la confirmation DTSC, contrôle auteur/TEXT non supprimé/archivé côté serveur. Le composer indépendant reste intact.
- Images JPEG/PNG/WebP des pièces jointes ACTIVE directement visibles dans la bulle, chargement à proximité du viewport, URL signée temporaire obtenue uniquement via l'API autorisée, état d'erreur et retry, agrandissement dans un dialogue, ouverture de l'original. Pas de rendu de liens d'images externes arbitraires ni de SVG/HTML. Les documents non-image gardent leur parcours. L'API refuse aussi les médias de messages supprimés/archivés, limite les requêtes et interdit le cache partagé. Les médias déjà obtenus restent soumis à la durée de validité de la signature (120 secondes).
- QA statique et extension Playwright du scénario Rich Messenger pour modification d'un message formaté. Les images sont testées avec réponse binaire synthétique interceptée et contrôle d'accès réel sur un ID inconnu ; stockage Supabase réel à certifier séparément.
- Correction CI précédente : confirmation navigateur native du studio remplacée par confirmSensitiveAction ; liaison Closes #1245 et milestone nécessaires pour la gouvernance. Aucun test désactivé.
