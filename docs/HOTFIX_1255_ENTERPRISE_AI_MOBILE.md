# Hotfix #1255 — v1.27.2
Baseline 9921e27. Six lots approuvés suite aux captures Android de production.
Le rail utilise un scroller borné et un pied opaque indépendant. Les commandes supérieures défilent avec les conversations pour rester accessibles en faible hauteur. Le chrome ERP mobile est masqué uniquement dans le module IA, avec retour ERP explicite. Footer exclu. Le compositeur unique est ancré en bas, y compris à l'accueil ; le menu de contexte réutilise ActionMenu. Le hub global reste disponible en haut. Les autres assistants gardent leur comportement.
D2-01/02/05/07 concernés ; D2-03/04/06 sans changement métier. Aucun nouveau service, polling, RBAC, entitlement ou migration. #1252 hors scope.
## Recette
QA1245 préserve Radar, droits, clic réel et remplace la réservation du chrome par la preuve de son absence. QA1255 : 28 conversations supplémentaires, réponse longue, huit largeurs, géométrie, molette, saisie en viewport réduit, menu de contexte. Émulation distincte du clavier et des appareils réels.
OWNER_E2E : Android réel, si disponible iOS, desktop, FR/EN, clair/sombre, zoom 200 %, clavier ouvert/fermé, rotation, recherche, scroll, onglets, guide, actions rapides, retour ERP, Studio, Radar et non-régression autres assistants. Vérifier les captures initiales.
## Livraison
CI complète et validation propriétaire avant fusion. Production uniquement main ; rollback par revert PR.
