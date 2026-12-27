# Administration globale des utilisateurs

La liste est paginée côté serveur, recherchable et filtrable par rôle, statut et organisation. Les mutations de rôle, statut et limites exigent `CONSOLE_USERS_MANAGE`, un contrôle same-origin, une limite de débit et un audit avant/après.

Protections : aucun changement de son propre rôle, aucune suspension de soi-même ; un accès administrateur est donné, modifié ou suspendu par un administrateur seulement ([règles](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#comptes-administrateur-1420)) ; aucun retrait du dernier administrateur global ; les historiques métier ne sont pas supprimés. Les exports sont bornés, datés, autorisés et audités. Aucune impersonation silencieuse n’est ajoutée.
