## Harnais IA lot 9 5/5 : l’agent continue page fermée (#1554)

- [ ] IA générale en mode Agent : lancer une demande en plusieurs étapes, fermer l’onglet, rouvrir après une minute. L’exécution n’est pas « Arrêté » ; elle figure dans « Travaux » en cours ou terminée, et sa réponse est dans la conversation.
- [ ] Page fermée jusqu’à la fin : un avis « Votre agent a terminé son travail » arrive dans les notifications et ouvre la bonne conversation. Page restée ouverte : aucun avis.
- [ ] Après un rechargement pendant l’exécution, « Suivre » dans « Travaux » reprend le suivi des étapes sans relancer la demande ; Arrêter l’interrompt.
- [ ] IA entreprise : mêmes essais ; « Travaux » ne montre que ses propres exécutions dans l’entreprise active.
- [ ] Le suivi affiche « 4 min 40 au plus » (niveau Entreprise) et, à la fin, « Coût estimé : … ». Textes FR/EN, aucun identifiant ni état technique.
- [ ] Téléphone : liste « Travaux » lisible, boutons de 44 px au moins.

## Rapports publiés · #1557

- [ ] `node scripts/qa-reports-workflows-1532.mjs`, puis `tests/e2e/issue-1532-reports-workflows.spec.mjs`.
- [ ] Avec un collaborateur qui a accès à Rapports : un rapport non publié d’une autre personne n’apparaît pas.
- [ ] Le publier avec un responsable : la fenêtre dit qui pourra le lire. Le collaborateur est prévenu, l’ouvre et le télécharge, sans « Publier » ni « Archiver ».
- [ ] L’archiver : il quitte la liste du collaborateur.
- [ ] Publier un rapport de toutes les boutiques : une personne limitée à une boutique ne le voit pas, et n’est pas prévenue.

## Masquage des adresses IP · #1556

- [ ] Journal Vercel `data_retention` de la nuit suivante : `complete: true`.
- [ ] Aucune ligne `ApiLog` de plus de 30 jours ne garde son navigateur ni une adresse IP complète.

## Politique de confidentialité et IA · #1505

- [ ] Lire « Intelligence artificielle », « Nos prestataires techniques » et « Combien de temps nous les gardons », en français puis en anglais.
- [ ] Ouvrir l’application avec un compte existant : la fenêtre résume les changements. « Plus tard » la ferme.

## Politique de confidentialité et accès d’assistance · #1552

- [ ] Lire « Qui voit vos données », en français puis en anglais, sur un téléphone. Les phrases disent la même chose.
- [ ] Ouvrir DTSC avec un compte existant : la fenêtre résume les changements. « Plus tard » la ferme.
- [ ] Accepter : Paramètres, Compte affiche la version du 2 janvier 2027.
- [ ] Le réglage de l’accès d’assistance est toujours fermé.

## Rapports et workflows · #1532

- [ ] `node scripts/qa-reports-workflows-1532.mjs`, puis `tests/e2e/issue-1532-reports-workflows.spec.mjs`.
- [ ] Rapports : « Nouveau rapport », Achats, Mois dernier. Quitter la page, revenir : il est en préparation, puis prêt en une minute environ.
- [ ] L’ouvrir : un achat fait le dernier jour au soir y est compté. Le télécharger en PDF.
- [ ] Le demander sur une période vide : la ligne dit « Rien à compter », et « Reprendre » rouvre les mêmes réponses.
- [ ] Programmer un rapport chaque semaine : il est dans « Programmés », avec sa prochaine date. Le mettre en pause, puis le reprendre.
- [ ] Workflows : « Nouveau workflow » depuis « Validation de dépense », puis « Vérifier et publier ».
- [ ] Envoyer une dépense d’un département sans responsable : une notification arrive sans le nom de la dépense. « À corriger » dit quel département.
- [ ] Nommer un responsable, puis « Relancer » : le passage attend sa décision.
- [ ] Modifier le workflow sur téléphone : ajouter « Prévenir quelqu’un », annuler ce changement, le rétablir. L’ancienne version travaille toujours.

## Accès d’assistance · #1546

- [ ] `pnpm qa:console-assistance`, puis `tests/e2e/issue-1546-console-assistance.spec.mjs`.
- [ ] Réglage fermé : aucun bouton « Demander un accès ». L’ouvrir dans Plateforme → Réglages.
- [ ] Demander depuis un ticket. Avant la réponse, l’adresse de la page ne montre rien.
- [ ] Côté entreprise, sur un téléphone : lire la demande, retirer un sujet, accepter pour 1 heure.
- [ ] Ouvrir une facture et un collaborateur. Les deux figurent dans le compte rendu de l’entreprise.
- [ ] Un autre membre de DTSC ouvre la même adresse : rien ne s’affiche.
- [ ] L’entreprise arrête l’accès : la page suivante de DTSC est vide.
- [ ] Une clinique ne propose que « Réglages et droits ».
- [ ] Ajouter un compte DTSC comme administrateur d’une entreprise qui a le sien : refusé, avec la raison.
- [ ] Créer un compte : aucun mot de passe demandé ; l’e-mail arrive et son lien permet de le choisir.

## Plateforme · #1533

- [ ] `pnpm qa:console-platform`, puis `tests/e2e/issue-1533-console-platform.spec.mjs`.
- [ ] Journal : chaque ligne est une phrase. Ouvrir un changement de rôle : avant et après sont écrits ; le code n’est visible que dans « Détails techniques ».
- [ ] Journal et export : aucune vente, aucun dossier ni aucun paiement d’une entreprise cliente.
- [ ] Comptes : ouvrir un collègue. Ce que la fiche annonce est ce que sa Console ouvre. Lui refuser une rubrique : la fiche et la page changent.
- [ ] Droits d’accès → Rôles : cocher une case. Le changement est annoncé, « Annuler » le retire.
- [ ] Réglages : changer une durée. Les autres réglages ne bougent pas et l’historique la nomme.
- [ ] Maintenance : l’activer. Un client lit ses pages, ne peut plus enregistrer et voit le bandeau ; DTSC enregistre. La désactiver : tout repart en 15 secondes au plus.
- [ ] Incidents : ouvrir, ajouter une étape, clôturer avec sa cause.
- [ ] Les mêmes écrans à 320, 390, 768 et 1440 px, en anglais et en sombre.

## Réunions et documents · #1530

- [ ] `node scripts/qa-meetings-documents-1530.mjs`, puis `tests/e2e/issue-1530-meetings-documents.spec.mjs`.
- [ ] Avec un simple membre, sur téléphone : Documents › Ajouter un PDF, puis **Ouvrir**. Le fichier s’affiche.
- [ ] Le partager en « Modifier » avec un collègue : il est prévenu sans le titre, ajoute une version, et ne peut pas le partager.
- [ ] Retirer son accès : le document quitte sa liste.
- [ ] Réunions : programmer une réunion qui commence maintenant. Elle est en tête, sous « En ce moment ».
- [ ] La démarrer, écrire un début de compte rendu, noter une décision : le texte est toujours là. Terminer, publier.
- [ ] Créer une tâche depuis la décision, avec un jour : ce jour est celui de la tâche.
- [ ] Avec un invité : la réunion attend dans « À répondre », et le compte rendu publié se lit dans « Passées ».

## Exercice comptable suivant · #1524

- [ ] Entreprise qui tient sa comptabilité, sans exercice 2027 : Comptabilité affiche « L’exercice 2027 n’est pas ouvert ».
- [ ] « Ouvrir l’exercice 2027 », puis confirmer : douze périodes ouvertes, et l’exercice 2026 reste ouvert.
- [ ] Un exercice 2027 en brouillon est complété, sans doublon.
- [ ] Entreprise dont DTSC gère le calendrier : aucun message.
- [ ] Membre sans droit de gestion : le message s’affiche sans bouton.
- [ ] Administration › Paramètres › Rappels : « Exercice comptable suivant à ouvrir », 30 jours avant.

## Équipe DTSC · #1512

- [ ] `pnpm qa:console-team`, puis `tests/e2e/issue-1512-console-team.spec.mjs`.
- [ ] Équipe DTSC → Achats et logistique → Fournisseurs : ajouter un fournisseur, l’archiver, le retrouver avec « Archivés », le remettre en service.
- [ ] RH et finances → Départements : archiver un département occupé. Le refus dit combien de personnes y sont rattachées.
- [ ] Transactions : enregistrer une petite sortie validée, vérifier que son montant ne se modifie plus, l’annuler avec un motif et relire le solde du compte.
- [ ] Ouvrir sa propre fiche et changer son salaire : refusé.
- [ ] Ouvrir le même dossier dans deux onglets et enregistrer deux fois : la seconde saisie reste à l’écran.
- [ ] Téléphone : une fiche s’ouvre d’un geste, « Retour à la liste » garde la recherche, le retour du téléphone demande avant de perdre une saisie.
- [ ] Une ancienne notification de paie ou de prestation ouvre la bonne vue.
- [ ] Les mêmes écrans en anglais et en sombre.

## Jour de l’entreprise · #1527

- [ ] Après minuit, vendre en boutique : la facture et l’écriture portent le nouveau jour.
- [ ] Le 1er d’un mois, entre minuit et 1 h, vendre alors que le mois précédent est clôturé : la vente est acceptée.
- [ ] Le même jour, le rapport de boutique et le grand livre comptent la vente à la même date.

## Changement d’année · #1521

- [ ] Boutique sans exercice 2027, comptabilité gérée par DTSC : une vente passe, puis Finance affiche l’exercice 2027 ouvert avec douze périodes.
- [ ] Boutique qui tient sa comptabilité, sans exercice 2027 : la vente est refusée avec « période comptable à ouvrir ».

## Documents d’entreprise sensibles · #1514

- [ ] Assistant d’entreprise, « Sources internes », « Ajouter une source » : le sujet « Finance » affiche l’explication et bloque l’envoi.
- [ ] Sujet « Général » : la confirmation s’affiche, puis le document devient « Prêt ».
- [ ] Un document finance déjà en échec donne sa raison, sans « Relancer la préparation ».

## Assistant du site public et secours · #1503

- [ ] Écrire à l’assistant du site public : il répond. Dans la Console, la demande est passée par OpenRouter.

## Messages, support, envois et contenus · #1508

- [ ] `pnpm qa:console-messages-content`, puis `tests/e2e/issue-1508-console-messages-content.spec.mjs`.
- [ ] Messages et support → Support : la liste s’ouvre sur « À traiter ». Ouvrir un ticket, « Prendre en charge », écrire une note avec « @ », puis répondre avec « Résoudre ».
- [ ] Avec le compte du client : la note est absente. Répondre : le ticket redevient ouvert et la personne chargée du ticket est prévenue.
- [ ] Mettre un ticket en attente, répondre comme client : il revient dans « À traiter » et l’échéance est repoussée du temps d’attente.
- [ ] Envois → Newsletter : écrire, « Vérifier avant l’envoi », lire l’aperçu et le nombre, « M’envoyer un essai ». **N’envoyer à tous qu’avec l’accord du propriétaire.**
- [ ] Publications : mettre une page en ligne, l’ouvrir dans deux onglets et enregistrer deux fois ; archiver, puis « Remettre en brouillon ».
- [ ] Bannières : une bannière passée est « Terminée », une bannière à venir « Prévue ».
- [ ] Les mêmes écrans en anglais, en sombre et à 390 points.

## SIH 3.0 — #1494, lot 2 DPI

- Exécuter `node --experimental-strip-types scripts/qa-health-dpi-1494.mjs`, puis `node scripts/qa-health-dpi-1494-postgres.mjs` uniquement sur `dtsc_quality_test` migrée. Fixture synthétique : route réelle, staff actif / droits explicites, limites des frontières session et entitlements substituées, isolation, notes, refus d’écriture, concurrence, chiffrement, pagination.
- OWNER_E2E : dans deux entreprises fictives et avec administrateur sans droit médical, soignant standard, soignant habilité notes et direction médicale, créer le DPI depuis Patients, rechercher/filtrer, modifier, ouvrir deux sessions et vérifier refus de révision périmée, ajouter/archiver un élément et résoudre une alerte. Vérifier visibilité des sources, résultats validés, notes, dossier restreint, archivage et réactivation, droits sources révoqués.
- FR/EN, clair/sombre, mobile 320–414, tablette 768, desktop 1024/1440, clavier, saisie préservée après erreur, recherche profonde, aucun débordement. Données fictives exclusivement. Les preuves navigateur et propriétaire restent distinctes.

## OpenAI en secours · #1499

- [ ] [Recette](STANDARD_AI_PROVIDER_MODEL_CATALOG.md#recette-propriétaire-1499) : Luna choisi dans le chat, rôle de secours et motifs dans la Console, document relancé.

## Modèle IA refusé · #1496

- [ ] [Recette](STANDARD_AI_OPENROUTER_INTEGRATION.md#recette-propriétaire-1496) : relais dans le chat et l’Agent, motif dans la Console, ticket préparé depuis le chat.

## SIH 3.0 — #1492, lot 1B

- [ ] Créer deux départements actifs ERP et trois lits ; vérifier création normalisée, code en double refusé, état technique et archivage sans suppression. Filtrer et paginer en FR/EN, mobile et sombre.
- [ ] Ouvrir deux séjours hospitaliers synthétiques ; tenter le même lit simultanément, un seul gagne. Transférer le gagnant vers le deuxième lit, vérifier libération du premier et historique avec unités ; interdire transfert vers lit occupé/hors service/unité inactive, revision obsolète et affectation ambulatoire.
- [ ] Faire une sortie et une annulation : libération automatique, registre par statut, historique consultable ; vérifier audit et rejeu d’une clé.
- [ ] Rechercher des doublons exacts avec deux dossiers synthétiques ; aucune fusion ni INS ; entrée de tenant voisin invisible. Vérifier les rôles lecture, écriture et gestionnaire avec sessions réelles, absence de données sensibles dans les logs et absence de cache.
- [ ] Exécuter la QA contrat et PostgreSQL sur DB qualité isolée après migration ; vérifier CI complète et OWNER_E2E sur SHA final, sans preview branche.

## SIH 3.0 — #1489, tranche admission locale

- [ ] Base migrée isolée : deux créations simultanées, même clé et types divergents, fermeture répétée, FK tenant, audit transactionnel et refus patient archivé (script postgres).
- [ ] Navigateur FR/EN, clair/sombre, 320–1440 px : ouvrir fiche patient, admission, sortie, annulation, historique, filtre du registre ouvert/sans admission et libellés sectoriels, réessai et contrôle du focus ; mimer perte réseau et changement entreprise.
- [ ] Authentifié : rôles lecture, admission, gestionnaire et tenant voisin ; refuser les actions interdites, vérifier données invisibles.
- [ ] Pharmacie : valider une vente, tracer le stock puis produire la facture unique du socle avec les flags test, puis contrôler paiements et comptabilité ; refus vendeur non validé.
- [ ] Ne pas déclarer le SIH homologué ; qualifier tous les lots et OWNER_E2E sur SHA final.

## Retail #1466 (tranche #1112) — convergence registres commerciaux

- [ ] Pour chaque registre, simuler un GET en échec : aucun faux vide, aucune ancienne pagination, export désactivé ; bouton Réessayer conserve le filtre et rétablit la liste. Vérifier téléchargement CSV réel et présence des lignes filtrées (`shop2-commercial.spec.mjs`).
- [ ] Entreprise A : ralentir un GET et modifier deux fois le filtre ; seul le dernier résultat doit être visible, sans erreur tardive.
- [ ] Enregistrer une règle/offre ou décider un retour en changeant les filtres pendant la mutation : relire la liste courante, sans rejouer le POST.
- [ ] Exporter les trois listes FR/EN, CSV/XLSX/PDF, vérifier tous les filtres, montants et devises, pages complètes, aucun doublon ; provoquer une modification du total entre pages, aucun fichier ne doit être généré. Limite 5 000, changer d’entreprise pendant export : annulation.
- [ ] Vérifier clair/sombre, mobile, clavier, deux entreprises et rôle non autorisé. Les critères matériels/offline/OMS #1112 restent distincts.

> **#1413 — guide Finance/Retail.** Dans `issue-1226-financial-integrity.spec.mjs`, vérifier en FR/EN : région nommée, ouverture par Entrée, dialogue nommé, titre visible, Escape, focus sur l’ouverture, réouverture et lien exact vers chaque module. Conserver les diagnostics navigation et DOM à l’échec. Vérifier également les titres riches et sections inline, largeur 320–1440 px et zoom 200 %. CI et OWNER_E2E requis ; aucune relance réussie seule ne prouve la correction.

## Harnais IA : saisie compacte du mode Agent et éditeur riche du Studio · #1474

- [ ] IA générale, bascule Agent, sur iPhone et Android puis ordinateur : la conversation garde l’essentiel de l’écran ; l’objectif tient sur une ligne et grandit avec le texte ; le bouton rond lance l’agent (Entrée sur ordinateur) ; les suggestions disparaissent dès qu’on écrit ; le rappel de sécurité se déplie au toucher.
- [ ] Pendant et après une exécution : le suivi apparaît au-dessus de la saisie, défile seul s’il est long, sans masquer toute la conversation.
- [ ] Studio d’une réponse : il s’ouvre sur « Mise en forme » ; titre, gras, italique, listes, citation, code, séparateur et lien s’appliquent au doigt et au clavier ; Source montre le Markdown correspondant ; un graphique ou un tableau du document reste intact et signalé ; Enregistrer une version garde la mise en forme.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Plafonds du mode Agent relevés (#1541)

- [ ] Console DTSC, « Plafonds de sécurité du mode Agent » : Entreprise 40 étapes, 40 outils, 200 000 jetons ; Professionnel 20 étapes, 10 outils, 96 000 jetons ; Essentiel inchangé.
- [ ] Agent de l’IA entreprise au niveau Entreprise : une demande en nombreuses étapes dépasse 18 étapes et une minute sans s’arrêter, puis se termine avant 280 secondes.
- [ ] Au niveau Professionnel, l’exécution s’arrête au plus tard à 20 étapes ou 170 secondes, avec le message de limite prévu.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 9 4/5 : ce que l’agent produit

- [ ] Agent de /chat, ordinateur puis iPhone, FR puis EN : demander « prépare un compte rendu en tableau des ventes du mois » ; le volet Résultats montre le document ; « Ouvrir au Studio » remplit l’éditeur ; Enregistrer une version l’ajoute à la réponse ; Copier copie le texte.
- [ ] Agent de l’IA entreprise, avec le droit de préparer des actions : demander une tâche et une réunion ; le volet montre deux brouillons ; « Vérifier au Studio » ouvre le formulaire rempli ; rien n’est créé avant la validation au Studio. Sans ce droit ou avec un profil spécialiste, aucun brouillon n’est proposé.
- [ ] Pendant l’exécution, un résultat est visible mais s’ouvre après la réponse ; après une validation ou une question, la réponse reprise porte les résultats.
- [ ] Mode Agent : joindre un PDF avec le trombone, puis par glisser-déposer, puis en collant une image ; l’agent s’en sert ; une image sans modèle de vision donne l’explication prévue. Avec un profil spécialiste, Joindre est inactif.
- [ ] Discussion de l’IA générale et de l’IA entreprise : glisser-déposer et coller un fichier dans la saisie.
- [ ] Supprimer une conversation personnelle ou laisser la conservation effacer une conversation d’entreprise : ses résultats disparaissent.
- [ ] Lecteur d’écran : le volet et ses boutons sont nommés ; aucun code brut affiché.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 9 3/5 : écrire pendant le travail

- [ ] Agent de /chat, ordinateur puis iPhone, FR puis EN : pendant une exécution, écrire « ajoute aussi le mois dernier » et envoyer ; le message s’affiche « Sera pris à l’étape suivante », puis « Lu par l’agent », et la réponse en tient compte.
- [ ] Avant sa lecture, modifier un message puis en retirer un autre : l’agent lit le texte modifié et jamais le message retiré. Après sa lecture, Modifier et Retirer disparaissent.
- [ ] Envoyer un message juste avant la fin : il est marqué non lu ; « Reprendre dans la saisie » le remet dans la saisie.
- [ ] Six messages de suite : le sixième est refusé avec l’explication prévue. Pendant une carte de validation, un message est accepté et lu après Valider.
- [ ] Agent de l’IA entreprise et Copilote de Mes collaborateurs : mêmes messages depuis le panneau ; rien n’est envoyé dans le fil du groupe.
- [ ] IA générale puis IA entreprise : pendant une réponse, taper deux questions ; elles attendent au-dessus de la saisie, se modifient et se retirent, puis partent l’une après l’autre.
- [ ] Arrêter une réponse avec une question en file : la file est en pause ; « Envoyer maintenant » l’envoie. Une question avec fichier reste dans la saisie, avec l’explication prévue.
- [ ] Lecteur d’écran : la file et les messages sont nommés ; aucun code brut affiché.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 9 2/5 : plan visible et questions

- [ ] Agent de /chat, ordinateur puis iPhone, FR puis EN : une demande en plusieurs étapes (par exemple comparer deux périodes de ventes) ; le panneau montre un plan de 3 à 7 étapes, qui avance à mesure ; les étapes de la réponse commencent par le plan.
- [ ] Une demande à laquelle il manque une information (par exemple « prépare un ticket pour mon problème ») : l’agent pose une question avec des choix ; l’état devient « En attente de votre réponse » ; choisir une réponse : l’agent reprend sans second appui.
- [ ] Même parcours avec une réponse libre écrite dans le champ : l’agent en tient compte.
- [ ] Recharger la page pendant la question : la carte revient ; répondre termine l’exécution.
- [ ] Agent de l’IA entreprise et Copilote de Mes collaborateurs : même question, même carte ; dans le Copilote, la réponse finale arrive dans le brouillon, rien n’est envoyé dans le fil.
- [ ] Une question restée sans réponse plus de 24 heures : l’exécution est arrêtée, avec l’explication prévue ; répondre n’est plus possible.
- [ ] Lecteur d’écran : le plan se lit comme une liste numérotée ; la question, ses choix et le champ libre sont nommés ; aucun code brut affiché.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 9 1/5 : validations qui aboutissent

- [ ] Agent de /chat, ordinateur puis iPhone, FR puis EN : demander un ticket d’assistance ; la carte montre objet, priorité et message en entier ; Valider crée le ticket et l’agent reprend sans second appui, jusqu’à sa réponse.
- [ ] Même parcours, Modifier : changer la priorité et le message, enregistrer ; la carte montre les nouvelles valeurs ; Valider crée le ticket avec ces valeurs.
- [ ] Agent de l’IA entreprise (secteur fabrication) : demander de soumettre un ordre de production ; la carte montre la référence, la désignation, le statut, la quantité et le nom de l’approbateur, aucun identifiant ; Valider soumet et l’agent reprend.
- [ ] Couture : clôture d’essayage, retouche, finition ; chaque carte montre les références, le statut actuel et le nouveau, la checklist ; Modifier change le statut ou les notes, jamais la référence.
- [ ] Import de formulaire : la carte montre le formulaire, le nombre de lignes et le tableau complet des lignes ; pas de Modifier ; Refuser arrête l’agent.
- [ ] Copilote de Mes collaborateurs : une consigne qui mène à un ticket montre la même carte sous la saisie ; Valider puis la réponse arrive dans le brouillon, rien n’est envoyé dans le fil.
- [ ] Recharger la page pendant la carte puis après une validation : la carte revient ; après validation, « Continuer l’agent » termine l’exécution.
- [ ] Lecteur d’écran : la carte, le tableau (légende « Lignes à importer ») et les champs de Modifier sont nommés ; aucune option « Toujours autoriser ».
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 8 4/4 : pièces jointes

- [ ] Chatbot puis IA entreprise, ordinateur puis iPhone, FR puis EN : « + », puis « Joindre un fichier », choisir un PDF et un CSV ; deux puces apparaissent, l’envoi attend la fin du chargement ; envoyer une question sur ces fichiers : la réponse les cite et commence par « 2 pièces jointes lues ».
- [ ] Recharger la conversation : les puces restent sous la question ; Modifier puis envoyer la question : la nouvelle version garde ses fichiers ; Régénérer s’appuie encore sur eux.
- [ ] Retirer une puce avant l’envoi ; essayer un fichier de 3 Mo, un fichier .docx et une image renommée en .png : chaque refus est annoncé sous la saisie et rien n’est envoyé.
- [ ] Image : avec un modèle qui lit les images, la réponse la décrit ; sans modèle de ce type, l’envoi de l’image est refusé avec le message prévu.
- [ ] Mode Agent : « Joindre un fichier » n’apparaît pas.
- [ ] Supprimer la conversation : ses fichiers disparaissent du stockage.
- [ ] Lecteur d’écran : chaque puce est nommée, le retrait annonce « Retirer … », le statut d’envoi est lu sans déplacer le focus.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 8 3/4 : commandes « / », style et citations

- [ ] Chatbot puis IA entreprise, ordinateur (clavier seul) puis iPhone, FR puis EN : « / » ouvre le menu, « /sty » ne garde que style et longueur, les flèches déplacent la sélection, Entrée prend, Échap ferme sans arrêter une réponse ; aucune commande n’envoie de message.
- [ ] Style et longueur choisis par « / » ou « + » : le réglage est enregistré (visible dans Réglages) et s’applique à la réponse suivante.
- [ ] Note de mémoire : « / » puis la note la place dans la saisie, sans l’envoyer.
- [ ] Réglages : modèle, style, longueur et raisonnement dans le sélecteur commun, au doigt et au clavier ; « Synthèse pour la direction » à la place de « Executive ».
- [ ] IA entreprise : une citation ouvre Sources, la source est mise en évidence avec « page N ».
- [ ] Lecteur d’écran : le champ annonce une liste déroulante et l’option active.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA lot 8 2/4 : étapes visibles dans la réponse

- [ ] Chatbot, ordinateur puis iPhone, FR puis EN : « Quelle heure est-il ? » et une recherche Web donnent un bloc « 1 étape » (Heure certifiée, Recherche Web) ; une question avec Documents personnels donne « Documents personnels lus ». Le bloc est ouvert pendant la réponse, replié après, et se rouvre au doigt et au clavier.
- [ ] IA entreprise : une question qui cite des sources donne « N sources lues » ; une question pharmacie qui consulte les outils donne « N outils métier consultés » ; la ligne « N outil(s) métier consulté(s) » n’apparaît plus.
- [ ] Mode Agent : la réponse finale porte les étapes de l’exécution ; dans le Chatbot, « Voir le détail » ouvre le panneau de l’agent.
- [ ] Après rechargement, les étapes restent sur chaque réponse ; aucune ne montre un raisonnement du modèle.
- [ ] Après Production READY, vérifier la migration, README et Release sur le même SHA.

## Harnais IA lot 8 1/4 : régénérer et modifier, avec versions · #1479

- [ ] Chatbot puis IA entreprise, ordinateur puis iPhone, FR puis EN : Régénérer sous la dernière réponse donne une nouvelle réponse et « ‹ 2/2 › » ; les flèches passent d’une version à l’autre, au doigt et au clavier.
- [ ] Modifier une question envoyée : l’édition s’ouvre dans le message, Échap ou Annuler referme sans rien envoyer, Envoyer crée « ‹ 2/2 › » sur la question et une nouvelle réponse ; revenir à la version 1 rend toute la suite d’origine.
- [ ] Après un changement de version, une nouvelle question ne tient compte que de la branche affichée (vérifier en citant un élément d’une autre branche).
- [ ] Limite du jour (Chatbot) et quota (IA entreprise) : une régénération compte comme un message.
- [ ] Rien pendant une réponse en cours, dans une conversation archivée ni en mode Agent (Réessayer et Continuer restent).
- [ ] Après Production READY, vérifier la migration, README et Release sur le même SHA.

## Harnais IA 3/3 : agent, résultats et graphiques · #1472

- [ ] Agent de l’IA générale (bascule Agent) et agent de l’IA entreprise (actions rapides > Mode agent), ordinateur puis iPhone, thème clair puis sombre, FR puis EN : l’état s’écrit en mots, les étapes s’ajoutent une à une puis se replient à la fin, l’avancement et la durée bougent, Arrêter reste dans l’en-tête et arrête l’agent.
- [ ] États : une action sensible affiche « À valider » et la carte de validation ; un refus donne « Arrêté » ; une erreur donne « Échec » et Réessayer ; une limite donne « Budget atteint », la raison et « Continuer avec une nouvelle demande » ; une fin donne « Terminé » et Voir le résultat, qui amène à la réponse dans le fil.
- [ ] Profil métier de l’agent entreprise : le sélecteur commun s’ouvre au doigt et au clavier, la liste des outils éligibles suit le profil choisi.
- [ ] Mes collaborateurs : le Copilote s’ouvre dans la page au-dessus de la saisie, la conversation reste lisible et utilisable, Échap et le bouton Fermer le referment et rendent le focus ; « Lancer l’agent » le referme et affiche le suivi sous la saisie avec ses étapes et Arrêter ; à la fin, le brouillon proposé est dans la saisie, jamais envoyé.
- [ ] Studio d’une réponse : panneau à droite sur ordinateur (le fil reste visible derrière), feuille plein écran sur iPhone ; Échap le ferme.
- [ ] Réponse riche avec graphique (barres, courbe, secteurs, anneau) : six couleurs distinctes et lisibles dans les deux thèmes, légende fidèle.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA 2/3 : fil, saisie, outils et validation · #1470

- [ ] Chatbot et Assistant IA entreprise, ordinateur puis iPhone (Safari et application installée), thème clair puis sombre, FR puis EN : vos messages en bulle claire, réponses sans bulle, actions de 44 px au survol ou au focus (toujours visibles sur iPhone), copier et noter une réponse.
- [ ] Saisie : menu « + » (Mémoire, sources, applications connectées), menu du modèle qui ouvre les réglages, puce de chaque contexte actif et son retrait, Entrée envoie, Maj + Entrée passe à la ligne, Arrêter au même endroit qu’Envoyer et Échap arrête la réponse ; la saisie grandit jusqu’à dix lignes puis défile.
- [ ] Validation dans le fil (ticket support ou message à DTSC demandé à l’IA générale ; action métier demandée à l’IA entreprise) : badge « À valider », aperçu intégral, rappel dans l’en-tête qui y mène, Refuser puis Valider ; la carte devient « Refusé » ou « Validé à … » ; écrire « oui » dans la saisie ne valide rien.
- [ ] Agent : une action sensible demandée par l’agent s’affiche avec la même carte ; Refuser arrête l’agent, Valider le laisse reprendre.
- [ ] Renommer / classer et Partager dans un groupe : le sélecteur commun s’ouvre au clavier et au doigt ; « Sans projet » retire le projet.
- [ ] Lecteur d’écran (VoiceOver) : la réponse n’est pas lue mot à mot ; « Réponse en cours » puis « Réponse terminée » sont annoncés ; chaque bouton icône a un nom. 320 px et zoom 200 % sans défilement horizontal.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Harnais IA 1/3 : coquille, rail et couleurs · #1463

- [ ] Chatbot sur ordinateur, thème clair puis sombre, FR puis EN : rail de conversations à gauche, « Nouvelle conversation » seule action principale, filtres Toutes / Épinglées / Archivées en puces, conversation ouverte marquée par la couleur de sélection, aucun cyan.
- [ ] Chatbot sur iPhone (Safari et application installée), portrait et paysage : le retour de l’en-tête ouvre la feuille Conversations ; elle se ferme par son bouton ; une conversation choisie s’ouvre ; aucune zone n’est masquée par l’encoche ou la barre du bas.
- [ ] Bascule Discussion / Agent : les deux vues s’ouvrent, Agent reste indisponible pendant une réponse, « Mon travail » et Sources restent dans la même barre.
- [ ] Assistant IA entreprise : repère de l’entreprise dans sa couleur (et l’accent DTSC sans couleur choisie), rubriques Chat, Sources, Historique, Usage, Paramètres dans le rail, Actualiser de l’en-tête recharge les conversations, sources et réglages. Replier puis déplier le rail sur ordinateur.
- [ ] État vide des deux assistants : titre, phrase, quatre suggestions de 44 px ; une suggestion remplit la saisie sans l’envoyer.
- [ ] Clavier : Tab parcourt le rail, Échap ferme la feuille sur téléphone et rend le focus au bouton de retour ; 320 px et zoom 200 % sans défilement horizontal.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## IA generale 2.2 1458

- [ ] Compte personnel A, nouvelle discussion. Enregistrer une note fictive dans Mon travail, activer Mémoire professionnelle dans Sources et vérifier la persistance après rechargement. Modifier puis supprimer la note, désactiver l’historique et comparer Discussion et Agent.
- [ ] Indexer deux documents tests contenant des valeurs distinctes. Choisir une seule pièce et demander la valeur et sa référence. Vérifier la page si connue. Retirer la pièce et vérifier que la seconde ne prend pas sa place.
- [ ] Renseigner une priorité et deux activités fictives dans Entreprise. Activer ces sources et Mon agenda puis demander la planification de la semaine. Vérifier les suggestions, modifier une heure et revenir en arrière sans créer de créneau.
- [ ] Confirmer deux fois le même aperçu, confronter deux propositions qui se chevauchent. Contrôler un seul événement et un seul audit de création. Télécharger le .ics, le relire dans un agenda de test et confirmer le retrait. Contrôler la non-réactivation par rejeu.
- [ ] Vérifier les quatre trames métier, la préservation du brouillon, l’éditeur et les exports. Vérifier les limites du plan, la langue, le clavier et les sept largeurs 320 à 1024 px.
- [ ] Compte B et organisation de A. Aucun accès à la note, aux pièces ni aux créneaux de A. Tester aussi un changement d’espace entre aperçu et confirmation.
- [ ] Après Production READY, vérifier README et Release sur le même SHA.

## Assistant professionnel personnel 1444

- [ ] Dans le compte personnel A sans organisation, enregistrer une fonction et un objectif fictifs. Déclarer une activité distincte. Ouvrir une conversation neuve. Vérifier que les trois nouvelles sources sont décochées.
- [ ] Activer uniquement la fiche professionnelle. Enregistrer et recharger. Demander « Quels sont mes objectifs déclarés ? ». Vérifier la réponse et l’absence de l’activité. Activer les activités puis essayer la suggestion de plan de semaine dans les deux modes.
- [ ] Modifier la fiche puis supprimer une activité. Couper l’historique, poser une nouvelle question et vérifier que les anciennes valeurs ne sont plus fournies. Décocher les sources, rouvrir les réglages et contrôler une nouvelle conversation.
- [ ] Vérifier la séparation avec un compte B et avec une fiche privée d’organisation portant un autre objectif. Tester un changement d’espace entre l’ouverture et la sauvegarde. Aucun accès ERP, aucun outil de l’Agent quand un profil ou les activités sont sélectionnés.
- [ ] FR/EN, clair/sombre, clavier, saisie longue, largeurs 320 à 1024 px. Vérifier les limites du plan, la lecture documentaire et les permissions des connexions. Valider le README au SHA déployé après Production READY.

## README et livraison · #1442

- [ ] Relire le rendu GitHub, ouvrir les liens de démarrage, des parcours et de livraison, comparer le texte aux changements de la PR.
- [ ] Exécuter `pnpm qa:semver` et `pnpm qa:delivery-governance`. Contrôler le refus d’une note absente, dupliquée, vide, périmée ou seulement renumérotée.
- [ ] Après chaque succès Production, vérifier le journal de « Production release », ouvrir le README depuis la Release et rapprocher sa version et son contenu du SHA déployé. Reporter la preuve dans la PR.
- [ ] En cas de nouvelle exécution pour ce SHA, retrouver le contrôle du README sans nouvelle Release ni commit. [Traitement des écarts](RELEASE_VERSIONING.md#readme-et-production).

## Tâches, demandes, validations et rappels · #1513

- [ ] Tâches : créer et confier, cocher, bloquer, résoudre, terminer, rouvrir ; sur ordinateur, glisser une carte du tableau.
- [ ] Demandes : envoyer sans destinataire, demander une précision, répondre, créer une tâche, traiter ; un brouillon reste invisible des autres comptes.
- [ ] Validations : ouvrir une dépense et une paie, approuver, refuser avec un motif, demander une correction ; « Ouvrir pour décider » sur un paiement.
- [ ] Avec un compte sans accès à la paie : la ligne se voit, son détail non.
- [ ] Rappels, une fois le service activé : régler un délai, recevoir la notification le lendemain matin, l’ouvrir.

## Actifs et maintenance · #1501

- [ ] [Recette Actifs](ERP_PROFESSIONAL_ASSETS.md#recette-1501) : enregistrer, corriger, confier, récupérer, sortir du parc, remettre.
- [ ] Incident grave : l’actif passe hors service ; réparation terminée avec l’incident résolu, il redevient utilisable.
- [ ] Un compte responsable d’une maintenance, sans la direction du module : il la termine, il ne peut ni confier ni sortir un actif.
- [ ] Une cession comptabilisée dans Immobilisations : l’actif quitte la liste des actifs.
- [ ] Mon espace RH de la personne qui détient l’actif : « Matériel confié ».

## Projets et livrables · #1440

- [ ] [Recette Projets](ERP_PROFESSIONAL_PROJECTS.md#recette-1440) : modifier, valider un jalon, retirer, terminer, rouvrir, factures par devise.
- [ ] [Recette Livrables](ERP_PROFESSIONAL_DELIVERABLES.md#écran-et-recette-1440) : envoyer, refuser, corriger, renvoyer, accepter avec un autre compte.
- [ ] Un compte qui consulte seulement : aucun bouton d’écriture, aucun montant facturé sans droit Finance.
- [ ] Projet d’une ONG : programme, bailleur et retours terrain inchangés.

## Congés, pointage, Mon espace RH et paie · #1431

- [ ] [Recette congés et temps](ERP_PROFESSIONAL_TIME_AND_LEAVE.md#recette-1431) : demander, approuver, annuler ; refuser et renvoyer une feuille ; terminer un pointage oublié.
- [ ] [Recette paie](ERP_PROFESSIONAL_PAYROLL.md#recette-1431) : deux devises dans la même période, reprise, approbation avec mot de passe, clôture, comptabilisation, paiement.
- [ ] Validations : approuver une paie, une session de caisse ou un transfert demande le mot de passe ; annuler une demande libère sa fiche.
- [ ] Un collègue sans droit de gestion ne lit aucun congé, aucun pointage, aucune paie d’une autre personne.
- [ ] iPhone, ordinateur, clair, sombre, français, anglais, 320 px.

## Ressources humaines · #1416

- [ ] [Recette](ERP_PROFESSIONAL_HR.md#recette-1416) : ajouter une personne, préparer son contrat, le refuser avec un motif, le corriger, l’approuver, le terminer avec un départ, réintégrer.
- [ ] Paie : le mois d’un départ se prépare ; le mois suivant ne propose plus la personne.
- [ ] iPhone, ordinateur, clair, sombre, français, anglais, 320 px.
- [ ] #1423 : envoyer une feuille de temps, préparer une paie, créer un projet avec son équipe, réviser un budget, créer une facture médicale. Aucun message d’erreur.

## Accord des comptes existants · #1411

- [ ] [Recette](LEGAL_TEXTS.md#recette-propriétaire-1411) : fenêtre à l’ouverture, « Plus tard », accord, Paramètres, compte en anglais.

## Offres en français et en anglais · #1339

- [ ] [Recette](SAAS_PLANS_AND_ENTITLEMENTS.md#recette-propriétaire-1339) : saisie dans les deux langues, rappel, historique, Tarifs et Abonnement en anglais.

## Diffusions par e-mail · #1428

- [ ] [Recette](SCALABILITY_SCALE4D_ADMIN_BROADCAST_EMAIL.md#recette-propriétaire-1428) : bilan des diffusions, relance d’un échec, nom dans l’objet.

## Conservation des notifications · #1414

- [ ] [Recette](NOTIFICATIONS_ACTION_CENTER_2.md#recette-propriétaire-1414) : pastille et liste, durée raccourcie, premier passage après activation.

## Conservation de l’IA d’entreprise · #1361

- [ ] [Recette](enterprise-ai-assistant.md#recette-propriétaire-1361) : durée raccourcie, date d’effacement, politique de confidentialité, premier passage après activation.
- [ ] Un membre sans gestion des paramètres voit la règle, pas le nombre de conversations de l’entreprise.

## Changement d’entreprise et onglets · #1401

- [ ] Deux onglets dans l’entreprise A. Passer à B dans le premier : le second demande « Continuer dans B » ou « Revenir à A ».
- [ ] « Revenir à A » avec un texte en cours de saisie : le texte est toujours là, et le premier onglet demande à son tour.
- [ ] « Continuer dans B » : la page se recharge dans B.
- [ ] Échap, clic à côté : la question reste affichée.
- [ ] Même parcours avec l’espace personnel, depuis Entreprise, et en acceptant une invitation.
- [ ] Changer dix fois de suite : l’entreprise affichée est toujours la dernière choisie.
- [ ] Activer la double authentification avec deux onglets ouverts : aucun n’est déconnecté.
- [ ] iPhone, ordinateur, clair, sombre, français, anglais, 320 px.

## Inscription et accord · #1356

- [ ] [Recette](LEGAL_TEXTS.md#recette) : inscription en français puis en anglais, case non cochée, code reçu par e-mail.
- [ ] Choisir EN sur un navigateur en français : connexion, inscription, mot de passe oublié et nouveau mot de passe sont en anglais.
- [ ] Mot de passe refusé, deux mots de passe différents, adresse incomplète : chaque message est sous son champ.

## Comptabilité & conformité, accès aux finances · #1392

- [ ] Propriétaire : Administration entreprise, « Qui voit toutes les finances ». Cocher un comptable, confirmer. Le comptable voit tous les comptes et ouvre Comptabilité.
- [ ] Décocher ce comptable : il ne voit que ses boutiques, et Comptabilité lui dit à qui demander l’accès.
- [ ] Vendeur affecté à une boutique : Trésorerie, Banque, historique, transfert et import ne proposent que les comptes de sa boutique.
- [ ] Propriétaire affecté à une boutique : il voit toujours tous les comptes.
- [ ] Deux administrateurs changent le choix en même temps : le second est prévenu et relit la liste.
- [ ] Refuser une écriture, un paiement, une clôture, un transfert et un modèle périodique : l’auteur reçoit une seule notification, avec le motif, qui ouvre la fiche.
- [ ] Corriger une écriture refusée, la soumettre, l’approuver, la comptabiliser, la contrepasser. Annuler un brouillon.
- [ ] Grand livre et Balance : liste sur téléphone, colonnes sur ordinateur, export avec les filtres affichés.
- [ ] Anomalies : chaque ligne dit la cause et mène à l’opération.
- [ ] Réglages : plan, comptes, exercices, périodes, journaux, règles.
- [ ] Taxe : saisir 16, puis 2,5. Règle de cumul : refuser, approuver.
- [ ] Clôture : préparer, ouvrir chaque blocage, soumettre, refuser, préparer de nouveau, approuver, fermer, rouvrir.
- [ ] États : aperçu, publication, exports.
- [ ] Immobilisation : mise en service, amortissements, cession en brouillon annulée, cession comptabilisée.
- [ ] Valorisation : publier, régulariser une entrée sans coût.
- [ ] Sombre, anglais, 320 px et ordinateur.

## Messages du site · #1393

- [ ] [Recette](STANDARD_DTSC_CONTENT_CONSOLE.md#recette-propriétaire-1393) : message envoyé depuis Contact, réponse en un geste, suite donnée, anciens messages, compte non administrateur.
- [ ] Un e-mail non parti reste visible dans la liste, sur l’accueil et dans les notifications des administrateurs.

## Refonte du site public, lot 5 · #1391

- [ ] [Recette](PUBLIC_NAVIGATION_V2.md#recette-propriétaire-1391) : message avec un téléphone seul, WhatsApp, horaires et délai saisis puis vidés, article en anglais, adresse inconnue.

## Trésorerie, Caisse, Banque, Rapprochements, annulation des factures · #1389

- [ ] Facture client en brouillon puis refusée, facture fournisseur refusée liée à une dépense : « Annuler la facture » demande un motif. La dépense peut ensuite recevoir une autre facture.
- [ ] Un collègue ne voit pas « Annuler la facture ». Une facture de caisse ou de pharmacie ne s’annule pas dans Finance.
- [ ] Personne limitée à une boutique : la liste, le lien direct, le choix du compte et la Vue d’ensemble ne montrent que les rapprochements de sa boutique. Un rapprochement d’une autre boutique dont la décision lui est confiée reste ouvert.
- [ ] Caisse : ouvrir, clôturer avec un écart, refuser avec un motif, recompter, valider. Le premier écart n’est jamais comptabilisé.
- [ ] Clôture de magasin soumise avec une caisse refusée : le recomptage est refusé avec un message clair.
- [ ] Expliquer un écart : erreur de comptage, opération oubliée, écart réel.
- [ ] Trésorerie : créer un compte, transférer entre deux devises, refuser un transfert, encaisser et contrepasser un financement. Chaque message dit ce qui a été décidé.
- [ ] Historique : filtrer « Vente en caisse », « Guichet Mobile Money » et « Paiement », puis ouvrir la pièce d’origine.
- [ ] Banque : importer un CSV enregistré par Excel en français, puis un relevé Mobile Money. Ouvrir le relevé, « Rapprocher ce relevé ».
- [ ] Rapprochement : confirmer une correspondance exacte, rapprocher une ligne en deux fois, libérer une ligne, envoyer, refuser, corriger, approuver.
- [ ] Rapprochement d’une caisse par comptage physique.
- [ ] Ouvrir un transfert, un financement, une caisse et un rapprochement depuis Validations.
- [ ] Exports des quatre écrans, avec les filtres affichés.
- [ ] Sombre, anglais, 320 px et ordinateur.

## Refonte du site public, lot 4 · #1387

- [ ] [Recette](PUBLIC_NAVIGATION_V2.md#recette-propriétaire-1387) : Secteurs, Réalisations, À propos ; membre, projet et photo ajoutés dans la Console, puis masqués.

## Vue d’ensemble, Budgets et dépenses, modification des factures · #1384

- [ ] Facture client en brouillon : « Modifier », changer une quantité, ajouter une ligne, enregistrer. Le numéro reste, le total suit, le statut est « Brouillon ».
- [ ] Facture refusée, client puis fournisseur : le motif est visible dans le formulaire, l’enregistrer en fait un brouillon, une nouvelle validation complète est nécessaire.
- [ ] Un collègue ne voit pas « Modifier » sur la facture d’un autre. Une facture de caisse ou de pharmacie ne se modifie pas dans Finance.
- [ ] Deux personnes ou deux onglets modifient la même facture : le second enregistrement est refusé avec un message clair, rien n’est écrasé.
- [ ] Facture fournisseur liée à une dépense : la garder, la changer, la retirer. La dépense retirée peut être reliée à une autre facture.
- [ ] Vue d’ensemble : chaque nombre est celui de la liste qu’il ouvre, dont « Rapprochements à valider », « Créances en retard » et « Dettes en retard ».
- [ ] Une personne limitée à une boutique voit les totaux de sa boutique. Une personne sans accès à Paiements ne voit pas le chiffre des paiements.
- [ ] Entreprise non configurée : l’étape manquante est en tête, « Configurer » ouvre un formulaire rempli.
- [ ] Budgets : créer, modifier un brouillon, soumettre, refuser avec motif, reprendre, approuver, geler, créer une révision, clore.
- [ ] Dépenses : créer, modifier, joindre un document, soumettre, approuver, comptabiliser, régler en deux fois.
- [ ] Ouvrir un budget et une dépense depuis Validations et depuis un achat.
- [ ] Export de la situation, des budgets et des dépenses.
- [ ] Sombre, anglais, 320 px et ordinateur.

## Refonte du site public, lot 3 · #1383

- [ ] [Recette](PUBLIC_NAVIGATION_V2.md#recette-propriétaire-1383) : Services, les sept pages, DTSC Platform, Tarifs, repères des services dans la Console, anciennes adresses.

## Factures et paiements au nouveau design, achat refusé · #1377

- [ ] Sur téléphone, ouvrir Factures clients, Factures fournisseurs et Paiements : la liste est là, avec au moins trois lignes entières et le nom des tiers.
- [ ] Chaque filtre annonce le nombre de lignes de sa liste, avant et après une recherche. Chercher un client, un fournisseur, un numéro.
- [ ] « À encaisser » et « À payer » : les tranches de retard, un solde réglé, puis « Ouvrir la facture ».
- [ ] Un paiement entièrement affecté affiche son montant. Un encaissement partiel dit ce qui reste à affecter.
- [ ] Ouvrir depuis Validations une facture, un avoir, un paiement. Fermer puis actualiser ne rouvre rien.
- [ ] Facture client : créer, soumettre, demander une correction, soumettre de nouveau, refuser avec motif, soumettre de nouveau, approuver, émettre, avoir.
- [ ] Facture fournisseur : créer depuis un achat, soumettre, revoir, approuver, comptabiliser. Le contrôle commande-réception-facture est lisible.
- [ ] Paiement : créer, soumettre, approuver, confirmer, affecter en deux fois, rapprocher, contrepasser.
- [ ] Une personne limitée à un magasin ne trouve ni facture, ni compteur, ni montant d’un autre magasin.
- [ ] Achat refusé : le motif est en haut, « Corriger » l’ouvre, l’enregistrer en fait un brouillon, une nouvelle validation est nécessaire. L’avis de refus ouvre l’achat.
- [ ] Export CSV, Excel et PDF de chaque vue : le numéro de facture des soldes, le tiers, le reste.
- [ ] Sombre, anglais, 320 px et ordinateur.

## Site public modifiable, lot 2 · #1379

- [ ] [Recette](STANDARD_DTSC_CONTENT_CONSOLE.md#recette) : un logo, un témoignage et une question ajoutés dans la Console apparaissent sur le site ; une section vide reste masquée ; une version précédente se reprend.

## Refonte du site public, lot 1 · #1374

- [ ] [Recette](PUBLIC_NAVIGATION_V2.md#recette-propriétaire-1374) : accueil, menu, pied de page et défauts corrigés, sur téléphone et sur ordinateur.
- [ ] Français et anglais, clair et sombre. Le logo reste sur fond blanc.
- [ ] Aucun texte ne parle à DTSC au lieu de parler au client. Aucun logo, témoignage ou chiffre fictif présenté comme réel.
- [ ] Contact : envoyer une demande. Application, connexion et Support : apparence inchangée.

## Achats au nouveau design · #1373

- [ ] Sur téléphone, ouvrir Achats puis Fournisseurs : la liste est là, avec au moins trois lignes entières.
- [ ] Chaque filtre (« À valider », « En retard », « À recevoir », « Brouillons ») annonce le nombre de lignes de sa liste, avant et après une recherche. Chercher un nom de fournisseur.
- [ ] Avec un compte sans droit sur Budgets, modifier un brouillon qui a une ligne budgétaire : elle est toujours là après l’enregistrement.
- [ ] Entreprise de plus de 50 fournisseurs : choisir le dernier de la liste.
- [ ] Créer, modifier, soumettre, approuver, refuser avec motif, commander, recevoir en deux fois, clôturer, annuler. Le motif du refus est dans la fiche.
- [ ] Ouvrir les notifications « Achat commandé » et « Achat reçu » : l’achat s’ouvre. Le fermer puis actualiser ne le rouvre pas.
- [ ] « Enregistrer la facture… » : le fournisseur et l’achat sont choisis dans Finance et peuvent être changés. Sans droit de créer une facture, l’action n’est pas là.
- [ ] Fournisseur : suspendre avec motif, activer, archiver après confirmation, ajouter un contact. Sans droit de gestion, seul le contact est proposé.
- [ ] Une personne qui ne voit que ses achats ne trouve que les siens dans la fiche d’un fournisseur.
- [ ] « Actualiser » relit la liste dans Achats, Tâches, Validations et Documents.
- [ ] Contrat actif proche de sa fin : « Renouveler » est l’action principale. Contrat actif lointain : dans « … ».
- [ ] Sombre, anglais, 320 px et ordinateur.

## Clients, Opportunités, Contrats et Catalogue au nouveau design · #1370

- [ ] Sur téléphone, ouvrir chaque écran : la liste est là, avec au moins trois lignes entières.
- [ ] Clients : chercher un nom, changer de vue. Le nombre d’une vue est celui de sa liste, fiches inactives comprises.
- [ ] Clients : créer une fiche, un doublon confirmé, une invitation ; modifier. Depuis Identités et consentements, le retour fonctionne.
- [ ] Opportunités : les étapes donnent nombre et valeur par devise. « Tout voir » ouvre la liste de l’étape. Faire avancer, perdre avec motif, convertir un prospect.
- [ ] Ouvrir une notification de prospect, d’opportunité et de contrat : la bonne fiche s’ouvre. La fermer puis actualiser ne la rouvre pas.
- [ ] Contrats : « À renouveler » montre les fins proches et dépassées. Seul le validateur voit « Votre décision est requise ». Soumettre, approuver, corriger, refuser, suspendre, renouveler, résilier, archiver.
- [ ] Catalogue : article, catégorie, unité et import depuis « … », modèles CSV et Excel, contrôle des lignes avant création. Depuis la configuration d’une boutique, « Catalogue » mène aux articles.
- [ ] Devis envoyé hier et valable jusqu’à hier : « Marquer expiré » demande une confirmation. Le total estimé est celui du devis enregistré, remise et taxe comprises.
- [ ] Stock : le validateur désigné voit Valider et Refuser, une autre personne non. Un responsable limité à son magasin ne reçoit que les transferts de ce magasin.
- [ ] Lecture seule sur les quatre écrans : aucune création, aucun changement d’étape. Exports avec le nom des filtres.
- [ ] Télécom et Mobile Money : les filtres de statut fonctionnent. Sombre, anglais, 320 px et ordinateur.

## Ventes au nouveau design et corrections de Stock · #1368

- [ ] Sur téléphone, ouvrir Devis et commandes : au moins trois devis entiers avec client, montant et statut.
- [ ] Filtrer les devis envoyés, puis chercher un client : le total de Commandes ne bouge pas. Chaque vue garde son adresse après rechargement.
- [ ] Un devis dont la validité est passée porte « Validité dépassée ». Une commande prévue hier et non livrée porte « En retard » ; une commande livrée, non.
- [ ] Créer un devis avec une unité de vente, l’envoyer, l’accepter, le convertir : la commande s’ouvre dans sa vue. Livrer une partie, puis le reste.
- [ ] Refuser et annuler demandent une confirmation. L’aperçu A4 s’ouvre depuis le menu et depuis la fiche.
- [ ] « … » : montants par statut et par devise pour les trois portées ; exports Excel, CSV et PDF avec le nom des filtres.
- [ ] Avec un compte en lecture seule : ouvrir, imprimer, consulter les réservations. Aucune création, aucun envoi, aucune livraison.
- [ ] Stock, exports : un inventaire donne théorique, compté et écart avec l’unité ; un ajustement donne l’article, le sens, la quantité et le motif.
- [ ] Stock, droits : aucun bouton de création en lecture seule ; un responsable limité à son magasin garde les siens.
- [ ] Point de vente, « Commandes clients » ouvre les commandes. Sombre, anglais, 320 px et ordinateur.

## Stock et onglets de l’ERP au nouveau design · #1366

- [ ] Sur téléphone, ouvrir Stock : au moins trois articles entiers avec leur quantité disponible.
- [ ] « Stock faible », puis Filtres avec un dépôt : le nombre de résultats suit, la puce se retire. « … » ouvre les totaux et les exports.
- [ ] Chaque vue garde son adresse après rechargement. Chercher dans Stock ne change pas les totaux des autres onglets.
- [ ] « Actualiser » relit la liste après un mouvement fait sur un autre appareil. Même contrôle dans un autre module ERP.
- [ ] Ouvrir une validation de transfert, d’inventaire et d’ajustement : l’opération s’ouvre, puis se valide ou se refuse avec motif.
- [ ] Lots : une alerte, un lot, sa traçabilité, sa qualité ; un lot rappelé montre toujours son motif. Règles par article : seuil, suivi, répartition historique.
- [ ] Créer un transfert, un inventaire, un ajustement et un lot : mêmes champs, mêmes contrôles, mêmes refus qu’avant.
- [ ] Un collaborateur limité à une boutique ne voit que ses dépôts. Sans droit d’administration du stock, les règles restent en lecture.
- [ ] Onglets de Ventes, Achats, Finance, Ressources humaines, Gaming et boutique : la sélection se distingue de l’action principale.
- [ ] Sombre, anglais, 320 px et ordinateur.

## Identité de DTSC modifiable · #1365

- [ ] [Recette](STANDARD_DTSC_PLATFORM_SETTINGS.md#identité-de-dtsc-1365) : un contact changé dans Paramètres apparaît dans le pied de page, Contact et les textes légaux ; une mention vide ne s’affiche pas ; un champ faux est signalé.

## Textes légaux · #1355

- [ ] [Recette](LEGAL_TEXTS.md) : textes relus par le propriétaire dans les deux langues, sommaire, liens vers les lois, identité de DTSC, inscription.

## Tableau de bord au nouveau design · #1363

- [ ] Sur téléphone, ouvrir l’application : le salut, puis au moins trois actions entières. Toucher une ligne n’importe où ouvre l’élément.
- [ ] Indicateurs : « Cette semaine », puis Filtres avec une date et une comparaison ; retirer les puces. « Actualiser » en haut relit les cartes.
- [ ] Un retard ou une rupture supérieure à zéro est en couleur d’alerte ; zéro reste neutre. Les montants restent lisibles.
- [ ] « Afficher tous les indicateurs », ouvrir une carte, revenir : la liste est restée ouverte.
- [ ] Applications : chercher, épingler, retrouver l’application en tête après rechargement.
- [ ] Personnaliser, en bas de page : déplacer une section, masquer un indicateur, enregistrer, recharger, puis restaurer.
- [ ] Espace personnel, entreprise avec abonnement bientôt échu, sombre, anglais et ordinateur.

## Notifications au nouveau design · #1359

- [ ] Sur téléphone, ouvrir Notifications : au moins trois notifications entières, libellés en français, un point sur les non lues.
- [ ] Filtres : choisir une catégorie et une période, appliquer, retirer une puce, puis Retour du téléphone. La liste suit à chaque fois.
- [ ] Sélectionner : choisir deux lignes, archiver, retrouver les lignes dans Archives, les restaurer. La barre reste sous l’en-tête pendant le défilement.
- [ ] Menu « … » : marquer la page comme lue. « Vider les notifications » demande une confirmation ; annuler.
- [ ] À traiter : choisir Tâches puis une échéance, ouvrir une ligne n’importe où, revenir.
- [ ] Mêmes écrans en sombre, en anglais, sur ordinateur (actions au survol) et avec la couleur d’une entreprise.

## Accent de couleur par entreprise · #1351

- [ ] Administration entreprise, Paramètres, Configurer : choisir la couleur de la marque, comparer les deux aperçus, enregistrer. Menu, compteurs et onglets la prennent, en clair et en sombre.
- [ ] Une couleur très claire (jaune) et une très foncée (marine) : repères visibles dans les deux thèmes, message d’ajustement dans l’aperçu.
- [ ] Entreprise avec un logo : enregistrer un autre paramètre sans renvoyer le logo. Le logo reste.
- [ ] Revenir à l’accent DTSC. Passer à une autre entreprise, puis à l’espace personnel : chacun garde sa propre couleur.
- [ ] Un membre sans droit d’administration ne peut pas changer la couleur.

## Adresses anglaises du site · #1349

- [ ] [Recette](PUBLIC_CONTENT_LANGUAGES.md) : `/en` et adresses françaises, menu, recherche, bouton FR / EN, aperçu d’un lien partagé, puis connexion et tableau de bord.

## Navigation et retour dans l’en-tête · #1347

Sur un iPhone réel, dans Safari puis dans l’application installée, en portrait puis en paysage :

- [ ] Notifications, Relations, Abonnement, un module ERP, la Console et Support : retour visible hors encoche, en haut de page, en bas de page et clavier ouvert.
- [ ] Geste de retour depuis le bord gauche, puis bouton Retour : même destination logique, position de défilement retrouvée.
- [ ] Formulaire modifié puis Retour : l’avertissement s’affiche. « Rester » garde la saisie.
- [ ] Menu du compte : changement d’entreprise, thème, actualisation, profil et déconnexion.
- [ ] Heure et batterie lisibles au-dessus de l’en-tête, en clair et en sombre, dans l’application installée.
- [ ] Chatbot et Collaborateurs : plein écran, gestes et clavier inchangés.

Sur ordinateur et tablette :

- [ ] Retour à gauche de l’en-tête, menu latéral ouvert puis réduit. Onglets de l’administration d’entreprise et de Santé visibles au défilement.

## Pages commerciales en anglais, suite · #1343

- [ ] [Recette](PUBLIC_CONTENT_LANGUAGES.md) : Secteurs, Projets, À propos, Contact, BI et KPI, IA en entreprise et Data en Afrique en anglais puis en français, envoi du formulaire et avis des pages légales.

## Composants partagés · #1340

- [ ] Pharmacie et Santé, en clair puis en sombre : bouton principal visible, formulaire, liste et fiche.
- [ ] Finance, RH, Stock et Administration, sur téléphone et ordinateur : titres, indicateurs, sections, badges et longs montants lisibles.
- [ ] Champs, listes déroulantes et zones de texte : bord visible, erreur en rouge et focus en bleu.
- [ ] Dialogues : une confirmation courte, un formulaire long, un éditeur et un appel. Hauteur adaptée, boutons du bas visibles avec le clavier du téléphone ouvert.
- [ ] Messagerie, Annonces, Abonnement et site public : boutons et bulle de l’assistant visibles dans les deux thèmes.

## Pages publiques en anglais · #1338

- [ ] [Recette](PUBLIC_CONTENT_LANGUAGES.md) : Accueil, Services, Solutions et Tarifs en anglais puis en français, formulaires, assistant, liens vers les sections de Services et avis des pages encore en français.

## Socle du nouveau design · #1336

- [ ] En clair puis en sombre, sur téléphone et ordinateur : Tableau de bord, Stock, Finance, RH, Messagerie, Calendrier, Administration. Fond neutre, textes lisibles, bouton principal visible, badges distincts.
- [ ] Clavier : parcourir un formulaire et un menu avec Tab. Un anneau bleu suit toujours le focus, y compris sur l’accueil public et dans un appel.
- [ ] Entreprise avec une couleur personnalisée : initiales lisibles, boutons d’administration en bleu marine.
- [ ] Site public, connexion et Support : identité DTSC conservée, en français et en anglais.
- [ ] Application installée : barre du navigateur et écran de démarrage accordés au thème.

## Menus d’actions · #1331

- [ ] Administration entreprise, Modules : ouvrir deux menus « … » de suite, un seul reste ouvert. Échap et un clic dehors le ferment.
- [ ] Administration entreprise : exporter une liste en Excel, le menu se ferme et le fichier arrive.
- [ ] Sur téléphone, commandes du commerce : le menu d’une commande est entièrement visible.
- [ ] Sites, Nouveau site : taper « eur » dans le fuseau puis changer de champ, l’ancien fuseau revient. Échap dans la liste garde la fenêtre ouverte.
- [ ] Bouton d’actions rapides : flèches, Échap et clic dehors.

## Largeurs et dialogues · #1328

- [ ] Ordinateur : ouvrir une confirmation, un formulaire court et un formulaire long dans Finance, RH et Administration. Largeur adaptée, contenu complet, boutons visibles.
- [ ] Téléphone à 320 et 390 px : menus « … » de Retail (prix, promotions, retours, commandes), barre de mise en forme des notes, carte de réunion dans une conversation, saisie d’une écriture comptable. Rien ne sort de l’écran.
- [ ] Ordinateur à 1024 px : en-tête, sélecteur d’entreprise et listes à plusieurs actions lisibles.
- [ ] Site public et connexion sur un écran large : contenu centré et borné. FR et EN, clair et sombre.

## Navigation du site public · #1330

- [ ] [Recette](PUBLIC_NAVIGATION_V2.md) : liens du menu à la souris, au doigt et au clavier, en-tête à 1280 et 1440 px, menu mobile, pied de page, recherche, filtres des Ressources et liste des guides, en français et en anglais.

## Factures de l’abonnement · #1326

- [ ] Abonnement : afficher l’historique, ouvrir une facture dans un nouvel onglet, puis passer à la page suivante.

## Contraste des textes · #1324

- [ ] Inscription et Services en sombre et en clair, Tarifs, Administration entreprise, un module ERP avec alertes, puis Calendrier : intitulés, montants et messages lisibles dans les deux thèmes.

## Couleurs et composants · #1322

- [ ] [Recette](ADMINISTRATION_DTSC_2.md) : boutons visibles en clair et en sombre sur Ressources, Documentation, Calendrier et Activités, survols, pastilles d’état, cibles de 44 px à 390 px.

## Administration DTSC · #1320

- [ ] [Recette](ADMINISTRATION_DTSC_2.md) : filtres sans code, comptes à 390 px, retour fiche → registre → panneau, saisie conservée, actions en mode sombre, écrans anglais et permission accordée puis révoquée.

## Administration DTSC · #1318

- [ ] [Recette](ADMINISTRATION_DTSC_2.md) : registre de plus de 60 lignes, devises séparées, période retirée, coupure réseau, diffusion annulée et newsletter répétée.

## Activités DTSC 2.0 · #1314

- [ ] [Recette](DTSC_ACTIVITIES_2.md) avec 126 tâches, compte externe, révision périmée, checklist, décision indépendante, deux exports, huit largeurs et contrôle manuel du retour.

## Support 2.0 · #1310

- [ ] [Recette détaillée](SUPPORT_2.md) sur le SHA final, 51 messages, notes privées, pièces, conflits, délais et satisfaction. QA1310 et validation propriétaire distinctes.

# Checklist QA regression DTSC Platform

Cette checklist couvre les parcours critiques apres les refactors Console DTSC, Entreprise, Support, appels collaboratifs et sous-domaines. Elle complete la commande:

```bash
pnpm qa:regression
```

La commande effectue des controles source-level sans dependance externe: middleware, redirects, routes Support, routes Enterprise, invitations entreprise, groupes, appels, notifications, calendrier et loaders. Elle ne remplace pas les tests manuels avec comptes reels de staging.

## Notifications applicatives

- [ ] Les succès, erreurs et informations des formulaires privés apparaissent dans un toast global en haut de l'écran, sans `alert`, `confirm` ou message inline résiduel.
- [ ] Un toast peut être fermé manuellement, disparaît automatiquement et n'empêche pas l'utilisation des dialogues, menus `...`, formulaires ou fils de discussion.
- [ ] Le même message peut réapparaître après une nouvelle tentative ou un reset de formulaire.
- [ ] Les parcours Chatbot, Auth, Abonnements, Notifications, Support, Administration, Entreprise, Santé et Pharmacie affichent les erreurs serveur exploitables sans casser l'état courant.

## Mobile privé - panneaux de présentation

- [ ] Sur mobile, le premier bloc des modules privés affiche uniquement la présentation du module et ne contient pas de KPI, filtre ou action principale.
- [ ] Les KPI, filtres, badges d'état et actions rapides apparaissent dans un deuxième bloc immédiatement accessible sous la présentation.
- [ ] Le premier bloc disparaît sans saccade pendant le scroll: opacité, flou et translation restent fluides, sans saut de hauteur pendant le geste tactile.
- [ ] Une fois le premier bloc replié, le second bloc remonte sans laisser d'espace vide et le premier bloc réapparaît proprement au retour proche du haut.
- [ ] Le header mobile haut et la navigation basse se masquent ensemble quand l'espace de lecture est nécessaire, puis réapparaissent par tap hors contrôles.
- [ ] Le comportement reste correct sur Dashboard, Activités DTSC, Entreprise, Abonnements, Notifications, Profil, Administration entreprise, Activités entreprise et IA Assistant Entreprise.

## HOTFIX #889 — Invitation entreprise et doublon de rôles

- [ ] « Inviter / affecter » n'affiche que Responsable, Collaborateur et Invité, une fois chacun ; jamais deux entrées « Administrateur entreprise ».
- [ ] Les administrateurs existants, propriétaire compris, sont affichés sans double option et sans champ permettant un changement de rôle privilégié ; une requête PATCH forgée pour élever/rétrograder ce rôle reçoit 403.
- [ ] POST avec rôle OWNER/ADMIN_ENTREPRISE/ADMIN_ENTERPRISE renvoie 400, `reasonCode=INVITATION_ROLE_NOT_ALLOWED` et `fieldErrors.role`; email invalide, poste inactif/autre tenant, message trop long signalent chacun le bon champ.
- [ ] L'invitation ordinaire d'un compte DTSC actif crée INVITED, conserve l'isolation organisation et notifie le destinataire ; acceptation nécessaire pour ACTIVE.
- [ ] Échec : dialogue maintenu ouvert, saisie conservée, toast et erreur locale `role=alert`; aucune double soumission pendant le chargement.
- [ ] Succès : dialogue fermé, actualisation et message vrai (« email envoyé » ou « invitation interne créée, email non envoyé »).
- [ ] Tester avec propriétaire en français/anglais, thèmes clair/sombre, téléphone 320/360/375/390/414 px, tablette 768 px et bureau 1024 px ; vérifier clavier/focus et réouverture du dialogue.
- [ ] Vérifier observabilité sécurisée : code métier/champs invalides enregistrés, aucun email ni payload brut ; exécuter `pnpm qa:hotfix-889-enterprise-invitations` et `pnpm qa:regression` puis OWNER_E2E propriétaire avant merge.

## Administration entreprise - collaborateurs, postes et permissions

- [ ] Un admin entreprise peut inviter un utilisateur actif en choisissant rôle et poste; le membre reste `INVITED` jusqu'à acceptation.
- [ ] Le formulaire de modification d'un collaborateur invité masque le champ statut et permet seulement d'ajuster rôle/poste ou de retirer l'invitation.
- [ ] Une requête directe ne peut pas changer `INVITED` vers `ACTIVE`/`SUSPENDED`, ni remettre un membre actif/suspendu en `INVITED`.
- [ ] Le menu `...` d'un collaborateur permet modifier l'affectation, suspendre, réactiver et retirer sans suppression physique du compte.
- [ ] Un poste peut être créé ou modifié depuis un dialogue plein écran avec département, statut, poste clé et permissions lisibles sans underscores.
- [ ] Un collaborateur avec poste sans permission `enterprise.admin.*` ne voit pas `Administration [Entreprise]` et ne peut pas l'ouvrir par URL directe.
- [ ] Un collaborateur avec permissions de poste sectorielles ne voit dans la navigation que les modules entreprise activés, inclus dans le plan et autorisés par son poste.
- [ ] Les blocs `Activités [Entreprise]` sont filtrés par poste; un utilisateur sans bloc autorisé ne voit pas le lien et est redirigé hors de `/enterprise-activities`.
- [ ] Les routes membres `PATCH/DELETE /api/enterprise/[organizationId]/members/[memberId]` refusent origine invalide, session absente, organisation différente, membre retiré et tentative de retrait de soi-même.

## Chatbot général

- [ ] Sur mobile, l'ouverture de `/chat` sans `conversationId` affiche d'abord la liste des conversations; la sélection d'une conversation ouvre ensuite le fil.
- [ ] `/chat` occupe l'espace privé disponible sans carte globale visible; sur mobile, le fil est plein écran avec header compact, historique via panneau et input fixe accessible.
- [ ] La liste historique affiche des items compacts avec avatar assistant, titre tronqué, date relative, recherche unifiée et FAB fonctionnel de nouvelle conversation.
- [ ] Les réponses de l'assistant général s'affichent en Markdown enrichi: titres, listes, gras, italique, tableaux si pertinent et code borné dans la bulle assistant.
- [ ] Le streaming du chatbot conserve l'historique, les quotas et la persistance des messages sans casser les actions de copie, feedback et partage vers Mes collaborateurs.

## Mes collaborateurs

- [ ] Le compteur global de messages non lus Mes collaborateurs apparaît dans les navigations desktop/mobile comme le compteur Notifications, puis disparaît après lecture des messages concernés.
- [ ] `/collaborators` ouvre directement l'espace conversationnel sans grand panneau introductif ni double conteneur.
- [ ] La liste des groupes affiche des items compacts avec avatar, dernier message ou appel en cours, date relative, badge non lu et badge mention `@`.
- [ ] La recherche de groupes reste accent-insensible via `useSmartList`, les pages restent navigables et le FAB `Créer un groupe` ouvre le vrai dialogue de création.
- [ ] Sur mobile, `/collaborators` sans `groupId` ni `joinCall` affiche d'abord la liste des groupes; les liens profonds continuent d'ouvrir directement le groupe ou l'appel ciblé.
- [ ] Les actions existantes restent fonctionnelles: invitation, appels audio/vidéo, détails du groupe, partage chatbot, support DTSC, édition, suppression ou sortie selon permissions.

## IA Assistant Entreprise

- [ ] `/enterprise-modules/AI_ASSISTANT` n'est visible et ouvrable que si le module est activé, inclus dans le plan et accessible au membre actif de l'organisation.
- [ ] Sur mobile, l'onglet Chat de l'IA Assistant Entreprise affiche d'abord la liste des conversations/projets avant l'ouverture d'un fil.
- [ ] L'onglet Chat occupe l'espace disponible sans carte globale visible; desktop affiche historique dense + conversation active, mobile affiche historique via panneau et fil plein écran.
- [ ] La liste des conversations IA utilise des items compacts, recherche unifiée, avatar assistant, date relative et FAB fonctionnel de nouvelle conversation.
- [ ] Le bouton `Nouvelle conversation IA` crée une conversation vide persistée, sélectionnée immédiatement, puis le premier message conserve l'historique et met à jour le titre.
- [ ] Un utilisateur peut créer un projet IA, créer une conversation dans ce projet, reclasser une conversation existante, renommer le projet et supprimer le projet sans supprimer ses conversations.
- [ ] Les routes `POST /api/enterprise/ai/conversations`, `PATCH/DELETE /api/enterprise/ai/conversations/[id]` et `POST/PATCH/DELETE /api/enterprise/ai/projects` refusent origine invalide, session absente, contexte non autorisé, projet d'une autre organisation ou d'un autre utilisateur.
- [ ] `POST /api/enterprise/ai/chat` refuse une requête cross-origin, une session absente, un contexte non `ORGANIZATION`, un `organizationId` différent du contexte actif ou un module désactivé.
- [ ] Un utilisateur de l'entreprise A ne peut lire aucune conversation, source, usage, paramètre ou résultat d'outil de l'entreprise B.
- [ ] Une source IA uploadée est enregistrée dans `EnterpriseAiKnowledgeSource`, indexée en chunks `EnterpriseAiKnowledgeChunk` et filtrée par `organizationId`.
- [ ] Une source archivée ne revient plus dans le RAG actif et peut être restaurée sans suppression destructive.
- [ ] Les quotas Starter, Business et Enterprise limitent messages mensuels, sources, stockage, outils lecture et brouillons d'action.
- [ ] Pour PHARMACY, les outils de lecture synthétisent stocks, lots, alertes, ventes, caisse, achats, qualité et documents sans modifier les tables métier.
- [ ] Les recommandations sur lots respectent FEFO et excluent les lots expirés, rappelés, bloqués ou en quarantaine.
- [ ] Les paramètres IA peuvent désactiver chat, upload, outils lecture ou brouillons d'action sans empêcher un administrateur de les réactiver.
- [ ] L'onglet Chat streame la réponse assistant sans attendre la fin complète, puis recharge la conversation persistée avec messages et usage à jour.

## Bannières promotionnelles

- [ ] Dans Administration > Bannières promo, un `ADMIN` peut créer, modifier, activer, mettre en pause et archiver une bannière avec surfaces, rôles inclus/exclus, priorité, dates et CTA.
- [ ] Une nouvelle bannière est active par défaut et apparaît immédiatement sur une surface ciblée si les rôles, dates et fermetures utilisateur le permettent.
- [ ] Le formulaire de création/modification des bannières promotionnelles s'ouvre en plein écran utile, avec scroll interne et champs exploitables sur mobile comme sur desktop.
- [ ] Les routes `POST/PATCH/DELETE /api/admin/promotional-banners` refusent origine invalide, session absente, rôle non-`ADMIN` et payload invalide.
- [ ] Une bannière active ciblée s'affiche dans Chatbot, IA Assistant Entreprise, Mes collaborateurs ou Annonces selon les surfaces choisies, sans apparaître sur les autres pages.
- [ ] Un rôle exclu ne voit jamais la bannière, même s'il est aussi présent dans les rôles inclus.
- [ ] La fermeture d'une bannière appelle `POST /api/promotional-banners/[id]/dismiss` et la bannière ne réapparaît plus pour le même utilisateur.
- [ ] Le menu `...` d'une conversation permet infos, renommage/classement par projet, partage groupe et suppression logique sans exposer une conversation d'une autre organisation.
- [ ] Le menu `...` d'un message permet copier, modifier uniquement un message utilisateur du propriétaire, et supprimer logiquement un message visible.
- [ ] Le partage vers Mes collaborateurs crée un snapshot lisible par les membres du groupe autorisé de la même organisation, sans accès direct à la conversation Enterprise AI privée.
- [ ] Le workspace mobile reste utilisable: onglets scrollables, fil de chat borné, sources en cartes, dialogues et menus `...` au premier plan.

## Santé - Laboratoire

- [ ] Une demande laboratoire exige un patient, un demandeur actif et au moins un examen du catalogue de la même organisation.
- [ ] Une consultation liée appartient à la même organisation et au même patient.
- [ ] Prélèvement, saisie, validation, correction, transmission et annulation vérifient leurs permissions côté API.
- [ ] Un résultat validé ou transmis ne peut pas être modifié librement.
- [ ] Une correction après validation exige un motif et crée un historique.
- [ ] Les résultats sensibles sont masqués sans `health.laboratory.view_sensitive`.
- [ ] Les résultats validés restent visibles depuis Consultation et Dossier médical selon les permissions.
- [ ] Les demandes apparaissent dans l’activité liée du patient.
- [ ] Liste, filtres, détail et formulaires Laboratoire restent utilisables sans débordement mobile.

## Santé - Pharmacie interne

- [ ] Produit, lot, mouvement et délivrance restent liés au même `organizationId`.
- [ ] Une sortie supérieure au stock, depuis un lot expiré/bloqué ou depuis un produit bloqué/archivé est refusée.
- [ ] La sélection automatique de lot suit FEFO parmi les lots réellement délivrables.
- [ ] Une sortie sensible exige explicitement `health.pharmacy.authorize_sensitive_exit`.
- [ ] Patient, consultation, service et prescripteur inter-organisation sont refusés côté serveur.
- [ ] Les délivrances autorisées sont visibles dans Patient, Consultation et Dossier médical sans exposer les produits sensibles.
- [ ] Liste, filtres, détail, lots, mouvements et formulaires restent utilisables sans débordement mobile.

## Santé - Facturation médicale

- [ ] Toute facture et tout paiement restent liés au même `organizationId` que le patient.
- [ ] Les totaux, remises, part assurance, montant patient, montant payé et solde sont recalculés côté serveur.
- [ ] Une consultation, demande laboratoire ou délivrance pharmacie d’une autre organisation est refusée.
- [ ] Un même élément médical lié ne peut pas être facturé deux fois.
- [ ] Un paiement supérieur au solde, sur facture payée ou annulée, est refusé.
- [ ] Une facture avec paiement ne peut pas être annulée sans traitement financier contrôlé.
- [ ] Liste, filtres, détail, lignes et paiement restent utilisables sans débordement mobile.

## Santé - Assurances & prises en charge

- [ ] Organismes, couvertures patient et demandes restent strictement liés à `organizationId`.
- [ ] Patient, organisme, couverture, consultation, laboratoire, pharmacie et facture inter-organisation sont refusés.
- [ ] Le montant approuvé ne dépasse jamais le montant demandé ni la facture liée.
- [ ] Approbation, rejet, annulation et application facture vérifient les permissions et créent un historique.
- [ ] Une prise en charge ne peut pas être appliquée deux fois à une facture.
- [ ] L’application recalcule côté serveur part assurance, part patient, solde et statut facture.
- [ ] Les données sensibles sont masquées sans permission et les formulaires restent utilisables sur mobile.

## Santé - Équipe médicale

- [ ] Seul un membre actif de l’organisation peut recevoir une affectation Santé.
- [ ] Le poste, le service, la spécialité et le responsable appartiennent à la même organisation.
- [ ] Un membre ne peut pas recevoir deux affectations Santé.
- [ ] Suspension, réactivation, archivage et changements de permissions sont audités.
- [ ] Les permissions Santé ne sont pas modifiables sans permission dédiée.
- [ ] Rendez-vous ne propose que les professionnels Santé actifs et disponibles.
- [ ] Consultations ne propose que les professionnels cliniques actifs et disponibles.
- [ ] Un professionnel suspendu ou archivé est refusé côté serveur lors d’une nouvelle assignation.
- [ ] Les notes confidentielles médicales exigent la permission Santé dédiée.
- [ ] Liste, détail et formulaire Équipe médicale restent utilisables sans débordement mobile.

## Santé - Dossiers médicaux

- [ ] Un patient ne peut posséder qu’un seul dossier médical principal, même après une nouvelle tentative de création.
- [ ] Une autre organisation ne peut ni lire ni modifier le dossier ou ses éléments structurés.
- [ ] Un lecteur administratif non sensible ne reçoit ni synthèse clinique, ni éléments médicaux, ni notes confidentielles.
- [ ] Une allergie grave ou potentiellement mortelle crée une alerte active dans la même transaction.
- [ ] Les consultations liées proviennent de `HealthConsultation` et ne sont pas dupliquées.
- [ ] Archivage, réactivation et ajouts structurés créent un audit ou un événement.
- [ ] Administration, Activités et Patients ouvrent le workspace dédié, sans formulaire générique.
- [ ] Les listes, détails et formulaires restent plein écran et sans débordement sur mobile.

## Santé - Patients

- [ ] Une organisation HEALTH_CARE crée un patient avec un identifiant généré et ne peut pas utiliser les routes Santé génériques pour contourner le module dédié.
- [ ] La liste recherche par nom, téléphone ou identifiant et filtre par sexe, statut et période de création.
- [ ] Le détail affiche les activités liées et un historique minimal sans exposer les données médicales sensibles aux lecteurs non autorisés.
- [ ] Une autre organisation ne peut ni lire ni modifier le patient.
- [ ] Les statuts Archivé et Décédé exigent un motif et créent un événement ainsi qu’un audit.
- [ ] Un patient archivé n’est jamais supprimé brutalement et doit être réactivé avant modification.
- [ ] Les actions rendez-vous, consultation, document et dossier médical ouvrent les formulaires existants avec le patient lié.
- [ ] Le formulaire et le détail Patients restent plein écran et sans débordement sur mobile.

## Santé - Rendez-vous

- [ ] Un rendez-vous référence obligatoirement un patient actif du même `organizationId`.
- [ ] Un professionnel et un service sélectionnés appartiennent à l’entreprise active.
- [ ] La liste et le planning filtrent réellement par patient, période, professionnel, statut, priorité et type.
- [ ] Les transitions interdites sont rejetées côté serveur et les statuts terminaux verrouillent la modification libre.
- [ ] L’annulation exige un motif et crée un événement ainsi qu’un audit.
- [ ] La conversion crée une seule consultation liée au patient et au rendez-vous, même en cas de nouvelle tentative.
- [ ] Les notes internes et données médicales patient ne sont pas exposées sans accès sensible.
- [ ] Administration et Activités réutilisent le workspace dédié avec actions filtrées selon permissions.
- [ ] Le formulaire et le détail Rendez-vous restent plein écran et sans débordement sur mobile.

## Santé - Consultations

- [ ] Une consultation référence obligatoirement un patient et un professionnel actifs du même `organizationId`.
- [ ] Un rendez-vous lié appartient au même patient, à la même entreprise et ne peut générer qu’une consultation.
- [ ] Les constantes vitales sont persistées et l’IMC est calculé côté serveur à partir du poids et de la taille.
- [ ] Les données cliniques sensibles sont masquées côté API pour un lecteur administratif.
- [ ] La liste filtre réellement par patient, période, professionnel, statut, priorité et type.
- [ ] Les transitions interdites sont rejetées; clôture, réouverture et annulation sont historisées.
- [ ] Une réouverture ou annulation exige un motif et une consultation clôturée n’est pas modifiable librement.
- [ ] Les routes Santé génériques ne peuvent pas contourner le module Consultations dédié.
- [ ] Administration, Activités et Patients ouvrent le workspace ou le formulaire Consultations dédié.
- [ ] Le formulaire et le détail Consultations restent plein écran et sans débordement sur mobile.

## Socle commun ERP

- [ ] Une entreprise ne peut lire, créer ou modifier aucun objet commun d’une autre entreprise.
- [ ] Un membre voit uniquement les objets qu’il a créés, demandés, reçus ou qu’il doit valider.
- [ ] Un responsable voit les objets communs de son entreprise et peut prendre les décisions autorisées.
- [ ] Un invité peut consulter les objets visibles mais ne voit aucune action de création ou mutation.
- [ ] Un rejet exige un motif et les changements de statut créent un événement ainsi qu’un audit.
- [ ] Les collaborateurs et départements sélectionnés appartiennent obligatoirement à l’entreprise active.
- [ ] Une demande Activités entreprise crée une demande commune liée.
- [ ] Une activité PHARMACY crée une tâche, demande ou rapport commun lié sans modifier sa source spécialisée.
- [ ] Les formulaires communs restent contenus sur mobile, affichent des libellés français et une info-bulle par étiquette.

## Pharmacie - Rapports

- [ ] Les indicateurs viennent des tables réelles; ventes annulées exclues du net, encaissements issus des paiements et stocks issus des lots.
- [ ] Les montants et données sensibles sont masqués sans permission; vues, snapshots et exports restent isolés par `organizationId`.
- [ ] L'export CSV fonctionne, respecte les filtres et journalise les exports sensibles.

## Pharmacie - Lots & péremptions

- [ ] Une organisation PHARMACY crée et modifie un lot lié à un produit actif de la même organisation.
- [ ] Les doublons produit + numéro de lot et les codes-barres de lot dupliqués sont refusés.
- [ ] Les quantités négatives, incohérentes ou supérieures à la quantité reçue sont refusées.
- [ ] Le formulaire ne permet pas de saisir librement la quantité disponible; l'API la recalcule depuis reçu, réservé, endommagé et mouvements sortants/retours.
- [ ] Les lots expirés, rappelés, bloqués et en quarantaine sont exclus de l'endpoint FEFO.
- [ ] Les lots vendables sont triés par date de péremption croissante.
- [ ] Les actions quarantaine, levée, rappel, blocage et annulation exigent un motif et créent une trace.
- [ ] Une organisation ne peut consulter ou modifier aucun lot d'une autre organisation.
- [ ] Le formulaire lots reste plein écran sur mobile et utilise les référentiels réels pour ses relations.

## Pharmacie - Stock & inventaire

- [ ] Les KPI stock, ruptures, stocks faibles, surstocks et valeurs proviennent des lots de l'organisation active.
- [ ] La vue stock par produit additionne les quantités disponibles, réservées et endommagées des lots.
- [ ] Une session d'inventaire génère des lignes depuis les lots de la même organisation.
- [ ] Un comptage calcule et persiste l'écart sans modifier directement le stock.
- [ ] Un ajustement validé crée un mouvement et modifie le lot; son annulation crée un mouvement inverse.
- [ ] Aucun ajustement ne peut produire une quantité disponible négative.
- [ ] Les emplacements, collaborateurs, départements, produits et lots d'une autre organisation sont refusés.
- [ ] Les dix sous-vues Stock & inventaire restent lisibles en cartes mobiles et les formulaires s'ouvrent en plein écran.
- [ ] Chaque étiquette des formulaires Stock & inventaire possède une info-bulle compréhensible et chaque option de liste est affichée en français métier, sans code interne.
- [ ] Sur un écran mobile étroit, les formulaires Stock, les filtres Produits et le sélecteur d'entreprise de connexion restent entièrement contenus dans leur zone sans débordement horizontal.

## Pharmacie - Entrées stock / réceptions

- [ ] Une organisation PHARMACY peut créer et modifier une réception en brouillon liée uniquement à ses fournisseurs, commandes, produits, collaborateurs, départements et emplacements.
- [ ] Sélectionner une commande existante préremplit les lignes restantes, l'unité en combobox et la devise de la commande.
- [ ] Créer une réception depuis une commande qui possède déjà un brouillon réouvre ce brouillon au lieu d'en créer un second.
- [ ] La soumission n'impacte pas le stock; la validation augmente les lots et crée un mouvement `RECEIPT` par lot reçu.
- [ ] Valider deux fois la même réception ne double jamais le stock.
- [ ] L'annulation après validation crée les mouvements inverses et refuse une quantité disponible négative.
- [ ] Une réception partielle conserve la quantité restante attendue et met la commande liée à `PARTIALLY_RECEIVED`.
- [ ] Les écarts de quantité sont persistés et les écarts critiques apparaissent dans les KPI.
- [ ] Les documents de réception utilisent le système documentaire privé sans champ URL libre.
- [ ] La liste utilise des cartes mobiles, le formulaire est plein écran et aucun sous-bloc n'est un placeholder.

## Pharmacie - Incidents qualité & pharmacovigilance

- [ ] Les quatorze vues qualité utilisent uniquement les données de l'organisation PHARMACY active.
- [ ] Une suspicion de contrefaçon ou un produit rappelé devient critique; un effet indésirable grave, un mauvais produit servi ou un produit périmé servi est au minimum élevé.
- [ ] Un incident critique sans action immédiate documentée ne peut pas être signalé.
- [ ] Un incident élevé ou critique ne peut pas être clôturé sans investigation terminée.
- [ ] Un incident critique ne peut pas être clôturé sans résumé de résolution.
- [ ] Un incident avec CAPA obligatoire ouverte ou non validée ne peut pas être clôturé.
- [ ] La création d'un incident ne modifie pas le lot; les actions quarantaine et blocage exigent un lot, un motif, une permission et un audit.
- [ ] Une alerte qualité créée depuis l'incident est persistée et dédupliquée.
- [ ] Le formulaire est plein écran, mobile-first, avec étiquettes françaises, info-bulles et combobox réelles.
- [ ] Aucun faux téléversement ou champ URL libre n'est visible dans Documents qualité.

## Pharmacie - Documents & conformité

- [ ] Les quinze vues documentaires utilisent uniquement les données et objets métier de l'organisation PHARMACY active.
- [ ] Un fichier est accepté uniquement si Supabase Storage est configuré, son type est autorisé et sa taille ne dépasse pas 10 Mo.
- [ ] Sans stockage privé, le formulaire permet seulement les métadonnées et n'affiche aucun faux téléversement.
- [ ] Le téléchargement passe par la route privée, applique RBAC/confidentialité et journalise les documents sensibles.
- [ ] Un document très confidentiel, financier, qualité ou ordonnance sensible n'est pas exposé à un membre non autorisé.
- [ ] Le renouvellement crée un nouveau document brouillon et conserve le lien avec l'ancien document.
- [ ] Les alertes d'expiration sont dédupliquées dans `PharmacyAlert`.
- [ ] Les documents manquants proviennent uniquement de règles actives et d'objets réels de la même organisation.
- [ ] Les documents spécialisés existants restent dans leurs modules et sont agrégés sans duplication dans les KPI.
- [ ] Les formulaires et détails sont plein écran, mobiles, avec libellés français, info-bulles et combobox réelles.

## Navigation et socle commun Enterprise

- Vérifier que la sidebar d'une entreprise cliente affiche uniquement les modules du socle commun actifs et autorisés.
- Vérifier que chaque module de la sidebar affiche une icône adaptée à son contenu et non l’icône générique des blocs.
- Vérifier que les modules sectoriels Santé et Pharmacie restent accessibles dans `Administration [entreprise]` sans carte ou lien latéral répété.
- Ouvrir plusieurs pages `/enterprise-modules/[moduleCode]` du socle commun et vérifier les KPI/listes issus de l'organisation active.
- Vérifier qu'une page générique refuse un module sectoriel même avec une URL saisie manuellement.
- Vérifier qu'aucune donnée d'une autre organisation n'apparaît dans les collaborateurs, départements, workflows, demandes, réunions ou audits.

## 1. Socle technique

- Executer `pnpm install --no-frozen-lockfile` si l'environnement local n'a pas encore `node_modules`.
- Executer `pnpm type-check`.
- Executer `pnpm lint`.
- Executer `pnpm qa:regression`.
- Executer `pnpm build`.
- Executer `git diff --check`.
- Verifier que Vercel lance toujours `pnpm prisma migrate deploy && pnpm build`.
- Verifier qu'aucune migration Prisma destructive n'est ajoutee.
- Verifier que la migration `20260607143000_support_and_operational_comment_threads` ajoute uniquement des colonnes, index et clés étrangères.
- Verifier que `docs/SAAS_PLANS_AND_ENTITLEMENTS.md` reste aligne avec `lib/billing/plans.ts`, `lib/billing/plan-limits.ts`, `lib/billing/module-entitlements.ts` et `lib/billing/entitlements.ts`.

## 2. Sous-domaines et auth

- Domaine public `dtsc-platform.com`: ouvrir `/`, `/services`, une page de service, `/dtsc-platform`, `/tarifs`, `/secteurs`, `/projets`, `/a-propos`, `/ressources`, `/contact` et `/data-afrique`. `/solutions`, `/bi-kpi` et `/ia-entreprise` menent a leur nouvelle page.
- Domaine public: verifier que les liens internes visibles pointent uniquement vers des routes existantes et que les CTA principaux renvoient vers `/contact`, `/services`, `/dtsc-platform`, `/ressources`, `/projets` ou les pages pedagogiques.
- Domaine public: verifier sur mobile 360, 375, 390 et 414 px que les blocs de cartes, accordions, carrousels hero, CTA, header, menu mobile, recherche publique et watermarks decoratifs ne creent pas de debordement horizontal ni d'espace vide a droite.
- Domaine public: ouvrir `/dashboard` et confirmer la redirection vers `app.dtsc-platform.com/dashboard`.
- Domaine public: ouvrir `/admin` et confirmer la redirection vers `console.dtsc-platform.com/admin`.
- Domaine public: ouvrir `/auth/sign-in` et confirmer la redirection vers `account.dtsc-platform.com/auth/sign-in`.
- Account: login avec `next` vers app, support et console.
- Account: tester un `next=https://example.com` et confirmer qu'il est refuse au profit d'une destination interne.
- Logout: confirmer l'expiration du cookie host-only et du cookie partage quand `AUTH_COOKIE_DOMAIN=.dtsc-platform.com`.
- Session expiree: ouvrir `/dashboard`, `/support`, `/collaborators`, `/enterprise-admin`, `/enterprise-activities`, `/calendar` et confirmer la redirection vers Account.

## 3. Profils utilisateur

### Utilisateur DTSC interne

- Se connecter avec contexte `DTSC_INTERNAL`.
- Ouvrir `/profile` sur mobile: le bloc de présentation peut disparaître au scroll, tandis que les accordéons restent dans un second bloc lisible et indépendant.
- Ouvrir `console.dtsc-platform.com/admin`: acces autorise.
- Ouvrir `app.dtsc-platform.com/dashboard`: acces SaaS autorise.
- Ouvrir `support.dtsc-platform.com/support`: tickets Support visibles selon role.
- Ouvrir `app.dtsc-platform.com/collaborators`: groupes DTSC et groupes autorises visibles.
- Ouvrir `app.dtsc-platform.com/calendar`: calendrier interne visible selon role/poste.
- Verifier que la navigation produit affiche Console, SaaS, Support, Compte et Site public.

### Support DTSC

- Se connecter avec role `SUPPORT` et contexte `DTSC_INTERNAL`.
- Ouvrir Support: voir les tickets autorises.
- Repondre a un ticket: message persiste, notification client non bloquante.
- Tenter `/admin`: acces selon `AppSetting.adminRoleAccess`, sans passe-droit vers les donnees clientes.
- Voir les disponibilites des collaborateurs DTSC dans le calendrier si autorise par les regles recentes.
- Verifier qu'aucun ticket d'une autre organisation n'expose de donnees metier privees hors support autorise.

### Admin entreprise

- Se connecter avec contexte `ORGANIZATION`.
- Ouvrir `/enterprise-admin`: acces autorise si role entreprise habilite.
- Activer un module non socle inclus dans le plan: il apparait dans la navigation de tous les collaborateurs autorises et ouvre `/enterprise-modules/[moduleCode]`.
- Desactiver ce module: il disparait de la navigation et sa page dédiée retourne un accès introuvable/interdit.
- Confirmer qu'une entreprise ne voit que ses modules socle et ceux de son propre secteur, jamais les modules spécifiques d'un autre secteur.
- Modifier un module, un departement, un poste ou un workflow: operation persistee et limitee a `organizationId`.
- Ouvrir `/enterprise-activities`: voir les demandes de l'organisation selon permissions.
- Ouvrir `/support`: voir ses tickets personnels et creer un nouveau ticket rattache au contexte actif.
- Ouvrir `/admin`: redirection vers dashboard, pas d'acces Console DTSC.

### Membre entreprise

- Se connecter avec contexte `ORGANIZATION`.
- Ouvrir `/enterprise-admin`: refus si non habilite.
- Ouvrir `/enterprise-activities`: acces si membership actif.
- Creer une demande d'activite: visible immediatement et apres rechargement.
- Changer de contexte vers une autre organisation: les demandes, groupes et notifications changent de scope.
- Verifier qu'aucune donnee de l'organisation precedente ne reste visible.

### Client simple

- Se connecter hors organisation.
- Ouvrir `/dashboard`, `/chat`, `/company`, `/support`, `/collaborators`.
- Ouvrir `/enterprise-admin` et `/enterprise-activities`: redirection/refus attendu.
- Creer un ticket Support: visible immediatement, visible apres reconnexion, isole par `userId`.
- Tenter `/admin`: redirection dashboard.

### Utilisateur sans organisation

- Login sans `organizationId`.
- Confirmer la redirection par defaut vers `app.dtsc-platform.com/dashboard`.
- Verifier que les modules Entreprise ne sont pas accessibles.
- Verifier que Support reste accessible avec historique personnel.

## 4. Acces interdit entre organisations

- Utilisateur A de l'organisation A ne voit pas les demandes, membres, modules, workflows, records sante ou calendrier de l'organisation B.
- Utilisateur A ne peut pas appeler les routes `/api/enterprise/[organizationId]/*` de B.
- Un admin entreprise A ne peut pas ajouter, modifier ou lire des objets de B par changement manuel d'URL.
- Les donnees `HEALTH_CARE` ne se chargent que si l'organisation active a `sectorCode = HEALTH_CARE`.
- Les donnees `PHARMACY` ne se chargent que si l'organisation active a `sectorCode = PHARMACY`.
- Les routes PHARMACY refusent les produits, lots, fournisseurs, commandes, ventes et ordonnances d'une autre organisation.
- Une vente PHARMACY validee diminue le lot une seule fois; une annulation restaure le stock; une reception validee augmente le lot une seule fois.
- Les lots expires, rappeles, en quarantaine ou insuffisants sont refuses lors d'une vente.
- Administration PHARMACY affiche uniquement ses sous-modules pharmacie et Activites PHARMACY utilise des formulaires distincts avec destinataire.
- Un contexte `GLOBAL_CLIENT` ne peut pas lire les donnees d'une organisation via ancien `organizationId`.

## 5. Console DTSC

- `/admin` reste reserve a `DTSC_INTERNAL`.
- Le chargement initial ne recupere que les KPIs essentiels et les datasets de la section active.
- Les sections restent disponibles: Vue generale, Entreprises clientes, Abonnements & facturation, Support client, Publications & contenus, Utilisateurs & acces, Securite & audit, Modules internes DTSC, Parametres plateforme.
- Abonnements & facturation: verifier organisation, plan, statut abonnement, dates d'essai/renouvellement, limites utilisateurs/stockage/appels/documents, modules actifs, dernier paiement et audit des paiements.
- Abonnements & facturation: creer un abonnement pour une entreprise sans periode courante, modifier plan/statut/dates, puis verifier la persistance apres rechargement.
- Abonnements & facturation: activer, demarrer un essai, suspendre, signaler un retard et verifier que chaque transition exige un motif et produit des journaux.
- Abonnements & facturation: renouveler et verifier que l'ancienne periode passe a `EXPIRED` tandis qu'une nouvelle periode est creee et visible dans l'historique.
- Abonnements & facturation: annuler et verifier qu'aucun abonnement, paiement ou historique n'est supprime physiquement.
- Routes `/api/admin/organization-subscriptions*`: refuser origine externe, session non DTSC, role non autorise, payload invalide et creation concurrente d'une seconde periode courante.
- Plans et tarifs: un `ADMIN` modifie un prix, recharge `/admin` puis `/billing` et retrouve le prix persiste.
- Plans et tarifs: verifier qu'un `MANAGER`, une origine externe et un payload invalide sont refuses par `PATCH /api/admin/billing-plans/[id]`.
- Plans et tarifs: desactiver un plan payant et verifier qu'il reste visible dans la Console mais disparait des nouveaux abonnements; le plan `freemium` ne peut etre ni payant ni inactif.
- Plans et tarifs: appeler un parcours utilisant `ensureBillingPlans()` et verifier que les tarifs administres ne sont pas reinitialises.
- Entreprises clientes: verifier qu'une creation, suspension, archivage ou mise a jour d'abonnement exige un compte DTSC interne autorise et ne permet pas d'editer les donnees metier privees du client.
- Les modules internes CEO, COO, CTO, MPO, HR & CFO, SCO et LA restent accessibles selon poste officiel et RBAC.
- Les tableaux restent scrollables sur mobile et desktop.

## 5 bis. Plans SaaS et entitlements

- Organisation `STARTER` active sans abonnement actif: Support et collaboration de base restent lisibles, mais calendrier, appels, Administration [Entreprise], Activites [Entreprise] avancees et modules sectoriels sont bloques avec message clair.
- Organisation `BUSINESS` active avec abonnement actif: Administration [Entreprise], Activites [Entreprise], calendrier, workflows et appels collaboratifs sont disponibles selon membership/RBAC.
- Organisation `ENTERPRISE` active avec abonnement actif: modules sectoriels sante inclus et donnees `EnterpriseSectorRecord` visibles uniquement pour les modules actives.
- Organisation suspendue: modules prives bloques avec message de regularisation, Support accessible.
- Activation d'un module hors plan depuis Administration [Entreprise]: refus serveur 402/403 avec message lisible, meme si le bouton est force manuellement.
- Page `/billing` client: affichage en lecture seule du plan organisation, statut, limites, modules et enregistrements de facturation, sans action de modification autonome.
- Routes `/api/calendar/*`, `/api/collaborators/groups/*/calls`, `/api/enterprise/*` et `/api/admin/client-organizations/*`: verifier qu'un changement manuel d'URL ne contourne ni plan, ni abonnement, ni membership.

## 6. Administration [Entreprise]

- Page visible uniquement en contexte `ORGANIZATION` et avec permission d'administration.
- Les membres actifs, modules, departements, postes, workflows, calendrier et parametres sont filtres par `organizationId`.
- Les formulaires longs s'ouvrent en panneau plein écran utile, avec scroll interne et sans largeur réduite sur desktop.
- Les routes mutantes refusent une origine externe.
- Les routes mutantes appliquent rate limiting et validation Zod.
- Le secteur Sante charge patients, rendez-vous, consultations, laboratoire, pharmacie, facturation, assurance, confidentialite et rapports uniquement pour `HEALTH_CARE`.
- Inviter un collaborateur actif cree `OrganizationMember.status = INVITED`, `joinedAt = null`, `removedAt = null`, une notification `ENTERPRISE_INVITATION` vers `/enterprise-invitations` et tente un email Zoho sans annuler l'invitation si l'email echoue.
- L'utilisateur invite connecte en espace standard voit le badge, la notification et la page `/enterprise-invitations`.
- Accepter une invitation passe le membership a `ACTIVE`, renseigne `joinedAt`, permet `/api/account/context` et rend l'entreprise disponible dans le selecteur.
- Refuser une invitation passe le membership a `REMOVED`, renseigne `removedAt` et ne donne aucun acces entreprise.
- Un utilisateur A ne peut pas accepter l'invitation de B; la route retourne 403 ou 404 et journalise la tentative si l'invitation existe.
- Une invitation dans l'entreprise A ne doit jamais exposer notifications, invitations ou donnees privees de l'entreprise B.
- Les invitations de groupes collaborateurs restent gerees par `CollaborationGroupInvitation` et ne sont pas melangees avec les invitations entreprise.

## 7. Activites [Entreprise]

- Page visible uniquement pour membership actif.
- Demandes recentes filtrees selon role entreprise et `organizationId`.
- Workflows partages et blocs d'activites filtres par `organizationId`.
- Creation/modification d'une demande: persistance, notification non bloquante, affichage apres rechargement.
- Changement d'organisation: aucun objet de l'ancien contexte ne reste visible.
- UX mobile: liste, recherche/pagination, detail et formulaire plein ecran restent dans la largeur de l'ecran.

## 8. Support

- Creation ticket client: persiste, visible immediatement, visible apres reconnexion.
- Historique client: tous les tickets du createur restent visibles, meme apres changement de contexte.
- Client A ne voit jamais les tickets de B.
- Support DTSC voit les tickets autorises selon role `ADMIN` ou `SUPPORT` + contexte `DTSC_INTERNAL`.
- `PATCH /api/support/tickets/[id]` refuse origine externe, utilisateur non Support DTSC et payload invalide.
- `POST /api/support/tickets/[id]/messages` refuse origine externe, utilisateur non autorise et payload invalide.
- Les notifications Support ne font pas echouer une creation ou une reponse deja persistee.
- La discussion d'un ticket reste bornée et scrollable; seuls les messages récents sont chargés initialement.
- `Charger les précédents` ajoute les anciens messages sans remplacer les messages récents.
- Depuis `...`, répondre, modifier et supprimer logiquement un message; vérifier les refus pour un utilisateur non propriétaire.
- Cliquer sur l'aperçu d'un message répondu charge progressivement les anciens messages si nécessaire, puis centre et met en évidence le message source.

## 8.1 Commentaires opérationnels

- Dans chaque fil basé sur `CooComment`, répondre à un commentaire et vérifier la persistance après rechargement.
- Cliquer sur l'aperçu de réponse et vérifier le retour vers le commentaire source, y compris quand il faut charger des commentaires précédents.
- Vérifier le CRUD dans `...`: auteur autorisé sur son commentaire, `ADMIN` autorisé, autre utilisateur refusé côté API.
- Vérifier qu'une suppression masque le contenu sans supprimer les réponses associées.
- Dans les annonces et publications publiques, cliquer sur l'aperçu d'une réponse et vérifier le centrage et la mise en évidence du commentaire source.

## 8.2 Menus d'actions

- Ouvrir les menus `...` dans une carte, un fil scrollable, une modale et près du bas de l'écran.
- Vérifier que le menu reste au premier plan, n'est pas coupé par `overflow-hidden` et se ferme au scroll, au redimensionnement, au clic extérieur et avec `Escape`.

## 9. Mes collaborateurs, groupes et messages

- Liste de groupes limitee aux groupes actifs ou l'utilisateur est membre, dans le scope de session autorise.
- Invitations visibles uniquement pour le destinataire ou email correspondant.
- Messages: lecture/ecriture reservee aux membres actifs.
- Mentions: notification uniquement des utilisateurs autorises a voir le groupe.
- Partage chatbot: snapshot persistant limite aux membres du groupe, sans exposer la conversation privee originale.
- Menus `...` et details de groupe restent utilisables sur mobile.

## 10. Appels audio/video

- Demarrage appel: session, origine, rate limit et membership verifies.
- Rejoindre appel: token genere cote serveur uniquement apres verification membership.
- Quitter: seul le participant courant passe a `LEFT`, l'appel continue.
- Terminer: reserve au lanceur ou gestionnaire autorise, `endedAt` et `durationSeconds` persistés.
- Notifications flottantes: visibles seulement aux membres du groupe, avec actions Rejoindre, Voir le groupe, Ignorer.
- Polling global: intervalle leger documente, pas de boucle agressive.
- UI: aucun libelle technique `LiveKit`, `room`, `token`, `provider` ou erreur brute visible.
- Micro/camera: boutons pilotent les pistes reelles et synchronisent `microphoneEnabled` / `cameraEnabled`.
- Mobile: controles accessibles, plein ecran utilisable, chat d'appel scrollable.

## 11. Notifications

- Les preferences utilisateur sont respectees: Support, usage, diffusions, push, sons d'appel, alertes flottantes.
- Les notifications PWA utilisent service worker quand disponible et ne cassent pas le rendu.
- Les filtres de notifications utilisent `type`, `targetUrl` ou une regle ciblee.
- Les notifications ne melangent pas les contextes organisationnels.
- Les notifications `ENTERPRISE_INVITATION` restent visibles hors contexte entreprise si le destinataire possede un membership `INVITED` dans l'organisation cible.

## 12. Calendrier interne

- Page et API proteges par session et `canAccessInternalCalendar`.
- Evenements filtres par organisation active.
- Disponibilites filtrees par collaborateur autorise et organisation.
- Un utilisateur `CLIENT` ne voit pas le calendrier interne si les regles de role l'interdisent.
- Support DTSC voit les disponibilites des collaborateurs du tenant DTSC selon les regles prevues.
- Formulaires de disponibilite et evenement restent responsive mobile.

## 13. UX mobile

- Dashboard: cartes sans depassement horizontal.
- Support: formulaire et ticket board lisibles, cartes bornees.
- Enterprise Admin: tableaux scrollables, dialogues hauts, actions dans menus.
- Enterprise Activities: panels en liste/detail, formulaire plein ecran.
- Collaborateurs: liste de groupes accessible, conversation plein ecran, composer visible.
- Appels: controles tactiles, plein ecran portrait/paysage, chat d'appel borne.
- Calendrier: listes et formulaires sans debordement.
- Modules privés: le premier panneau de présentation se contracte au scroll descendant et réapparaît au scroll montant sans masquer les formulaires ou menus.
- Navigation basse: tap hors contrôles masque/réaffiche la barre, sans se déclencher sur liens, boutons, champs, menus ou modales.

## 14. Sortie de validation

Documenter dans le ticket ou la PR:

- commandes executees et resultats;
- comptes de test utilises;
- domaines/sous-domaines testes;
- captures mobiles si une regression visuelle etait suspectee;
- migrations appliquees ou confirmation d'absence de migration;
- risques restants et limites du polling temporaire.
# Itération PHARMACY Produits & médicaments - 9 juin 2026

- [ ] Vérifier que le catalogue Produits & médicaments liste uniquement les produits de l'organisation PHARMACY active.
- [ ] Vérifier recherche, filtres catégorie/forme/statut/règle, tri et pagination sur desktop et mobile.
- [ ] Créer puis modifier un produit avec les sections identification, classification, dispensation, stock, conservation, prix et statut.
- [ ] Vérifier le refus d'un code interne ou code-barres déjà utilisé dans la même organisation.
- [ ] Vérifier les contrôles stock minimal/maximal, températures, prix et taux de remise.
- [ ] Archiver puis réactiver un produit et vérifier qu'aucune suppression physique n'a lieu.
- [ ] Vérifier qu'un produit du catalogue est sélectionnable dans lots, ventes, réceptions et Activités Pharmacie.
- [ ] Vérifier qu'un membre non autorisé ne peut pas créer, modifier ou archiver un produit via l'API.
- [ ] Exécuter `pnpm qa:regression` ou `node scripts/qa-regression-checks.mjs`.

# Itération PHARMACY Sorties, ventes & dispensation - 10 juin 2026

- [ ] Vérifier que les ventes listées appartiennent uniquement à l'organisation PHARMACY active.
- [ ] Créer une vente multi-produit et vérifier que seuls les lots vendables sont proposés selon FEFO.
- [ ] Vérifier que la liste des caissiers ne propose que les collaborateurs ayant un poste de caisse.
- [ ] Vérifier que la devise de la vente est persistée, affichée dans les cartes et convertie vers la devise principale.
- [ ] Confirmer une vente simple et vérifier les mouvements `SALE` ainsi que la diminution du stock.
- [ ] Vérifier qu'une vente réglementée n'impacte pas le stock avant validation pharmacien.
- [ ] Annuler une vente et vérifier la restauration idempotente du stock avec `SALE_CANCELLATION`.
- [ ] Rembourser des lignes avec et sans remise en stock puis vérifier les quantités et la traçabilité.
- [ ] Vérifier le refus des références d'une autre organisation et d'un lot expiré, bloqué, rappelé ou insuffisant.
- [ ] Vérifier les onze vues, les libellés français, les infos-bulles et l'absence de dépassement horizontal sur mobile.
- [ ] Exécuter `pnpm qa:regression` ou `node scripts/qa-regression-checks.mjs`.

# Itération HEALTH_CARE 11 - Documents médicaux

- [ ] Créer un document avec et sans fichier privé, puis vérifier `organizationId`, numéro, métadonnées et version initiale.
- [ ] Refuser Patient, Consultation, Dossier, Laboratoire, Facture, Assurance, Incident, Délivrance, professionnel ou service d’une autre entreprise.
- [ ] Refuser les relations métier ne correspondant pas au patient sélectionné.
- [ ] Vérifier que les documents sensibles et restreints sont invisibles sans permission explicite.
- [ ] Télécharger un fichier autorisé, refuser un téléchargement non autorisé et vérifier le journal d’accès.
- [ ] Ajouter une nouvelle version avec raison et vérifier que l’ancienne version reste conservée.
- [ ] Valider, rejeter, archiver et restaurer selon permissions; verrouiller les métadonnées d’un document validé ou archivé.
- [ ] Vérifier recherche, filtres, libellés français, infos-bulles, menu `...` et formulaire plein écran mobile.
- [ ] Exécuter `pnpm qa:regression`, `pnpm type-check`, `pnpm lint`, `pnpm build` et les contrôles Git.

# Itération HEALTH_CARE 10 - Incidents qualité

- [ ] Créer un incident et vérifier son numéro, son `organizationId`, son historique et son affichage immédiat.
- [ ] Refuser Patient, Consultation, Laboratoire, Pharmacie, Facture, Assurance, professionnel ou service d’une autre entreprise, ainsi que les contextes ne correspondant pas au patient.
- [ ] Vérifier que le collaborateur voit uniquement ses signalements, incidents assignés et actions correctives dans Activités.
- [ ] Vérifier qu’un incident confidentiel est refusé sans `health.quality.view_confidential_incidents`.
- [ ] Qualifier, assigner et investiguer un incident avec les permissions dédiées.
- [ ] Créer une action corrective avec responsable et échéance, puis la démarrer, soumettre, valider ou rejeter.
- [ ] Refuser la clôture avec actions ouvertes sans justification, verrouiller l’incident clôturé et exiger une raison de réouverture.
- [ ] Vérifier recherche, filtres, menus `...`, libellés français, infos-bulles et formulaire plein écran mobile.
- [ ] Exécuter `pnpm qa:regression`, `pnpm type-check`, `pnpm lint`, `pnpm build` et les contrôles Git.

# Itération PHARMACY Ordonnances / prescriptions - 10 juin 2026

- [ ] Créer des ordonnances avec produit référencé et ligne libre, puis vérifier l'isolation par organisation.
- [ ] Vérifier l'unicité du numéro d'ordonnance dans une pharmacie et le refus des produits ou collaborateurs externes.
- [ ] Soumettre, valider, rejeter avec motif et demander une information complémentaire selon les permissions.
- [ ] Rapprocher une ligne, appliquer une substitution autorisée et vérifier la traçabilité du produit prescrit et servi.
- [ ] Générer une vente brouillon depuis une ordonnance validée et vérifier qu'aucun impact stock n'est appliqué.
- [ ] Vérifier le refus de génération depuis une ordonnance rejetée ou déjà liée à une vente active.
- [ ] Vérifier les onze vues, les documents persistés, l'audit, les libellés français, les infos-bulles et le plein écran mobile.
- [ ] Exécuter `pnpm qa:regression` ou `node scripts/qa-regression-checks.mjs`.

# Itération PHARMACY Fournisseurs & commandes - 10 juin 2026

- [ ] Créer un fournisseur et vérifier l'unicité du code ainsi que l'isolation par organisation.
- [ ] Associer plusieurs produits à un fournisseur et refuser produit ou fournisseur d'un autre tenant.
- [ ] Créer, soumettre et valider une demande de réapprovisionnement, puis la convertir en commande.
- [ ] Créer une commande multi-lignes avec quantités entières et prix à deux décimales, vérifier les totaux serveur et la conversion en devise principale, puis soumettre, valider et marquer commandée.
- [ ] Modifier une commande brouillon, vérifier la recréation cohérente des lignes, puis vérifier qu'une commande validée, commandée ou reçue refuse la modification.
- [ ] Créer une réception brouillon depuis une commande et vérifier qu'aucun impact stock n'est appliqué.
- [ ] Valider une réception partielle puis complète et vérifier les quantités reçues/restantes et statuts de commande.
- [ ] Annuler une réception validée et vérifier la contre-passation du stock et des quantités de commande.
- [ ] Vérifier les alertes de retard réelles, documents persistés, onze vues, infos-bulles et formulaires mobiles.
- [ ] Exécuter `pnpm qa:regression` ou `node scripts/qa-regression-checks.mjs`.
# Itération PHARMACY 8 - Caisse, factures et paiements

- [x] Les sessions, paiements, factures, reçus, remboursements et écarts utilisent des modèles dédiés isolés par `organizationId`.
- [x] Un caissier ne peut pas ouvrir deux sessions simultanées et un paiement comptoir exige une session ouverte.
- [x] Un paiement validé recalcule le payé, le reste et le statut de la vente.
- [ ] Un paiement lié à une vente reprend la devise de la vente et refuse une devise différente.
- [x] La clôture recalcule les montants réels, crée l'écart et exige une justification significative.
- [x] Le caissier ne peut pas valider sa propre clôture.
- [x] Le remboursement ne dépasse pas le montant payé.
- [x] Les routes mutantes appliquent origine, rate limit, Zod, RBAC et audit.
- [x] Les treize vues caisse et formulaires plein écran restent mobiles, bornés et sans placeholder.

# Itération PHARMACY 9 - Retours, ajustements et pertes

- [ ] Vérifier que les déclarations, documents, alertes et mouvements listés appartiennent uniquement à l'organisation PHARMACY active.
- [ ] Créer et soumettre un retour client lié à une vente réelle; refuser une quantité supérieure à la quantité vendue restante.
- [ ] Valider un retour, un ajustement positif et une perte; vérifier les mouvements stock et l'idempotence d'une seconde validation.
- [ ] Annuler un événement validé et vérifier le mouvement inverse `RETURN_LOSS_REVERSAL` sans stock négatif.
- [ ] Vérifier le refus des produits, lots, remboursements, fournisseurs, commandes, réceptions, inventaires, emplacements et collaborateurs d'une autre organisation.
- [ ] Vérifier les retraits expirés, rappels, destructions, alertes critiques et leur résolution.
- [ ] Vérifier les douze vues, les libellés français, les infos-bulles et l'absence de dépassement horizontal sur mobile.
- [ ] Exécuter `pnpm qa:regression` ou `node scripts/qa-regression-checks.mjs`.

# Itération PHARMACY 10 - Alertes stock, péremption et rappel

- [ ] Lancer la détection et vérifier l'isolation stricte par `organizationId`.
- [ ] Vérifier rupture, stock faible, surstock, produit sans prix et sans lot.
- [ ] Vérifier péremption proche, lot expiré avec stock, rappel, quarantaine et blocage.
- [ ] Vérifier commande en retard, demande de réapprovisionnement et écart réception ouvert.
- [ ] Vérifier validation pharmacien, anomalie vente, écart inventaire et ajustement en attente.
- [ ] Vérifier perte critique, destruction en attente, caisse ouverte trop longtemps et écart caisse critique.
- [ ] Relancer la détection et vérifier la déduplication, `detectedCount` et `lastDetectedAt`.
- [ ] Assigner, prendre en charge, commenter, résoudre, ignorer et annuler une alerte; vérifier l'historique.
- [ ] Vérifier les quatorze vues, les règles persistées et le rendu mobile sans dépassement horizontal.
- [ ] Exécuter `pnpm qa:regression`, `pnpm type-check`, `pnpm build` et les contrôles Git.

# Itération PHARMACY 14 - Paramètres pharmacie

- [ ] Vérifier que les dix-sept sections chargent et enregistrent uniquement les paramètres de l'organisation active.
- [ ] Modifier un paramètre normal puis un paramètre critique; vérifier que le second exige un motif et crée un historique audité.
- [ ] Prévisualiser puis modifier une séquence; vérifier que les numéros générés restent uniques et progressifs dans l'organisation.
- [ ] Gérer les devises `USD`, `CDF` et `EUR` dans `Devises & conversions`, activer/désactiver un taux et définir la devise principale avec motif obligatoire.
- [ ] Vérifier qu'un changement de devise principale met à jour `PharmacySetting.currency`, journalise l'historique et laisse les anciens montants non destructifs.
- [ ] Vérifier que ventes, réceptions, lots, caisse, documents, qualité, alertes et exports appliquent leurs paramètres côté serveur.
- [ ] Réinitialiser une section avec motif et vérifier que les valeurs par défaut sont restaurées sans supprimer l'historique.
- [ ] Vérifier les libellés métier français, infos-bulles, combobox référentielles et l'absence de dépassement horizontal mobile.
- [ ] Vérifier qu'un membre non autorisé ne peut ni modifier les paramètres ni consulter l'historique critique.
- [ ] Exécuter `pnpm qa:regression`, `pnpm type-check`, `pnpm lint`, `pnpm build` et les contrôles Git.

# Itération PHARMACY 15 - Activités pharmacie

- [ ] Vérifier que le tableau de bord, les tâches, validations, alertes, ventes, caisses, documents, workflows et historiques sont limités à l'organisation et à l'utilisateur autorisé.
- [ ] Créer une demande de réapprovisionnement, un signalement de rupture/péremption, une soumission d'inventaire et une demande d'ajustement; vérifier les objets métier liés et l'absence d'impact stock non validé.
- [ ] Soumettre un rapport caisse depuis la session ouverte du caissier; vérifier le recalcul serveur et l'attente de validation.
- [ ] Signaler une anomalie de vente et un incident qualité, puis demander et répondre à un avis pharmacien.
- [ ] Commenter une activité et lui associer un document autorisé; refuser un document confidentiel ou d'une autre organisation.
- [ ] Vérifier les permissions de validation/assignation, le masquage financier et sensible, les notifications, AuditLog et ApiLog.
- [ ] Vérifier les dix-sept vues, libellés français, infos-bulles, menus `...`, combobox relationnelles et l'absence de dépassement horizontal mobile.
- [ ] Exécuter `pnpm qa:regression`, `pnpm type-check`, `pnpm lint`, `pnpm build` et les contrôles Git.

<!-- SPRINT_03_WORK_SCHEDULE_QA -->
## Sprint 3 — planning DTSC / disponibilités / exceptions

### Autorisation critique

- [ ] CEO → PATCH disponibilité d'un autre collaborateur = 403.
- [ ] COO → DELETE disponibilité d'un autre collaborateur = 403.
- [ ] HR_CFO → POST avec `collaboratorId` d'un autre collaborateur = 403 ou cible serveur forcée sur soi.
- [ ] Collaborateur → CRUD de sa propre disponibilité = succès.
- [ ] COO/CEO/HR_CFO → lecture équipe autorisée selon leur rôle, sans boutons Modifier/Supprimer sur autrui.
- [ ] Une organisation ne peut jamais lire/écrire le planning d'une autre organisation.

### Planning et resolver

- [ ] Rejeter `14:00 → 10:00` et toute plage vide.
- [ ] Rejeter deux disponibilités hebdomadaires qui se chevauchent.
- [ ] Accepter des plages adjacentes sans fusion silencieuse.
- [ ] Disponibilité 08:00–17:00 + réunion 10:00–11:00 = pas de conflit de disponibilité.
- [ ] Disponibilité 08:00–17:00 + absence 08:00–12:00 + réunion 10:00 = conflit bloquant.
- [ ] Disponibilité 08:00–12:00 + réunion 15:00 = information hors disponibilité.
- [ ] Disponibilité exceptionnelle 18:00–20:00 + réunion 19:00 = créneau couvert.
- [ ] Absence partielle 08:00–12:00 sur planning 08:00–17:00 laisse 12:00–17:00 effectif.
- [ ] Absence multi-jours 3→7 août s'applique correctement à chaque journée.
- [ ] Tester une timezone non UTC, au minimum `Africa/Kinshasa`, sans hardcoder cette timezone comme seule valeur.

### Historique / confidentialité / notifications

- [ ] Une modification future versionne/clôture l'ancienne plage au lieu de réécrire le passé.
- [ ] PATCH/DELETE d'une exception déjà passée est refusé dans le workflow self-service.
- [ ] Le motif privé d'une absence n'est pas visible dans la vue opérationnelle CEO/COO.
- [ ] Le Web Push d'absence ne contient aucun détail médical ou motif privé.
- [ ] Un changement ordinaire de disponibilité ne spamme pas les responsables.

### UI / régressions

- [ ] `Mon planning` sépare Disponibilités habituelles / Exceptions / Absences.
- [ ] Vue équipe lecture seule avec filtres collaborateur lorsque autorisée.
- [ ] Mobile 320/375/390/414, tablette 768/1024, desktop 1440 : formulaires et menus restent utilisables.
- [ ] Clavier iOS, dropdowns, dialogues hauts, safe areas et bottom navigation ne régressent pas.
- [ ] Affichage explicite : disponibilité ≠ temps travaillé ≠ paie.
- [ ] `pnpm prisma:generate`, `pnpm type-check`, `pnpm qa:regression`, `pnpm lint` et `pnpm build` sont verts avant merge.
<!-- /SPRINT_03_WORK_SCHEDULE_QA -->

<!-- SPRINT_04_WORK_PRESTATIONS_QA -->
## Sprint 4 — QA prestations DTSC

- [ ] création d'une entrée personnelle et refus d'un employeeId tiers ;
- [ ] calcul 08:00-17:00 moins 60 min = 480 min ;
- [ ] calcul 09:00-12:30 = 210 min ;
- [ ] chevauchement d'entrées refusé ;
- [ ] indicateur hors disponibilité et conflit absence via resolver Sprint 3 ;
- [ ] DRAFT → SUBMITTED → APPROVED ;
- [ ] SUBMITTED → CHANGES_REQUESTED → édition → RESUBMITTED ;
- [ ] SUBMITTED → REJECTED avec commentaire obligatoire ;
- [ ] APPROVED non modifiable ;
- [ ] COO approuve standard/HR_CFO/CEO mais jamais sa propre soumission ;
- [ ] CEO approuve COO mais jamais sa propre soumission ;
- [ ] notifications de soumission/correction/validation/refus passent par le système central Web Push ;
- [ ] aucune mutation HrcfoPayroll depuis le Sprint 4 ;
- [ ] pnpm qa:work-schedule, pnpm qa:work-prestations, pnpm qa:regression, typecheck, lint, build et migration PostgreSQL+pgvector passent avant merge ;
- [ ] aucun Vercel Preview n'est créé sur la feature branch.

## Sprint 5 — Payroll / approved work
- [ ] `pnpm qa:payroll-workflow` passe.
- [ ] Seules les prestations APPROVED sont consommées.
- [ ] Une entrée active ne peut être liée à deux paies.
- [ ] DRAFT/PENDING_APPROVAL ne créent aucune transaction.
- [ ] CEO approuve les paies standard, COO uniquement la paie CEO, aucune auto-approbation.
- [ ] VALIDATED crée au plus une transaction `PAYROLL_WORKFLOW`; PAID la réutilise.
- [ ] Bonus/retenue exigent un motif et les périodes partielles ne sont jamais proratisées automatiquement.
- [ ] Les anciennes paies restent consultables et le collaborateur ne voit ni budget ni compte financier.

<!-- SPRINT_05_PAYROLL_RETRY_QA -->
### Hotfix paie — retry et soumission
- DRAFT/PENDING/VALIDATED/PAID bloque une seconde paie active de même collaborateur+période.
- CANCELLED et REJECTED conservent l'historique mais permettent une nouvelle préparation.
- Une collision concurrente de période renvoie PAYROLL_PERIOD_EXISTS/409.
- PARTIAL/NONE sans justification, approbateur absent, budget/compte invalide ou snapshot incohérent apparaît comme blocage lisible avant soumission.
- Une erreur de soumission est affichée comme erreur dans le toast et dans la modale.
<!-- /SPRINT_05_PAYROLL_RETRY_QA -->

## Hotfix #908 — cashback relationnel et avoir magasin Retail (OWNER_E2E requis)

- [ ] `node scripts/qa-hotfix-908-retail-cashback.mjs` et les QA #906/#886 passent ; la migration additive est appliquée d'abord à une base isolée.
- [ ] Une vente de 100,00 avec 5 % de cashback attribue 5,00 d'avoir au tiers lié sans mouvement bancaire/espèces additionnel ; tous les effets sont idempotents.
- [ ] L'avoir n'est utilisable que sur un ticket ultérieur, par le même tiers et dans la bonne devise ; pas de double dépense concurrente.
- [ ] Vente suivante : paiement mixte avoir + trésorerie ; une seule écriture comptable équilibrée et aucun compte financier fictif.
- [ ] Retour partiel d'une ligne éligible réverse uniquement le cashback correspondante ; retour d'une ligne inéligible n'affecte pas cette prime.
- [ ] Retour intégral restaure le quota ; cashback consommé puis remboursé crée un solde négatif bloquant les nouvelles utilisations jusqu'à compensation.
- [ ] Remboursement sur paiement d'origine par avoir reconstitue le **même** compte, tandis que les espèces exigent la session de caisse.
- [ ] Annulation de vente sans retour : réversion complète ; annulation après retour confirmé refusée ; pas de duplication au rejeu.
- [ ] Les écrans POS, liste client, historique membre et configuration Cashback présentent des montants exacts et accessibles en FR/EN et sur mobile.
- [ ] Contrats, types, lint, build et CI sont prouvés sur la PR ; E2E du propriétaire est consigné dans `docs/OWNER_E2E_908_RETAIL_CASHBACK.md` avant merge.


### #1306 — Chatbot IA générale 2.0 (candidat)
- [ ] Menu direct : renommer, déplacer ou supprimer un autre fil sans changer le fil actif ; confirmation explicite du titre ciblé. QA1258 : ancien menu Agent général remplacé par onglet en conservant les checks de mobilité/portée.
- [ ] Fenêtre estimée du modèle (instructions, historique, outils et réserve réponse), refus CODE contexte distinct de quota/crédits, notice persistée et reprise explicite sans envoi, y compris après rechargement. Test synthétique CI séparé de la validation réelle des fournisseurs.
- [ ] Agent : source du run immuable, pas de réutilisation du dernier prompt d'un autre tour ; reçus/approbations confinés au run, annulation et reprise canoniques ; pas de doublon.
- [ ] 223/224/255/256/257 messages et borne de 4 Mio : seuil distinct du quota ; prompt hors limite refusé avant persistence, conversations historiques lisibles, extraits proposés dans le brouillon explicite de continuation, jamais d'envoi automatique.
- [ ] Contexte modèle trop grand : signal distinct du quota, reprise d'historique si statut incertain ; confirmer les limites token effectives côté fournisseur.
- [ ] Discussion / Agent dans le même fil, historique persistant après fin, changement de fil pendant une session, récupération après rechargement, confirmation/annulation/reprise sans replay.
- [ ] Navigation mobile 320/360/375/390/414/768/1024/1440px, zoom 200%, FR/EN, clair/sombre, clavier, Axe, erreurs réseau, isolation propriétaire/tenant, quotas inchangés. Pas d'E2E propriétaire déclaré avant validation explicite.
- [ ] Seuil de proximité à 80 % de la fenêtre connue (réserve incluse), rien si fenêtre inconnue ou seuil franchi ; métadonnée de la réponse normale conservée après rechargement, conseil de continuation visible dans les deux modes, composer non bloqué ; saturation et quota restent distincts. Vérifier le choix Auto plus large et la restitution après reprise Agent.

- [ ] Attente initiale Discussion/Agent : délai synthétique contrôlé, statut FR/EN visible et points animés uniquement si mouvement autorisé ; premier texte, erreur, arrêt, confirmation et fin suppriment l’état d’attente, sans annonce de progression fictive ; huit largeurs, deux thèmes, Axe, aucune requête supplémentaire. Vérifier le rendu réel et l’OWNER_E2E.


## #1308 — Chatbot mobile : hauteur utile

- [ ] En Discussion, vérifier que les barres visibles ne couvrent ni le header ni le composer, puis masquer/réafficher par geste et mesurer que les bandes vides disparaissent sans rechargement.
- [ ] Focus composer, clavier réel Android/iOS, fermeture, rotation, PWA et navigateur : fil scrollable, envoi/arrêt accessibles et safe areas respectées ; conserver le brouillon. Vérifier Discussion/Agent, FR/EN et clair/sombre.
- [ ] QA1306 géométrie et animation, QA1258 Agent et suite navigateur complète sur SHA final ; OWNER_E2E mobile explicite avant fusion. Les dimensions réduites simulées ne constituent pas une preuve de clavier natif.

## #1312 · Entreprise

- [ ] Exécuter qa:company-1312, issue-1312-company.spec.mjs et la [recette propriétaire](COMPANY_2.md).

## #1420 · Console · Règle d’accès

- [ ] `pnpm qa:console-access-model` et `tests/e2e/issue-1420-console-access.spec.mjs`.
- [ ] Administrateur : créer un compte Client sans confirmation, puis un compte Administrateur avec mot de passe (et code si la double authentification est active). Un mauvais mot de passe garde la saisie et affiche l’erreur.
- [ ] Manager avec « Administrer les utilisateurs globaux » : le rôle Administrateur n’est pas proposé ; le rôle et le statut d’un administrateur s’affichent sans sélecteur.
- [ ] Manager : refuser une rubrique dans Permissions individuelles ; elle quitte la navigation et son adresse directe renvoie vers une rubrique autorisée. Révoquer le refus la rend.
- [ ] Manager sans « Administrer abonnements et facturation » : les abonnements se consultent, aucune action n’est proposée. Avec la permission, les actions reviennent.
- [ ] Connexion, changement et réinitialisation du mot de passe, double authentification : inchangés.
- [ ] 320, 390 et 1024 px, français et anglais, clair et sombre sur le formulaire de création.

## #1424 · Console · Consulter, gérer, confirmer

- [ ] `pnpm qa:console-write-guards` et `tests/e2e/issue-1420-console-access.spec.mjs`.
- [ ] Permissions individuelles : donner « Consulter l’espace SCO » à une personne sans le poste. Elle voit les fournisseurs, sans Nouveau, Modifier ni Supprimer. Donner « Gérer l’espace SCO » : les boutons arrivent.
- [ ] Titulaire d’un poste : créer et modifier un dossier de son espace, sans changement.
- [ ] Supprimer un dossier : la fenêtre « Confirmez votre identité » s’ouvre. Un mauvais mot de passe affiche l’erreur ; Annuler ne supprime rien ; le bon mot de passe supprime.
- [ ] Une seconde action sensible dans les cinq minutes ne redemande pas le mot de passe.
- [ ] Avec la double authentification active : le code de sécurité est demandé et accepté.
- [ ] Suspendre une entreprise, changer un abonnement, enregistrer les réglages, publier l’identité, envoyer une diffusion : une confirmation, puis le résultat habituel.
- [ ] Paie : préparation par HR & CFO, validation par le CEO ou le COO, inchangées.
- [ ] 320, 390 et 1024 px, français et anglais, clair et sombre sur la fenêtre de confirmation.

## #1438 · Console · Page d’une entreprise et paiements par devise

- [ ] `pnpm qa:console-client-page` et `tests/e2e/issue-1438-console-client-page.spec.mjs`.
- [ ] Clients, ouvrir une entreprise : jusqu’à quand elle est abonnée, son dernier paiement et sa facture, ses tickets, qui l’administre. Sans changer de rubrique.
- [ ] Copier le lien, l’envoyer à un collègue : il voit seulement les blocs de ses rubriques.
- [ ] Une personne du support, avec la lecture des entreprises, ne voit ni abonnement ni paiement.
- [ ] L’activité ne montre aucun acte de l’entreprise dans son espace.
- [ ] Paiements : chercher une entreprise, comparer les totaux par devise avec la somme de l’export.
- [ ] Un ticket, un paiement, un abonnement et la recherche ouvrent la même page. « Toutes les entreprises » ramène à la liste filtrée.
- [ ] Modifier la note interne. Dans un second onglet ouvert avant, modifier la ville : le changement est refusé et la page demande d’actualiser.
- [ ] Archiver garde l’entreprise dans la liste. Supprimer la retire, arrête son abonnement et garde sa note.
- [ ] Créer une entreprise avec son nom seul.

## #1434 · Console · Second accord et file de décisions

- [ ] `pnpm qa:console-approvals` et `tests/e2e/issue-1434-console-approvals.spec.mjs`.
- [ ] Avant l’activation : un changement de rôle, de salaire ou d’abonnement s’applique directement, comme avant.
- [ ] Plateforme, Droits d’accès : le CEO et le COO affichés sont les bons. Activer.
- [ ] Un administrateur donne le rôle Administrateur : motif demandé, message « Demande envoyée au CEO », rôle inchangé.
- [ ] Le CEO reçoit la notification, l’ouvre sur son téléphone, lit l’avant, l’après et le motif, puis approuve. Le rôle change une seule fois.
- [ ] L’auteur ne voit pas de bouton « Approuver » sur sa demande et peut la retirer.
- [ ] Le salaire du CEO part au COO.
- [ ] Suspendre un client part au COO. Le réactiver est direct.
- [ ] Suspendre un compte interne est immédiat ; le CEO et le COO sont avertis.
- [ ] À traiter : un paiement manuel, une paie et une prestation se décident sans quitter la page. Le nombre affiché égale la liste ouverte.
- [ ] Demander la désactivation : elle attend l’accord du CEO.

## #1426 · Console · Six espaces, recherche et listes

- [ ] `pnpm qa:console-spaces` et `tests/e2e/issue-1426-console-spaces.spec.mjs`.
- [ ] Téléphone : la barre du bas montre les espaces ouverts à la personne. Chaque espace ouvre sa première rubrique ; les autres sont en onglets.
- [ ] Ordinateur : les mêmes espaces restent dans le menu de gauche, ouvert ou réduit.
- [ ] Clients, Abonnements, Comptes, Support, Journal : la première ligne se lit sans défiler sur téléphone.
- [ ] Rechercher une entreprise depuis la loupe ou Ctrl K, l’ouvrir. Une personne du support ne trouve ni entreprise ni compte.
- [ ] Une liste : écrire dans la recherche, choisir un filtre, le retirer par sa puce, enregistrer une vue, exporter.
- [ ] Ouvrir une entreprise ou un abonnement : la fiche se ferme avec le retour du téléphone, et la liste reste en place.
- [ ] Une ancienne notification de paie ou de blocage ouvre la bonne rubrique.
- [ ] À traiter : une file à zéro ne prend pas de ligne.
- [ ] 320, 390, 1024 et 1440 px, français et anglais, clair et sombre.


## Banque / Rapprochements #989 (Design 3.0)

- [ ] [Recette propriétaire](UX_FINANCE_BANK_FEEDBACK_989.md) : refus HTTP, lecture réseau hors service, écriture confirmée puis GET échoué, maintien de la saisie, FR/EN, clair/sombre, deux organisations et droits différents. Aucun POST répété.


## Gaming — feedback encaissement #985

- [ ] [Recette](UX_GAMING_CHECKOUT_FEEDBACK_985.md) : refus de mutation, saisie maintenue, FR/EN, répétition de notification, écriture confirmée/GET échoué, contrôle de deux tenants et droits Finance/Gaming.


## Santé #1487 — motifs de consultation

- [ ] Sur PostgreSQL isolé, `pnpm qa:health-field-encryption-1468:postgres` : motif détaillé chiffré dès la création, lecture identique, reprise texte historique sans changer updatedAt, refus de recherche chiffrée ; conversion réelle d’un rendez-vous synthétique, les deux motifs sont chiffrés.
- [ ] GET liste/détail et activité de soignant : acteur administratif lecture autorisée sans droit clinique, aucun motif ni allergie/traitement ni note clinique auxiliaire ; soignant habilité voit les textes ; suspension de son affectation retire les textes au prochain GET ; autre tenant 403/404.
- [ ] Recette propriétaire avec données fictives, clinique et administrative, ordinateur et mobile : créer/convertir un rendez-vous, consulter avec droit clinique, relire avec rôle administratif et vérifier références/états sans texte clinique. Aucun test en production sur patient réel.
