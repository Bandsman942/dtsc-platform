# Finance Banque/Rapprochements — #989, réconciliation Design 3.0

Base 7aa690603a53c89fd30b3ef0df4cf8d0d27e11c1. Reprise du delta utile de #990, sans réintroduire l'ancien écran. Les contrôles du programme #1329 et les autres consommateurs #938 restent en vigueur.

## Recette propriétaire

1. Avec un compte autorisé, importer un relevé de test, préparer le rapprochement et lier une opération correspondante. Confirmer l'écriture. Simuler un échec GET de la fiche uniquement ; la confirmation reste vraie, un avertissement invite à consulter la liste, aucune répétition de mutation ; la saisie du match est fermée et la fiche périmée n'offre plus d'action. Refaire pour la libération d'une correspondance.
2. Refuser une écriture (400/401/403/409/422/429/500) et vérifier qu'aucun succès ne s'affiche et que le dialogue et la saisie restent disponibles. Répéter le refus, vérifier l'annonce accessible et le message FR/EN.
3. Vérifier erreur GET et panne réseau, récupération, détail via lien direct, total/filtre/pagination/Actualiser, changement d'entreprise sans affichage de données précédentes.
4. Utiliser deux organisations et deux rôles, mobile 320/390 px, desktop 1024/1440 px, clair/sombre et clavier. Aucun appel de mutation ou accès inter-tenant supplémentaire.

QA `node --experimental-strip-types scripts/qa-ux-989-finance-bank-feedback.mjs` dans `qa:regression`. CI et OWNER_E2E requis ; ne pas déclarer la livraison avant production depuis main.


**Reconciliation 28/12/2026** — candidat v1.81.1 depuis main `3654d07f` (#1437). Le delta métier ci-dessus est conservé ; CI et OWNER_E2E doivent être rejoués sur le nouveau SHA. Les mentions antérieures de version et de base décrivent l'historique.
