[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | **Deutsch** | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

Ein sofort einsatzbereites, leichtgewichtiges Werkzeug für 3D-Modellierung und Szenenkomposition. Ziehen Sie Basis-Assets hinein, passen Sie Parameter an und stellen Sie 3D-Modelle und Szenen in Minuten zusammen; anschließend exportieren Sie in Standardformate.

## Live-Demo

[https://www.snap3d.top](https://www.snap3d.top)

## Schnittstellenübersicht

### Projekttypen

- **Allgemeine Szene** (m): Produkte, Installationen, Konzeptarbeit
- **Hausgeräte-Showcase** (cm): Produktdetails, E-Commerce-Hauptbilder
- **Raumgestaltung** (m): Wohn- und Geschäftsräume
- **Industrieteile** (mm): Befestigungselemente, Zahnräder, Lager

Beim Erstellen eines Projekts wählen Sie einen Typ; der Editor initialisiert Einheit, Standardkamera, verfügbare Materialien und Umgebungen, Asset-Kategorien und Szenenlimits (Knoten-, Dreiecks-, Schattenlichtanzahl) für diesen Typ.

### Editor-Layout

![Editor-Layout von Snap3D](../images/de-DE/editor-layout.png)

Der Editor ist ein einseitiger Arbeitsbereich: Projekt- und Aktionsleiste oben, Asset-Bibliothek links, 3D-Canvas mit Ansichts-Symbolleiste in der Mitte, Hierarchie- und Inspektor-Dock rechts und Statusleiste unten. Die Trenner zwischen Hierarchie und Inspektor sowie zwischen Canvas und Dock sind ziehbar.

### Bereichsübersicht

- **Obere Leiste** (Seitenanfang): Projektname und Zurück links; Speicherstatus mittig; Rückgängig / Wiederholen, Versionsverlauf, Speichern, Veröffentlichen / Teilen, Exportmenü und Konto-Avatar rechts.
- **Asset-Bibliothek** (links): einspaltiges Panel mit den Tabs Geometrie, Assets, Materialien und Szene sowie einer gemeinsamen Suche; per Klick oder Ziehen Objekte hinzufügen; standardmäßig Materialien.
- **3D-Canvas** (Mitte): Navigation, Auswahl, Drop-Vorschau und Transformationsgriffe für Einzel- / Mehrfachauswahl; Einklappen des rechten Docks oben rechts.
- **Ansichts-Symbolleiste** (oben im Canvas): Verschieben / Drehen / Skalieren, Welt- / Lokalkoordinaten, Einrasten, Raster, Auswahl fokussieren sowie Ausrichten, Verteilen, Gruppieren / Auflösen.
- **Rechtes Dock** (rechts): Hierarchie links, Inspektor rechts, jeweils einklappbar; die Hierarchie verwaltet Eltern-Kind-Beziehungen, Sichtbarkeit und Sperren, der Inspektor bearbeitet Transformationen, Geometrieparameter, Materialien, Lichter, Kameras und Umgebung.
- **Statusleiste** (Seitenende): aktueller Benutzer links, Copyright mittig, Objekt- / Dreiecksanzahl, Projekt-rev und Tastenkürzel-Hilfe rechts.

## Objekteditierung

### Ausrichten

![Beispiel für Ausrichten](../images/de-DE/align.png)

Mit mindestens zwei nicht gesperrten Objekten der obersten Ebene wählen Sie die Ausrichten-Schaltflächen, um eine Kante jedes Elements an dieselbe Seite der Auswahlgrenzen zu bringen: links / rechts auf X, unten / oben auf Y, hinten / vorn auf Z.

### Verteilen

![Beispiel für Verteilen](../images/de-DE/distribute.png)

Bei mindestens drei ausgewählten Elementen „Horizontaler Abstand“ (X) oder „Vertikaler Abstand“ (Y) verwenden: Elemente werden nach aktuellem Mittelpunkt sortiert, die Mittelpunkte des ersten und letzten bleiben fixiert, die übrigen werden gleichmäßig eingefügt.

## Projektvorschauen

Veröffentlichen / Teilen erzeugt einen unveränderlichen Snapshot, der über einen Link im Browser angesehen werden kann, ohne Anmeldung.

- **Fahrrad**: [Vorschau öffnen](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Ventilator**: [Vorschau öffnen](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Erste Schritte

Node.js ≥ 22.23.4 und pnpm 12 erforderlich.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## Skripte

```bash
pnpm dev           # Startet alle drei Apps parallel
pnpm build         # Baut den gesamten Workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Unit-Tests
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Datenbank und Storage:

```bash
pnpm db:bootstrap  # Migration + Seed + Storage (idempotent)
pnpm db:generate   # Migrationen aus dem Schema generieren
pnpm db:migrate    # Migrationen + RLS / Guards ausführen
pnpm db:seed       # Rollen (inkl. normaler Nutzer), Super-Admin und Geschäftsdaten (3 Typen / 16 Materialien / 5 Umgebungen / 36 Assets)
pnpm db:storage    # Buckets covers / thumbnails / textures anlegen und Lesen/Schreiben prüfen
pnpm db:backup     # Mit pg_dump sichern und Wiederherstellung in eine temporäre DB proben
pnpm db:reset      # public- / drizzle-Schema zurücksetzen (nur Entwicklung)
```

## Kontakt

- E-Mail: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## Lizenz

Veröffentlicht unter der [GNU AGPL v3](LICENSE)-Lizenz.
&copy; [whoitao](https://whoitao.top)
