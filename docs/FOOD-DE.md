# Lebensmittelkatalog Deutschland

Am 13.12.2026 bestätigte Supabase 204.104 unterschiedliche Barcodes mit Energie, Eiweiß, Kohlenhydraten und Fett. 77.158 hatten zusätzlich eine Portion. Die Zahl umfasst aktualisierte und neu angelegte OFF-Produkte. Sie enthält keine privaten Einträge oder separaten Restaurantgerichte. Eine GTIN bezeichnet eine Verpackungsvariante. Das Verkaufsland Deutschland in Open Food Facts ist kein aktueller Bestandsnachweis.

Der Export stammt von https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz und steht gefiltert unter /catalog/off-de.jsonl.gz bereit. Lizenz und Feldbeschreibung stehen unter /catalog/README.txt. Angaben sind ungeprüfte Communitydaten. Bei fehlender Mengenangabe bleibt die OFF-Basis 100 g, Flüssigkeiten werden am Packungstext erkannt. Fehlende Portionen werden nicht erfunden.

Die geplante Aktualisierung läuft dienstags um 03:27 UTC über GitHub Actions. Sie benötigt Schreibrechte für den Katalog auf main und das angebundene Vercel-Deployment. Nach dem Next-Build synchronisiert scripts/sync-off.mjs im Produktionsprojekt die Datei in Batches. Gleiche Dateiprüfsummen werden übersprungen. Alte Barcodes bleiben zur Erhaltung von Verknüpfungen erhalten. Die SQL-Migrationen enthalten die Funktionen und Quellen für die separat gepflegten Restaurantgerichte. Diese werden nicht automatisch aus OFF aktualisiert.

Kontrolle in Supabase

```sql
select off_snapshot,count(distinct barcode),count(off_serving),max(fetched_at)
from public.foods where owner_id is null and off_snapshot is not null
group by off_snapshot order by max(fetched_at) desc;
```

Der zweite Datenbank-Testlauf unter der Rolle authenticated ergab für ESN 19,72 ms, protein shake 4,38 ms, milch 32,84 ms, protien 139,98 ms und more nutrition 3,63 ms. Die EAN-Suche 7622210449283 dauerte 0,35 ms. Der erste Lauf nach der Indexumstellung erreichte bis zu 1,95 s. Einzelmessungen ohne Netzwerk und UI.
