# Guide utilisateur — Référentiels, CRM et contrats

## Créer un client ou une organisation

Ouvrez **Tiers et clients**, choisissez **Personne** ou **Organisation**, renseignez les informations utiles puis vérifiez les correspondances proposées. Confirmez manuellement la création si une fiche similaire existe. Pour une personne, la liaison à un compte DTSC reste facultative.

## Inviter une personne

Dans la section **Relation DTSC**, choisissez le type d’invitation, saisissez l’adresse exacte communiquée par la personne et précisez la finalité. L’invitation ne révèle pas publiquement si un compte existe. La personne accepte ou refuse depuis son compte.

## Révoquer une relation

Ouvrez **Mes relations d’entreprise**, sélectionnez la relation puis retirez l’autorisation. Les accès sont coupés immédiatement ; la fiche métier et les historiques légitimes restent conservés.

## Créer un produit ou service

Créez d’abord une catégorie et une unité, puis ajoutez l’article. Renseignez le prix, la devise et la fiscalité. Une modification tarifaire conserve l’ancien prix dans l’historique.

### Importer plusieurs produits ou services en CSV / Excel

1. Dans **Produits et services**, configurez d’abord les **unités de mesure** et, si besoin, les **catégories**. Les droits d’écriture sur le catalogue sont requis.
2. Ouvrez « … » puis **Importer des articles…**, et téléchargez **Modèle CSV** ou **Modèle Excel** : ils ont exactement les colonnes attendues à l’import. Le modèle XLSX est produit par ExcelJS et se réimporte, une fois rempli, sans conversion préalable ; la feuille **Données** est la feuille de saisie, et **Interprétation** affiche les codes d’unités/catégories de l’entreprise. Les modèles vierges ne créent aucun article. Le modèle CSV comporte un en-tête sans données fictives.
3. Ajoutez au maximum **200 lignes de produits ou services** par fichier. Valeurs de type : `PRODUCT` / `SERVICE` (ou Produit / Service). Pour l’unité et la catégorie, utilisez leurs **codes**, jamais les identifiants techniques. Les montants sont positifs avec deux décimales maximum ; pour les options booléennes, utilisez `Oui/Non` ou `Yes/No`. Le suivi physique du stock n’est autorisé que pour les produits.
4. Dans la même fenêtre, choisissez le fichier rempli puis **Vérifier le fichier**. Une **prévisualisation complète** montre les références, SKU, type, catégorie, unité, prix de vente et devise de chaque ligne. Utilisez la recherche, les filtres **Toutes / Valides / À corriger** et la pagination (20 lignes). Les erreurs sont détaillées dans la ligne concernée, y compris les doublons déjà présents ou présents à une autre ligne du fichier.
5. Vérifiez toutes les lignes, puis cliquez **Créer N articles** seulement si **zéro ligne invalide**. Au moment de créer, le serveur relit et revalide le fichier pour éviter qu’un catalogue modifié entre la prévisualisation et l’enregistrement n’introduise un doublon. L’import est atomique : si une ligne échoue, **aucun article du lot** n’est créé. Les données tarifaires et indicateurs de suivi sont créés via le service métier canonique ; les entrées de stock, lots, péremptions et quantités sont gérés exclusivement dans **Inventaire & Logistique**.

Une importation répétée du même fichier déclenche un avertissement de doublon : ne répétez pas une sauvegarde en cas de connexion incertaine sans vérifier le catalogue. Les données restent isolées par entreprise. Le modèle CSV contient les colonnes sans fiches d’exemple ; supprimez ou remplissez les lignes vides avant l’import.

## Configurer une implantation

Créez un site, rattachez-y un entrepôt, puis ajoutez ses zones et emplacements. La vue hiérarchique reste utilisable sur mobile.

Pour le fuseau horaire du site, recherchez et sélectionnez un **fuseau IANA** (par exemple `Africa/Kinshasa`, `Africa/Lubumbashi`, `Europe/Paris`) dans la combobox. Une chaîne arbitraire n’est plus acceptée par l’API.

## Gérer le pipeline

Créez un prospect, affectez un responsable et une prochaine action. Pipeline montre les étapes avec leur nombre et leur valeur par devise ; Liste et Prospects se filtrent. Une prochaine action en retard s’affiche en rouge. Le menu « … » fait avancer le dossier ou ouvre ses notes et son historique. Lors de la conversion, choisissez une fiche existante ou confirmez la création d’une nouvelle fiche.

## Créer et valider un contrat

Sélectionnez le client, renseignez les dates, la valeur et le renouvellement, puis enregistrez. Soumettez ensuite à l’approbateur désigné. Les actions disponibles dépendent du statut et de vos permissions.


## Novembre 2026 — Design DTSC 2.0 des référentiels commerciaux (#1198)

Les modules **Tiers, prospects et clients**, **Produits et services**, **Prospects et opportunités** et **Contrats commerciaux** disposent de barres de recherche, rails de filtres de statuts, calendrier de dates de création et exports **Excel, CSV, PDF**. Les exports incluent toutes les lignes autorisées correspondant à la recherche et aux dates, dans la limite annoncée de 1000 lignes ; le téléchargement comporte l'identité de l'entreprise et les colonnes du référentiel. Les catégories et unités demeurent des onglets de configuration distincts, non des produits datés.

- **Tiers** : ne créez pas de compte DTSC juste pour disposer d'une fiche client. Les liaisons demandent consentement, révocation et contrôle entreprise.
- **Catalogue** : renseignez prix, référence, devise et unité ; les lots et péremptions se gèrent dans Stock, jamais dans le formulaire d'article.
- **Pipeline** : sélectionnez la vue Prospect ou Opportunité avant de choisir le statut ; les liens vers devis et clients conservent le tiers métier de référence.
- **Contrats** : les actions de validation et renouvellement sont décidées côté serveur par l'approbateur habilité ; l'export ne vaut ni signature ni validation.
- **Création de devis** : correction du rattachement Prisma de lignes, contrôlée par tests PostgreSQL ; utilisez le formulaire habituel et conservez votre référence de support en cas d'anomalie.

Consultez `docs/ERP_COMMERCIAL_DESIGN2_1198.md` et `docs/OWNER_E2E_1198_COMMERCIAL_DESIGN2.md`.
