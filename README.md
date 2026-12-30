<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/banner-dark.svg">
    <img src="assets/logo/banner.svg" alt="Room Climate Card" width="520">
  </picture>
</p>

# Room Climate Card

Eine schlanke Home-Assistant-Karte für das Raumklima: Temperatur und Feuchte je Raum, als Ringe oder kompakt mit bis zu 8 Räumen je Zeile. Ein Punkt auf der Skala zeigt, ob der Raum im Komfortbereich liegt. Antippen zeigt den Verlauf.

<img src="docs/vorschau.png" width="100%" alt="Vorschau hell und dunkel">

## Funktionen

- Zwei Darstellungen, für Favoriten und übrige Räume getrennt wählbar: Ringe (außen Temperatur, innen Feuchte, mit weichen Farbübergängen) und kompakt (Name, beide Werte nebeneinander, zwei Mini-Skalen mit weichen Farbübergängen; jede zweite Zeile gespiegelt)
- Drei Farben je Wert: Temperatur blau (zu kalt), grün (gut), rot (zu warm); Feuchte grau (zu trocken), petrol (gut), hellrot (zu feucht); je Karte oder Raum abschaltbar
- Komfortbereich für alle Räume einstellbar und je Raum überschreibbar
- Kopfzeile mit Titel, einzeiliger Zusammenfassung (Inhalt wählbar) und zwei Balken mit Min, Ø und Max, Räume dafür wählbar; Antippen klappt nichts, die Favoriten oder alles darunter
- Favoriten mit eigener Reihenfolge in eigener Zeile ganz oben oder oben in ihrem Stockwerk; die Leiste „Alle Räume“ klappt den Rest
- Stockwerke aus Home Assistant (Bereich → Etage), je Raum überschreibbar: fortlaufend in der Reihe mit Rahmen, untereinander oder ganz ohne Gruppierung; auf- und zuklappbar, der Zustand wird je Gerät gemerkt
- Kurzname je Raum mit selbst gesetztem Zeilenumbruch
- Batteriewarnung zuschaltbar
- Verlauf im Pop-up mit Temperatur und Feuchte in zwei Diagrammen mit eigener Skala, geglättet, der Komfortbereich ist hinterlegt; Zeitraum 1 Monat, 7 Tage, 1 Tag, 1 Stunde oder frei (Schnellauswahl von heute bis letzter Monat, Kalender mit Beginn und Ende, Uhrzeiten; mit Pfeilen weiterblättern; ältere Zeiträume aus der Langzeitstatistik)
- Symbol der Kopfzeile aus den [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons)
- Grafischer Editor mit Übernahme der Räume aus Home Assistant

## Installation über den Marketplace

Ab Home Assistant 2026.11 (vorher HACS):

1. Einstellungen → Marketplace → „Über Link hinzufügen“
2. Repository: `https://github.com/LinnFidelius/room-climate-card`, Typ: Dashboard
3. „Room Climate Card“ installieren und die App neu laden
4. Karte hinzufügen → „Room Climate“

Mit HACS vor 2026.11 genauso über „Benutzerdefinierte Repositories“.

## Updates

Neue Versionen erscheinen als GitHub-Release. Der Marketplace zeigt sie als Update an; nach dem Aktualisieren die App bzw. den Browser neu laden.

Ab 2.0.0 ist die Karte verschlankt. Entfallen sind die Darstellung „Felder“, Schimmelindikator und Taupunkt, Zwischenfarben und Toleranzen, Symbole je Raum und Stockwerk, eigene Rahmen-, Akzent- und Hervorhebungsfarben. Alte Einstellungen dazu werden ignoriert und stören nicht. Wer sie braucht, bleibt bei 1.6.0; der letzte volle Stand liegt im Zweig `fallback-voll`.

## Schnellstart

Im Karteneditor unter „Räume“ auf „Räume aus Home Assistant übernehmen“ tippen und danach Namen, Symbole und Reihenfolge anpassen. Alternativ per YAML:

```yaml
type: custom:room-climate-card
name: Raumklima
design: kompakt               # Darstellung aller Räume
columns: 8
fav_design: ringe             # Favoriten als Ringe
fav_cols: 4
floors_on: false              # ohne Stockwerke
rooms:
  - name: Terrasse
    floor: Außen
    color_mode: 'off'         # draußen ohne Farben
    temperature: sensor.terrasse_temperatur
    humidity: sensor.terrasse_luftfeuchtigkeit
  - name: Wohnzimmer
    short: Wohn|zimmer        # | setzt den Umbruch
    area: wohnzimmer          # Stockwerk kommt aus Home Assistant
    favorite: true
    temp_min: 20
    temp_max: 23
    temperature: sensor.wohnzimmer_temperatur
    humidity: sensor.wohnzimmer_luftfeuchtigkeit
    battery: sensor.wohnzimmer_batterie
```

## Alle Optionen

| Option | Standard | Beschreibung |
|---|---|---|
| `name` | – | Titel; leer = ohne Titel |
| `design` | `ringe` | Darstellung: `ringe` (außen Temperatur, innen Feuchte) oder `kompakt` (Kachel mit zwei Mini-Skalen) |
| `compact_bars` | `true` | nur bei `kompakt`: Mini-Skalen anzeigen; `false` = nur Zahlen, orange außerhalb des Komfortbereichs |
| `columns` | `4` | Räume je Zeile (1 bis 8) |
| `floors_on` | `true` | nach Stockwerken gruppieren; `false` = alle Räume in einem Raster |
| `show_range` | `true` | Balken rechts in der Kopfzeile: je einer für Temperatur und Feuchte mit Min, Ø und Max |
| `range_rooms` | – | Räume für Balken und Ø der Kopfzeile (Temperatursensor bzw. Bereich); leer = alle Räume mit Farben |
| `range_split`, `range_rooms_h` | `false`, – | Feuchte mit eigener Raumauswahl |
| `head_tap` | `all` | Antippen der Kopfzeile: `all` (nur Kopfzeile stehen lassen), `favs` (Favoritenbereich auf/zu) oder `none` |
| `show_summary` | `true` | Zusammenfassung in der Kopfzeile |
| `summary` | `[temp, hum, out]` | Inhalt der Zusammenfassung: `rooms` (Räume aus `summary_rooms`), `temp` (Ø Temperatur), `hum` (Ø Feuchte), `range` (Temperatur von bis), `hum_max` (höchste Feuchte), `out` (Räume außerhalb des Komfortbereichs), `bat` (Batterie schwach) |
| `summary_rooms` | – | bis zu 4 Räume für die Zusammenfassung, angegeben über ihren Temperatursensor (bzw. Bereich) |
| `show_info` | `true` | Info-Symbol mit Farberklärung |
| `head_icon`, `head_icon_style` | `shi:temperatursensor` | Symbol der Kopfzeile und seine Form |
| `show_icons` | `true` | Symbol in der Kopfzeile |
| `floor_layout` | `flow` | `flow` (fortlaufend in der Reihe mit Rahmen je Stockwerk) oder `stacked` (untereinander) |
| `floor_join` | `true` | Rahmen eines Stockwerks über mehrere Zeilen verbinden |
| `floor_fold` | `true` | Antippen des Stockwerknamens klappt auf und zu |
| `floor_summary` | `true` | Durchschnitt beim Stockwerk |
| `fav_place` | `top` | Favoriten `top` (eigener Bereich unter der Kopfzeile) oder `floor` (oben in ihrem Stockwerk) |
| `fav_design` | – | Darstellung des Favoritenbereichs (`ringe`, `kompakt`); leer = wie Karte |
| `fav_order` | – | Reihenfolge der Favoriten in ihrer Zeile, angegeben über den Temperatursensor (bzw. Bereich); leer = wie die Räume |
| `fav_cols` | `0` | Räume je Zeile im Favoritenbereich (1 bis 8); 0 = wie Karte |
| `fav_floor_keep` | `true` | bei `floor`: sichtbare Favoriten auch bei zugeklapptem Stockwerk zeigen |
| `highlight` | `false` | nur bei `kompakt`: Favoriten zwischen den anderen Räumen umrahmen (nie in der Favoritenzeile) |
| `color_mode` | `on` | `on` oder `off` (keine Farben) |
| `fields` | `[temperature, humidity]` | Angezeigte Werte: `temperature`, `humidity`, `battery` |
| `history_hours` | `24` | Zeitraum, mit dem das Verlauf-Pop-up startet |
| `tap_action` | `popup` | `popup` (Verlauf), `more-info` (Details von Home Assistant) oder `none` |
| `comfort` | – | `temp_min` 19, `temp_max` 24 (°C), `hum_min` 40, `hum_max` 60 (%) |
| `battery_warn` | `20` | Batteriewarnung unter diesem Wert (%) |
| `floors` | – | Liste mit `name` (wie bei `rooms.floor`), `label` (Anzeigename), `cols` (Räume je Zeile 1 bis 8), `lead: start` (unvollständige Zeile oben rechts), `right: true` (letzte Zeile rechtsbündig), `new_row: true` (in neuer Zeile beginnen); legt die Reihenfolge fest. Ohne Liste sortiert die Karte nach Etagenhöhe aus Home Assistant, oberstes Stockwerk zuerst |
| `rooms` | – | Liste der Räume, siehe unten |

Je Raum (`rooms`):

| Option | Beschreibung |
|---|---|
| `name` | Anzeigename (sonst Name des Bereichs) |
| `short` | Kurzname nur in der Karte (Ringe, kompakt), z. B. `HWR`; `\|` setzt den Zeilenumbruch selbst (`Hauswirt\|schaftsraum`) |
| `area` | Bereich in Home Assistant; liefert das Stockwerk |
| `floor` | Stockwerk, überschreibt den Bereich (z. B. `Außen`) |
| `favorite` | `true` = Favorit |
| `fav_keep` | `false` = nicht im Favoritenbereich bzw. zugeklappt nicht sichtbar |
| `temperature`, `humidity`, `battery` | Sensoren des Raums; alle optional außer mindestens einem |
| `fields` | Angezeigte Werte nur für diesen Raum (`temperature`, `humidity`, `battery`) |
| `color_mode` | `off` = keine Farben für diesen Raum |
| `temp_min`, `temp_max`, `hum_min`, `hum_max` | Komfortbereich nur für diesen Raum |

## Weitere Karten dieser Reihe

- [Shutter Plan](https://github.com/LinnFidelius/shutter-plan): Rollläden nach Sonne und Zeitfenster
- [Plug Card](https://github.com/LinnFidelius/plug-card): Steckdosen mit Leistung, Schalter und Verlauf
- [Energiefluss Card](https://github.com/LinnFidelius/energiefluss-card): Energiefluss im Stil der SMA-App
- [Server Card](https://github.com/LinnFidelius/server-card): Hypervisor und NAS auf einen Blick
- [Update Card](https://github.com/LinnFidelius/update-card): Updates der Karten mit einem Knopf
- [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons): Symbole und Icons im einheitlichen Stil

## Hinweise

- Code und Texte dieses Projekts wurden mit Claude (KI von Anthropic) erstellt und vom Betreiber des Repositorys geprüft und getestet.
- Privates Hobbyprojekt ohne Gewähr und ohne Support-Zusage. Nutzung auf eigene Verantwortung.
- Kein offizielles Home-Assistant-Projekt und mit keinem Hersteller verbunden.
- Die Karte liest Werte und den Verlauf aus Home Assistant und sendet keine Daten nach außen.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
