# Contrats professionnels — Itération 2

`CONTRACTS` réutilise le moteur existant et ajoute une interface dédiée de création, consultation, modification et cycle de vie.

Transitions serveur : brouillon → soumission → approbation ou retour en correction → activation → suspension, renouvellement, résiliation ou archivage. Le frontend ne modifie jamais directement le statut.

Chaque contrat référence un tiers, un responsable, une période, une valeur, une devise, un mode de renouvellement, un préavis et, lorsque nécessaire, un approbateur. Les actions utilisent une révision optimiste et sont auditées. Les notifications ouvrent le contrat et la section attendue.

Les documents contractuels restent gérés par le module documentaire commun ; le contrat conserve les liens métier sans introduire un second stockage.

## Écran depuis #1370

- Une seule liste, filtrée par À valider, À renouveler, Actifs et Brouillons. Les autres statuts sont dans Filtres.
- « À renouveler » (`scope=TO_RENEW`) : contrat actif qui se termine sous 30 jours ou dont la date de fin est passée. Le statut ne change pas de lui-même. La fenêtre de 30 jours est dans `CONTRACT_RENEWAL_WINDOW_DAYS`, commune au serveur et au badge.
- « Votre décision est requise » suit `capabilities.canDecide` : le validateur désigné, et lui seul.
- `?contract=<id>` ouvre le contrat où qu’il soit dans la liste. La fiche montre l’étape suivante en bas ; les autres actions sont dans « … ».

## Renouveler un contrat actif · #1373

« Renouveler » est proposé sur un contrat actif, comme le serveur l’acceptait déjà. C’est l’action principale quand le contrat se termine sous 30 jours ou que sa date est passée ; sinon elle est dans « … ». La nouvelle date doit suivre la date de fin actuelle.
