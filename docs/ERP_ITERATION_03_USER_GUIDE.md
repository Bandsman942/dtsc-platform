# Guide utilisateur — ERP professionnel — Itération 03

## Principe général

Les modules de cette itération utilisent les mêmes référentiels : tiers, catalogue, sites, entrepôts, collaborateurs et relations DTSC. Les formulaires proposent des sélecteurs métier ; aucun identifiant technique ne doit être saisi.

## Relations avec les entreprises

Le module global est accessible depuis la navigation desktop, la navigation mobile, le menu du compte et les notifications, même sans entreprise active.

1. Ouvrir **Relations avec les entreprises**.
2. Consulter **À traiter** pour les invitations et consentements.
3. Consulter **Relations actives** pour les entreprises déjà liées.
4. Consulter **Mes demandes** pour suivre ou annuler une demande.
5. Consulter **Historique** pour les relations refusées, expirées, révoquées ou annulées.

Une relation active n’accorde que les accès explicitement résolus côté serveur.

## Créer un devis et le convertir en commande

1. Vérifier que le client/prospect existe dans **Tiers, clients et prospects**.
2. Vérifier que les produits/services existent dans le catalogue.
3. Ouvrir **Devis & commandes**.
4. Cliquer **Nouveau devis**.
5. Sélectionner le tiers, la devise et la validité.
6. Ajouter les lignes du catalogue, quantités, prix, remises et taxes.
7. Enregistrer le brouillon.
8. Envoyer le devis, puis enregistrer son acceptation.
9. Convertir le devis accepté en commande : la vue **Commandes** s’ouvre.

Un devis envoyé dont la date est passée porte **Validité dépassée**. Son statut ne change pas tout seul : décidez avec le client.

Les calculs définitifs sont réalisés côté serveur.

## Enregistrer une livraison

1. Ouvrir la commande confirmée.
2. Cliquer **Enregistrer une livraison**.
3. Choisir l’entrepôt lorsque la commande contient des produits physiques.
4. Saisir les quantités réellement livrées.
5. Ajouter la confirmation ou les observations du destinataire.
6. Enregistrer.

Le serveur refuse toute quantité supérieure au reliquat et empêche un double traitement par clé idempotente.

## Créer une demande d’achat et réceptionner

1. Ouvrir **Achats**. Dans **Fournisseurs**, créer le fournisseur s’il n’existe pas.
2. Dans **Commandes**, toucher **Nouvel achat** : fournisseur, devise, lignes. Le total estimé suit la saisie.
3. Ouvrir l’achat et toucher **Soumettre pour approbation**, puis choisir l’approbateur. Il le retrouve dans **À valider**.
4. Une fois l’achat approuvé, toucher **Marquer commandé**.
5. Toucher **Réceptionner** à l’arrivée, en une ou plusieurs fois. **En retard** montre ce qui aurait déjà dû arriver.
6. Dans « … », **Enregistrer la facture…** ouvre Finance avec le fournisseur et l’achat choisis.
7. Vérifier le stock et les écarts, puis **Clôturer**.

La réception prépare le rapprochement futur commande-réception-facture.

## Transférer du stock

1. Ouvrir **Stock & logistique**, puis l’onglet **Transferts**.
2. Cliquer **Nouveau transfert**.
3. Sélectionner un entrepôt source et un entrepôt cible distincts.
4. Sélectionner l’article, les emplacements et la quantité.
5. Choisir un approbateur.
6. Soumettre et faire valider.

## Effectuer un inventaire

1. Dans l’onglet **Inventaires**, cliquer **Nouvel inventaire**.
2. Définir l’entrepôt et le type de comptage.
3. Sélectionner l’approbateur.
4. Saisir les quantités comptées.
5. Comparer le théorique et le réel.
6. Faire valider les écarts.

## Suivre les lots et les péremptions

1. Ouvrir l’onglet **Lots**. Les puces donnent le nombre de lots périmés, proches de la péremption, isolés ou rappelés.
2. Toucher un lot pour voir ses mouvements. Le menu « … » permet de modifier sa qualité.
3. Dans **Règles par article**, régler le seuil, le suivi par lot et la date obligatoire.
4. **Retours isolés** ouvre les marchandises gardées hors vente.

## Exporter et lire les totaux

1. Au-dessus de la liste, ouvrir le menu « … ».
2. Choisir **Totaux par unité** ou **Exporter**, en Excel, CSV ou PDF. Les filtres en cours s’appliquent.

Les ajustements créent des mouvements traçables ; ils ne modifient jamais silencieusement l’historique.

## Créer un collaborateur et lier son compte DTSC

1. Ouvrir **Ressources humaines**.
2. Cliquer **Nouveau collaborateur**.
3. Créer le dossier manuellement sans compte DTSC, ou choisir une option de liaison.
4. Ajouter poste, département, responsable, site et date d’entrée.
5. Créer le contrat de travail.
6. Si nécessaire, envoyer l’invitation de liaison.
7. Le collaborateur accepte depuis son module global **Relations avec les entreprises**.

La révocation retire les accès dérivés mais ne supprime pas le dossier RH.

## Demander un congé

1. Ouvrir **Congés, présence et feuilles de temps**.
2. Cliquer **Demander un congé**.
3. Choisir le type, la période et l’approbateur.
4. Cocher **Une partie de la journée seulement** si nécessaire.
5. Envoyer.

Pour soi-même, la demande se fait dans **Mon espace RH**. Deux congés ne peuvent pas couvrir les mêmes jours. Un congé approuvé peut être annulé jusqu’à la veille ; ensuite, demander aux RH.

## Déclarer du temps

1. Cliquer **Déclarer du temps**.
2. Choisir le collaborateur, la période et l’approbateur.
3. Ajouter la date, la durée, le projet éventuel et la description.
4. Indiquer si le temps est facturable.
5. Envoyer.

Le temps déclaré n’est utilisable par la paie qu’après approbation. Une feuille refusée s’ouvre avec son motif : choisir **Corriger et renvoyer**.

## Préparer une paie

1. Créer une période de paie ouverte.
2. Cliquer **Préparer une paie**.
3. Choisir la période et la devise.
4. Décocher les personnes à ne pas payer. Celles qui n’ont pas de contrat, ou qui sont déjà dans une paie, sont nommées dessous.
5. Ajouter primes et retenues justifiées.
6. Choisir **Préparer la paie**.
7. Relire la fiche, puis **Envoyer pour validation** à une autre personne.
8. Une fois la paie approuvée, la comptabiliser, puis choisir **Payer**.

Une paie se prépare par devise ; plusieurs peuvent vivre dans la même période. Une paie refusée ou annulée laisse ses personnes libres pour la suivante. Une paie approuvée ne crée pas automatiquement un paiement financier.

## Gérer un projet et un livrable

1. Créer un projet avec client, chef de projet, période et budget indicatif.
2. Ajouter l’équipe et les rôles.
3. Ajouter les jalons et les risques.
4. Ajouter un livrable.
5. Soumettre le livrable.
6. Le réviseur peut accepter, rejeter ou demander des corrections.
7. Une nouvelle version ou correction reste identifiable dans l’historique.

## Affecter un actif

1. Créer ou sélectionner une catégorie.
2. Enregistrer l’actif avec sa référence, son fournisseur, sa localisation et sa valeur indicative.
3. Ouvrir l’actif et cliquer **Affecter**.
4. Choisir le bénéficiaire ou le département.
5. Enregistrer l’état au départ et le retour attendu.
6. Déclarer les incidents et maintenances depuis le détail.
7. Au retour, renseigner l’état réel.

## Aide et support

Chaque workspace comporte un bloc d’aide. En cas de problème persistant, créer un ticket Support en précisant : entreprise, module, objet, étapes, résultat attendu, résultat obtenu et capture d’écran.


## Refonte Design 2.0 et copies commerciales imprimables (novembre 2026)

Dans **Devis & commandes**, choisissez la vue **Devis** ou **Commandes**. Les puces filtrent les statuts fréquents ; **Filtres** donne tous les statuts et la période. La recherche porte sur la référence, le titre et le client. **…** ouvre les montants par statut et par devise, et les exports. Les exports **Excel, CSV et PDF** reprennent les lignes filtrées et autorisées.

Pour chaque devis ou commande, quel que soit son statut, ouvrez le menu d'actions « … » puis **Aperçu A4 / Imprimer**, ou ouvrez la fiche et utilisez le même bouton. Une commande prévue et non livrée à temps porte **En retard**. Le document s'ouvre dans un nouvel onglet ; choisissez **Imprimer** ou **Enregistrer en PDF**. Les copies de brouillons et documents refusés/annulés/expirés indiquent clairement leur statut. Une commande imprimée ne remplace jamais une facture ni un reçu.

Le circuit reste : client du référentiel CRM → devis chiffré → acceptation → conversion contrôlée en commande → préparation/livraison → facture client créée dans **Factures clients** avec la commande source sélectionnée → validation/émission → créance et encaissement Finance. Aucune vente comptable n'est déclenchée par une impression ou un devis envoyé.

Si un client n'apparaît pas, vérifiez ses coordonnées dans **Tiers, clients et prospects** et affinez la recherche. Si l'impression est refusée, vérifiez l'accès au module et à l'entreprise active. Pour un document dont le statut change pendant l'utilisation, fermez puis rouvrez l'aperçu : il reprend toujours les données actuelles du serveur.
