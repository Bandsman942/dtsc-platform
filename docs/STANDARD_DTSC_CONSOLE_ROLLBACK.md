# Rollback Console Itération 07

1. Retirer les permissions « Gérer » concernées (Droits d’accès → Permissions individuelles), ou activer le mode maintenance pour arrêter les enregistrements des clients.
2. Conserver les routes historiques via aliases.
3. Basculer les sections en lecture seule.
4. Désactiver réconciliation et retries webhook.
5. Revenir au rendu Support précédent sans supprimer les tickets.
6. Conserver tous les audits, versions, incidents, paiements et contenus.
7. Fermer l’accès d’assistance (Plateforme → Réglages) : les accès ouverts s’arrêtent, les comptes rendus restent.
8. Rollback applicatif uniquement ; la migration additive reste compatible et aucune colonne n’est supprimée.
