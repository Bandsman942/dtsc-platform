# Hotfix #1402 : clics et actualisations sans effet depuis Next.js 15.5

## Constat

Depuis la version 1.66.1 (#1397, Next.js 15.3.8 vers 15.5.31), sur une page placée sous un `loading.tsx` :

- un lien ou un `router.push` qui change seulement les paramètres de l’adresse peut rester sans effet ;
- `router.refresh()`, appelé après un enregistrement, peut rester sans effet : la donnée est enregistrée, l’écran garde l’ancienne ;
- `scroll={false}` est ignoré : la page remonte en haut.

La réponse du serveur arrive (200) ; le routeur ne l’affiche jamais, même après dix secondes.

## Mesures

Page Ressources réelle, compilée en production, base simulée, Chrome, un nouvel onglet par essai.

| Cas | Sans effet |
|---|---|
| Next 15.3.8, 15.3.9 et 15.4.11, filtre | 0 sur 40 pour chaque version |
| Next 15.5.0, filtre | 19 sur 40 |
| Next 15.5.31, filtre | 18 sur 40 ; les 22 autres remontent en haut |
| Next 15.5.31, `router.refresh()` | 10 sur 30 |
| Next 15.5.31, lien vers une autre page | 0 sur 40 |
| Next 15.5.31 **sans `loading.tsx`**, filtre | **0 sur 150**, position gardée |
| Next 15.5.31 **sans `loading.tsx`**, `router.refresh()` | **0 sur 60** |

Un `loading.tsx` placé dans le dossier de la page produit le même défaut (14 sur 40).

## Décision

Les quatre `loading.tsx` sont retirés. Dans l’application, `NavigationProgress` annonce déjà toute navigation. Sur le site public, la page courante reste affichée jusqu’à la suivante.

Revenir à une version antérieure de Next est écarté : les failles publiées le 15 décembre 2026 sont corrigées en 15.5.31 et 16.5.2 seulement.

La cause exacte dans Next ou React n’est pas isolée. Le défaut de position l’est : `navigate-reducer` réutilise l’écran de chargement d’une même page avec d’autres paramètres sans transmettre `scroll: false`.

## Avant de remettre un `loading.tsx`

Refaire les mesures ci-dessus avec la version de Next en place. `qa-module-navigation-cards-1055` refuse un tel fichier.

## Retour arrière

Annuler la PR. Aucune donnée, migration ni route n’est modifiée.
