# Guide utilisateur — Entreprise du compte
> **Contrat de guide DTSC v2** — Fonctionnalités réellement déployées, interface FR/EN, permissions serveur et parcours mobile.

## Fiche commune

Dans Entreprise, recherchez une organisation puis ouvrez sa fiche. Depuis Relations, ouvrez la relation et choisissez Fiche entreprise. Les onglets disponibles dépendent du lien choisi. Les favoris restent sur cet appareil. Pour les documents privés, attendez la fin de l’indexation. [Parcours détaillé](../COMPANY_2.md).

## Objectif et périmètre

Ce guide explique l’utilisation opérationnelle de **Entreprise du compte** dans DTSC Platform. Il décrit uniquement les actions disponibles dans l’application, leurs règles métier et les contrôles appliqués.

## Concepts distincts

Votre fiche professionnelle personnelle peut aider l’assistant privé lorsque vous l’autorisez dans une conversation. Une organisation cliente est un espace multi-tenant. Un membership autorise l’accès à cet espace. Une relation d’entreprise utilise le moteur d’identité et de consentement. Le contexte actif détermine les données actuellement consultables.

## Profil professionnel

L’utilisateur peut renseigner son entreprise déclarée, sa fonction, ses activités et ses documents privés. Ces données ne créent aucune organisation ni permission.

## Personnaliser une conversation

1. Passez dans votre **compte personnel**. Dans **Entreprise → Profil**, vérifiez la mention « Compte personnel ». Si vous voyez un nom d’entreprise à cet endroit, la fiche appartient à votre espace privé dans cette organisation. Il n’y a aucune copie automatique.
2. Décrivez votre activité et vos objectifs. Vous pouvez travailler seul, sans créer d’organisation. Pour associer aussi votre nom et votre biographie, complétez le profil de votre compte.
3. Dans **IA générale**, ouvrez une nouvelle conversation et choisissez **Sources** à côté de Discussion et Agent. Cochez uniquement les informations à envoyer au modèle, puis enregistrez.
4. Demandez par exemple « Prépare ma semaine à partir de mes objectifs et de mes activités. Indique ce qui te manque. » Les informations sont déclaratives. Pour vérifier une vente ou une écriture, utilisez l’IA Entreprise avec les droits nécessaires.

| Source | Effet |
| --- | --- |
| Profil du compte | Nom, poste, biographie, entreprise déclarée, localisation et site. |
| Profil professionnel | Extraits des rubriques de votre fiche personnelle, y compris les renseignements sur vos clients, marchés, contraintes et objectifs. |
| Mes activités | Extraits des douze activités personnelles modifiées le plus récemment. |
| Documents personnels | Recherche dans les documents personnels autorisés et indexés. |
| Historique | Utilisation des messages précédents de cette discussion. Les messages restent enregistrés même si cette source est désactivée. |
| Mémoire professionnelle | Note privée actuelle du compte personnel, modifiable et supprimable dans Mon travail. |
| Mon agenda | Jusqu’à 40 créneaux des sept prochains jours et fuseau du compte. |
| État des applications connectées | Indication des connexions disponibles, sans importer leur contenu. Les autorisations se gèrent dans Applications connectées. |

Les trois premières sources, la mémoire et l’agenda sont désactivés par défaut. Les activer ou cibler une pièce suspend les outils de l’Agent pour éviter tout transfert. Pour utiliser des outils, ouvrez une conversation séparée. La recherche documentaire générale, l’historique et l’état des connexions restent activés sauf réglage contraire.

Pour analyser une pièce, activez Documents personnels, recherchez son titre et choisissez sa version dans la liste. Les extraits sont partiels. Demandez la référence puis vérifiez la pièce originale. Si elle est retirée, choisissez explicitement une autre pièce.

## Mon travail

Ouvrez **IA générale → Mon travail** (icône calendrier sur mobile). **Gérer ma note** permet d’enregistrer des préférences. L’enregistrement seul ne les transmet pas. Pour les réutiliser automatiquement à chaque question, autorisez Mémoire professionnelle dans Sources pour chaque conversation concernée.

Dans **Rédiger**, choisissez une trame, complétez les éléments entre crochets et envoyez le message dans Discussion. Vous pouvez retravailler la réponse dans l’éditeur de documents. Vérifiez les faits, les prix et les devises avant de diffuser un document. Un devis préparé ici ne crée aucune vente.

Dans **Mon agenda**, consultez les sept prochains jours. La première ligne de l’objectif et les activités récentes autorisées alimentent les propositions, avec priorité aux activités importantes. Pour obtenir aussi les propositions de l’IA, activez Mon agenda et l’historique, puis utilisez **Rédiger → Organiser ma semaine**. Les lignes datées compatibles de la dernière réponse apparaissent dans Mon agenda.

Choisissez une proposition ou **Nouveau créneau**. Vérifiez le titre, la date, l’heure du compte et la durée. **Vérifier le créneau** ouvre un aperçu valable cinq minutes. Seul **Confirmer l’ajout** réserve le créneau. **Retirer** demande aussi une confirmation. Un simple « oui » dans le fil n’exécute rien.

Le fichier .ics contient les créneaux affichés. Son import est manuel et une modification ultérieure ne met pas à jour la copie. Les conflits sont vérifiés dans cet agenda individuel uniquement. Aucun rendez-vous d’organisation ni invitation externe n’est créé.

**Confidentialité.** Chaque nouvelle question relit les sources choisies. Évitez les secrets, dossiers médicaux et données de tiers. Décochez une source et enregistrez pour arrêter sa lecture. Les réponses déjà générées peuvent reprendre ces informations et rester dans l’historique. Désactivez aussi l’historique ou ouvrez une nouvelle conversation pour repartir sans ces messages. Relisez les réponses avant partage.

## Organisations rejointes

Une relation seule rend la fiche visible. Seule une adhésion active permet d’ouvrir l’espace de travail. Les données administratives restent modifiables selon les permissions de l’organisation.

## Invitations

Les invitations reçues sont visibles depuis le compte personnel avant l’adhésion.

## Relations

Les relations actives, en attente ou révoquées proviennent du moteur canonique de consentement. Une relation ne remplace jamais un membership.

## Documents

Les documents du chatbot sont isolés par utilisateur et contexte, limités par le plan et traités selon leur statut réel.

## Accès et permissions

- Ouvrez le module depuis la navigation du contexte actif.
- Les boutons et actions dépendent du rôle, du poste officiel, des permissions individuelles, du tenant actif et de l’état du module.
- Une action masquée dans l’interface reste également refusée par le serveur lorsqu’elle n’est pas autorisée.
- Sur mobile, utilisez le parcours liste → détail plein écran → formulaire plein écran → retour.

## Statuts, validations et traçabilité

- Les statuts visibles correspondent aux états réellement persistés ; les codes techniques ne sont pas présentés comme libellés métier.
- Les validations, refus, annulations, réouvertures et actions sensibles conservent leur auteur, leur date et, lorsque requis, leur motif.
- Une action répétée avec la même clé métier ne doit pas produire de doublon ni un second impact.

## Sécurité et confidentialité

- Les données sont limitées à l’utilisateur ou à l’organisation autorisée.
- Les références reçues du navigateur sont revérifiées côté serveur dans le même contexte.
- Les documents et informations sensibles utilisent les routes privées et les contrôles d’accès prévus par le module.

## Dépannage

- Actualisez la vue si une opération validée n’apparaît pas immédiatement.
- Vérifiez le contexte d’organisation, les permissions, le statut du module et la connexion réseau.
- En cas de refus persistant, conservez le message affiché et contactez le responsable du module ou le support DTSC sans partager de donnée sensible.
