# Catalogue fournisseurs et modèles IA

## Source canonique

- `lib/ai/catalog.ts`
- types : `lib/ai/types.ts`
- configuration optionnelle : `AI_PROVIDER_CATALOG_JSON` et `AI_MODEL_CATALOG_JSON`

Le catalogue OpenAI existant est conservé comme valeur par défaut. D’autres fournisseurs compatibles avec le protocole Responses peuvent être activés par configuration, sans modifier les routes métier.

## Fournisseur

Chaque fournisseur définit code, clés i18n, protocole, URL, variable de secret, statut, régions, politique de données et streaming. Les secrets ne sont jamais stockés dans le catalogue ni exposés au client.

## Modèle

Chaque modèle définit code, identifiant fournisseur, capacités, contexte maximal, sortie maximale, streaming, coût éventuel, contextes, locales, plan minimal, politique de données, tâches supportées et fallbacks.

Un tarif absent produit un coût `UNKNOWN`, jamais zéro inventé. Un modèle désactivé, interdit par le contexte, non disponible ou sans secret configuré n’est pas sélectionnable.

## OpenAI en secours (#1499)

| Modèle | Offres | Entrée / en cache / sortie, $ par million de jetons |
| --- | --- | --- |
| `gpt-6-luna` | Toutes | 0,10 / 0,01 / 0,50 |
| `gpt-6.1-terra` | Business, Enterprise | 1,00 / 0,05 / 5,00 |

- `lib/ai/openai-model-profiles.ts` : tarifs, contexte et offre, lus le 31 décembre 2026 sur le site d’OpenAI. Un modèle absent garde un tarif inconnu. Le contexte s’arrête à 272 000 jetons, seuil du tarif supérieur.
- `lib/ai/model-shutdowns.ts` : jour d’arrêt et successeur. `OPENAI_MODEL_IDS`, `OPENAI_MODEL` et `NEXT_PUBLIC_DEFAULT_MODEL` peuvent nommer un ancien modèle : le successeur répond. Là où OpenAI conseille GPT-6.2 Sol, que DTSC ne propose pas, Terra répond.
- `backup: true` sur le fournisseur : ses modèles passent après tous les autres, avant tout calcul de score, sauf celui que la personne a choisi. OpenAI garde des journaux de sécurité jusqu’à 30 jours ; OpenRouter est appelé avec `zdr` et `data_collection: deny`.
- `listAvailableAiModels()` rend les modèles de secours en dernier. L’assistant du site public appelle deux modèles habituels, puis un modèle de secours (#1503).
- `lib/ai/stream-opening.ts` : une erreur reçue avant le premier événement de réponse, dans les six premières secondes, passe à un autre modèle. Un contenu refusé ne passe jamais ailleurs.
- `lib/ai/providers/openai-refusal.ts` : `credit_balance_exhausted` et les plafonds de dépense deviennent `PROVIDER_LIMIT_REACHED`, avec `ACCOUNT_CREDIT` ou `KEY_BUDGET`. Seuls `type` et `code` sont lus.
- `lib/ai/knowledge-failures.ts` : un document en échec garde `EMBEDDING_PROVIDER_FAILED:429:ACCOUNT_CREDIT`. L’entreprise lit une phrase, la Console un motif et un nombre.
- `OPENAI_BASE_URL` (facultative) : `https://api.openai.com/v1` par défaut. Sert aux tests avec un fournisseur local.

### Recette propriétaire (#1499)

1. Vérifier le crédit du compte OpenAI.
2. Chat : choisir « GPT-6 Luna · OpenAI », envoyer « Bonjour ». Une réponse arrive, sans l’étape « Un autre modèle a répondu ».
3. Revenir à « Automatique » et envoyer une question : la réponse vient d’OpenRouter.
4. Console, Intelligence artificielle, Modèles : OPENAI porte la mention « Secours », Luna compte une réponse. `gpt-4.1-mini` annonce GPT-6 Luna pour le 14 janvier 2027.
5. IA entreprise, Sources internes : sur un document en échec, « Relancer la préparation ». Il devient prêt.
6. Console, Connaissances et sécurité : les motifs des échecs sont écrits en clair.
