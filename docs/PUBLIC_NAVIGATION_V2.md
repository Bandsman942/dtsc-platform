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

## Comportement des menus (#1330)

| Geste | Résultat |
|---|---|
| Souris sur une rubrique | Aperçu après 200 ms, ou 120 ms si un autre aperçu est ouvert |
| Souris hors du menu | L’aperçu se ferme après 500 ms ; un menu fixé reste ouvert |
| Premier clic, appui, Entrée ou Espace | Ouvre le menu ou fixe l’aperçu |
| Second clic, clic dehors ou choix d’un lien | Ferme |
| Tabulation | N’ouvre rien ; quitter une rubrique ferme son menu |
| Échap | Ferme et rend le focus au bouton |
| Flèche bas | Ouvre et va au premier lien |
| Flèches, Début, Fin | Se déplacent entre les rubriques, ou entre les liens |

Le modèle est celui de la [navigation à volets du W3C](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/). Le rôle `menu` n’est pas utilisé, car ce sont des liens.

## En-tête et recherche (#1330)

- De 1280 à 1535 px, le logo perd son nom complet et « Installer » devient une icône nommée. Les rubriques et les outils ne rétrécissent jamais.
- La recherche s’ouvre au-dessus de la page, retient le focus et le rend au bouton. Sur téléphone, Échap ferme la recherche et garde le menu.
- Les pages sont trouvées avec les mots français ou anglais et affichées dans la langue du visiteur. Les publications restent dans leur langue de rédaction.
- Tout texte de l’en-tête et de la recherche vient de `lib/public-navigation-i18n.ts`.

## Rubriques et autres menus (#1330)

- `components/public/public-links.ts` est la seule liste des rubriques. En-tête, menu mobile et pied de page la lisent ; ajouter une page se fait à cet endroit, avec son libellé FR/EN.
- Menu mobile : une rubrique ouverte à la fois, celle de la page courante à l’ouverture.
- Ressources : changer de filtre ou de tri ne remonte pas la page (`scroll={false}`). La pagination revient au début du catalogue.
- Documentation : un guide ouvert affiche la liste de tous les guides, à gauche dès 1024 px, dépliable en dessous.
- Articles : le retour et le sommaire suivent la langue de l’article.

## Recette propriétaire (#1330)

1. Sur ordinateur, placer la souris sur « Solutions », puis cliquer : le menu reste ouvert. Cliquer de nouveau : il se ferme.
2. Vérifier que « Entreprise », la loupe et FR/EN sont séparés.
3. Cliquer sur la loupe, taper « tarifs », ouvrir le résultat.
4. Passer en anglais : l’en-tête et la recherche sont en anglais.
5. Sur téléphone, ouvrir Menu, déplier « Ressources », ouvrir une page, puis rouvrir Menu : la bonne rubrique est dépliée. Ouvrir puis fermer la recherche : le menu est toujours là.
6. Ressources : changer de catégorie, la page ne remonte pas. Documentation : ouvrir un guide, puis un autre depuis la liste.
7. Pied de page : mêmes rubriques, en français et en anglais.
