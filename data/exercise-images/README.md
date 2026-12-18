# Anatomische Übungsbilder v1

909 sichtbare Übungen haben je ein Detailbild und eine Vorschau. Keine Katalog-ID fehlt. Eigene Übungen ohne Zuordnung behalten das Piktogramm. Die fünf zusammengeführten IDs verwenden das kanonische Bild.

- b8915636f48fc30846d7c4c832dd2efc983bc220 liefert beide Ansichten für barbell_bench_press und pull_up. Nur diese beiden Detailbilder zeigen Start und Ende. Die übrigen 907 IDs in image-ids.ts haben Einzelansichten.
- spotter-180skhgij-spotter-72d6.vercel.app lieferte aus /catalog/exercises/ für alle 909 IDs die Dateien <id>.webp und <id>-thumb.webp.
- spotter-gp43mr7k9-spotter-72d6.vercel.app und spotter-hghfp7g0d-spotter-72d6.vercel.app lieferten aus /anatomy/ 110 transparente Übungsmotive und 19 allgemeine Motive. 108 transparente Motive haben Vorrang vor den Einzelansichten mit schwarzem Hintergrund. Zwei weitere Einträge der gekürzten Verzeichnisliste konnten keiner Datei zugeordnet werden.

Die aktiven Originaldateien liegen unter public/exercises/v1. Das Archiv enthält die übrigen Originale aus /anatomy/ sowie in detail und thumb die nicht verwendeten Katalogvarianten. Die App färbt Grün per SVG-Filter rot und blendet bei schwarzen Hintergründen sehr dunkle Pixel aus. Dabei können auch schwarze Gerätekanten transparent werden.

approved.json enthält unabhängige SHA-256-Prüfsummen für alle 1951 Dateien. Änderungen nur nach Freigabe und mit neuer Pfadversion. Der Build prüft Bildbestand und Zuordnung vor Next.js. Die historischen Prompts sind keine Bildquelle.
