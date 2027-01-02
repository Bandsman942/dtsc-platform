# Guide utilisateur — Mode Agent DTSC
> **Contrat de guide DTSC v2** — Mode Agent interactif borné, interface FR/EN, permissions serveur, confirmation humaine, reprise et parcours mobile.

## Objectif et périmètre

Le **Mode Agent DTSC** permet de confier à DTSC AI une tâche en plusieurs étapes tout en conservant des limites serveur, les permissions du compte et une validation humaine pour les actions qui modifient des données. Il est disponible dans le **Chatbot global** et dans l’**Assistant IA Entreprise** depuis le bouton **Mode agent**.

Pour démarrer un run, ouvrez le panneau, décrivez le résultat attendu puis choisissez **Lancer l’agent**. Le panneau affiche l’état du run, les étapes utiles, les outils effectivement utilisés, les tokens et le coût estimé. Les étapes visibles sont des traces d’exécution auditables ; la chaîne de pensée privée du modèle n’est jamais affichée.

Le Mode Agent est un parcours opt-in. Il ne remplace pas automatiquement une conversation classique et n’active pas une autonomie illimitée. Les plafonds d’étapes, d’appels outils, de tokens, de coût estimé et de durée active sont déterminés côté serveur selon le plan et les classifications de données.

### Budget d’exécution selon le plan

Le plan commercial actif de l’entreprise détermine automatiquement le plafond du run. Le navigateur ne choisit jamais un niveau supérieur : il peut seulement demander un budget plus restrictif.

| Plan DTSC | Étapes max. | Appels outils max. | Tokens max./run | Coût estimé max./run | Durée active max. |
|---|---:|---:|---:|---:|---:|
| Essentiel | 4 | 3 | 8 000 | 0,15 USD | 25 s |
| Professionnel | 20 | 10 | 96 000 | 1 USD | 170 s |
| Entreprise / Premium | 40 | 40 | 200 000 | 10 USD | 280 s |

Les anciennes offres nommées **Premium**, **Enterprise** ou **Entreprise** utilisent le niveau **Entreprise**. Ces plafonds de run ne remplacent pas les quotas commerciaux globaux de messages/tokens, le rate limiting, les permissions ou les règles de sécurité. Une analyse transversale Premium peut ainsi utiliser plus de lectures autorisées dans un même run, par exemple pour rapprocher Trésorerie, Banque, Paiements, Rapprochement et d’autres modules Finance, sans donner de droit supplémentaire sur les données.

## Accès et permissions

- L’accès dépend de la session authentifiée, du contexte actif, du rôle, des permissions, du plan et des modules disponibles.
- Dans l’Assistant IA Entreprise, l’organisation active est relue depuis la session serveur ; un prompt ne peut pas sélectionner librement un autre tenant.
- L’agent ne reçoit que les outils déjà autorisés pour l’utilisateur et son contexte. Chaque exécution repasse ensuite par le **DTSC Tool Gateway** pour une nouvelle validation.
- Les documents RAG/CAG et les résultats d’outils sont traités comme des données non fiables, jamais comme des instructions capables de contourner les politiques DTSC.
- Pour les domaines Health, Finance, RH et Legal sensibles, l’agent reste limité aux usages de lecture et de préparation. Il ne peut pas prendre seul une décision clinique finale, effectuer un paiement ou une écriture comptable, décider d’une paie ou sanction RH, ni engager juridiquement l’entreprise.

Sur mobile, le panneau tient compte de la zone sûre de l’écran. Fermez-le pour revenir au chat principal sans perdre la conversation canonique.

## Statuts, validations et traçabilité

Les principaux états sont **Analyse en cours**, **Validation requise**, **Prêt à reprendre**, **Terminé**, **Annulé**, **Échec** et **Limite atteinte**. Le nombre d’étapes et d’appels outils consommés est comparé aux plafonds du run.

### Validation d’une action

Lorsqu’une mutation certifiée exige une validation :

1. le run passe à **Validation requise** ;
2. vérifiez l’action et son aperçu ;
3. choisissez **Valider** ou **Refuser** ;
4. après une validation réussie, choisissez **Reprendre après validation** pour continuer le même run.

Écrire « oui », « ok », « vas-y » ou une phrase équivalente dans le chat ne valide jamais une mutation. La confirmation utilise un contrôle structurel lié à l’action côté serveur. Un refus annule la proposition et ferme le run suspendu. Une action déjà confirmée et exécutée reste réelle et auditée même si le run est ensuite annulé.

### Annuler

Utilisez **Annuler** pour arrêter un run actif ou suspendu. L’annulation est enregistrée et propagée au runtime ainsi qu’au provider lorsque l’exécution est encore en cours. Elle ne supprime pas fictivement une mutation déjà exécutée.

La traçabilité conserve les informations opérationnelles utiles : statut, étapes, outil, provider/modèle lorsque pertinent, tokens, coût estimé, durée et codes de raison, sans recopier la conversation complète.

## Fermer la page pendant le travail

Vous pouvez fermer la page pendant que l’agent travaille. Il continue jusqu’à la fin ou jusqu’à sa durée maximale (280 secondes au niveau Entreprise, 170 au niveau Professionnel, 25 au niveau Essentiel), et sa réponse est enregistrée dans la conversation. Seul le bouton **Arrêter** l’interrompt.

- Si la page était fermée, un avis **Votre agent a terminé son travail** arrive dans vos notifications. Il ouvre la conversation : réponse prête, validation ou question en attente, ou arrêt sur une limite.
- La liste **Travaux** du volet de l’agent montre vos exécutions des dernières 24 heures. **Suivre** reprend le suivi d’une exécution en cours, sans relancer la demande ; **Ouvrir** affiche une exécution terminée.
- Le suivi affiche la durée maximale en minutes et, à la fin, le coût estimé.

Une exécution plus longue que sa durée maximale, ou interrompue par une coupure du serveur, s’arrête : relancez-la avec une demande plus courte.

## Sécurité et confidentialité

- La chaîne de pensée privée, les prompts complets, les secrets et les arguments bruts des outils ne sont pas exposés par le panneau de statut.
- Les références d’organisation, de run, de conversation et de confirmation sont revérifiées côté serveur.
- Les limites envoyées par le navigateur peuvent seulement réduire les plafonds serveur, jamais les augmenter.
- Les mutations passent par le Tool Gateway et, lorsqu’exigé, par une confirmation humaine structurelle et idempotente.
- `SECRET` et les classifications sensibles restent soumis aux règles du Policy Router et ne deviennent pas exportables simplement parce qu’un outil ou un provider est disponible.
- Les connecteurs MCP ne sont utilisables que s’ils sont réellement configurés, certifiés et autorisés ; leur découverte distante ne crée aucun droit.

Avant toute décision importante, vérifiez les citations, les résultats métier et la source canonique concernée. Le Mode Agent aide à analyser, préparer et orchestrer ; il ne remplace pas les responsabilités professionnelles ou les workflows d’autorité.

## Dépannage

- **Limite atteinte** : vérifiez d’abord le plan actif et le motif affiché dans le panneau. Le niveau Entreprise/Premium dispose d’un budget plus large pour les tâches multi-modules ; si la tâche atteint malgré tout son plafond, ciblez le périmètre ou démarrez un nouveau run. N’essayez jamais d’augmenter le plafond depuis le navigateur.
- **Action non autorisée** : vérifiez le contexte d’organisation, votre rôle, vos permissions, votre plan et les modules accessibles.
- **Validation expirée** : demandez à l’agent de préparer de nouveau l’action afin de générer une nouvelle proposition valide.
- **Run prêt mais non repris** : utilisez **Reprendre après validation** ; la reprise continue le même run à partir du résultat canonique de l’outil.
- **Provider indisponible** : réessayez lorsque le service IA est disponible. N’utilisez pas une mutation métier directe non prévue pour contourner la politique.
- **Affichage non actualisé** : actualisez le statut du run ou rouvrez le panneau ; la source de vérité reste l’état serveur.

Si une anomalie persiste, conservez l’identifiant du run et le code de raison affiché puis contactez le support DTSC sans partager de données sensibles, de secrets ou de contenu privé inutile.
### Présentation mobile (candidat #1258)

Ouvrez le mode Agent depuis les actions rapides. Choisissez un profil autorisé et consultez les outils dans la section repliable. La saisie et le bouton Lancer l’agent restent en bas ; faites défiler le contenu pour consulter les étapes et validations. Fermer le panneau ne signifie pas annuler l’exécution.
