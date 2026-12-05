# Expérience conversationnelle IA DTSC

## Objectif

Cette itération transversale modernise le Chatbot DTSC et l'IA Assistant Entreprise avant le sprint ERP suivant. Elle reprend les principes utiles des assistants IA modernes — lecture centrée, historique compact, projets, composer multiligne, réglages de conversation et sources explicites — sans copier une marque ni exposer une capacité que DTSC ne possède pas.

## Architecture UI commune

Les deux assistants utilisent `components/chat/assistant-conversation-ui.tsx` :

- réponse assistant pleine largeur dans une colonne de lecture centrée ;
- message utilisateur compact à droite ;
- composer multiligne mobile-first ;
- chips de contexte/sources ;
- choix du modèle autorisé ;
- style et longueur de réponse ;
- instructions spécifiques à la conversation ;
- état vide avec suggestions ;
- safe areas et navigation clavier.

Le streaming suit automatiquement le bas uniquement lorsque l'utilisateur est déjà proche du bas. Il n'utilise pas de smooth scroll par token.

## Chatbot DTSC

Le menu conversation expose :

- configuration de la conversation ;
- épinglage / désépinglage ;
- archivage / restauration ;
- renommage et classement dans un projet ;
- partage vers Mes collaborateurs ;
- copie du lien ;
- export Markdown local ;
- informations ;
- suppression.

Les préférences persistées dans `ChatConversationPreference` sont :

- modèle autorisé propre à la conversation ;
- style de réponse ;
- longueur ;
- utilisation du contexte entreprise privé ;
- utilisation du RAG documentaire privé ;
- instructions personnalisées ;
- épinglage ;
- archivage.

La route `/api/chat/v2` conserve les fonctions de la route historique : quotas, contexte entreprise, RAG, actions privées, streaming, usage et feedback. Elle applique en plus les préférences persistées côté serveur.

## IA Assistant Entreprise

Le nouvel espace conserve :

- isolation stricte `organizationId` ;
- projets et historique ;
- sources documentaires privées ;
- RAG sectoriel ;
- outils métier en lecture ;
- quotas organisationnels ;
- paramètres IA d'organisation ;
- partage vers Mes collaborateurs ;
- CRUD logique des messages et conversations.

Il ajoute par conversation :

- modèle autorisé ;
- style et longueur ;
- sources RAG activées ou non ;
- outils métier de lecture activés ou non ;
- instructions personnalisées ;
- épinglage ;
- archivage/restauration ;
- export Markdown.

Les citations déjà stockées dans `EnterpriseAiMessage.citationsJson` sont maintenant visibles sous la réponse. Les résultats d'outils sont signalés sans exposer leur payload brut.

Le feedback Like/Dislike est persisté dans `EnterpriseAiMessageFeedback` et n'est accepté que pour une réponse assistant appartenant à la conversation de l'utilisateur dans l'organisation autorisée.

## Sources : règle de vérité

Aucune option « Web » n'est ajoutée. DTSC ne dispose pas encore d'un moteur de recherche Web audité dans ces routes.

Le Chatbot expose uniquement :

1. contexte entreprise privé ;
2. documents/RAG autorisés.

L'Assistant Entreprise expose uniquement :

1. sources RAG de l'organisation accessibles ;
2. outils métier en lecture autorisés par RBAC et abonnement.

## Instructions personnalisées

Les instructions de conversation améliorent la forme et le cadrage d'une réponse, mais ne peuvent jamais remplacer :

- les règles système DTSC ;
- l'isolation tenant ;
- le RBAC ;
- les règles de confidentialité ;
- les entitlements ;
- les confirmations humaines obligatoires ;
- les restrictions sur les workflows sensibles.

## Migration

Migration additive :

`20260730043000_add_assistant_conversation_preferences`

Tables créées :

- `ChatConversationPreference` ;
- `EnterpriseAiConversationPreference` ;
- `EnterpriseAiMessageFeedback`.

Aucune table historique n'est supprimée, aucune colonne existante n'est supprimée et les anciennes conversations restent compatibles.

## CI/CD

Le chantier respecte le pipeline imposé :

`feature branch → Quality Gates → review → merge normal main → unique Vercel Production → prisma migrate deploy → build`

Aucun déploiement Preview fonctionnel n'est requis et aucun déploiement Vercel manuel ne doit être exécuté.

## Programme Conversational Experience — Design 2.0 (2026-12-04)

Issues #1243, #1244, #1245, #1246 : quatre livraisons successives, sans changement de version du design system. Les historiques, le RBAC, les quotas et les workflows restent distincts.

Première tranche #1243 (DRAFT) : le détecteur accepte une question directe d’actualité ; le filtre public et le Gateway demeurent inchangés. Le chat général libère son état d’envoi sur erreur de lecture/réseau sans réessai automatique. La messagerie interprète un sous-ensemble borné de tableaux Markdown avec barres extérieures et emphases simples via React (aucun HTML injecté), en réutilisant le traitement des liens et mentions. Les messages historiques restent textuels, le stockage est inchangé. D2-01/02 : conteneurs compacts, défilement horizontal local des tableaux ; D2-03 à D2-06 : aucune agrégation ni export métier nouveau. D2-07 : QA ciblée, CI et OWNER_E2E obligatoires. Vérifier mobile 320–1440, FR/EN, clair/sombre, mentions, liens, appels, édition et rechargement, actualités RDC, erreur réseau et refus de recherche privée. Aucun E2E exécuté à ce stade. Rollback par revert, aucune migration. L'éditeur riche, le choix intelligent des outils, les lectures ERP certifiées et les autres critères de #1243 restent ouverts.

### Tranche 2 (DRAFT)
Plan diagnostic ERP : sélection sur question utilisateur explicite, outils READ déjà autorisés, deux lectures initiales bornées via Gateway (arguments vides validés, budget et audit réutilisés), reçus minimisés non fiables, restriction du catalogue offert et de l'exécution. Pas de lecture forcée pour un chat personnel ou une demande mixte. Les résultats doivent distinguer couverture réelle, vide et refus. Composer : commandes Markdown gras/italique/barré, raccourcis, insertion de tableau et collage TSV rectangulaire borné, i18n canonique, sans HTML ni changement du stockage. Les erreurs réseau libèrent le verrou d'envoi des messages, le flux entreprise conserve les fragments. Ce n'est pas encore un éditeur WYSIWYG ni une certification ERP/MCP. D2-01/02 : commandes compactes, focus, IME et responsive ; D2-03 à D2-06 : pas d'agrégation ni export ; D2-07 : QA et recette propriétaire restant à exécuter.

### Tranche 3 (DRAFT)
La CI de la tranche 2 a détecté la QA #545. Les lectures planifiées produisent désormais une paire assistant/appel + résultat tool structurée, et le test vérifie TOUS les appels hors de la boucle de retry avec gardes de démarrage frais, budget et annulation. Les brouillons, mentions, réponses et clés de retry sont isolés par discussion en mémoire ; les lectures asynchrones obsolètes sont ignorées via une génération de navigation, les requêtes vocales et le copilot sont liés au groupe. Pas de stockage navigateur de données privées. Rendu et commandes supplémentaires pour titres/listes/citations/code, sans HTML arbitraire. D2-01/02 : contrôles compacts, focus et défilement local ; D2-07 : CI et recette propriétaire obligatoires. Reste l'éditeur visuel complet, tableaux éditables, autres formats et certification des outils live.

### Tranche 4 (DRAFT)
Aperçu et messages partagent désormais le rendu textuel sécurisé. Editeur de tableaux dans le Dialog DTSC : 2–12 colonnes, 1–30 lignes de données, modification d'une sélection Markdown complète, ajout et retrait de lignes/colonnes finales vides, validation de longueur (4000 caractères, contrat API inchangé), annulation sans perte. Pas de stockage HTML. Les numéros de liste sont préservés ; une consigne explicite de ne pas consulter les données exclut le plan diagnostic automatique. Ce mode de rédaction est Markdown assisté avec aperçu, pas encore WYSIWYG. D2-01/02 : dialog editor, focus et rail horizontal local ; D2-07 : QA ciblée et recette UI nécessaires.

### Tranche 5 (DRAFT)
Soulignage, surlignage, listes de contrôle non interactives dans les messages reçus, commandes d'annulation/rétablissement bornées en mémoire et invalidation lors d'un changement externe. Le compositeur reste Markdown assisté. Toute recherche Brave dans l'agent exige désormais une demande publique explicite correspondant au code outil et utilise ses arguments plutôt que les arguments du modèle, même en contexte non classé privé. Les demandes négatives de recherche et les villes inconnues en minuscules sont traitées conservativement. Aucune certification live, aucun nouveau droit. QA ciblée et CI requises.

La CI de 4ca9098c a validé la gouvernance, les migrations et a atteint la régression ; #547 supposait un unique site d'exécution. Le contrôle distingue désormais le préflight serveur borné (sans continuation fournisseur inventée) des appels issus du modèle (continuation obligatoire avant exécution). La vérification live des deux protocoles fournisseurs reste bloquante avant E2E final.

### Tranche 6 (DRAFT)
Palette sémantique de cinq couleurs contrastées, balises textuelles fermées (aucun CSS utilisateur). Collage HTML depuis un template inerte non monté, extraction de texte et formats simples, titres, listes, liens HTTP(S) et tableaux rectangulaires ; fallback texte natif si structure non supportée. Pas d'import d'images, de cellules fusionnées, de styles complexes ou d'exécution HTML. D2-01/02 : rail de commandes compact, couleurs lisibles et repli ; D2-07 : recette authentifiée et CI requises. La CI 5d8f6fb8 a échoué sur le seuil historique #1228 (10,44 s > 10 s) ; seuil et code stock inchangés. Aucune preuve de certification WYSIWYG ou MCP live à ce stade.

### Recette navigateur dédiée #1243
Le test Playwright `tests/e2e/issue-1243-rich-messenger.spec.mjs` utilise exclusivement le serveur localhost, les comptes `example.test` et le tenant synthétique canonique. Il crée deux discussions par l'API authentifiée, vérifie l'isolation des brouillons, colle du HTML simple, envoie puis recharge un message riche, contrôle la conservation du contenu, la non-exécution HTML, les largeurs 320–1440 px et le refus d'accès à un non-membre. Le job existant d'acceptation authentifiée s'exécute également sur les PR portant `area:collaboration` (toujours après Quality et Migration, aucun preview Vercel). Test ajouté, pas encore exécuté ; les lectures IA live, WYSIWYG et autres critères #1243 restent ouverts.

Le compositeur dispose maintenant d'un mode d'édition visuelle utilisant la primitive RichTextEditor existante, dans un Dialog DTSC. Mode restreint : conversion texte vers HTML généré/échappé, collage inerte, blocage du drop, pas de média, pas de HTML stocké ; application explicite au brouillon, annulation sans modification. Les styles complexes et les marques imbriquées ne sont pas garantis. La recette dédiée couvre aussi l'ouverture et l'application du mode visuel. Validation navigateur encore nécessaire, en particulier sélection, IME, retour Markdown et tableau. Les formules mathématiques et les certifications live restent ouvertes.

Le contrôle transversal `standard-ai-agent-audit` couvre maintenant tous les sites d'appel Gateway hors de la boucle de retry, comme les QA #545 et #547, après l'échec de la CI 82e81d30 sur l'hypothèse d'un site unique. La sélection de risques inclut les forfaits Télécom et n'offre pas à nouveau les lectures préplanifiées déjà réussies. Aucune assertion de certification n'est faite avant les résultats CI et les tests live.

### Brouillons durables privés
Migration additive `20261204221000_collaboration_private_drafts`, une ligne par membership avec FK cascade. L'utilisateur choisit explicitement sauvegarder/restaurer/supprimer le texte (pas de localStorage, pas de partage implicite, réponses et sélections de mentions non persistées). GET/PUT autorisés par membership actif et contexte/abonnement, no-store, limites, même origine pour écriture, comparaison de revision UUID pour éviter l'écrasement concurrent ; envoi réussi supprime seulement le brouillon textuel correspondant. Aucun changement des historiques ni des règles de publication. Recette dédiée étendue (rechargement, conflit, non-membre). Les anciens brouillons restent en mémoire jusqu'à sauvegarde explicite. Migration et recette non certifiées à ce stade.

### Formules
Syntaxe textuelle bornée `[[math:x^{2}+1]]`, fractions `\\frac{1}{2}`, racines `\\sqrt{4}`, indices, puissances, opérateurs et lettres. AST fermé rendu en MathML natif, 200 caractères, profondeur 8, aucun macro, HTML ou évaluation. Syntaxe invalide affichée littéralement. Dans le mode visuel, le jeton mathématique reste éditable sous forme textuelle. QA et recette navigateur étendues, non exécutées sur ce commit.

### Correction infrastructure recette navigateur
Le job `Authenticated browser acceptance` du run 47417427979, SHA `bf0d827b`, a échoué avant démarrage de Playwright : épuisement du heap V8 à 6 GiB dans le contrôle Next.js dupliqué. Quality (type-check, lint, régression, build) et Migration étaient verts, ainsi que les 15 workflows complémentaires. Le job dépend déjà de Quality et Migration du même run : il reprend donc le contrat de build CI `DTSC_CI_STATIC_CHECKS_PASSED=true` et le plafond 8192 MiB déjà employés avec succès dans Quality. Les contrôles obligatoires ne sont pas supprimés, aucune recette ni aucun seuil métier n'est modifié. Nouveau run requis, E2E et certification live toujours non acquis.

### Preuves d'intégration IA — recette isolée #1243
La nouvelle recette `issue-1243-ai-runtime.spec.mjs` utilise l'application Next réellement démarrée, le tenant et PostgreSQL de CI, jamais Production. Elle exerce le vrai endpoint MCP Time avec jeton synthétique (refus anonyme/incorrect, découverte, heure courante et conversion DST), et le vrai agent entreprise avec deux comptes synthétiques CDF/USD. Elle exige deux reçus READ serveur réussis, les montants et devises exacts dans AiToolExecution, le refus non-membre, zéro appel avec outils désactivés et aucune modification des soldes. Les données financières de test sont nettoyées. Cette recette distingue la lecture native effectivement exécutée de la synthèse du modèle : pas de fournisseur IA ni clé Brave live dans le runner public, aucune certification Production ni Fetch revendiquée. Résultats encore NOT_EXECUTED jusqu'au passage CI.

### Remédiation recette authentifiée — run 47421492474
Le build navigateur et la recette réelle Time MCP ont réussi. Les deux recettes nécessitant une session ont échoué à la connexion. Le job authentifié ne provisionnait pas Redis REST, alors que `auth:sign-in` et `enterprise-ai-agent` échouent fermés sans Redis ; de plus les nouveaux helpers omettaient la sélection explicite du workspace personnel, refusée par le contrat sign-in. Le job reprend le proxy Redis local réel déjà validé par les workflows Accounting et Shop 2, avec santé, URL locales et resets uniquement entre suites indépendantes sur le Redis jetable de CI. Les helpers transmettent `organizationId: ""` pour l'espace personnel et vérifient le statut HTTP et l'absence de challenge MFA. Les politiques de sécurité et le runtime applicatif ne sont pas modifiés. Le nouveau SHA doit être recertifié.

### Recette eb5f9cba — diagnostic trace Playwright
Run 47424319379 : Quality, Migration et 15 workflows complémentaires PASS ; Time MCP et lectures natives ERP réelles PASS (reçus PostgreSQL, CDF/USD, RBAC, non-mutation, outils désactivés). Rich Messenger bloqué sur restauration du brouillon après rechargement. L'archive de trace 15892105818 montre le PUT brouillon HTTP 200 puis un clic à 4910 ms, avant les requêtes d'effets React du document rechargé (5002–5005 ms) ; aucun GET brouillon après ce clic. Le test cliquait sur le HTML SSR avant hydratation. La recette attend maintenant le vrai GET initial messages (`firstUnread=1`) après navigation/reload, vérifie la persistance réelle avant rechargement et exige les reçus HTTP de sauvegarde/restauration. Délais d'action bornés à 15 s sur les étapes en cause ; aucun test supprimé, aucun délai global augmenté, aucun code fonctionnel modifié. Nouvelle preuve CI requise. Brave et synthèse fournisseur live restent distincts.

### Recette dec9bce1 — conservation des styles visuels
Run 47530535691 : Quality, Migration, gouvernance et 15 workflows complémentaires PASS ; Time et ERP natifs PASS. La recette navigateur a franchi la sauvegarde/restauration, l'isolation des brouillons, le collage riche et l'ouverture de l'éditeur visuel. Elle attendait à tort un texte sans style après remplacement intégral du contenu, alors que Chromium a conservé le bloc H2 (`## Texte visuel 1243`). La recette édite désormais uniquement le contenu du H2 par sélection DOM et saisie clavier réelle, exige le H2 modifié et le paragraphe gras intact, puis contrôle leur sérialisation canonique exacte. Le contrôle est plus strict et n'accepte pas de variante en texte brut. Aucune modification du produit ni suppression de contrôle ; la preuve du nouveau SHA reste requise.

### Recette 935f3077 — connexion de la suite ERP historique
Run 47532631080 : Quality, Migration, gouvernance et 15 workflows complémentaires PASS ; les trois tests #1243 (Time MCP réel, lectures ERP PostgreSQL et Rich Messenger complet) PASS. La suite suivante `erp-identity-professional` attendait encore une découverte d'organisations au blur de l'email, avant saisie du mot de passe. La trace 15938765734 confirme l'absence de POST `/api/auth/organizations` : le formulaire canonique exige les deux identifiants puis le bouton explicite « Charger mes espaces ». Le helper suit désormais ce parcours UI réel pour tous les comptes, conserve les assertions de membership et de sélection, choisit explicitement l'espace personnel pour le non-administrateur, et vérifie le reçu HTTP de connexion et l'absence de challenge MFA avant navigation. Aucun code produit, contrôle de sécurité, test métier ni délai global modifié. Les suites suivantes n'ont pas été exécutées dans ce run ; une nouvelle certification du SHA corrigé est requise. Brave live et synthèse fournisseur restent non certifiés.

### Recette 05bb2878 — preuve de session après navigation
Run 47535464983 : Quality, Migration, gouvernance et les trois tests #1243 PASS. La découverte des espaces et la connexion UI ont retourné HTTP 200. La trace 15940230068 montre ensuite le document privé chargé ; Chromium a déjà libéré le corps de la réponse fetch lorsque le helper tente `response.json()`. Le test vérifie désormais, après la navigation réelle hors `/auth/`, le GET protégé `/api/account/security/sessions`, une session enregistrée et sa ligne courante. Cette preuve serveur remplace la lecture tardive du corps de connexion ; un simple challenge MFA ne donne ni navigation privée ni accès à ce GET. Aucun mock, aucun changement produit ou de timeout, aucun test supprimé. Les suites suivantes et le nouveau SHA restent à certifier.

La suite historique contient onze connexions UI sur la même IP, alors que les routes canoniques de découverte et sign-in autorisent huit tentatives par quinze minutes. Comme entre les suites du workflow, le Redis jetable est maintenant réinitialisé avant chaque test ERP (un ou deux logins par test), sans toucher à la base métier dont la suite conserve l'état. Le hook exige CI, application et PostgreSQL loopback, base et organisation synthétiques exactes, proxy `http://127.0.0.1:8079`, jetons CI concordants au format du workflow et aucune redirection. Sans jeton CI il ne réinitialise rien ; une configuration incohérente est refusée. Le plafond applicatif et les tests de sécurité ne sont pas modifiés.

La revue du formulaire département canonique complète cet alignement de recette : les aides font partie des noms accessibles du responsable et de la description ; les sélecteurs exigent donc leur rôle et le début du nom métier. Après création, le produit ouvre automatiquement le détail enregistré. La recette vérifie aussi cette première ouverture, ferme le détail puis conserve son parcours existant liste → détail → désactivation avec confirmation. Ce sont des contrats constatés dans le composant existant, pas une nouvelle preuve d'exécution UI ; la CI du nouveau SHA doit les confirmer.
