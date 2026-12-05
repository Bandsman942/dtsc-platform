# Hotfix #1244 — harnais IA et Rich Response Engine

Base main vérifiée : `3f4474b828fe3e9862d8d925fba8c3b967848305` (merge #1248, Production release success).
Statut : développement, NON certifié. Aucun déploiement de branche.

## Inventaire
- Les deux harnais possèdent déjà projets, recherche de titres, épinglage, archives, préférences serveur modèle/effort/sources, export Markdown et rendu Streamdown.
- L'Assistant Entreprise possède déjà édition/suppression des messages, sources indexées et feedback serveur ; ne pas dupliquer ces historiques.
- Tranche initiale : lecteur UTF-8 partagé, arrêt local explicite, abort à la navigation/démontage, garde des réponses tardives, brouillons mémoire par conversation. Aucun nouveau modèle Prisma. Pas d'auto-retry après interruption, aucun état fournisseur inventé. Les routes transmettent déjà req.signal ; l'ack serveur d'arrêt reste à certifier.

## Suite obligatoire avant OWNER_E2E
- Protocole typé négocié et rétrocompatible, événements issus de véritables exécutions, annulation/reprise avec reçus serveur, variantes et édition/régénération autorisées.
- Rich Response Engine borné et validé : tableaux, graphiques, KPI, diagrammes, chronologies, math, code, calendriers, cartes métier, formulaires/confirmations, alertes, comparateurs, aperçu. Aucun outil/action issue du texte non fiable.
- Panneaux responsive, sources prouvées, fichiers/images/dictée selon capacités et politique, isolation et validation des pièces jointes.
- Contrat Design 2.0 D2-01..D2-07 : primitives existantes, FR/EN, clair/sombre, 320–1440, clavier, précision/devise et exports fidèles sans agrégation inventée.
- Recette réelle des deux assistants, non-régression, RBAC, isolation, erreurs, interruptions et réconciliation. L'E2E propriétaire est obligatoire avant fusion.
- Les artefacts éditables avancés et Deep Research restent #1245 ; intelligence métier avancée #1246.

## Preuves initiales
QA lecteur UTF-8/abort ajoutée à la gate de régression. Exécution CI et validation navigateur restent NOT_EXECUTED au moment du commit. Aucun nouveau secret ni migration. Rollback par PR revert conforme à la gouvernance.

## Extension Mes collaborateurs — OWNER 05/12/2026 (PR #1249)

L'ancien rail de pièces jointes en position absolue chevauchait l'action IA. La mise en forme occupait une ligne même fermée et les plafonds de hauteur étaient concurrents. Le tableau dans un rail horizontal était forcé à 100%, comprimant les mots.

- Pièce jointe, brouillon privé, formatage, IA et vocal/envoi dans le flux normal, cibles distinctes nommées ; formatage dépliable horizontalement.
- Zone initiale d'une ligne, croissance plafonnée à 144px, scroll interne au-delà, retour à la taille initiale au vidage, adaptation à la largeur et conservation des contrats clavier/IME.
- Tableaux à largeur intrinsèque et colonnes lisibles dans un rail local, sans changement de contenu, d'API ni de RBAC.
- QA #295 et recette navigateur Rich Messenger renforcées pour la géométrie des actions, le plafond de saisie, le scroll horizontal local et le viewport. CI, mobile tactile réel, direct/groupe, FR/EN, clair/sombre, fichier et IA : NOT_EXECUTED.
- Version candidate 1.25.0 (minor exigé pour feat depuis 1.24.9). Aucun déploiement ni migration. Le reste du Hotfix 2 demeure ouvert.

## Tranche protocole v1 — négociation et fin de réponse

- Les deux routes POST assistant existantes négocient `Accept: application/vnd.dtsc.assistant-v1+ndjson` ; absence ou autre valeur conserve le flux `text/plain`. Réponse avec Content-Type correspondant et Vary: Accept. Aucun changement de contrat d'authentification, d'entitlement, de quota ou d'isolation.
- Les événements sont `{"type":"delta","text":"..."}` et un terminal unique `{"type":"terminal","status":"completed|interrupted|failed"}`. Le texte provider est une chaîne JSON inerte, jamais une instruction d'exécution. Les événements sont bornés et strictement validés ; EOF sans terminal de réussite ou événement inconnu déclenche une interruption. Les réponses canoniques non streamées utilisent la même enveloppe après leur persistance/audit existants.
- Le terminal completed est émis seulement après le callback serveur de persistance/audit réussi ; failed ne prétend pas qu'aucune écriture partielle n'a eu lieu. L'abort local reste distinct d'une confirmation d'annulation fournisseur ; aucun retry automatique, pas de reprise durable ou de nouvel identifiant de variante dans cette tranche.
- Les deux harnais demandent le protocole v1, conservent les fragments et relisent l'historique après succès. Les clients historiques gardent leur comportement text/plain.
- QA ciblée : fragmentation UTF-8/JSON, injection de pseudo-événements, bornes, terminal manquant/dupliqué, échec/interruption, abort, compatibilité ancienne, réponse canonique. CI et recette réelle des deux routes requises. Aucun nouveau secret ni migration.

## Tranche Rich Response Engine — présentation v1

- Deux harnais convergent vers AssistantResponseBody, qui conserve Streamdown pour Markdown ordinaire et rend les blocs `dtsc-widget` fermés, strictement validés, uniquement après réconciliation de l'historique (pas d'interaction sur brouillon local).
- Cinq types en lecture seule : KPI avec valeur et unité explicites, barres signées à échelle zéro avec valeurs exactes et détail tabulaire ouvrable, tableau scrollable, chronologie, alerte à niveau explicite. La comparaison est possible via tableau/barres ; aucune agrégation, conversion, arrondi des valeurs textuelles, action, HTML brut ou URL provenant du widget.
- Bornes : 8 widgets, 24 000 caractères par bloc, 200 000 caractères par réponse analysée ; limites par collection/champ. Schéma strict et repli Markdown pour bloc inconnu, malformé, incomplet ou excédentaire. Les données sont des propositions de présentation IA, pas des résultats certifiés ; mention visible FR/EN de vérification à la source, citations existantes conservées.
- Instruction de format conditionnée au protocole v1 sur les deux routes seulement. Aucun changement des autorisations, des sources métier, de l'export Markdown brut ou de la persistance canonique. Pas de migration ni dépendance ajoutée.
- QA ciblée de schémas, limites, sécurité, rétrocompatibilité et intégration. Rendu navigateur réel, export enrichi, autres widgets (diagrammes, calendrier, math avancées, formulaires/confirmations autorisées, aperçus), multimodal et reprise/variantes restent à certifier ou développer. Aucun OWNER_E2E déclaré.

## Tranche Rich Response Engine — présentation v2

- Cinq types supplémentaires : calendrier mensuel interactif (sélection du jour, liste filtrée, dates civiles UTC validées sans décalage de fuseau), diagramme linéaire ordonné, comparaison multicritère sans classement inventé, formule MathML via grammaire bornée de la messagerie avec repli texte pour notation non supportée, aperçu textuel repliable (sans HTML exécutable ni lien).
- Les dates doivent appartenir au mois présenté ; les options de comparaison ont un nombre de cellules cohérent ; les limites précédentes restent inchangées. La sélection de calendrier est locale, ne réserve rien et n'écrit rien dans l'ERP. Les montants exacts sont affichés sans calcul supplémentaire.
- Réutilisation du parser math de Mes collaborateurs et du renderer MathML existant ; traductions FR/EN, test de validité des dates (année bissextile), alignement lundi, bornes et rejet des formats hors contrat. Le formulaire/confirmation serveur et les variantes/reprise/multimodal restent à développer. CI et recette navigateur : NOT_EXECUTED pour ce SHA.

### Correction de régression #337
Le run 47547213703 sur e4feda7 a échoué dans l'audit deeplinks #337 : il exigeait encore Streamdown directement dans chaque harnais. L'audit vérifie désormais le chemin partagé AssistantMessage → AssistantResponseBody → Streamdown et conserve toutes les vérifications RBAC. Le résolveur de liens internes s'applique uniquement aux segments Markdown et non aux données JSON de widgets. Nouvelle CI obligatoire.

## Stabilisation dates civiles et recette navigateur #1244

Le run 47547941511 et les gates sectorielles ont rencontré la règle #670 interdisant la dérivation naïve d'une date métier par ISO UTC. La validation du calendrier utilise désormais les longueurs de mois grégoriennes explicites, y compris les siècles et années bissextiles ; aucun contrôle #670 n'est modifié. Les tests couvrent aussi avril 31 et février 1900.

La recette authentifiée ajoute un scénario Playwright dédié au rendu des dix widgets dans les deux workspaces réels, en créant les conversations par leurs API autorisées puis en insérant des messages synthétiques uniquement dans la base locale isolée. Vérifie valeurs exactes, calendrier interactif, MathML, aperçu inerte, défilement local et réouverture. Ce scénario certifie seulement rendu et historique ; il ne simule ni ne certifie le fournisseur IA, les mutations, les variantes, les fichiers ou la reprise. Le label area:collaboration déclenche le job navigateur existant, sans affaiblir les Quality Gates. Tests à exécuter sur le nouveau SHA.

## Tranche réconciliation manuelle sécurisée

- Les deux harnais différencient la fin v1 confirmée mais historique indisponible, l'arrêt local et l'état indéterminé. Un bandeau traduit FR/EN bloque un nouvel envoi tant que l'utilisateur n'a pas relu l'historique ou changé de conversation.
- Le bouton Vérifier l'historique lit uniquement les API canoniques sans cache ; aucune relance POST, aucun reçu d'annulation inventé. Le résultat peut ne pas inclure une écriture encore en cours, ce que le message utilisateur précise. Si l'identifiant de conversation n'est pas connu, l'utilisateur retrouve l'historique au lieu de recréer automatiquement le tour.
- Génération locale (epoch) pour ignorer une réponse de lecture tardive après navigation ou nouveau tour ; garde des requêtes concurrentes. Les fragments non confirmés restent locaux jusqu'à la relecture. Ce mécanisme ne constitue pas une reprise fournisseur durable ni une garantie d'idempotence entre onglets. Aucun changement RBAC, migration ou secret.
- QA de câblage ajoutée ; recette navigateur des erreurs/arrêts, reçus durables, variantes et fournisseur réel encore à certifier.

## Livraison essentielle — recentrage OWNER du 05/12/2026

- Le compositeur commun aux deux assistants grandit avec la saisie jusqu'à 160px puis défile ; chaque question persistée peut être réutilisée et modifiée dans un brouillon vide. L'historique reste intact ; l'envoi d'une nouvelle version est une action explicite via le parcours canonique, pas une variante serveur ni une régénération remplaçant un message.
- Le test navigateur précédent a échoué sur un sélecteur ambigu 5/15/25 décembre (run 47548964589). Le jour est désormais sélectionné par sa date ISO explicite et son nom accessible est vérifié ; les tests couvrent en plus brouillon, édition sans altération historique et croissance de saisie. Tous les autres contrôles du SHA f3ad0c8 ont réussi, y compris Quality et Migration ; le navigateur #1244 n'a pas terminé.
- Périmètre essentiel de fusion : corrections Mes collaborateurs, harnais existants, historique et brouillons, réutilisation de question, streaming typé, arrêt local et réconciliation, dix widgets bornés et confirmation canonique existante. Aucun faux bouton d'action depuis les widgets. Approfondissements (variantes versionnées, reprise et reçus durables, multimodal, widgets ERP/formulaires connectés et événements outil/citation) suivis dans le programme #1240 ; ne pas prétendre les avoir livrés. Quality, Migration, recette authentifiée et OWNER_E2E restent obligatoires.
