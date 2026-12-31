# Support DTSC 2.0 · #1310

Version candidate 1.40.0. Cette fiche décrit la recette attendue. Son exécution et la validation du propriétaire sont suivies dans la PR.

## Demandeur

Depuis Support, choisir Nouvelle demande, la rubrique, le degré d’urgence et l’objet. Décrire le problème et l’impact. Masquer les informations sensibles sur les captures. Les aides de rédaction proposent un texte que le demandeur peut ignorer ou appliquer. L’envoi reste manuel. Après l’envoi, le ticket s’ouvre directement. Si la première photo échoue, reprendre l’envoi sur le dossier créé.

Dans la liste, rechercher une référence, un objet ou un commentaire. Les dates de création des filtres sont en UTC, le jour de fin est inclus. Les horaires du dossier utilisent le fuseau du profil. L’encart Guides recherche dans les publications disponibles dans la langue du compte. Le contact direct avec le support reste disponible.

Ouvrir le ticket pour consulter le fil, retrouver la citation d’origine, actualiser ou envoyer une réponse. Le demandeur peut joindre des images JPEG, PNG, WebP et des PDF sur le ticket actif, au maximum dix pièces, contrôle applicatif de 8 Mo par fichier. Une limite de transport plus basse peut être imposée par l’hébergement. Après résolution ou clôture, donner une note sur cinq et éventuellement un commentaire. La dernière note du dossier est conservée.

## Console et gestion

La Console exige la capacité de lecture. Le traitement et les notes internes exigent la gestion et la lecture dans le contexte interne DTSC. Les droits sont recalculés côté serveur. Le portail personnel reste lié au créateur. Les notes privées sont projetées uniquement pour les gestionnaires, hors recherche publique, notifications, citations, pièces et contexte IA. Le nom du responsable apparaît dans le détail. Le sélecteur conserve la limite de 100 candidats internes actifs et contrôle les droits lors du transfert.

La file utilise une pagination serveur, un filtre de texte combiné aux dates, au statut, à la priorité et à la rubrique. Les compteurs portent sur les résultats filtrés. La durée moyenne calendaire entre création et résolution prend au plus les 1 000 derniers dossiers terminés correspondants. La satisfaction utilise toutes les notes renseignées du périmètre. Le tableau ne charge les conversations et pièces que pour le dossier ouvert. Le fil demande 21 messages pour en afficher 20 et détecter la page suivante. Un lien de notification peut isoler un message ancien sans parcourir tout le fil.

L’agent peut compléter le motif obligatoire, changer le responsable ou le retirer, laisser une note interne, escalader et renseigner la résolution publique. Un agent modère par suppression logique et ne réécrit pas le texte des autres utilisateurs. Un résumé ou une réponse IA utilise l’objet, la description et au plus les dix derniers messages publics non supprimés, limités à 600 caractères chacun. Relire le fil complet, puis approuver soi-même tout envoi.

## Règles des délais

- Première réponse et résolution en heures continues selon la priorité. Faible 24/120, normale 8/72, haute 4/24, urgente 1/8. Les nouveaux renouvellements utilisent la priorité haute.
- Une précision du demandeur laisse le statut inchangé et relance un délai suspendu. La première réponse d’un agent passe le dossier en traitement. Depuis #1508, la réponse du demandeur rouvre une demande résolue, pas une demande close. [Règles](STANDARD_DTSC_SUPPORT_CONSOLE.md#règles-1508).
- La pause conserve sa date de départ jusqu’à la reprise. Celle-ci décale les échéances non satisfaites du temps suspendu. Une réponse agent reprend les délais. Une nouvelle priorité conserve le temps actif écoulé.
- Une réouverture explicite commence un nouveau cycle. Les événements antérieurs sont conservés. La résolution et la clôture ne sont pas datées une deuxième fois lors de la clôture d’une résolution. Une mise à jour obsolète renvoie un conflit au lieu d’écraser la version courante.

## Exploitation

La notation utilise POST sur la route existante `/api/support/tickets/[id]`. Le traitement agent conserve PATCH sur cette même route. Les deux méthodes contrôlent leurs autorisations séparément. Aucune route supplémentaire.

Migration additive 20261219210000_support_ticket_events. La relation SupportTicketEvent conserve le statut, la priorité, l’acteur et la note interne optionnelle. Aucun backfill inventé pour les anciens tickets. Aucun nouveau secret. En cas de retour arrière, rétablir la version applicative précédente en conservant la table et ses données. Ne pas exposer les notes via un chargement générique des relations. Seul main fusionné peut partir en production.

## Recette

1. Ouvrir deux comptes clients distincts et un agent habilité. Vérifier l’absence du dossier de l’autre client et des notes internes dans le parcours client.
2. Créer une demande avec une photo. Ajouter un PDF, simuler une interruption et reprendre sans recréer le ticket. Contrôler l’ouverture côté agent et le refus hors périmètre.
3. Utiliser plus de 24 tickets et un fil de 51 commentaires. Tester la recherche hors première page, le cumul texte et retard, une notification ancienne, deux chargements antérieurs, les citations et les actions de commentaire.
4. Affecter, transférer, désaffecter, suspendre et reprendre. Modifier la priorité puis répondre. Vérifier les heures, les compteurs, un changement concurrent et la conservation du brouillon lors d’un refus.
5. Comparer deux profils de guide, essayer la recherche sans résultat et les aides IA. Vérifier qu’aucune suggestion ne part seule. Résoudre, noter, clôturer et rouvrir.
6. Vérifier les huit largeurs de 320 à 1 440 px, FR/EN, clair/sombre, clavier, zoom 200 %, réseau lent et accès aux boutons avec le clavier mobile ouvert.

Automatisation ciblée avec pnpm qa:support-1310 et tests/e2e/issue-1310-support.spec.mjs dans la base synthétique de recette. OWNER_E2E reste distinct des résultats CI.
