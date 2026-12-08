-- Essen per Sprache/Text erfassen: Analyse einer Beschreibung statt eines Fotos.
-- Nur additive Änderung: neue Art 'text' im Scan-Protokoll (kein Bild, keine Tonaufnahme).
-- Gespeichert wird wie bisher nur das Ergebnis (erkannte Lebensmittel, Mengen, Kosten), nicht der Text.
alter table public.meal_scans drop constraint if exists meal_scans_kind_check;
alter table public.meal_scans add constraint meal_scans_kind_check check (kind in ('photo','correction','text'));
comment on table public.meal_scans is 'KI-Erfassung (Foto oder gesprochene/getippte Beschreibung): ein Eintrag je Analyse. Keine Bilder, keine Tonaufnahmen. Schreiben nur serverseitig.';
