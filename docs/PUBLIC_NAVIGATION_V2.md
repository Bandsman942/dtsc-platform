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
- « DTSC Platform » mène à sa section de l’accueil, en attendant sa page (lot 3 de la refonte).
- `aria-current="page"` marque la page ouverte. Une page rattachée marque son entrée avec `aria-current="true"` : Solutions, BI et KPI et IA en entreprise pour Services ; Documentation et Data en Afrique pour Ressources.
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
- Articles : le retour et le sommaire suivent la langue de l’article.

## Recette propriétaire (#1374)

1. Ordinateur : les sept pages sont visibles, un clic ouvre la page et la marque dans le menu.
2. Cliquer sur « DTSC Platform » depuis une autre page : l’accueil s’ouvre sur sa section.
3. Cliquer sur la loupe, taper « tarifs », ouvrir le résultat. Passer en anglais, puis en sombre.
4. Téléphone : ouvrir Menu, choisir une page, rouvrir Menu : la page courante est marquée. Ouvrir puis fermer la recherche : le menu est toujours là.
5. Accueil : arrêter le défilement, déplacer la règle, changer de registre. Toucher une phrase de client, ouvrir le service.
6. Téléphone : aucun bouton ne couvre la page. L’assistant s’ouvre en bas de l’accueil.
7. Secteurs, À propos, Contact, BI et KPI : titres entiers, rangées de cartes complètes, commandes sous l’image.
8. Ressources : changer de catégorie, la page ne remonte pas. Documentation : ouvrir un guide, puis un autre depuis la liste.
