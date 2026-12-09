[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | **Français** | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

Un outil de modélisation 3D et de composition de scènes léger et prêt à l'emploi. Glissez des assets de base, ajustez les paramètres et assemblez modèles et scènes 3D en quelques minutes, puis exportez aux formats standards.

## Démo en ligne

[https://www.snap3d.top](https://www.snap3d.top)

## Aperçu de l'interface

### Types de projet

- **Scène générale** (m): produits, installations, expressions conceptuelles
- **Présentation d'électroménager** (cm): fiches produit, visuels e-commerce
- **Aménagement d'espace** (m): espaces résidentiels et commerciaux
- **Pièces industrielles** (mm): fixations, engrenages, roulements

Lors de la création d'un projet, vous choisissez un type ; l'éditeur initialise l'unité, la caméra par défaut, les matériaux et environnements disponibles, les catégories d'assets et les limites de scène (nombre de nœuds, de triangles, de lumières avec ombres).

### Disposition de l'éditeur

![Disposition de l'éditeur Snap3D](../images/fr-FR/editor-layout.png)

L'éditeur est un espace de travail mono-page : la barre de projet et d'actions en haut, la bibliothèque d'assets à gauche, le canvas 3D et sa barre d'outils de vue au centre, le dock hiérarchie et inspecteur à droite, et la barre d'état en bas. Les séparateurs entre Hiérarchie et Inspecteur, ainsi qu'entre le canvas et le dock, sont redimensionnables.

### Description des zones

- **Barre supérieure** (haut de page): nom du projet et retour à gauche ; état de sauvegarde au centre ; annuler / rétablir, historique des versions, enregistrer, publier / partager, menu d'export et avatar du compte à droite.
- **Bibliothèque d'assets** (gauche): panneau à une colonne avec les onglets Géométrie, Assets, Matériaux et Scène, plus une recherche commune ; cliquez ou glissez pour ajouter des objets ; s'ouvre sur Matériaux par défaut.
- **Canvas 3D** (centre): navigation, sélection, aperçu du point de dépôt et poignées de transformation simple / multiple ; bouton pour replier le dock droit en haut à droite.
- **Barre d'outils de vue** (haut du canvas): déplacer / pivoter / mettre à l'échelle, espace monde / local, magnétisme, grille, focus sur la sélection, ainsi que les boutons aligner, répartir, grouper / dégrouper.
- **Dock droit** (droite): hiérarchie à gauche et inspecteur à droite, chacun repliable ; la hiérarchie gère les relations parent-enfant, la visibilité et le verrouillage, l'inspecteur modifie les transformations, paramètres de géométrie, matériaux, lumières, caméras et environnement.
- **Barre d'état** (bas de page): utilisateur actuel à gauche, copyright au centre, nombre d'objets / triangles, rev du projet et aide des raccourcis à droite.

## Édition d'objets

### Alignement

![Exemple d'alignement](../images/fr-FR/align.png)

Avec au moins deux nœuds racine non verrouillés sélectionnés, utilisez les boutons d'alignement de la barre d'outils pour amener un bord de chaque élément du même côté des limites de la sélection : gauche / droite sur X, bas / haut sur Y, arrière / avant sur Z.

### Répartition

![Exemple de répartition](../images/fr-FR/distribute.png)

Avec au moins trois éléments sélectionnés, utilisez « Espacement horizontal » (X) ou « Espacement vertical » (Y) : les éléments sont triés par centre actuel, les centres du premier et du dernier restent fixes, et les centres intermédiaires sont insérés uniformément pour égaliser l'espacement.

## Aperçus de projet

La publication / le partage crée un instantané immuable consultable dans le navigateur via un lien, sans connexion.

- **Vélo**: [Ouvrir l'aperçu](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Ventilateur**: [Ouvrir l'aperçu](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Démarrage

Node.js ≥ 22.23.4 et pnpm 12 requis.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## Scripts

```bash
pnpm dev           # Lance les trois applications en parallèle
pnpm build         # Compile tout le workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Tests unitaires
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Base de données et Storage :

```bash
pnpm db:bootstrap  # Migration + seed + Storage (idempotent)
pnpm db:generate   # Génère les migrations depuis le schéma
pnpm db:migrate    # Exécute les migrations + RLS / guards
pnpm db:seed       # Rôles (utilisateurs inclus), super admin et données métier (3 types / 16 matériaux / 5 environnements / 36 assets)
pnpm db:storage    # Crée les buckets covers / thumbnails / textures et vérifie la lecture/écriture
pnpm db:backup     # Sauvegarde avec pg_dump et répète une restauration dans une base temporaire
pnpm db:reset      # Réinitialise les schémas public / drizzle (développement uniquement)
```

## Contact

- E-mail : [whoitao@163.com](mailto:whoitao@163.com)
- WeChat : [whoitao](https://weixin.qq.com/whoitao)

## Licence

Publié sous licence [GNU AGPL v3](LICENSE).
&copy; [whoitao](https://whoitao.top)
