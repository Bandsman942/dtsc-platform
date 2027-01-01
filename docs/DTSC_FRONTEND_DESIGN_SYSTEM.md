# DTSC Frontend Design System — Design 2.0

## Objectif

Ce document est la seule référence du langage visuel DTSC : couleurs, texte, formes, ombres et mouvement. Il s'applique à Public, Account, App, Console et Support. Il décrit ce que le code livre aujourd'hui. Les lots à venir sont suivis dans [#1329](https://github.com/Bandsman942/dtsc-platform/issues/1329).

## Références et autorité

Un sujet a un seul document. Les autres y renvoient sans recopier de valeur.

| Sujet | Document |
| --- | --- |
| Couleurs, texte, rayons, ombres, mouvement, règles D2 | Ce document |
| Rôle des primitives de module | [Architecture UI/UX](UI_UX_ARCHITECTURE.md) |
| Largeurs, débordement, barres mobiles, gestes, zones de sécurité | [Contrat responsive](RESPONSIVE_UI_CONTRACT.md) |
| Densité confortable ou compacte | [Densité](UX_DENSITY_CONTRACT.md) |
| Formulaires | [Formulaires](FORM_UX_CONTRACT.md) et [formulaires d'entreprise](ENTERPRISE_FORM_UX_CONTRACT.md) |
| Produits DTSC et accents | [Hiérarchie des produits](DTSC_PRODUCT_VISUAL_HIERARCHY.md) |
| Marque et expression | [Guide de marque](DTSC_BRAND_APPLICATION_GUIDE.md) |

En cas d'écart, ce document prévaut pour le visuel. Les notes de version, les hotfix et les recettes manuelles décrivent leur date : elles ne sont pas des règles.

## Tokens sémantiques

Chaque valeur est écrite une seule fois, dans `app/design-system.css`. `@theme inline` de `app/globals.css` en fait une classe `dtsc-*`, avec ses formes de survol, de focus, de transparence et de largeur d'écran. Les noms des composants de base (`primary`, `muted`, `border`…) renvoient à ces rôles : ils n'ont pas de valeur propre.

Valeurs livrées, contrôlées par `scripts/qa-design-drift-1328.mjs` :

| Classe | Clair | Sombre | Usage |
| --- | --- | --- | --- |
| `dtsc-page` | `#f9f9f7` | `#0d0f12` | Fond de page |
| `dtsc-surface` | `#ffffff` | `#171a1e` | Surface de contenu |
| `dtsc-soft` | `#efefec` | `#20242a` | Fond discret, survol |
| `dtsc-selected` | `#e3e3e0` | `#2c3138` | Onglet actif, ligne choisie |
| `dtsc-border` | `#e6e6e2` | `#262b31` | Traits et séparateurs |
| `dtsc-ink` | `#0e1116` | `#f2f3f5` | Titres et valeurs |
| `dtsc-muted` | `#5c6169` | `#a4aab3` | Descriptions et métadonnées |
| `dtsc-blue` | `#0057b8` | `#6fb1ff` | Liens et icônes de marque |
| `dtsc-accent` | `#0057b8` | `#6fb1ff` | Barres de progression, repères, initiales d’une entreprise |
| `dtsc-accent-text` | `#ffffff` | `#0e1116` | Texte posé sur l’accent |
| `dtsc-action` | `#001736` | `#f2f3f5` | Fond de l’action principale |
| `dtsc-action-hover` | `#002b5b` | `#d9dce1` | Survol de l’action principale |
| `dtsc-action-text` | `#ffffff` | `#0e1116` | Texte de l’action principale |
| `dtsc-focus` | `#2a7ae4` | `#2a7ae4` | Anneau de focus clavier |
| `dtsc-success` | `#176b3a` | `#5ccb8a` | Terminé, payé |
| `dtsc-success-soft` | `#e7f3ec` | `#14291d` | Fond d’un succès |
| `dtsc-warning` | `#8a5300` | `#f0b454` | À valider, échéance proche |
| `dtsc-warning-soft` | `#fbf0dc` | `#2e2311` | Fond d’une attention |
| `dtsc-danger` | `#b3261e` | `#ff9389` | Rupture, retard, refus |
| `dtsc-danger-soft` | `#fcebea` | `#351b19` | Fond d’un danger |
| `dtsc-info` | `#0057b8` | `#6fb1ff` | En cours, information |
| `dtsc-info-soft` | `#e6effa` | `#16263a` | Fond d’une information |
| `dtsc-navy` | `#001736` | `#071427` | Bleu marine de marque, fond fixe |
| `dtsc-on-accent` | `#001736` | `#001736` | Texte sur un accent vif |
| `dtsc-chart-1` | `#0057b8` | `#6fb1ff` | Série 1 d’un graphique de réponse (bleu), contraste 3 au moins contre la surface |
| `dtsc-chart-2` | `#047857` | `#34d399` | Série 2 d’un graphique de réponse (vert), contraste 3 au moins contre la surface |
| `dtsc-chart-3` | `#b45309` | `#f59e0b` | Série 3 d’un graphique de réponse (orange), contraste 3 au moins contre la surface |
| `dtsc-chart-4` | `#7c3aed` | `#a78bfa` | Série 4 d’un graphique de réponse (violet), contraste 3 au moins contre la surface |
| `dtsc-chart-5` | `#be185d` | `#f472b6` | Série 5 d’un graphique de réponse (rose), contraste 3 au moins contre la surface |
| `dtsc-chart-6` | `#5c6169` | `#a4aab3` | Série 6 d’un graphique de réponse (gris), contraste 3 au moins contre la surface |

- Les couleurs propres au site public sont dans [Site public](#site-public).
- Une action principale utilise `Button`, ou `bg-dtsc-action`, `hover:bg-dtsc-action-hover` et `text-dtsc-action-text` ensemble. Elle est bleu marine en clair. En sombre, le bleu marine disparaît sur le fond : elle prend la teinte du texte.
- `dtsc-accent` marque un repère. Dans le contexte d'une organisation, il prend la couleur de l'entreprise, et `dtsc-accent-text` devient blanc ou noir selon le contraste. Il ne colore jamais un bouton ni un état.
- `bg-dtsc-blue` sert aux repères de marque, jamais de fond à un texte blanc.
- Un texte posé sur un cyan, un émeraude ou un ambre vif utilise `text-dtsc-on-accent`.
- Ne pas écrire de couleur hexadécimale dans une classe.

`scripts/qa-design-foundation-1336.mjs` calcule les contrastes à chaque PR, dans les deux thèmes : 4,5 au moins pour chaque texte sur `page`, `surface`, `soft`, `selected` et son fond d'état, 3 au moins pour l'action et le focus.

### États

Un état passe par `StatusBadge` et ses tons. Un texte d'état isolé utilise `text-dtsc-success`, `text-dtsc-warning`, `text-dtsc-danger` ou `text-dtsc-info`, sans variante sombre. Son fond est la classe `-soft` du même rôle. L'état est toujours nommé : la couleur ne suffit pas.

Les anciennes paires `text-<teinte>-700 dark:text-<teinte>-300` restent lisibles et sont remplacées module par module. Sur un fond sombre fixe, un texte coloré prend la teinte 200 ou 300 sans variante. Les teintes 400 à 600 restent réservées aux icônes et aux traits.

### Focus

Un seul anneau : `focus-visible:ring-2 focus-visible:ring-dtsc-focus`, ou `focus-visible:outline-2 focus-visible:outline-dtsc-focus`. Sa couleur est la même dans les deux thèmes et reste visible sur le blanc, sur le bleu marine et sur les panneaux sombres. Aucune autre couleur n'est acceptée après une variante de focus.

## Hiérarchie des modules RH

Les conteneurs et sous-sections utilisent d'abord les surfaces et traits DTSC neutres avec titres et icônes bleu de marque. Les variations cyan, violet, orange, rose et vert ne servent pas à classifier les panneaux. Elles sont limitées aux badges d'état et aux encadrés exceptionnels (alerte, confirmation, erreur, archivage), en restant compatibles avec le contraste sombre et clair. Une information ne dépend jamais de la couleur seule ; l'état est nommé.

## Typographie

La police est Geist. Dans les espaces connectés, la hiérarchie vient des primitives : ne pas la recopier dans un module.

| Niveau | Primitive | Style | Graisse |
| --- | --- | --- | --- |
| Titre de module, de fiche ou de dialogue | `ModuleHeader`, `BusinessDetailHeader`, `Dialog` | `text-title` | 600 |
| Indicateur | `ModuleMetric` | `text-title`, chiffres alignés | 600 |
| Titre de section | `ModuleSection` | `text-heading` | 600 |
| Titre de ligne, sous-titre de fiche | `BusinessListItem`, `BusinessDetailSection` | `text-body` | 600 |
| Libellé de champ | `FormField`, `Field` | `text-meta` | 500 |
| Surtitre, nombre, métadonnée, description | Toutes | `text-meta` | 400 |
| Badge d’état | `StatusBadge` | `text-caption` | 600 |

La hiérarchie vient de la taille et de l’espace. Les composants partagés n’emploient ni capitales, ni interlettrage, ni graisse supérieure à 600, ni filet coloré à gauche d’un titre. `scripts/qa-shared-components-1340.mjs` le vérifie.

Les classes `dtsc-display`, `dtsc-h1`, `dtsc-h2`, `dtsc-h3`, `dtsc-body-lg`, `dtsc-body`, `dtsc-body-sm`, `dtsc-label` et `dtsc-caption` servent aux pages éditoriales et publiques.

Sept styles sont disponibles pour les espaces connectés. Chacun fixe la taille, l'interligne et la graisse :

| Classe | Taille | Interligne | Graisse | Usage |
| --- | --- | --- | --- | --- |
| `text-display` | 28 px | 34 px | 600 | Montant ou chiffre majeur |
| `text-title` | 20 px | 26 px | 600 | Titre d'écran |
| `text-heading` | 17 px | 24 px | 600 | Titre de groupe |
| `text-lead` | 16 px | 25 px | 400 | Champ, introduction |
| `text-body` | 15 px | 23 px | 400 | Texte courant, titre de ligne |
| `text-meta` | 13 px | 18 px | 400 | Métadonnée |
| `text-caption` | 12 px | 16 px | 400 | Légende, plancher |

Un nouvel écran les utilise. Les écrans existants les adoptent module par module.

Pour tout nouveau texte : 12 px au minimum, graisse 600 au plus hors primitive, pas de capitales ni d'interlettrage écrits à la main.

## Site public

Livré par #1374, sous le nom « Le registre », pour l’accueil, le menu, le pied de page et le socle, puis par #1383 pour Services, les pages de service, DTSC Platform et Tarifs, par #1387 pour Secteurs, Réalisations et À propos, et par #1391 pour Contact, Ressources, articles, Data en Afrique, documentation, textes légaux, assistant, hors ligne et adresse inconnue. Tout le site public le suit. Le site ressemble à un registre relié : toile marine, étiquette dorée, papier réglé.

| Classe | Clair | Sombre | Usage |
| --- | --- | --- | --- |
| `dtsc-cloth-rule` | `#2b4568` | `#2b4568` | Séparateur sur la toile marine |
| `dtsc-cloth-muted` | `#c8d3e2` | `#c8d3e2` | Texte secondaire sur la toile |
| `dtsc-gold` | `#c9a961` | `#c9a961` | Filet doré, laiton, couverture |
| `dtsc-gold-action` | `#dcc692` | `#dcc692` | Fond de l’action principale sur la toile |
| `dtsc-gold-action-hover` | `#ebdcb6` | `#ebdcb6` | Survol de cette action |
| `dtsc-gold-text` | `#75591b` | `#dcc692` | Intertitre doré sur papier |
| `dtsc-bordeaux` | `#7a1f2b` | `#ef9aa4` | Trait rouge du registre, anomalie signalée |
| `dtsc-bordeaux-cover` | `#6e1c27` | `#6e1c27` | Couverture bordeaux, fond fixe |
| `dtsc-mist` | `#e6ebf2` | `#121a26` | Fond de section bleuté |
| `dtsc-mist-strong` | `#d3dce8` | `#1b2636` | Phrase de client non choisie |
| `dtsc-ledger` | `#ccd6e2` | `#2b3647` | Lignes du papier réglé |
| `dtsc-handwriting` | `#1f3a7a` | `#a9c1f2` | Écriture manuscrite |

- **Deux écritures** : `dtsc-hand` pour ce que dit ou écrit le client, le caractère d'imprimerie pour ce que répond DTSC. Jamais l'inverse.
- **Polices** : Schibsted Grotesk et Playwrite BE WAL, déclarées dans `components/public/public-fonts.ts`. L'application garde Geist.
- **Sections** : `PublicSection` et ses quatre fonds, `cloth`, `mist`, `paper` et `soft`. La colonne commune est `publicColumn`, pour l'en-tête et le pied de page aussi.
- **Actions** : `publicAction.gold` sur la toile, `publicAction.navy` sur le papier, une par section. Le reste est un lien souligné.
- **Coins** : `rounded-label`, 4 px. Les 12, 16 et 24 px restent à l'application.
- **Toile** : `dtsc-cloth` est marine dans les deux thèmes. Le papier suit le thème, sauf l'étiquette du logo, toujours blanche.
- **Listes** : des lignes entre filets, sous un trait bordeaux. Jamais de cartes répétées.
- **Champs du site** : dans `ContactForm`, une ligne à remplir en écriture manuscrite ; ailleurs, un cadre simple avec son libellé au-dessus. L’erreur est écrite sous le champ, et le champ reçoit le focus.
- **Lecture** : `ReadingHeader` sur papier, sans toile, puis une colonne de 48 rem et un texte de 18 à 20 px (`dtsc-article-reader`). Une citation est manuscrite.
- **Assistant** : ce que le visiteur écrit est manuscrit, ce que répond l’assistant est imprimé.
- **Défilement** : un bouton Pause visible, arrêt hors de l'écran et si le visiteur réduit les animations. Texte et commandes sont à côté de l'image, jamais dessus.
- **Téléphone** : aucun bouton flottant. L'assistant a sa place en fin de page.
- **Logos** : `LogoStrip`. Étiquette blanche à filet doré, une seule couleur, dans les deux thèmes. À partir de six logos, défilement lent avec Pause ; en dessous, une ligne fixe.
- **Témoignages** : `Testimonials`, écriture manuscrite sur papier réglé, une seule citation en grand ou trois au plus côte à côte.
- **Questions** : `PublicQuestions`, des `details` natifs entre filets noirs. Jamais de cartes.
- **Haut de page** : `PublicPageHeader`, un titre `dtsc-page-title` sur la toile, une phrase, une action dorée au plus. `overlap` laisse la première feuille monter sur la toile.
- **Règles d’une offre** : `RuledList`, des lignes entre filets noirs. Jamais de cartes à icône.
- **Exemple de livrable** : `ServiceSample`, une feuille de registre qui porte toujours « Exemple, données fictives ». `signalTones` colore un signalement.
- **Offres** : `OfferTabs`, deux intercalaires. Les offres sont côte à côte sur ordinateur, leurs lignes à la même hauteur (`subgrid`), l’une sous l’autre sur téléphone.
- **Choix d’un secteur** : `SectorFinder`, des intercalaires au-dessus d’une feuille sur ordinateur, un accordéon sur téléphone. Un seul ouvert, avec son adresse.
- **Réalisation** : `ProjectList`, une feuille par projet, image à gauche et problème, travail, résultat à droite ; trois colonnes sans image.
- **Équipe** : `Team`, portrait `dtsc-portrait` à filet blanc, nom et fonction à droite. Initiales dorées sur la toile sans portrait. Deux ou trois personnes par rangée sur ordinateur.
- **Photo d’une page** : `PagePhoto`, filet doré et légende dessous. Sans photo, le texte prend la place : jamais de cadre vide ni de photo de banque d’images.
- **Contenu modifiable** : registres, logos, témoignages, questions, repères des services, réalisations, équipe et photos se changent dans la Console, jamais dans le code ([règles](STANDARD_DTSC_CONTENT_CONSOLE.md#site-public-1379)).
- **Preuves** : un exemple porte la mention « données fictives ». Une section sans matière réelle et autorisée ne s'affiche pas. Une consigne interne n'est jamais un texte de page.

`scripts/qa-public-home-1374.mjs` contrôle les contrastes, les calculs des registres d'exemple et l'absence de consignes internes.

## Rayons et ombres

| Usage | Classe | Valeur livrée |
| --- | --- | --- |
| Champ, bouton | `rounded-control` ou `rounded-xl` | 12 px |
| Carte, groupe, menu | `rounded-group` ou `rounded-2xl` | 16 px |
| Dialogue, feuille | `rounded-sheet` ou `rounded-3xl` | 24 px |
| Pastille, avatar | `rounded-full` | Capsule |
| Menu, message, élément flottant | `shadow-floating` | Ombre courte |
| Dialogue, feuille | `shadow-sheet` | Ombre large |

Pas de rayon ni d'ombre entre crochets dans un nouveau composant. Une ombre signale un élément flottant. Elle ne remplace pas une hiérarchie de contenu.

## Couches CSS

Tailwind range ses classes dans la couche `utilities`. Une règle écrite hors couche passe toujours devant, quelle que soit la classe du composant.

- Une valeur par défaut posée sur une balise, ou sur `flex` et `grid`, se place dans `@layer base`. C'est le cas des largeurs de `app/mobile-stability.css`.
- Hors couche, une règle cible un attribut ou une classe DTSC précise, et son intention est commentée.
- Un composant obtient la largeur qu'il déclare. Si elle déborde à 320 px, corriger le composant, pas la feuille globale.

## Boutons et champs

- `Button` sans variante est l’action principale : une par vue. Les autres actions utilisent `outline`, `secondary` ou `ghost`. Ne pas lui donner de couleur ni de rayon à la main.
- Un contrôle n’est jamais peint en marine directement : ce marine disparaît sur une surface sombre. Un élément qui n’est pas un `Button` utilise les trois classes `dtsc-action`.
- Le bord d’un champ atteint un contraste de 3 sur la page, la surface et le fond discret : `#868983` en clair, `#707885` en sombre. `app/globals.css` l’applique à tout champ natif, même quand sa classe est `border-dtsc-border`. Les séparateurs gardent leur trait discret.
- Un bouton secondaire garde un trait discret : son libellé suffit à le reconnaître.

## Vues, filtres et sélection

Livré par #1359, #1363, #1366, #1368, #1370, #1373, #1377, #1384, #1389, #1392, #1416, #1431, #1440, #1501, #1513, #1530 et #1532, modules de référence : Notifications, Tableau de bord, Stock, Ventes, Clients, Opportunités, Contrats, Catalogue, Achats, Factures clients, Factures fournisseurs, Paiements, Vue d’ensemble Finance, Budgets et dépenses, Trésorerie, Caisse, Banque, Rapprochements, Comptabilité, Taxes, Clôture, États financiers, Immobilisations, Valorisation du stock, Ressources humaines, Congés, présence et feuilles de temps, Paie, Mon espace RH, Projets, Livrables, Actifs et maintenance, Tâches, Demandes internes, Validations, Réunions, Documents, Rapports et Workflows.

Tableau (#1513) : `HrRegister` accepte `instead`, une autre disposition lue sous les mêmes filtres. Elle n’est proposée qu’à partir de 1 024 px, et chaque carte garde un menu qui fait la même chose au clavier.

- **Changer de vue** : `ViewSwitch`, deux à quatre vues d'un même module, chacune avec son adresse.
- **Filtrer** : `FilterRail` et `FilterChip` pour les choix fréquents, quatre au plus. Les autres vont dans un panneau « Filtres », avec son action « Appliquer ». Un filtre appliqué s'affiche en puce et se retire d'un geste.
- **Onglets de l'ERP** : `ProfessionalTabs`, cinq vues ou plus sur un rail. Même couleur de sélection, 44 px. `attention` signale par un point ce qui attend dans un autre onglet, avec son texte pour le lecteur d'écran. L'onglet ouvert reste dans l'adresse (`?tab=`).
- **Deux volets d'une même vue** : `ViewSwitch` avec `onSelect`.
- **Outils d'une liste** : `ListTools`, une ligne juste au-dessus de la liste : puces, « Filtres », puis « … » pour les exports et les totaux. Dans une liste ERP, un choix du panneau agit tout de suite et le bouton annonce « Afficher 12 résultats ». Un registre `ErpDesign2RegisterTools` l'adopte avec `folded`.
- **Liste avec recherche** : `ListTools` avec `search`. La recherche, « Filtres » et « … » tiennent sur une ligne ; les puces passent dessous, seulement s’il y en a. La Console l’utilise par `ConsoleListTools` : la première donnée d’une liste arrive à moins de 400 points du haut sur un téléphone de 390 points.
- **Rubriques d’un espace de la Console** : `ConsoleSectionTabs`, une ligne d’onglets soulignés. Les vues d’une rubrique : `ConsoleViews`, des puces à adresse. Un onglet n’a jamais la couleur de l’action principale.
- **Portée d'un filtre** : la vue ouverte. Les totaux des autres onglets ne bougent pas. Un total qui n'a pas été lu ne s'affiche pas : jamais de faux zéro.
- **Recherche commune à plusieurs vues** : quand les onglets filtrent une même liste, le serveur compte chaque vue avec la recherche et les filtres en cours. Le total est toujours celui de la liste qui s'ouvre. Jamais un compte des seules fiches actives devant une liste qui montre tout.
- **Pipeline** : les étapes ouvertes avec leurs fiches, de haut en bas sur téléphone, en colonnes sur grand écran, jamais de défilement de côté. Nombre et valeur viennent du serveur, par devise. Les étapes terminées sont un résumé.
- **Couleur** : un choix actif prend `dtsc-selected`. L'action principale et l'accent ne marquent jamais un onglet ni un filtre.
- **Choisir des lignes** : les cases apparaissent après « Sélectionner », dans une barre collée sous l'en-tête. Échap ou « Terminer » en sort, et le focus revient au bouton.
- **Filtre sans adresse** : quand le choix ne change que la page, `FilterRail inPage` et `FilterChip onSelect`. Un filtre se place à côté de ce qu'il filtre, jamais en tête de page.
- **Ligne** : `LinkRow`. Toute la surface ouvre l'élément, et le lien porte son nom. Les actions secondaires sont dans « … ». Une action destructive sur toute la liste est dans un menu, avec confirmation.
- **Longue liste d'accueil** : montrer les cinq ou six premiers éléments, puis « Afficher tous… » avec le nombre.
- **Valeur à surveiller** : `text-dtsc-danger` ou `text-dtsc-warning` dès qu'elle dépasse zéro, avec un libellé qui dit le problème. Un domaine métier n'a pas de couleur propre.
- **Actualiser** : un seul bouton, celui de `ModuleHeader`. Une vue qui lit ses propres données écoute `MODULE_REFRESH_EVENT`.
- **Indicateurs** : pas de bande d'indicateurs quand les puces donnent déjà les mêmes totaux.
- **Action principale** : une seule, celle de la vue ouverte. Les autres créations sont secondaires, dans « … » sur téléphone.
- **Ligne d'une liste ERP** : `BusinessListItem`. Le nom d'abord, puis la valeur cherchée avec son unité. Un badge seulement s'il y a quelque chose à surveiller. Un rappel, un blocage ou un motif va dans `meta`, jamais dans `description`, qui se coupe à deux lignes. Un menu « … » seul reste au bout de la ligne, sur téléphone aussi.
- **Document commercial** : le titre, puis le montant et le statut, puis le client et la référence. Une échéance dépassée ajoute un badge d'alerte ; elle ne change jamais le statut.
- **Fiche** : une seule action principale, l'étape suivante. L'impression est à côté, le reste dans « … ». Une confirmation remplace la fiche, elle ne s'ouvre pas par-dessus.
- **Droit d'écriture** : une action que le serveur refuserait ne s'affiche pas. L'écran lit `canWrite`, ou un droit par ligne (`canDecide`, `canReceive`), le serveur décide.
- **Montants par devise** : une ligne par statut et par devise, jamais additionnées, à la demande.
- **Lien vers une opération** : il ouvre la bonne vue et l'opération, avec ses actions, où qu'elle soit dans la liste (`useAddressedRecord`). La fermer nettoie l'adresse. Une fiche disparue se dit.
- **Nom d'une action** : ce qu'elle fait au dossier (« Passer en négociation »), jamais le seul nom d'une étape.
- **Montant pendant la saisie** : une estimation, calculée avec les arrondis du serveur et présentée comme telle. Rien tant qu'une ligne est incomplète.
- **Choix enregistré** : dans un formulaire de modification, le choix déjà enregistré reste dans sa liste, même si la personne ne peut pas le lire ou s'il n'est plus actif. Une liste vide effacerait la donnée à l'enregistrement.
- **Liste de choix** : elle contient tout ce qui peut être choisi, jamais la première page seule. Une lecture en échec se dit dans le formulaire.
- **Décision qui engage** : suspendre, archiver ou annuler ouvre une fenêtre du design system, avec la conséquence et le motif quand le serveur le demande. Jamais une fenêtre native du navigateur, jamais un départ en un geste.
- **Titre d’une ligne** : la personne ou l’entreprise concernée d’abord, puis le numéro. Une ligne sans numéro propre porte celui de la pièce dont elle vient, jamais un mot générique ni un identifiant technique.
- **Sens d’un montant** : un encaissement porte « + », un décaissement « − ». Ce qui reste à régler ou à affecter se dit à part ; il ne remplace jamais le montant.
- **Retour à l’auteur** : un dossier refusé garde son motif en haut de la fiche et du formulaire. S’il peut être repris, sa seule action principale est « Corriger » ou « Soumettre », et la validation recommence entière.
- **Recherche** : une seule lecture, 300 ms après la dernière lettre.
- **Vue d’ensemble d’un domaine** : ce qui attend la personne, puis la situation, puis la configuration repliée. Une étape bloquante passe en tête. Chaque chiffre ouvre la liste qu’il compte, avec les mêmes droits. Un chiffre à zéro ne prend pas de place dans les actions ; un chiffre interdit est absent, jamais à zéro.
- **Modifier une pièce** : le formulaire de création, rempli. Il attend que chaque choix enregistré soit connu par son nom. Modifier une pièce refusée la remet en brouillon, et l’écran le dit avant l’enregistrement.
- **Message après une décision** : il nomme ce qui a été décidé. Approuver, refuser et envoyer ont chacun le leur ; un refus n’est jamais annoncé comme un échec.
- **Message d’une personne** : ses mots d’abord, les moyens de lui répondre en boutons secondaires, puis une seule action principale, le suivi. Un envoi qui a échoué se dit sur la fiche, avec le geste qui le répare.
- **Étape impossible** : elle n’est pas proposée tant qu’il manque quelque chose. L’étape qui manque prend sa place.
- **Refus** : il laisse toujours une suite à l’auteur, ou dit que la pièce s’arrête là.
- **Titre d’un écran** : ses mots restent entiers. S’il manque de la place, les actions passent dessous ; sur un téléphone, le bouton principal garde son premier mot et toute l’action comme nom accessible (`HeaderActionLabel`).
- **Liste sans filtre** : son menu « … » se place à côté de la recherche.
- **Tableau comptable** : en colonnes à partir de 1024 px, en liste en dessous, avec les mêmes lignes et les mêmes actions (`table` de `FinanceRegister`).
- **Écran fermé à une personne** : il dit pourquoi et à qui demander l’accès, à la place d’une erreur.
- **Formulaire long** : l’essentiel visible, le reste dans des blocs repliés, nommés d’après leur contenu. Un bloc replié garde ce qui y est saisi.
- **Action vers un autre module** : elle arrive sur le formulaire déjà rempli, et ne s'affiche que si la personne y a le droit d'écrire.

`scripts/qa-notifications-design-1359.mjs`, `scripts/qa-dashboard-design-1363.mjs`, `scripts/qa-stock-design-1366.mjs`, `scripts/qa-sales-design-1368.mjs`, `scripts/qa-commercial-design-1370.mjs`, `scripts/qa-procurement-design-1373.mjs`, `scripts/qa-finance-operations-design-1377.mjs`, `scripts/qa-finance-steering-design-1384.mjs`, `scripts/qa-finance-treasury-design-1389.mjs` et `scripts/qa-finance-accounting-design-1392.mjs` contrôlent ces règles dans les vingt-quatre modules. Les pièces communes sont dans `components/enterprise/professional/register-parts.tsx` ; un écran Finance part de `components/enterprise/professional/finance-register.tsx`, qui les assemble. Les autres modules les adoptent dans leur propre lot.

## Dialogues

Sans largeur déclarée, `Dialog` mesure 672 px au plus sur ordinateur. Une classe `max-w-*` passée par l'appelant la remplace. Il prend la hauteur de son contenu, jusqu’à celle de l’écran. Les dialogues hauts et les éditeurs occupent la largeur disponible. Sur mobile, tous utilisent la largeur de l'écran, moins une marge.

## Mouvement

`duration-control` dure 140 ms, `duration-sheet` 220 ms. Aucune animation ne dépasse 360 ms hors du site public. `prefers-reduced-motion` désactive les animations et transitions non essentielles. Aucun contenu ne dépend d'une animation pour devenir visible.

## Accessibilité

Tout contrôle interactif possède un nom accessible, un focus visible et une cible d'au moins 44 × 44 px. Le système reste utilisable à 320 px, au zoom 200 % et sans souris.

## Accent d'une entreprise

Livré par #1351. Chaque entreprise cliente choisit sa couleur dans Administration entreprise, Paramètres.

- **Portée** : les repères `dtsc-accent` du menu, de la barre mobile, des onglets d'administration, des compteurs, des progressions et des initiales, dialogues compris. Jamais l'action principale, le focus ni un état.
- **Contraste** : `lib/company-accent.ts` garde la couleur exacte quand elle atteint 3 sur les quatre fonds du thème. Sinon il prend la nuance visible la plus proche. Le texte posé dessus est blanc ou noir, à 4,5 au moins. L'original reste enregistré.
- **Isolation** : `AppShell` applique la couleur de la seule entreprise active, sur la racine du document. L'espace personnel, l'organisation interne DTSC, la Console et Support gardent l'accent DTSC.
- **Sans choix** : une valeur vide, ou l'ancienne valeur par défaut `#0057b8`, donne l'accent DTSC.
- **Lecture** : `companyAccent(brandingJson)` est le seul moyen de lire la couleur. Une valeur qui n'est pas hexadécimale est ignorée.
- **Contrôle** : `scripts/qa-company-accent-1351.mjs` calcule 4 096 couleurs dans les deux thèmes et compare les fonds utilisés au CSS.

## Harnais IA (#1463)

Lot 7 du programme #1329, livré en trois sous-lots : le sous-lot 1/3 couvre la coquille, le rail et les couleurs du Chatbot (`/chat`) et de l’Assistant IA entreprise ; le sous-lot 2/3 (#1470) le fil, la saisie, les outils et les validations ; le sous-lot 3/3 (#1472) l’agent, les résultats et les graphiques.

- **Coquille** : `AssistantShell` (`components/chat/assistant-shell.tsx`) pose le rail de 280 px à gauche et le fil au centre. Sur téléphone, le rail devient une feuille plein écran, fermée par Échap ou par son bouton, qui rend le focus à ce qui l’a ouverte. Les deux harnais la remplissent ; aucun ne dessine sa propre coquille.
- **Rail** : `ConversationRail`. « Nouvelle conversation » en est la seule action principale. Recherche, puis filtres Toutes, Épinglées et Archivées en `FilterChip`. Groupes par projet puis par jour, titrés en `text-meta` graisse 600, sans capitales. Une ligne fait 44 px ; la conversation ouverte prend `dtsc-selected`.
- **IA entreprise** : elle ajoute seulement le repère de l’entreprise, en `dtsc-accent` (l’accent choisi par l’entreprise), et ses rubriques Chat, Sources, Historique, Usage et Paramètres, en lignes du rail. Son en-tête est un `ModuleHeader` ; son bouton Actualiser recharge aussi ce que l’assistant lit lui-même.
- **En-tête du fil** : `ThreadHeader`. Titre en `text-heading`, retour vers le rail sur téléphone, menu « … ». La bascule Discussion / Agent est un `ViewSwitch` (`AssistantModeSwitch`).
- **État vide** : un seul, `AssistantEmptyState`, fondé sur `EmptyState`, pour les deux harnais.
- **Couleurs** : plus de cyan dans les fichiers des harnais. Sélection en `dtsc-selected`, action principale en `dtsc-action`, états en `dtsc-info`, `dtsc-warning` ou leurs fonds, liens des réponses en `dtsc-blue`.
- **Messages (2/3, #1470)** : vos messages dans une bulle `dtsc-soft`, rayon 16 px, sans ombre ; les réponses sans bulle, en `text-body`, sur 45 rem au plus, avec un repère de 24 px en `dtsc-accent`. Chaque message est un `article` nommé. Les actions d’un message sont des `AssistantMessageAction` de 44 px, nommées, visibles au survol et au focus (toujours sur écran tactile).
- **Saisie (2/3)** : `AssistantComposer`, la même pour les deux harnais. Carte `dtsc-surface`, bord de champ, rayon 16 px, focus `dtsc-focus`. En bas : menu « + » (contextes, applications connectées), menu du modèle qui ouvre les réglages, `ContextChip` des contextes actifs, puis Envoyer, remplacé au même endroit par Arrêter. Entrée envoie, Maj + Entrée passe à la ligne, Échap arrête une réponse.
- **Outils et validations (2/3)** : `components/chat/assistant-thread-ui.tsx` porte `ToolCallRow` (ligne repliable, `StatusBadge`, détail sur `dtsc-soft` en police mono), `ApprovalCard` (dans le fil, jamais par-dessus ; Valider n’est jamais le bouton par défaut d’Entrée) et `ApprovalOutcomeRow`. `components/chat/assistant-approvals.tsx` lit les actions en attente, la plus ancienne d’abord. Le fil est un `AssistantThreadLog` (`role="log"`, annonces polies de début et de fin de réponse).
- **Agent (3/3, #1472)** : `AgentRunPanel` (`components/chat/assistant-agent-panel.tsx`) pour les trois modes agentiques. En-tête : nom, `StatusBadge` de l’état (En attente, En cours, Nouvel essai, À valider, Prêt à reprendre, Terminé, Échec, Arrêté, Budget atteint), Arrêter. Puis l’avancement en `text-meta` et une jauge `dtsc-soft` remplie en `dtsc-info`, une `ToolCallRow` par étape, nommée par ce qu’elle fait, et une seule action selon l’état. Les étapes se replient à la fin de l’exécution.
- **Saisie de l’agent et éditeur du Studio (#1474)** : en mode Agent intégré, l’objectif se saisit dans la même carte que la Discussion (`rounded-group border-input bg-dtsc-surface`, champ d’une ligne qui grandit, bouton rond de 44 px) ; suggestions en puces seulement si le champ est vide ; rappel de sécurité en une ligne dépliable ; zone de suivi seulement s’il y a quelque chose à suivre, 45 % de la hauteur au plus. Le Studio s’ouvre sur l’éditeur riche `AssistantRichDocument` : barre d’actions de 44 px en `dtsc-muted`, état actif en `dtsc-selected`, blocs conservés (tableaux, HTML, images, blocs `dtsc-*`) en bordure pointillée `dtsc-soft` ; Source et Blocs visuels restent disponibles.
- **Copilote (3/3)** : il s’ouvre dans la page, au-dessus de la saisie de Mes collaborateurs, jamais en fenêtre bloquante ; son agent se suit sous la saisie avec le même panneau.
- **Résultat (3/3)** : `Dialog` en `presentation="panel"` : panneau à droite à partir de 1024 px, bord gauche `dtsc-border`, feuille plein écran sur téléphone. Le Studio d’artefacts l’utilise.
- **Graphiques (3/3)** : `dtsc-chart-1` à `dtsc-chart-6`, dans l’ordre des séries, chacun à 3 de contraste au moins contre `dtsc-surface` dans les deux thèmes ; aucune couleur hexadécimale dans les réponses riches.
- **Versions (lot 8 1/4, #1479)** : sous la dernière réponse, Régénérer ; sur une question envoyée, Modifier ouvre `AssistantInlineEdit` dans le message (champ `rounded-control border-dtsc-border bg-dtsc-surface`, Annuler et Envoyer de 44 px, Échap annule). Un message à plusieurs versions porte `AssistantVersionSwitcher` (« ‹ 2/3 › » en `text-caption` tabulaire, flèches `AssistantMessageAction` nommées). Aucun nouveau style ; contrat `AI_HARNESS.conversation`, vérifié par `scripts/qa-ai-message-versions-1479.mjs`.
- **Étapes (lot 8 2/4)** : `AssistantStepsBlock` en tête de la réponse : bouton « N étapes » en `text-meta` semi-gras `dtsc-muted` (44 px, `aria-expanded`), liste à filet gauche `dtsc-border`, une `ToolCallRow` par étape avec son `StatusBadge` (Terminé, En cours, Non effectué). Ouvert pendant la réponse, replié ensuite. Jamais le raisonnement du modèle ; contrat `AI_HARNESS.steps`.
- **Pièces jointes (lot 8 4/4)** : « Joindre un fichier » (trombone) en tête du menu « + » ; chaque fichier est une `ContextChip` dans la saisie, avec l’icône du document ou de l’image et un bouton de retrait de 44 px, puis une puce sans retrait sous la question envoyée (`role="list"`). Un fichier en cours d’envoi tourne et bloque l’envoi ; le statut passe par une région `aria-live="polite"`. Contrat `AI_HARNESS.attachments`.
- **Validations (lot 9 1/5, #1516)** : `ApprovalDecision` est la seule carte de validation des trois modes agentiques et du fil. Aperçu en `dl` sur `dtsc-soft` ; les lignes d’un import en tableau défilant (`max-h-80`, légende pour lecteur d’écran) ; une case de checklist s’affiche Oui ou Non. « Modifier » (bouton contour avec crayon, seulement si l’outil a des champs modifiables) remplace l’aperçu par le formulaire : champs `rounded-control border-dtsc-border bg-dtsc-surface` de 44 px, choix dans le sélecteur commun, cases de 20 px ; Annuler et Enregistrer, qui crée une nouvelle demande. Jamais « Toujours autoriser ». Contrat `AI_HARNESS.approvals`.
- **Plan et questions (lot 9 2/5, #1519)** : le plan est une liste ordonnée dans le panneau de l’agent, une icône par état (à faire, en cours, fait) et le texte « 2 sur 4 étapes faites » ; une étape faite passe en `text-dtsc-muted`. `AgentQuestionCard` : carte `rounded-group border-dtsc-border bg-dtsc-surface`, badge « En attente de votre réponse », 2 à 4 choix en boutons contour de 44 px qui passent à la ligne, puis un champ libre et Envoyer. La carte reçoit le focus à son arrivée. Contrat `AI_HARNESS.planQuestions`.
- **Écrire pendant le travail (lot 9 3/5, #1522)** : dans l’agent, la saisie garde sa place et son bouton devient Envoyer à l’agent ; chaque message est une ligne `rounded-control bg-dtsc-soft` avec son état en texte (« Sera pris à l’étape suivante », « Lu par l’agent », « Non lu ») et, tant qu’il n’est pas lu, Modifier et Retirer de 44 px. Dans la discussion, la file tient au-dessus de la saisie, dans une carte `rounded-group border-dtsc-border` de la largeur de la saisie ; le bouton Mettre en file d’attente (icône liste) se place à côté d’Arrêter. Contrat `AI_HARNESS.writeWhileWorking`.
- **Résultats de l’agent (lot 9 4/5, #1526)** : sous les étapes, le volet Résultats liste chaque résultat sur une ligne `rounded-control bg-dtsc-soft` : icône du format (document, tableau, présentation, brouillon), titre, nature en texte, puis Copier (document) et un bouton contour de 44 px, « Ouvrir au Studio » ou « Vérifier au Studio », inactif tant que la réponse n’est pas écrite. Un rappel dit qu’un brouillon ne crée rien avant sa validation. La saisie de l’agent reçoit le bouton Joindre (trombone) et les `ContextChip` des fichiers ; toute saisie accepte le glisser-déposer et le collage. Contrat `AI_HARNESS.agentResults`.
- **Commandes (lot 8 3/4)** : « / » en début de saisie ouvre un `listbox` au-dessus du champ (`rounded-control border-dtsc-border bg-dtsc-surface`, 16 rem au plus), options de 44 px groupées (Modes, Sources, Style et longueur, Mémoire), option active en `dtsc-selected`. Les citations de l’IA entreprise sont des boutons-puces de 44 px qui ouvrent la source. Les réglages utilisent le sélecteur commun ; contrat `AI_HARNESS.commands`.
- **Contrôle** : `AI_HARNESS` de `scripts/lib/design-contract.mjs` liste les fichiers des harnais et les classes de la coquille ; `AI_HARNESS.thread` celles du fil, que vérifie `scripts/qa-ai-harness-thread-1470.mjs` ; `AI_HARNESS.agent` celles de l’agent et la palette des graphiques, que vérifie `scripts/qa-ai-harness-agent-1472.mjs`. `qa-design-drift-1328` compte à part leur cyan (zéro), leurs couleurs hexadécimales, leurs graisses 900 et leurs textes sous 12 px. `scripts/qa-ai-harness-design-1463.mjs` vérifie la coquille commune.

## Contrôle automatique de dérive

`scripts/qa-design-drift-1328.mjs` fait partie de `pnpm qa:regression`. Il refuse :

- une largeur par défaut posée hors couche sur une balise, `flex` ou `grid` ;
- un écart entre le tableau des couleurs et le CSS ;
- une hausse des écarts existants : couleurs Tailwind brutes, couleurs hexadécimales, rayons et ombres entre crochets, textes sous 12 px, graisse 900, sélecteurs natifs hors composants partagés, et les mêmes écarts comptés à part dans les harnais IA (#1463) ;
- une couleur hexadécimale recopiée dans un autre document de référence, ou un document de référence sans renvoi vers celui-ci ;
- une hausse du nombre de classes visuelles recopiées dans les tests.

`scripts/qa-design-foundation-1336.mjs` refuse :

- une valeur DTSC ou une classe `dtsc-*` déclarée dans deux feuilles ;
- un nom de composant de base qui ne renvoie pas à un rôle ;
- un contraste insuffisant ;
- une couleur de focus autre que `dtsc-focus` ;
- un accent sous un texte blanc.

Les seuils sont dans `config/design-drift-baseline.json`. Ils ne montent jamais. Après une réduction, `node scripts/qa-design-drift-1328.mjs --lower` les abaisse.

### Tests et changement de design

`scripts/lib/design-contract.mjs` décrit une seule fois l’apparence des composants partagés : titres, densités, badges, champs, focus. Les tests l’importent.

- Changer l’apparence : modifier le composant, ce fichier et le présent document dans la même PR.
- Classe attendue : `hasClasses(source, DESIGN.<rôle>)`. L’ordre des classes ne compte pas.
- Couleur attendue dans un navigateur : `designRgb("action", "dark")`, lue dans le CSS. Le contrôle de dérive compare ce CSS au tableau des couleurs.
- Élément à trouver dans une page : un rôle, un libellé ou un attribut `data-*`, jamais une classe visuelle.
- Audit d’accessibilité d’une page entière : appeler `settled(page)` de `tests/e2e/support/settled.mjs` d’abord. Un texte mesuré pendant son fondu a presque la couleur du fond.
- Nouveau test de navigateur : importer `test` et `expect` de `tests/e2e/support/test.mjs`. Depuis Next 15.5, une page envoyée après son écran de chargement reste cachée jusqu’à 300 ms, parfois en double. Ce module attend qu’elle soit affichée.
- Pas de `loading.tsx` : avec Next 15.5, il laisse des clics et des actualisations sans effet (#1402). `NavigationProgress` annonce les navigations.
- Un changement de comportement modifie le test concerné dans la PR qui le livre. Accessibilité, zones sûres et cibles de 44 px restent écrites dans chaque test.

## Contrat normatif Design 2.0 (version 2.0)

**Lecture obligatoire avant toute contribution**, humaine ou automatisée, y compris avant un correctif. Ce document est le point d'entrée canonique du Design 2.0 pour Public, Account, App, Console et Support. Il complète [AGENTS.md](../AGENTS.md), [CONTRIBUTING](CONTRIBUTING.md), [contrat responsive](RESPONSIVE_UI_CONTRACT.md), [formulaires](FORM_UX_CONTRACT.md), [densité UX](UX_DENSITY_CONTRACT.md) et les contrats métiers. Les règles de sécurité, d'intégrité et de domaine plus strictes prévalent. Ne pas créer de primitives, dictionnaires ou sources de vérité parallèles.

### D2-01 — Structure et densité
- Réutiliser les primitives de `components/workspace/*` et tokens existants : ModuleWorkspace, ModuleHeader, ModuleToolbar, ModuleMetrics, ModuleContent, ModuleSection, BusinessList, BusinessListItem, BusinessDetail, ContextActions, StatusBadge, EmptyState.
- Header métier compact avec titre, contexte, action principale autorisée ; ensuite KPI utiles, barre de recherche et filtres, contenu, pagination et actions contextuelles. Éviter cartes imbriquées, zones vides et répétitions. Hiérarchie de titres, alignement des chiffres, unités et devises explicites.
- Filtres recherchables, dates précises et intervalles via calendrier, statuts par rail accessible, filtres actifs visibles et réinitialisables ; recherche sur noms/références métier. Tri stable, pagination serveur, conservation du contexte au retour. Préférences par utilisateur et contexte lorsque pertinentes.
- Couleurs sémantiques pour états, alertes, succès, erreurs et anomalies ; jamais la couleur seule. Icônes cohérentes et menus « … » discrets, fonctionnels, permissionnés, positionnés sans découpe mobile.
- KPI contextualisés : définition, périmètre, période, devise, source, aide à l'interprétation ; navigation vers les données justificatives autorisées lorsque disponible. Pas de métriques fictives ni placeholders.

### D2-02 — Parcours, formulaires, feedback et accessibilité
- Mobile : liste → détail plein écran → formulaire plein écran → retour ; desktop : panneau ou page adaptée à la complexité. Safe areas, scroll local des longues listes/tableaux, aucune largeur globale parasite, contrôles accessibles au clavier, focus visible et restauration du focus.
- Tester 320, 360, 375, 390, 414, 768, 1024 et 1440 px, zoom 200 %, FR/EN, clair/sombre, clavier et tactile. Animations légères et respect de prefers-reduced-motion.
- Formulaires groupés selon le métier, champs obligatoires identifiés, aides contextuelles, combobox de référence canonique, validation immédiate et serveur. Préserver les saisies en cas d'erreur, prévenir double soumission, confirmation des actions destructives. Aucune action décorative.
- Skeleton ou chargement explicite, états vide/aucun résultat/erreur distincts, réessai contrôlé. Toast contextualisé succès/erreur, ne pas confondre mutation réussie et relecture échouée ; fermer le formulaire après succès confirmé lorsque adapté. Pas d'erreur brute, enum, clé technique ou ID interne comme libellé métier.

### D2-03 — Contrat quantités et précision
- L'unité de mesure effective du catalogue (achat, vente, stockage ou reporting après conversion) est la source canonique du nombre de décimales autorisées et du symbole. Respecter sa précision dans Stock, Valorisation, Clôture magasin, POS, achats, ventes, inventaires, secteurs et exports. Ne jamais imposer trois décimales indépendamment du référentiel.
- Séparer précision de stockage, précision de calcul et précision d'affichage. Quantités et montants de comptabilisation utilisent une arithmétique décimale exacte adaptée ; ne pas introduire de calcul financier en flottants binaires. Formater selon locale et précision applicable. Ne pas arrondir les quantités historiques incompatibles silencieusement : présenter anomalie et valeur exacte dans le contexte autorisé.
- Validation client et serveur de l'échelle autorisée ; fractions non autorisées refusées explicitement ; conversions cohérentes sans perte, unité cible identifiée, validation des facteurs et des références tenant-scoped. Préserver la traçabilité historique des unités et facteurs. Pas de mutation rétroactive par changement de configuration.
- Montants : précision monétaire configurée et code devise (CDF n'est pas USD) ; coûts unitaires et taux de change conservent leur précision de calcul propre ; pourcentages selon indicateur ; comptages entiers. Aucune règle globale de décimales pour tous les nombres. Valeur manquante distincte de zéro.

### D2-04 — Contrat agrégations et tableaux analytiques
- Sur toute liste chiffrée où pertinent, afficher un sous-total filtré couvrant **toutes les pages** selon exactement les mêmes filtres, recherche, période, statut, permissions, boutique et contexte que la liste. Total général du périmètre autorisé (définition visible), et total page explicitement distingué lorsqu'utile. Indiquer nombre de résultats et état sans résultats.
- Agréger côté serveur via les sources canoniques, indépendamment de la pagination. Liste, KPI, sous-totaux et exports partagent le même contrat de filtres et de calcul ; changements rapides de filtres ne doivent pas afficher des résultats obsolètes. Pas de chargement intégral des données dans le navigateur ni de requêtes N+1.
- Déclarer par colonne les agrégations autorisées : somme des flux/quantités compatibles, moyenne et minimum/maximum pertinents, moyenne pondérée des coûts, comptage ou distinct, ratios recalculés (ex. marge = marge totale / ventes totales) ; ne pas additionner taux, prix unitaires, snapshots successifs de soldes ou stocks. Solde et stock à date, ouverture/entrées/sorties/clôture distingués.
- Grouper les quantités par unité compatible (et produit lorsque la conversion n'a de sens qu'au niveau article), les montants par devise ; consolidation uniquement via taux historiques applicables et traçables dans la devise de référence. Aucun double comptage de projections sectorielles ou écritures/flux déjà inclus.
- Pied de tableau lisible et responsive, cartes KPI actualisées par filtre avec sémantique explicite, menu de colonne proposant uniquement fonctions pertinentes : tri, filtre, agrégations, regroupement, visibilité si applicable. Les contrôles sont fonctionnels et accessibles ; si une agrégation est interdite ou indisponible, ne pas présenter un total trompeur.
- Mesurer les requêtes et la performance avec jeux volumineux, index adaptés, bornes et contrôle des courses entre réponses.

### D2-05 — Contrat libellés métiers et intégrité
- Afficher noms de produits/services, références commerciales, tiers, sites, entrepôts, boutiques, collaborateurs autorisés, numéros/intitulés de comptes, factures, paiements et mouvements plutôt que des IDs techniques. Préciser l'opération et sa référence métier ; quantité/unité et source si pertinentes.
- Générer les libellés automatiquement à partir des sources autorisées via le service métier partagé. Capturer la désignation au moment de la comptabilisation dans le contrat de posting/snapshot existant ou extension additive. Conserver les références techniques dans la piste d'audit protégée, pas en libellé principal.
- Les écritures POSTED restent immuables : anciens libellés enrichis par projection de lecture à partir de références historiques fiables, clairement distinguer une désignation actuelle d'un snapshot historique ; référence introuvable signalée sans inventer de nom. Ne pas modifier comptes, dates, montants, statut, devise, taux ni écritures validées pour embellir l'affichage.
- Vérifier séparément les imputations de stock selon méthode et référentiel comptable applicables ; corriger une erreur avérée par le processus métier autorisé de contrepassation puis nouvelle écriture, jamais par édition directe. Toute nouvelle comptabilisation équilibrée, idempotente et versionnée.
- Navigation source et recherche par libellé respectent mêmes droits que données sous-jacentes, sans fuite inter-tenant, inter-boutique ni clinique. Finance n'accède pas aux détails cliniques inutiles.

### D2-06 — Contrat documents, rapports et exports
- Rapports et PDF/XLSX/CSV reproduisent le périmètre filtré et les mêmes calculs, libellés, unités, devises et précisions que l'interface ; distinguer total filtré, total général et page. Indiquer période, filtres, date de génération, identité entreprise et devise.
- XLSX : cellules numériques réelles, formats numériques adaptés et formules fiables lorsque pertinentes. CSV : schéma stable, encodage et séparateur documentés, neutralisation des injections de formule pour champs texte ; préserver précision. PDF : en-têtes, pagination, titres et totaux lisibles, marque de l'entreprise et confidentialité.
- Templates d'import téléchargeables et upload avec validation, erreurs par ligne, prévention doublons et feedback si applicable. Exports volumineux bornés ou traités selon contrat existant, autorisés côté serveur ; éviter de charger toutes les lignes côté client.

### D2-07 — Contrôle de contribution
Toute évolution concernée doit documenter les primitives/sources réutilisées, l'impact sur D2-01 à D2-06, les exclusions motivées, les tests et preuves. Tests unitaires, intégration API/DB, UI, exports, RBAC/entitlements, isolation, performance, non-régression et OWNER_E2E selon le scope ; jamais déclarer une preuve sans exécution. Toute évolution de ce standard se fait par PR revue et changelog, sans duplication de contrat. Pour une anomalie financière, intégrité avant présentation.

### Navigation par icônes (#1264)
Le lanceur des modules autorisés peut utiliser des accents chromatiques décoratifs stables sur les icônes uniquement, avec libellé explicite et contraste clair/sombre. Ces accents ne représentent ni statut, ni permission, ni priorité; les surfaces de sections restent neutres. Les panneaux métier RH gardent leurs règles propres. Les sous-groupes du hub sont toujours visibles, séparés par des lignes; aucune case vide ni accordéon. Les sections plein écran disposent d'une action Retour locale accessible dans un dock inférieur mobile avec safe area, sans modifier l'autorité de la navigation ni les actions métier.

### Libellés de navigation et catalogue ERP (#1266)
La variante launcher s'applique aux deux hubs et conserve les mots entiers : retour à la ligne entre mots uniquement, largeur adaptative au conteneur et au mot le plus long, sans troncature ni réduction automatique du texte. Le catalogue ERP garde les groupes du registre et les sous-groupes Finance; le libre-service RH conserve son unique destination réelle. Les autres cartes métier, accès rapide, permissions et états BETA restent inchangés. La QA rendue contrôle la géométrie des mots, les liens et l'absence de débordement.

### D2-08 — Impeccable : qualité visuelle et interaction (normatif)
Adopter les orientations éprouvées par Annonces 2.0 comme méthode de conception permanente, pas comme dépendance runtime. Référence officielle : https://github.com/pbakaus/impeccable (skill 4.13.16, précédemment consultée à 9e3373e38ace4169a5c1f32fea6f0978a1dc2555). D2-01 à D2-07 et les contrats métier priment.
- **Shape / critique / layout** : identifier la tâche dominante, mettre en avant une surface de travail unique, placer les actions fréquentes au plus près du contenu ; supprimer les cartes décoratives imbriquées, les répétitions et la densité artificielle. Les surfaces secondaires se révèlent sur demande. Utiliser les modèles métiers éprouvés (grille temporelle, fil, tableau, détail, éditeur) plutôt qu'un dashboard générique.
- **Typeset / colorize** : hiérarchie par corps, poids modéré, rythme, alignement et contraste ; bleu action, cyan information, émeraude succès, ambre attention, danger pour destruction. Violet éditorial lorsque pertinent. Ne pas détourner la couleur pour simuler un état ou un droit, ni multiplier les accents arbitraires. Tokens DTSC, clair/sombre et exceptions RH inchangés.
- **Adapt / clarify / harden** : mobile d'abord (320 px), libellés accessibles, navigation clavier, focus restauré, états chargement/vide/partiel/erreur distincts, concurrence et données périmées gérées, i18n canonique FR/EN. Pas de bouton décoratif ni de donnée inventée. Respect de la confidentialité et des permissions serveur.
- **Optimize / animate** : préférer Tailwind/CSS et transitions de tokens, Lucide pour les icônes, primitives Button/Input/Dialog/ModuleWorkspace, Radix via les primitives partagées, cva/clsx/tailwind-merge via cn. Framer Motion seulement pour des transitions utiles, avec réduction de mouvement ; Tiptap pour l'édition riche qui le nécessite, chargé à la demande. Bundle Analyzer en développement; aucune dépendance pour reproduire une apparence. Ne pas importer toutes les bibliothèques systématiquement.
- **Polish / audit** : revue visuelle rendue aux huit largeurs D2-02, zoom 200 %, FR/EN, deux thèmes, clavier/tactile, Axe, budgets de bundle, états réseau et données denses. Documenter les écarts, la preuve et le statut par contrôle (PASSED/FAILED/NOT_EXECUTED). Ne pas déclarer l'exécution d'une commande Impeccable lorsque le skill n'est pas installé; l'application manuelle de la méthode ne remplace pas l'audit rendu.
- **Calendrier** : une grille/agenda centrale, en-tête compact de période, aujourd'hui/précédent/suivant, choix de vue, fuseau explicite ; couleurs d'événement sémantiques et libellés lisibles, pas de faux créneau ni de total exhaustif sur résultat borné. Toute projection ERP demeure en lecture depuis sa source autorisée ; aucune duplication d'événement ou droit implicite.

### D2-09 — Retour dans l’en-tête (#1347, normatif)

Remplace le retour flottant de #1302.

- **Place** : un seul retour de route, en haut à gauche de l’en-tête de l’application, de la Console et de Support. `AppShell` et `SupportProductShell` le rendent. Un module, un `ModuleHeader` ou une page n’en ajoute jamais.
- **Accès** : cible de 44 × 44 px, hors encoche et zones de sécurité, en portrait et en paysage. L’en-tête reste à l’écran pendant le défilement et la saisie. Le retour s’affiche sans attendre une animation. Le geste de retour natif d’iOS reste libre.
- **Forme** : flèche seule sur téléphone, flèche et « Retour » sur ordinateur, nom accessible en français et en anglais.
- **Écrans racines** : Tableau de bord et `/modules` n’ont pas de parent. Ils montrent le logo, avec `hideContextualBack`.
- **Exceptions** : Chatbot, Collaborateurs, Assistant IA entreprise et point de vente possèdent leur navigation. Une fiche, un assistant ou un dialogue garde son retour interne. Derrière une section plein écran, le retour de route est masqué.
- **Comportement** : réutiliser `ContextualBackButton` et ses garanties : pile de navigation propre à l’onglet, `returnTo` interne et sûr, position de défilement, avertissement avant de perdre une saisie. Aucun nouveau registre ni droit.
- **Contrôle** : `scripts/qa-mobile-header-1347.mjs` tient la liste des écrans sans retour et refuse une règle CSS qui le déplace ou le masque. `expectHeaderBack` (`tests/e2e/support/header-back.mjs`) mesure sa place, sa cible et son accès.

Une barre collante dans une page se place sous l’en-tête : `top-[var(--dtsc-app-header-height,0px)]`, jamais `top-0`.

### Déclencheurs d’actions secondaires « … » (DTSC #1304)

Déclencheurs horizontaux et verticaux : style partagé `dtsc-overflow-trigger` sans contour permanent, cible tactile de 44 px au minimum et focus clavier visible. Une surface flottante peut conserver son fond lisible ; le panneau ouvert conserve son propre fond. Dans un en-tête compact, ouvrir le panneau hors du flux de la rangée et le borner à l’en-tête pour qu’aucun libellé ni contrôle ne soit rogné.

Menu d’actions (#1331) : toujours `ActionMenu`. Il se ferme avec Échap, au clic dehors et après un choix, rend le focus et se recale dans l’écran. Un `<details>` sert à déplier un contenu dans la page, jamais à flotter au-dessus. Sans action permise, le bouton n’apparaît pas. Une seule destination s’écrit comme un lien, une simple information comme un texte.
