# Hestia

Des arbres généalogiques sur un tableau infini. On ajoute les personnes et leurs liens, l'arbre se range tout seul. Un clic sur une personne, un mariage ou une filiation ouvre sa fiche, avec ses dates, ses lieux et ses documents : notes, photos, captures d'écran collées, PDF, liens. On peut aussi poser des notes et des images directement sur le tableau, et ranger le tout dans des dossiers, sur le tableau comme dans une fiche.

Les cartes se déplacent à la main, seules ou avec leur branche, sans perdre le rangement automatique.

Plusieurs arbres peuvent être **réunis** : Hestia les montre comme un seul, reliés par les personnes qu'ils ont en commun, et chacun reste à part. Pratique quand un côté de la famille vient d'ailleurs (MyHeritage, Geneanet…).

Les archives se lisent **dans** Hestia : un navigateur intégré (application Windows et Android), des registres ouverts côte à côte, les pages déjà vues, un morceau découpé qui va dans la fiche de la personne, et la liste des recensements où la chercher.

Une carte situe les naissances, les mariages et les décès, et montre le parcours d'un ancêtre jour après jour : une guerre, une traversée… Le tracé en pointillé se remplit avec la barre du temps, sur un fond d'aujourd'hui ou sur une carte ancienne. Les étapes se collent sous forme de liste (« 22 août 1914 : Leernes (Belgique) »), ou viennent d'un fichier (CSV, GPX, KML, GeoJSON).

Hestia marche seule, et dans [Alvéa](https://github.com/KikitoBk/Alvea), qui l'embarque comme sous-module git : l'arbre y est sauvegardé sur le compte, synchronisé entre appareils et partageable.

## Où sont les données

Sur le site d'Hestia : dans le navigateur, sur l'appareil. L'arbre n'est envoyé nulle part, et rien ne doit être mis dans ce dépôt, qui est public. Menu de l'arbre → « Sauvegarder dans Alvéa » le confie à Alvéa.

La carte détaillée demande un accord : elle interroge OpenFreeMap, l'IGN et Open-Meteo, qui reçoivent des noms de lieux et la zone affichée, jamais les personnes. Sans accord ou sans réseau, Hestia dessine le contour des pays.

- **Sauvegarder dans un fichier** : un `.hestia` avec l'arbre et tous les originaux, à garder en lieu sûr ou à ouvrir sur un autre appareil.
- **Partager à la famille** : une page HTML autonome, en lecture seule, qui s'ouvre sans connexion.
- **GEDCOM** : import (`.ged`, ou `.zip` avec les photos) et export, pour échanger avec Geneanet, Heredis, MyHeritage…

## Développer

```bash
pnpm install
pnpm --filter @hestia/web viewer   # la page pour la famille, une fois
pnpm dev
pnpm test
pnpm typecheck
pnpm e2e                           # CHROME_PATH=… pour utiliser un Chrome existant
```

Mise en ligne : chaque envoi sur `main` publie l'app, une fois GitHub Pages activé (Settings → Pages → Source : GitHub Actions).
