# PUBLIC-UX-02 — Navigation et typographie publiques (#968)

## Scope de cette première passe
Le header desktop regroupe les destinations publiques par Solutions, Plateforme, Secteurs, Ressources et Entreprise. Le menu utilise des boutons expansibles et des liens réels, avec fermeture au clic extérieur, à Escape et au changement de route.
La navigation mobile existante reste disponible. Hauteur réduite du header public et graisse des classes de typographie centralisées assouplie.
Couleurs officielles conservées; aucun changement sur les chemins auth, app, console et support.

## QA / acceptation encore nécessaire
Rendu visuel réel aux largeurs 320, 360, 375, 390, 414, 768, 1024, 1280 et 1440 px. Vérifier focus clavier, tabulation, ordre des liens, menus déroulants, navigation sans JavaScript (les liens du footer restent accessibles), dark mode, localisation, contraste et SSO.
Faire passer les gates de CONTRIBUTING et confirmer l'E2E propriétaire avant merge. Les tests ne sont pas déclarés réussis par une simple inspection de code.

## Hors scope
Refonte mobile approfondie, sections du site et direction artistique complète restent dans cette Issue avant fermeture; la home commerciale et le catalogue ont leurs Issues dédiées #969 et #970.
Rollback sans migration: revert des commits propres à #968, déploiement uniquement depuis main.

## Menu direct (#1374)

Le menu à cinq rubriques est remplacé par sept liens. Il n’y a plus rien à ouvrir : souris, doigt et clavier font la même chose.

- Ordre : Services, DTSC Platform, Secteurs, Réalisations, Tarifs, Ressources, À propos.
- « DTSC Platform » mène à sa page depuis #1383. L’accueil en garde un résumé.
- `aria-current="page"` marque la page ouverte. Une page rattachée marque son entrée avec `aria-current="true"` : les sept pages de service pour Services ; Documentation et Data en Afrique pour Ressources.
- Sous 1280 px, le bouton « Menu » ouvre toutes les pages d’un coup, avec la documentation, le contact, la connexion, l’installation, la recherche, la langue et le thème.
- Pied de page : les mêmes sept pages, puis documentation, contact et textes légaux.

## En-tête et recherche (#1330)

- L’en-tête garde sept liens, la recherche, la langue, le thème, la connexion et « Nous parler » dès 1280 px, sans recouvrement. L’installation est dans le menu mobile et sur l’accueil.
- La recherche s’ouvre au-dessus de la page, retient le focus et le rend au bouton. Sur téléphone, Échap ferme la recherche et garde le menu.
- Les pages sont trouvées avec les mots français ou anglais et affichées dans la langue du visiteur. Les publications restent dans leur langue de rédaction.
- Tout texte de l’en-tête et de la recherche vient de `lib/public-navigation-i18n.ts`.

## Liste des pages et autres menus (#1330, #1374)

- `components/public/public-links.ts` est la seule liste des pages. En-tête, menu mobile et pied de page la lisent ; ajouter une page se fait à cet endroit, avec son libellé FR/EN.
- Ressources : changer de filtre ou de tri ne remonte pas la page (`scroll={false}`). La pagination revient au début du catalogue.
- Documentation : un guide ouvert affiche la liste de tous les guides, à gauche dès 1024 px, dépliable en dessous.
- Articles : le site parle la langue de l’adresse, l’article garde la sienne et la déclare.

## Recette propriétaire (#1374)

1. Ordinateur : les sept pages sont visibles, un clic ouvre la page et la marque dans le menu.
2. Cliquer sur « DTSC Platform » depuis une autre page : sa page s’ouvre.
3. Cliquer sur la loupe, taper « tarifs », ouvrir le résultat. Passer en anglais, puis en sombre.
4. Téléphone : ouvrir Menu, choisir une page, rouvrir Menu : la page courante est marquée. Ouvrir puis fermer la recherche : le menu est toujours là.
5. Accueil : arrêter le défilement, déplacer la règle, changer de registre. Toucher une phrase de client, ouvrir le service.
6. Téléphone : aucun bouton ne couvre la page. L’assistant s’ouvre en bas de l’accueil.
7. Secteurs, À propos, Contact, Data en Afrique : titres entiers, aucune photo de banque d’images.
8. Ressources : changer de catégorie, la page ne remonte pas. Documentation : ouvrir un guide, puis un autre depuis la liste.

## Pages de l’offre (#1383)

| Page | Adresse | Textes |
| --- | --- | --- |
| Services | `/services` | `lib/public-i18n/services.ts` |
| Un service | `/services/<nom>`, sept noms dans `serviceSlugs` (`lib/public-urls.ts`) | `lib/public-i18n/services.ts` |
| DTSC Platform | `/dtsc-platform` | `lib/public-i18n/platform.ts` |
| Tarifs | `/tarifs` | `lib/public-i18n/pricing.ts`, offres dans `lib/billing/commercial-catalog.ts` |

- Un service se décrit une fois : son nom et sa phrase servent à l’accueil, à Services, à sa page, à la recherche et à la Console.
- Le délai habituel, le prix de départ et l’exemple réel viennent de la Console seulement ([règles](STANDARD_DTSC_CONTENT_CONSOLE.md#site-public-1379)).
- `/contact?service=<nom>#contact` écrit le sujet de la demande. Un nom inconnu est ignoré.
- Une page retirée s’ajoute à `retiredPublicPaths` : redirection 308, langue et paramètres gardés. Les liens vers une section de l’ancienne page Services arrivent sur la bonne ligne.
- Un prix ou une limite ne s’écrit jamais dans les textes de la page Tarifs.
- Refaire `public/brand/dtsc-platform-dashboard-*.webp` et `dtsc-platform-stock-*.webp` quand ces écrans changent, avec des données fictives.

`scripts/qa-public-offer-1383.mjs` et `tests/e2e/issue-1383-public-offer.spec.mjs` contrôlent ces règles.

### Recette propriétaire (#1383)

1. Services : toucher « Je perds de l’argent sans savoir où ». La page « Audit et organisation » s’ouvre. Lire les sept pages : rien de faux sur DTSC.
2. « Demander une proposition » : le sujet est déjà écrit dans le formulaire.
3. DTSC Platform : les deux écrans, la journée, les modules. « Créer un compte gratuit » ouvre l’inscription.
4. Tarifs : passer de « Pour une entreprise » à « Pour moi seul ». Les prix et les limites sont ceux d’Administration DTSC → Offres et plans.
5. Administration DTSC → Contenus et engagement → Site public → « Repères des services » : ajouter un délai et un exemple à un service, voir l’aperçu, publier. La page du service les montre, les six autres ne changent pas.
6. Masquer ces repères, publier : la section disparaît de la page.
7. Ouvrir `/solutions`, `/bi-kpi` et `/ia-entreprise` : la nouvelle page s’ouvre.
8. Français et anglais, clair et sombre, téléphone et ordinateur.

## Pages des preuves (#1387)

| Page | Textes | Contenu de la Console |
| --- | --- | --- |
| Secteurs, `/secteurs` | `lib/public-i18n/sectors.ts` | une photo par secteur |
| Réalisations, `/projets` | `lib/public-i18n/projects.ts` | réalisations, projets proposés |
| À propos, `/a-propos` | `lib/public-i18n/about.ts` | équipe, une photo |

- `/secteurs#sante` ouvre le secteur Santé. Les sept noms sont dans `sectorIds` (`lib/public-urls.ts`), les mêmes en français et en anglais.
- L’accueil reprend la phrase et le nom de trois secteurs ; il ne les écrit pas une seconde fois.
- `/contact?sector=<nom>#contact` écrit le sujet de la demande.
- Avant la première publication, Réalisations montre DTSC Platform et dix projets proposés : `lib/public-content/default-projects.ts`.
- Toutes les réalisations sont dans la page, six s’ouvrent d’abord. Le tri par service apparaît à partir de sept.
- Un projet proposé n’est jamais présenté comme un projet livré.

`scripts/qa-public-proof-1387.mjs` et `tests/e2e/issue-1387-public-proof.spec.mjs` contrôlent ces règles.

### Recette propriétaire (#1387)

1. Secteurs : ouvrir les sept secteurs sur téléphone et sur ordinateur, puis « Parler de mon secteur ».
2. Réalisations : lire DTSC Platform et les projets proposés. Rien n’est présenté comme livré à tort.
3. À propos : valider l’ambition et les quatre règles de travail. Elles engagent DTSC.
4. Administration DTSC → Contenus et engagement → Site public → « Équipe » : ajouter un membre avec portrait, fonction et présentation, voir l’aperçu, publier. Il remplace la liste des fonctions sur À propos.
5. « Réalisations » : ajouter un projet de client. Sans date d’accord, il ne peut pas s’afficher.
6. « Photos des pages » : ajouter la photo de la page À propos et celle d’un secteur.
7. Masquer ces éléments, publier : les pages reviennent à leur état précédent, sans trou.
8. Français et anglais, clair et sombre.

## Pages de la relation (#1391)

| Page | Textes | Réglé dans la Console |
| --- | --- | --- |
| Contact, `/contact` | `lib/public-i18n/contact.ts`, phrases des clients dans `services.ts` | contacts, horaires, délai de réponse (Identité) ; questions (Site public) |
| Ressources, `/ressources` et ses articles | `lib/public-i18n/resources.ts` | publications |
| Data en Afrique, `/data-afrique` | `lib/public-i18n/data-africa.ts` | une photo |
| Hors ligne, adresse inconnue | `lib/public-i18n/shared.ts`, `public/offline.html` | contacts |

- Le formulaire demande un nom et **un** moyen de répondre. `readContact()` reconnaît un e-mail ou un numéro ; le serveur refuse un message sans l’un des deux.
- `/contact?service=<nom>#contact` et `/contact?sector=<nom>#contact` arrivent avec leur phrase déjà choisie. Une valeur inconnue est ignorée.
- Le lien WhatsApp reprend la phrase choisie et ce que le visiteur a écrit.
- Horaires et délai de réponse n’existent que dans l’Identité. Le site n’écrit aucune promesse de délai.
- Chaque chiffre de Data en Afrique porte sa source, datée et liée. On change les deux ensemble.
- Ressources n’affiche que les catégories qui contiennent une publication.
- `app/not-found.tsx` : le site public ramène au site, l’application au tableau de bord.
- `lib/public-assistant-knowledge.ts` donne aux deux assistants les services tels que les pages les décrivent.

`scripts/qa-public-relation-1391.mjs` et `tests/e2e/issue-1391-public-relation.spec.mjs` contrôlent ces règles.

### Recette propriétaire (#1391)

1. Contact, sur téléphone : choisir une phrase, écrire son nom et un numéro, envoyer. Le message arrive dans la boîte de contact, sans e-mail d’expéditeur.
2. « Écrire sur WhatsApp » : la conversation s’ouvre avec la phrase choisie.
3. Administration DTSC → Paramètres → Identité : saisir les horaires et le délai de réponse, publier, relire Contact en français puis en anglais. Les vider : ils disparaissent.
4. Ressources : ouvrir le dossier, chercher un sujet, changer de catégorie, s’inscrire aux publications.
5. Ouvrir un article depuis `/en/ressources` : menus, date et commentaires en anglais, texte dans sa langue.
6. Data en Afrique : ouvrir les deux sources.
7. Taper une adresse inconnue : la page ramène au site.
8. Accueil : ouvrir l’assistant, demander « comment suivre mon stock ? ».
9. Documentation, textes légaux, puis tout le site : français et anglais, clair et sombre.
