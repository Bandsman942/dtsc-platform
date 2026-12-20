# Espace professionnel et Relations · #1312

Depuis Entreprise, cherchez une organisation, ouvrez sa fiche et choisissez la relation concernée. Le bouton étoile enregistre les favoris dans ce navigateur, par compte (100 au maximum, dans la limite de 3 500 caractères). Le filtre ne donne aucun droit. Les invitations à un espace et les demandes de consentement se traitent séparément. Une décision ne modifie jamais l’autre type d’accès.

## Lecture et changements

- /company agrège les adhésions et les liens personnels par identifiant d’organisation. Les compteurs globaux précèdent les filtres et la pagination. Le compteur À traiter inclut les invitations à un espace et les décisions relationnelles. Le badge Relations ne compte que ces dernières. Une ligne peut donc porter plusieurs actions. Les demandes envoyées sont distinctes.
- Les statuts utilisent le contrat Relations et la date d’expiration avant même que le traitement différé ait écrit l’événement. Le tableau de bord charge au maximum six relations récentes et cinq décisions avec total par fenêtre SQL. Invitations calcule les accès actifs sur l’ensemble du compte et affiche séparément trente mises à jour récentes. Le shell ne lance aucune requête supplémentaire.
- /company?org=…&relation=… ne résout que les données du compte. Les liens renvoient à /enterprise-links?link=… pour les décisions et aux invitations pour une adhésion. L’accès à un espace passe par le contrôle existant du compte, y compris le second facteur. Les informations de poste viennent de l’adhésion. Aucun contact privé d’organisation n’est publié.
- La sélection des avantages requiert une relation active et les contrôles serveur habituels. La vue Consommations conserve les statuts et les effets réels, y compris les annulations. La limite historique du registre d’avantages reste affichée.
- Les activités, documents et profils sont privés dans le contexte choisi. Les formulaires envoient le contexte attendu pour détecter un changement dans un autre onglet. Les anciens clients restent compatibles. Le renvoi d’un document crée une nouvelle tentative. Une réponse 202 correspond à une mise en file. Actualisation limitée à quinze passages de huit secondes en premier plan dans la vue Documents, puis reprise manuelle.
- Les listes chargent 12 entreprises ou liens et 10 activités ou fichiers par page. Le détail et les avantages se chargent à la demande. Aucun nouveau service, secret, schéma ou droit. En cas de régression, rétablir la version applicative précédente sans supprimer les données.

## Recette propriétaire

1. En français puis en anglais, vérifier clair et sombre, 320 à 1440 px, clavier, zoom 200 %, retour et défilement. Les quatre indicateurs restent lisibles.
2. Rechercher une entreprise par nom, secteur, rôle et type de relation. Filtrer les favoris, changer de page puis ouvrir la fiche. Une entreprise apparaît une seule fois.
3. Tester une adhésion active, une invitation et une relation sans adhésion. Ouvrir l’espace autorisé. Vérifier le refus d’accès pour une relation seule et le refus de fiche depuis un autre compte.
4. Ouvrir la même relation depuis Entreprise, Relations, Dashboard et notification. Vérifier demande envoyée, consentement, refus, expiration et révocation. Contrôler les compteurs au retour.
5. Vérifier les avantages, consommations datées, soldes, annulations et historique du lien choisi. La révocation retire les avantages dérivés et conserve les autres accès.
6. Modifier les cinq étapes du profil, créer et modifier une activité, simuler une perte de réseau puis réessayer. Annuler puis confirmer une suppression. Vérifier les données après changement d’espace.
7. Charger un PDF, vérifier le quota et les états en file puis disponible ou en échec. Renvoyer un fichier en échec. Contrôler les filtres et la confidentialité avec un deuxième compte.

Les exécutions et la confirmation du propriétaire sont consignées séparément dans la PR.
