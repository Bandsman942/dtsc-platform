# Console contenus publics et promotions

Les publications ont un cycle `DRAFT`, `PUBLISHED`, `ARCHIVED`, une locale, un historique `PublicPublicationVersion` et une prévisualisation protégée utilisant le rendu HTML assaini. Une suppression Console archive ; elle ne détruit pas l’historique.

Les bannières gardent leur public, leurs emplacements, leur période, leur ordre, leur lien et leurs fermetures. L’état affiché est celui que voient les utilisateurs (`bannerState`). Aucune campagne newsletter n’est envoyée sans le moteur existant et ses contrôles.

## Site public (#1379)

Administration DTSC → Contenus et engagement → « Site public ». Neuf sections, chacune avec son adresse, son historique et sa publication.

| Section | Contenu | Où | Limites |
| --- | --- | --- | --- |
| Registres défilants | onglet, titre, colonnes, 3 à 6 lignes, signalements, dates | haut de l’accueil | 5 affichés ; un au moins, sans dates |
| Clients et partenaires | nom, logo, lien, date de l’accord | sous le haut de l’accueil, une rangée par type | défilement avec Pause à partir de 6, ligne fixe en dessous |
| Témoignages | texte, personne, fonction, entreprise, portrait, date de l’accord | bas de l’accueil | 3 affichés |
| Questions fréquentes | question, réponse, page | accueil, DTSC Platform, Tarifs ou Contact | 40 |
| Repères des services (#1383) | délai habituel, prix de départ, exemple réel | page du service choisi, « En pratique » | un élément par service |
| Réalisations (#1387) | travail de DTSC ou d’un client, service, titre, problème, travail fait, résultat, photo, lien, date de l’accord | Réalisations | 300, affichées par six |
| Projets proposés (#1387) | projet, utilité, pour qui, service | bas de Réalisations | 100 |
| Équipe (#1387) | nom, fonction, présentation, portrait, profil professionnel, date de l’accord | À propos | 60 |
| Photos des pages (#1387) | page ou secteur, photo, description, légende | À propos, Secteurs et Data en Afrique | une par endroit |

| Élément | Où |
| --- | --- |
| Champs, contrôles, ce qu’une page reçoit | `lib/public-content/site-content.ts` |
| Lecture par les pages | `getSiteContent(locale)` dans `lib/public-content/get-site-content.ts` |
| Enregistrement | `PUT /api/admin/publications`, table `DtscPublicSiteContent`, une ligne par section |
| Éditeur et aperçu | `components/admin/site-content/` |
| Sections du site | `components/public/site/`, `components/public/home/ledger-carousel.tsx` |

### Règles

- Une section sans élément affiché ne laisse rien sur la page, pas même son titre. Aucun logo, témoignage ou chiffre n’est livré ni inventé.
- Un logo ou un témoignage affiché porte la date d’un accord écrit, dans le formulaire comme sur le serveur. Sans elle, il se garde masqué.
- Un partenaire a signé un accord avec DTSC. Un outil que DTSC utilise n’est pas un partenaire.
- `publicSiteContent()` est la seule sortie vers une page : ni élément masqué, ni date d’accord, ni élément hors dates. L’aperçu l’utilise aussi, avec les composants du site.
- Un service affiché porte au moins un repère. Un champ vide ne laisse rien sur la page. DTSC n’écrit que ce qu’elle peut tenir ; un client nommé dans un exemple a donné son accord écrit.
- Un projet de client affiché porte le nom que le client accepte et la date de son accord écrit. Un membre de l’équipe affiché porte la date de son accord écrit.
- Un membre sans portrait garde ses initiales. Sans membre affiché, À propos présente les fonctions de DTSC.
- Une photo est décrite pour les personnes qui ne la voient pas. Jamais de photo de banque d’images ni d’image créée par IA.
- « Contenu d’origine » se reprend pour les registres, les réalisations et les projets proposés.
- Un registre reste un exemple : le site écrit toujours « Exemple, données fictives ». Jamais les chiffres d’un client.
- Les nombres d’un registre se saisissent une fois, à la française. La page en anglais écrit « 1,180 » pour « 1 180 ».
- Anglais incomplet : l’élément est signalé, et la page en anglais montre tout l’élément en français, avec `lang="fr"`.
- Une image est réduite dans le navigateur. Un SVG est converti en image : aucun code n’est envoyé ni servi.
- Lire exige `CONSOLE_CONTENT_READ`, publier `CONSOLE_CONTENT_MANAGE`, la même origine et un motif. `PlatformSettingHistory` garde l’avant et l’après, le journal d’audit garde l’auteur et le nombre d’éléments.
- Base indisponible : la page garde le dernier contenu lu, sinon les registres d’origine et aucune autre section.

`scripts/qa-public-site-content-1379.mjs` et `tests/e2e/issue-1379-public-site-content.spec.mjs` contrôlent ces règles.

### Recette

- [ ] Ajouter un logo sans date d’accord : le champ est signalé. Mettre la date, garder, publier avec un motif : la rangée apparaît sur l’accueil.
- [ ] Masquer ce logo et publier : la rangée et son titre disparaissent.
- [ ] Modifier le titre d’un registre, ouvrir l’aperçu sur téléphone puis sur ordinateur, publier, vérifier l’accueil.
- [ ] Dans « … », Versions précédentes, reprendre le contenu d’origine et publier.
- [ ] Ajouter une question sur la page Tarifs, sans anglais : elle apparaît en français sur les deux versions.
- [ ] Relire l’espace en anglais, sur téléphone et en sombre.

## Messages du site (#1393)

Administration DTSC → Clients, revenus et service → « Messages du site ». Adresse : `/admin/site-messages`.

- **Contenu** : les messages de la page Contact, et ceux que l’assistant DTSC envoie pour une personne connectée. Les prospects qualifiés par l’assistant public restent avec ceux de la newsletter.
- **Vues** : À traiter, Traités, E-mail non parti, Tous. Chaque nombre suit la recherche en cours.
- **Répondre** : appel et WhatsApp si un téléphone est donné, e-mail si une adresse est donnée. Un numéro sans indicatif est lu comme un numéro de RDC. Un numéro douteux n’ouvre pas WhatsApp.
- **Suivre** : « Marquer traité » demande la suite donnée, facultative. « Remettre à traiter » la retire de la fiche, pas de l’historique. Deux personnes ne peuvent pas changer le même message en même temps.
- **E-mail** : deux chemins d’envoi. Si les deux échouent, la fiche le dit, les administrateurs reçoivent une notification et « Renvoyer l’e-mail » relance l’envoi. « Parti » veut dire accepté par le service d’e-mail, pas lu.
- **Anciens messages** : ils sont « À traiter », car aucun suivi n’existait. Leur e-mail est « non mesuré », sans alerte. « … » → « Marquer les messages traités » les classe en une fois, sans toucher à ceux qui arrivent entre-temps.
- **Droits** : rôle Administrateur, dans le contexte DTSC. Le serveur refuse les autres comptes, pour la page comme pour chaque changement.
- **Historique** : journal d’audit, actions `SITE_MESSAGE_HANDLED`, `SITE_MESSAGE_REOPENED` et `SITE_MESSAGE_RESENT`.

`scripts/qa-site-messages-1393.mjs` et `tests/e2e/issue-1393-site-messages.spec.mjs` contrôlent ces règles. Aucun des deux n’envoie de vrai e-mail.

### Recette propriétaire (#1393)

1. Depuis la page Contact, envoyer un message avec un téléphone seul. L’ouvrir dans « Messages du site ».
2. Toucher Appeler, puis Écrire sur WhatsApp. Le bon numéro s’ouvre, avec les premiers mots.
3. Lire « E-mail à DTSC » dans la fiche, puis vérifier la boîte de contact.
4. Écrire la suite donnée, marquer traité, puis remettre à traiter. L’historique garde les deux gestes.
5. Rechercher un nom, changer de vue, ouvrir une fiche, revenir : la recherche est conservée.
6. Classer les anciens messages avec « … ».
7. Se connecter avec un compte qui n’est pas administrateur : la rubrique n’existe pas.

## Publications (#1508)

- `PATCH /api/admin/publications/[id]` avec `expectedUpdatedAt` : une version dépassée est refusée (`409 CONCURRENT_MODIFICATION`). L’éditeur garde le texte et propose de lire l’autre version ou de garder la sienne ; les deux restent dans l’historique.
- `{ "action": "RETURN_TO_DRAFT" }` remet une archive en brouillon, avec le droit de gestion. Enregistrer une archive est refusé (`409 PUBLICATION_ARCHIVED`).
- Reprendre une version ramène son texte, pas son état : une page en ligne le reste, à la même adresse.
- Une adresse déjà prise répond `409 SLUG_TAKEN`.
- La langue (`locale`) décide de l’aide proposée dans Support : un guide en français n’est pas proposé à un compte en anglais.
- Hors périmètre : préparer une nouvelle version d’une page en ligne sans la montrer, et programmer une publication.

## Envois (#1508)

`/admin/mailings`, réservé au rôle Administrateur, comme avant dans Réglages et Comptes. Trois vues : Diffusion, Newsletter, Abonnés.

| Règle | Où |
| --- | --- |
| Destinataires de la newsletter : accord donné, ni désabonné ni archivé. Le suivi du prospect ne compte pas | `newsletterReaders` dans `lib/mail/newsletter-guard.ts` |
| Désabonner retire l’accord. Seule la personne peut le redonner, depuis le site | `PATCH /api/admin/newsletter-subscribers` |
| Groupes de 90 en copie cachée ; un e-mail par personne si le texte contient `{user}` | `BROADCAST_GROUP_SIZE`, `mailEvents` |
| `202` : l’envoi est en file. Il commence aussitôt, pour cette newsletter seulement | `startBroadcastDelivery` |
| Essai : `test: true`, un seul e-mail à l’auteur, dix par heure | `POST /api/admin/newsletter-broadcast` |
| Chaque newsletter dit comment ne plus la recevoir : répondre STOP | `lib/mail/newsletter-footer.ts` |

- Zoho Mail limite un message à 100 destinataires externes pour un compte gratuit et à 150 pour un compte payant, tous champs réunis ([limites](https://www.zoho.com/mail/help/adminconsole/rates-and-limits.html)). Le quota par jour dépend du compte : au-delà, les groupes refusés se relancent depuis l’historique pendant 7 jours.
- Production : `ADMIN_BROADCAST_EMAIL_CRON_ENABLED=true` vide la file chaque minute. Sans ce réglage, l’écran l’annonce ; la newsletter part quand même, mais un refus n’est pas réessayé tout seul.
- Répondre STOP arrive dans la boîte de DTSC : la personne est ensuite désabonnée depuis « Abonnés ».
