# 0002 — La carte et les parcours

## Besoin

Situer les naissances, mariages et décès ; suivre le chemin d'une personne dans le temps (une guerre surtout), avec un tracé en pointillé qui se remplit et une barre du temps.

## Ce qui se fait ailleurs

Le parcours d'un soldat se reconstitue avec sa fiche matricule (régiments et dates), puis le journal de chaque régiment (JMO, sur Mémoire des Hommes) qui donne les lieux jour par jour. Geneawiki tient des listes par régiment : `22 : Leernes (Belgique)`, `Janvier 1915 : Berry au Bac (02)`. Les cartes en ligne (Project '44, le journal de George Kellett à Wakefield) reposent sur la même donnée : une date, un lieu, un mot.

La saisie est donc une **liste de dates et de lieux**, collée telle quelle. Les fichiers de carte (GPX, KML, KMZ, GeoJSON) et de tableur (CSV) entrent aussi.

## Choix

- **Deux genres d'enregistrements de plus** : `place` (où est un nom de lieu) et `journey` (une personne, un titre, des étapes). Une version plus ancienne d'Hestia ne les connaît pas : avancer le sous-module d'Alvéa après cette version.
- **Un lieu par nom.** « Berry-au-Bac (02) » n'est cherché et corrigé qu'une fois, pour tout l'arbre. Deux appareils qui le cherchent écrivent le même enregistrement.
- **La vie d'une personne est un parcours** calculé depuis sa fiche : rien à saisir.
- **MapLibre**, chargé à l'ouverture de la carte.
- **Services gratuits, sans clé ni compte** (vérifiés le 23 décembre 2026) :
  - fond actuel : OpenFreeMap, sans limite annoncée, service rendu « tel quel » ;
  - cartes anciennes : IGN, Géoplateforme (vers 1950, état-major, Cassini, front du 15 novembre 1914) ;
  - recherche des lieux : IGN pour la France (communes, hameaux, forts…), GeoNames par Open-Meteo pour le reste.
  - Écartés : Nominatim public (ses règles excluent cet usage), Photon (injoignable lors des essais).
- **Accord d'abord.** Avant, la carte est le contour des pays (Natural Earth), livré avec l'app. Après, seuls partent les noms de lieux et la zone affichée.
- **Hors ligne** : les parties de carte déjà vues sont gardées par le service worker.

## Limites

- Entre deux étapes, le tracé est une ligne droite : le chemin réel n'est pas connu.
- Les frontières sont celles d'aujourd'hui, sauf sur les cartes anciennes.
- Un GEDCOM n'a pas de parcours : il sort en note, dans une forme qu'Hestia relit par « Coller une liste ». Les coordonnées des lieux, elles, entrent et sortent (`MAP`).
- La page pour la famille pèse environ 2,6 Mo de plus.
