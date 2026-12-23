# Hestia

Des arbres généalogiques sur un tableau infini. On ajoute les personnes et leurs liens, l'arbre se range tout seul. Un clic sur une personne, un mariage ou une filiation ouvre sa fiche, avec ses dates, ses lieux et ses documents : notes, photos, captures d'écran collées, PDF, liens. On peut aussi poser des notes et des images directement sur le tableau, et ranger le tout dans des dossiers, sur le tableau comme dans une fiche.

Hestia marche seule, et dans [Alvéa](https://github.com/KikitoBk/Alvea), qui l'embarque comme sous-module git : l'arbre y est sauvegardé sur le compte, synchronisé entre appareils et partageable.

## Où sont les données

Sur le site d'Hestia : dans le navigateur, sur l'appareil. Rien n'est envoyé nulle part, et rien ne doit être mis dans ce dépôt, qui est public. Menu de l'arbre → « Sauvegarder dans Alvéa » le confie à Alvéa.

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
