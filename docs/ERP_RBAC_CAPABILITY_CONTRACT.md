# Contrat canonique RBAC des modules ERP

## Autorité

`lib/enterprise/module-access.ts` est l'autorité active pour décider l'accès à un module ERP. Le résolveur normalise d'abord les alias/legacy codes, puis vérifie dans le même contrat : organisation cliente active, membership actif, compatibilité secteur, module tenant activé, dépendances, entitlement et permissions de rôle/position.

Les anciens appels à `canAccessEnterpriseModule()` restent temporairement disponibles pour les adapters sectoriels, mais cet helper délègue désormais intégralement à `resolveEnterpriseModuleAccess()` et ne contient plus de deuxième logique d'autorisation.

## Capacités exposées

`resolveEnterpriseModuleCapabilities()` calcule une seule fois le snapshot d'accès et expose :

- `canRead` : consulter le module ;
- `canCreate` / `canSubmit` : initier ou soumettre un objet métier ;
- `canWrite` : créer ou modifier les objets autorisés ;
- `canApprove` : valider/approuver lorsque les permissions le permettent ;
- `canManage` : administrer le module ou exercer les privilèges de gestion globale prévus.

Les workspaces ne doivent plus déduire ces capacités depuis un `Set` local de rôles.

## Droits d'une personne

`lib/enterprise/governance/module-rights.ts` contient toutes les règles, sans base de données : le serveur et les écrans les partagent. `lib/enterprise/governance/member-rights.ts` lit le poste actif et les rôles non retirés d'une personne. Aucun autre fichier ne lit `permissionsJson` d'un poste ou d'un rôle pour décider.

- **Socle commun** : Tâches, Demandes, Validations, Réunions et Documents. Le statut y donne la lecture et la création (`MEMBER`), la lecture seule (`GUEST`), ou aussi la modification et l'approbation (`MANAGER`).
- **Un poste ou un rôle ajoute** ses modules au socle. Il n'en retire rien. Le retirer, ou désactiver le poste, laisse le socle.
- **Achats, Rapports et Workflows** demandent un poste ou un rôle, comme les modules métier. Le statut `MANAGER` ne les ouvre pas.
- **Une case, un module.** Le nom le plus précis désigne le module. Un nom partagé par deux modules n'est plus écrit : la case écrit `enterprise.module.<code>.<action>`. Les familles production, confection et éducation gardent leurs postes livrés tels quels.
- **Un rôle** n'ouvre que les modules inscrits dans `modulesJson`.
- **L'administration de l'entreprise** ne se donne par aucune case et par aucun rôle. Elle vient du statut, ou d'un poste livré pour cela ; son formulaire l'indique et permet de la retirer.
- **Enregistrer un poste** sans toucher aux cases d'un module garde ses droits fins.

## Qui agit sur les personnes

`lib/enterprise/governance/people-access.ts` distingue deux accès.

| Accès | Ce qu'il permet |
| --- | --- |
| `ADMINISTRATION` | Tout, y compris le statut, le poste et les rôles. |
| `PEOPLE` (`enterprise.admin.members.manage`) | Inviter un collaborateur ou un invité, suspendre, réactiver, retirer. Jamais un droit, jamais soi-même, jamais une personne qui administre. |

Quitter l'entreprise retire les rôles, les boutiques, la vue globale des finances et l'affectation de soins, et l'historique reste. Une nouvelle invitation repart de ce qu'elle donne.

Preuves : `scripts/qa-access-rights-1564-postgres.mjs` ouvre chaque case, une par une ; `tests/e2e/issue-1564-access-rights.spec.mjs` suit le parcours dans le navigateur.

## Procurement

Les surfaces Fournisseurs/Achats reçoivent les capacités calculées côté serveur. Un bouton de mutation n'est affiché que lorsqu'il correspond à une capacité réelle et, pour les transitions d'un achat, au lien de l'utilisateur avec l'objet (demandeur, créateur ou acheteur) lorsque le backend applique cette règle.

Le backend reste l'autorité finale : masquer un bouton ne remplace jamais les contrôles same-origin, session, tenant, membership, module, entitlement, Zod, rate limiting ou règles d'objet.

## Finance et comptabilité

`lib/enterprise/accounting/access.ts` est désormais un adaptateur métier strict au-dessus de `resolveEnterpriseModuleCapabilities()` et ne possède plus de liste locale de rôles privilégiés.

Les actions Finance sont traduites vers les capacités canoniques :

- lecture/export → `canRead` ;
- création → `canCreate` ;
- soumission → `canSubmit` ;
- modification/paiement → `canWrite` ;
- revue/approbation → `canApprove` ;
- posting, contrepassation, rapprochement, clôture, réouverture et administration → `canManage` ;
- lecture sensible → `canApprove || canManage`.

`canSeeAll` et `canViewSensitive` ne sont donc jamais obtenus simplement parce que le membership porte le rôle `MANAGER`. Toute permission plus fine continue d'être revalidée côté service et objet lorsque le workflow l'exige.

## Gate permanent

`scripts/qa-erp-stabilization-rbac.mjs` refuse le retour de `ENTERPRISE_MANAGER_ROLES`, `canAccessEnterpriseModule` ou d'un calcul `isManager` local dans l'accès Finance. Il est agrégé par `scripts/qa-erp-stabilization-final.mjs`, lui-même exécuté par la QA comptable et `qa:regression`.

## Règle durable

Toute nouvelle surface ERP professionnelle doit dériver ses actions visibles du contrat de capacités canonique ou d'un contrat métier plus strict construit au-dessus de celui-ci. Elle ne doit pas recréer une décision d'accès à partir du nom du rôle.
