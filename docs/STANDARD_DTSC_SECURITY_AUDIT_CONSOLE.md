# Sécurité et journal de la Console

Trois vues : `security-traces` (journal), `security-incidents`, `security-access` (double authentification, récupération d’un administrateur, connexions).

## Journal (#1533)

- `lib/console/audit-catalog.ts` nomme chaque action de DTSC en français et en anglais, par sujet. Une action absente de ce fichier ne s’affiche pas, ne s’exporte pas et ne s’ouvre pas par son numéro.
- La table `AuditLog` contient aussi le travail des entreprises clientes. Toute lecture faite pour DTSC passe par `dtscAuditRows()` : actions nommées seulement, et jamais un objet `Enterprise*`.
- Nouvelle action écrite par la Console ou par l’équipe DTSC : ajouter sa phrase. `pnpm qa:console-platform` la réclame.
- `lib/console/audit-words.ts` écrit « avant → après » pour les champs connus. Le code, l’objet, la requête et les données masquées restent dans « Détails techniques ».
- Les demandes techniques (API) et les notifications externes (webhooks) sont deux autres contenus de la même vue.

## Données

Les données enregistrées sont masquées avant affichage : jeton, code, mot de passe, secret, clé, carte et contenu médical n’apparaissent jamais. La relance d’une notification externe demande un motif, s’arrête à cinq essais et refuse ce qui est déjà appliqué. MaishaPay utilise `(provider, idempotencyKey)` contre la double application.

L’export demande `CONSOLE_AUDIT_EXPORT` et `CONSOLE_SECURITY_READ`. Il est borné, suit les filtres de l’écran et laisse une ligne dans le journal.

## Incidents (#1533)

Ouvrir, ajouter une étape, clôturer. La clôture demande la cause. Chaque étape garde son auteur, sa date et son état.
