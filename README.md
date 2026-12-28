<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/banner-dark.svg">
    <img src="assets/logo/banner.svg" alt="Room Climate Card" width="520">
  </picture>
</p>

# Room Climate Card

Eine Home-Assistant-Karte für das Raumklima: Temperatur und Feuchte je Raum, nach Stockwerken gruppiert, mit Farbe nach Komfortbereich oder Temperaturverlauf. Antippen eines Raums zeigt den Verlauf. Optional kommen Schimmelindikator, Taupunkt und eine Batteriewarnung dazu.

<img src="docs/vorschau.png" width="100%" alt="Vorschau hell und dunkel">

Breite Ansicht mit Favoriten oben und Stockwerken fortlaufend in der Reihe:

<img src="docs/vorschau-breit.png" width="100%" alt="Breite Ansicht mit 5 Kacheln je Zeile">

<img src="docs/vorschau-liste.png" width="48%" alt="Stockwerke untereinander"> <img src="docs/vorschau-editor.png" width="48%" alt="Editor mit Symbolauswahl">

## Funktionen

- Felder je Zeile 1 bis 6: bei 1 oder 2 flache Zeilen, ab 3 Kacheln; die gewählte Zahl gilt auch am Handy, schmale Felder werden kompakter (nur wenn gar kein Platz ist, werden es weniger)
- Stockwerke fortlaufend in der Reihe (Standard): ein Stockwerk setzt die Reihe des vorigen fort, jedes behält einen eigenen Rahmen mit Namen und Durchschnitt; Teile über mehrere Zeilen werden zu einem Rahmen verbunden; Rahmenfarben wechselnd oder einheitlich; wahlweise Stockwerke untereinander in voller Breite
- Je Stockwerk einstellbar: Reihenfolge, Anzeigename, Felder je Zeile, Rahmenfarbe (per Namen), unvollständige Zeile unten oder oben rechts, letzte Zeile links- oder rechtsbündig, Beginn in neuer Zeile, Symbol neben dem Namen
- Stockwerke auf-/zuklappbar, zugeklappt bleibt ein Feld mit dem Durchschnitt; der Zustand wird je Gerät gemerkt
- Favoriten (farbig hervorgehoben, Farbe und Stärke einstellbar): ganz oben in einem eigenen Bereich mit eigener Zahl Felder je Zeile oder oben in ihrem Stockwerk; je Favorit wählbar, ob er im Favoritenbereich steht bzw. zugeklappt sichtbar bleibt; die Leiste „Alle Räume“ klappt dann die Stockwerke
- Kopfzeile mit Symbol, Titel und Zusammenfassung, Inhalt wählbar und immer einzeilig (bis zu 4 ausgewählte Räume mit ihren Werten, Ø Temperatur, Ø Feuchte, Temperatur von bis, höchste Feuchte, Räume außerhalb des Komfortbereichs, Batterie schwach); Antippen klappt wahlweise nichts, nur die Favoriten oder alles darunter
- Stockwerke kommen aus Home Assistant (Bereich → Etage), lassen sich aber je Raum überschreiben; Räume ohne Etage (z. B. Terrasse) sammeln sich unter „Außen“
- Standardwerte Temperatur und Feuchte; je Karte und je Raum zuschaltbar: Schimmelindikator, Taupunkt (aus Temperatur und Feuchte berechnet) und Batterie (Warnsymbol erst unter einer einstellbaren Schwelle)
- Symbole aus den [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons) (ab 1.6.0) in sieben Formen: 3D, 3D mit Sockel, 2D, 2D mit Sockel, Icon, Icon mit Sockel, Linie; Form für die Karte und je Raum bzw. Stockwerk wählbar, die Auswahl zeigt je Form einen eigenen Reiter; ohne Auswahl passend zum Raumnamen; abschaltbar
- Drei Darstellungen, für Favoriten und übrige Räume getrennt wählbar: Felder, Ringe (außen Temperatur, innen Feuchte, beide in Abschnitten) und kompakt (bis 8 je Zeile, Farbe direkt in den Zahlen)
- Zwei Balken in der Kopfzeile mit Min, Ø und Max für Temperatur und Feuchte, Räume dafür wählbar
- Kurzname je Raum mit selbst gesetztem Zeilenumbruch
- Dezent als Standard: neutrale Felder, ein farbiger Streifen an Temperatur und Feuchte zeigt den Zustand (Temperatur: grün im Komfortbereich, gelb knapp darüber, rot deutlich zu warm, petrol knapp und blau deutlich zu kalt; Feuchte: hellblau im Komfortbereich, orange knapp und rot deutlich zu feucht, grau zu trocken)
- Farblogik wählbar, auch je Raum: Streifen, Komfortbereich oder Farbverlauf (jeweils mit farbigem Feld) oder keine Farben
- Komfortbereich, Toleranzen und Schwellen für alle Räume einstellbar und je Raum überschreibbar
- Verlauf im Pop-up mit Temperatur und Feuchte auf eigenen Achsen, Zeitraum 6 h, 24 h, 3 Tage oder 7 Tage; Tippen oder Ziehen im Diagramm zeigt die Werte an dieser Stelle
- Info-Symbol erklärt die Farben, ohne dass Erklärtexte fest in der Karte stehen
- Ruhige Darstellung: Werte werden an Ort und Stelle aktualisiert, Antippen beim Scrollen öffnet nichts
- Grafischer Editor wie bei Shutter Plan: Reiter (Räume, Stockwerke, Werte, Anzeige), aufklappbare Gruppen mit Zusammenfassung und (i)-Erklärungen, Listen mit Griff zum Verschieben, Entfernen mit Rückgängig, Farbauswahl aus der Palette, Stärke per Slider oder Zahl, Entitätssuche von Home Assistant und Übernahme der Räume aus Home Assistant

## Installation über den Marketplace

Ab Home Assistant 2026.11 (vorher HACS):

1. Einstellungen → Marketplace → „Über Link hinzufügen“
2. Repository: `https://github.com/LinnFidelius/room-climate-card`, Typ: Dashboard
3. „Room Climate Card“ installieren und die App neu laden
4. Karte hinzufügen → „Room Climate“

Mit HACS vor 2026.11 genauso über „Benutzerdefinierte Repositories“.

## Updates

Neue Versionen erscheinen als GitHub-Release. Der Marketplace zeigt sie als Update an; nach dem Aktualisieren die App bzw. den Browser neu laden.

Ab 1.4.0 entfallen `layout` (eine Liste wird zu flachen Zeilen) und `floors.width` (ersetzt durch `cols`); ältere Einstellungen funktionieren weiter und werden beim nächsten Speichern im Editor umgestellt.

## Schnellstart

Im Karteneditor unter „Räume“ auf „Räume aus Home Assistant übernehmen“ tippen und danach Namen, Symbole und Reihenfolge anpassen. Alternativ per YAML:

```yaml
type: custom:room-climate-card
name: Raumklima
fields: [temperature, humidity, mold, battery]
floor_layout: flow           # stacked = Stockwerke untereinander
columns: 3
fav_place: top
floors:
  - { name: Außen, cols: 3 }
  - { name: OG }
  - { name: EG, color: '#C6E0B4' }
  - { name: Keller, new_row: true, right: true }
rooms:
  - name: Terrasse
    floor: Außen
    icon: shi:terrasse
    color_mode: off           # draußen sind Komfortbereiche nicht sinnvoll
    hum_min: 0
    hum_max: 100
    temperature: sensor.terrasse_temperatur
    humidity: sensor.terrasse_luftfeuchtigkeit
  - name: Wohnzimmer
    area: wohnzimmer          # Stockwerk kommt aus Home Assistant
    icon: shi:sofa
    icon_style: 2d            # Form nur für diesen Raum
    favorite: true
    temp_min: 20
    temp_max: 23
    temperature: sensor.wohnzimmer_temperatur
    humidity: sensor.wohnzimmer_luftfeuchtigkeit
    mold: sensor.wohnzimmer_schimmelindikator
    battery: sensor.wohnzimmer_batterie
```

## Alle Optionen

| Option | Standard | Beschreibung |
|---|---|---|
| `name` | – | Titel; leer = ohne Titel |
| `design` | `felder` | Darstellung: `felder` (Kacheln, bei 1 oder 2 je Zeile flache Zeilen), `ringe` (ein Ring je Raum: außen Temperatur, innen Feuchte) oder `kompakt` (Name und Umrandung mit beiden Werten, Farbe in den Zahlen) |
| `columns` | `2` | Felder je Zeile (1 bis 8) |
| `compact_mirror` | `true` | bei `kompakt`: in jeder zweiten Zeile stehen die Namen unter den Werten |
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
| `show_icons` | `true` | Symbole anzeigen |
| `icon_style` | `3d-frei` | Form der Symbole: `3d-frei`, `3d` (mit Sockel), `2d-frei`, `2d` (mit Sockel), `icon-frei`, `icon` (mit Sockel), `linie` |
| `floor_layout` | `flow` | `flow` (fortlaufend in der Reihe mit Rahmen je Stockwerk) oder `stacked` (untereinander) |
| `floor_join` | `true` | Rahmen eines Stockwerks über mehrere Zeilen verbinden |
| `floor_tone` | `alt` | Rahmenfarben `alt` (wechselnd) oder `same` (einheitlich) |
| `floor_fold` | `true` | Antippen des Stockwerknamens klappt auf und zu |
| `floor_summary` | `true` | Durchschnitt beim Stockwerk |
| `fav_place` | `top` | Favoriten `top` (eigener Bereich unter der Kopfzeile) oder `floor` (oben in ihrem Stockwerk) |
| `fav_design` | – | Darstellung des Favoritenbereichs (`felder`, `ringe`, `kompakt`); leer = wie Karte |
| `fav_cols` | `0` | Felder je Zeile im Favoritenbereich (1 bis 8); 0 = wie Karte |
| `fav_floor_keep` | `true` | bei `floor`: sichtbare Favoriten auch bei zugeklapptem Stockwerk zeigen |
| `highlight_color` | `#FFE8A2` | Farbe der Hervorhebung von Favoriten |
| `highlight_strength` | `50` | Stärke der Hervorhebung in % (0 = keine Farbe) |
| `color_mode` | `subtle` | `subtle` (neutrales Feld, Streifen am Wert), `comfort` (Feldfarbe nach Komfortbereich), `gradient` (Feldfarbe als Verlauf nach Temperatur) oder `off` (keine Farben) |
| `fields` | `[temperature, humidity]` | Angezeigte Werte: `temperature`, `humidity`, `mold`, `dewpoint`, `battery` |
| `history_hours` | `24` | Zeitraum, mit dem das Verlauf-Pop-up startet |
| `tap_action` | `popup` | `popup` (Verlauf), `more-info` (Details von Home Assistant) oder `none` |
| `accent_color` | `#5B9BD5` | Akzentfarbe (Temperaturlinie, aktive Knöpfe); im Editor per Palette wählbar |
| `comfort` | – | `temp_min` 19, `temp_max` 24, `temp_tol` 1,5 (°C), `hum_min` 40, `hum_max` 60, `hum_tol` 5 (%) |
| `gradient` | – | `min` 15 (blau) und `max` 28 (rot) in °C |
| `mold` | – | `warn` 60 (gelb ab) und `crit` 80 (rot ab) in % |
| `battery_warn` | `20` | Batteriewarnung unter diesem Wert (%) |
| `floors` | – | Liste mit `name` (wie bei `rooms.floor`), `label` (Anzeigename), `icon`, `icon_style`, `cols` (Felder je Zeile 1 bis 8), `color` (Rahmenfarbe), `lead: start` (unvollständige Zeile oben rechts), `right: true` (letzte Zeile rechtsbündig), `new_row: true` (in neuer Zeile beginnen); legt die Reihenfolge fest. Ohne Liste sortiert die Karte nach Etagenhöhe aus Home Assistant, oberstes Stockwerk zuerst |
| `rooms` | – | Liste der Räume, siehe unten |

Je Raum (`rooms`):

| Option | Beschreibung |
|---|---|
| `name` | Anzeigename (sonst Name des Bereichs) |
| `short` | Kurzname nur in der Karte (Felder, Ringe, kompakt), z. B. `HWR`; `\|` setzt den Zeilenumbruch selbst (`Hauswirt\|schaftsraum`) |
| `area` | Bereich in Home Assistant; liefert das Stockwerk |
| `floor` | Stockwerk, überschreibt den Bereich (z. B. `Außen`) |
| `icon` | Symbol: `shi:<name>` aus den Smart-Home-Icons (z. B. `shi:sofa`) oder ein Home-Assistant-Symbol wie `mdi:sofa`; leer = automatisch nach Raumname |
| `icon_style` | Form nur für diesen Raum (Werte wie `icon_style` der Karte) |
| `favorite` | `true` = Favorit (hervorgehoben) |
| `fav_keep` | `false` = nicht im Favoritenbereich bzw. zugeklappt nicht sichtbar |
| `fav_highlight` | `false` = in der Hauptkarte nicht hervorheben |
| `temperature`, `humidity`, `mold`, `battery` | Sensoren des Raums; alle optional außer mindestens einem |
| `fields` | Angezeigte Werte nur für diesen Raum |
| `color_mode` | `subtle`, `comfort`, `gradient` oder `off` nur für diesen Raum |
| `temp_min`, `temp_max`, `hum_min`, `hum_max` | Komfortbereich nur für diesen Raum |

Der Schimmelindikator ist der Wert des jeweiligen Sensors in Prozent; die Schwellen unter `mold` passen die Farben an dessen Skala an.

## Weitere Karten dieser Reihe

- [Shutter Plan](https://github.com/LinnFidelius/shutter-plan): Rollläden nach Sonne und Zeitfenster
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
