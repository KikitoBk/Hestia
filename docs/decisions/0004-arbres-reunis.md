# 0004 — Réunir des arbres

- Statut : acceptée
- Date : 2026-12-24

## Besoin

Un arbre par côté de la famille, dont un fait par quelqu'un d'autre et importé, et une vue des deux ensemble. Les deux arbres restent séparés.

## Choix

- **Une réunion n'est pas une copie.** C'est un arbre qui ne contient que : les arbres montrés (`source`), qui est la même personne que qui (`same`), et la place des cartes déplacées ici (`put`). Le reste se calcule en l'ouvrant (`joinTrees`, pur). Un changement dans un arbre se voit donc aussitôt dans la réunion, et rien n'est à fusionner deux fois.
- **On y regarde, on modifie chez soi.** Chaque fiche dit de quels arbres elle vient et y mène (« Modifier dans… »). Écrire dans la réunion demanderait de choisir l'arbre à chaque geste.
- **La personne confirme.** Hestia propose les personnes en commun (nom, date, conjoint, parents, enfants) et ne relie seule que celles qui ont exactement le même nom et le même jour de naissance. Un refus est retenu. Tout se défait.
- **Deux versions d'une même personne** : le premier arbre choisi l'emporte ; une date plus précise ou un texte plus complet complète ce qui va dans le même sens. Les désaccords sont montrés, jamais tranchés en silence.
- **Une vraie fusion reste possible** : « En faire un arbre à part » écrit la réunion dans un nouvel arbre, qui vit ensuite sa vie. « Copier l'arbre » fait de même pour un seul.

## Limites

- Réimporter une version plus récente d'un GEDCOM fait un nouvel arbre : les personnes en commun sont à reconfirmer.
- Une réunion ne peut pas en contenir une autre.
- Dans Alvéa, quelqu'un qui n'a pas accès à l'un des arbres voit la réunion sans lui, et l'app le dit.
