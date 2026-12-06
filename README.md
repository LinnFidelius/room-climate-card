<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo/banner-dark.svg">
    <img src="assets/logo/banner.svg" alt="Room Climate Card" width="520">
  </picture>
</p>

# Room Climate Card

Eine Home-Assistant-Karte für das Raumklima: Temperatur und Feuchte je Raum, nach Stockwerken gruppiert, mit Farbe nach Komfortbereich oder Temperaturverlauf. Antippen eines Raums zeigt den Verlauf. Optional kommen Schimmelindikator, Taupunkt und eine Batteriewarnung dazu.

<img src="docs/vorschau.png" width="100%" alt="Vorschau hell und dunkel">

Stockwerke nebeneinander und Listendarstellung:

<img src="docs/vorschau-breit.png" width="100%" alt="Breite Ansicht mit 5 Kacheln je Zeile">

<img src="docs/vorschau-liste.png" width="32%" alt="Liste"> <img src="docs/vorschau-editor.png" width="64%" alt="Editor">

## Funktionen

- Flache Kacheln (Standard 2 je Reihe) oder kompakte Liste, je Stockwerk gruppiert und auf-/zuklappbar; Stockwerke rücken nebeneinander, wenn sie zusammen in eine Zeile passen (Breite je Stockwerk einstellbar); der Auf-/Zu-Zustand wird je Gerät gemerkt; zugeklappt steht der Durchschnitt des Stockwerks in der Kopfzeile
- Stockwerke kommen aus Home Assistant (Bereich → Etage), lassen sich aber je Raum überschreiben, umbenennen und sortieren; Räume ohne Etage (z. B. Terrasse) sammeln sich unter „Außen“
- Standardwerte Temperatur und Feuchte; je Karte und je Raum zuschaltbar: Schimmelindikator, Taupunkt (aus Temperatur und Feuchte berechnet) und Batterie (Warnsymbol erst unter einer einstellbaren Schwelle)
- Symbole je Raum (3D, 2D, Icon oder Linie) aus den [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons) (ab 1.6.0), passend zum Raumnamen automatisch gewählt, auf Wunsch abschaltbar; ohne die Smart-Home-Icons erscheint ein einfaches Symbol aus Home Assistant
- Dezent als Standard: neutrale Kacheln, ein farbiger Streifen an Temperatur und Feuchte zeigt den Zustand (grün im Komfortbereich, gelb knapp darüber, rot deutlich zu warm, hellblau knapp und blau deutlich zu kalt); gleiches gilt für Feuchte und Schimmelindikator
- Farblogik wählbar, auch je Raum: Streifen, Komfortbereich oder Farbverlauf (jeweils mit farbiger Kachel) oder keine Farben
- Komfortbereich, Toleranzen und Schwellen für alle Räume einstellbar und je Raum überschreibbar
- Verlauf im Pop-up mit Temperatur und Feuchte auf eigenen Achsen, Zeitraum 6 h, 24 h, 3 Tage oder 7 Tage; Tippen oder Ziehen im Diagramm zeigt die Werte an dieser Stelle
- Info-Symbol erklärt die Farben, ohne dass Erklärtexte fest in der Karte stehen
- Räume lassen sich im Editor aus Home Assistant übernehmen (Temperatursensoren mit Bereich samt Feuchte, Schimmel und Batterie desselben Geräts)
- Heller und dunkler Modus, ruhige Darstellung ohne springende Elemente: Werte werden an Ort und Stelle aktualisiert
- Grafischer Editor mit Reitern (Räume, Stockwerke, Werte, Anzeige), Symbolauswahl, Farbauswahl aus der Palette und Entitätssuche von Home Assistant

## Installation über den Marketplace

Ab Home Assistant 2026.11 (vorher HACS):

1. Einstellungen → Marketplace → „Über Link hinzufügen“
2. Repository: `https://github.com/LinnFidelius/room-climate-card`, Typ: Dashboard
3. „Room Climate Card“ installieren und die App neu laden
4. Karte hinzufügen → „Room Climate“

Mit HACS vor 2026.11 genauso über „Benutzerdefinierte Repositories“.

## Updates

Neue Versionen erscheinen als GitHub-Release. Der Marketplace zeigt sie als Update an; nach dem Aktualisieren die App bzw. den Browser neu laden.

## Schnellstart

Im Karteneditor unter „Räume“ auf „Räume aus Home Assistant übernehmen“ tippen und danach Namen, Symbole und Reihenfolge anpassen. Alternativ per YAML:

```yaml
type: custom:room-climate-card
name: Raumklima
fields: [temperature, humidity, mold, battery]
floor_layout: flow           # stacked = Stockwerke untereinander
columns: 2
floors:
  - { name: Außen }
  - { name: OG }
  - { name: EG }
  - { name: Keller, width: 3, new_row: true }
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
| `layout` | `tiles` | `tiles` (Kacheln) oder `list` (Liste) |
| `columns` | `2` | Kacheln je Zeile (1 bis 6; Liste: Spalten). Auf schmalen Bildschirmen automatisch weniger |
| `show_icons` | `true` | 3D-Symbole je Raum anzeigen |
| `icon_style` | `3d-frei` | Symbolstil: `3d-frei`, `3d` (mit Sockel), `2d-frei`, `2d` (mit Sockel), `icon-frei`, `linie` |
| `floor_layout` | `flow` | `flow` (Stockwerke rücken nebeneinander, wenn sie zusammen in eine Zeile passen) oder `stacked` (untereinander) |
| `color_mode` | `subtle` | `subtle` (neutrale Kachel, Streifen am Rand), `comfort` (Kachelfarbe nach Komfortbereich), `gradient` (Kachelfarbe als Verlauf nach Temperatur) oder `off` (keine Farben) |
| `fields` | `[temperature, humidity]` | Angezeigte Werte: `temperature`, `humidity`, `mold`, `dewpoint`, `battery` |
| `history_hours` | `24` | Zeitraum, mit dem das Verlauf-Pop-up startet |
| `tap_action` | `popup` | `popup` (Verlauf), `more-info` (Details von Home Assistant) oder `none` |
| `accent_color` | `#5B9BD5` | Hervorhebungsfarbe (Stockwerkssymbole, aktiver Zeitraum, Temperaturlinie); im Editor per Farbnamen wählbar, per YAML auch als Hex-Wert |
| `show_info` | `true` | Info-Symbol mit Farberklärung |
| `comfort` | – | `temp_min` 19, `temp_max` 24, `temp_tol` 1,5 (°C), `hum_min` 40, `hum_max` 60, `hum_tol` 5 (%) |
| `gradient` | – | `min` 15 (blau) und `max` 28 (rot) in °C |
| `mold` | – | `warn` 60 (gelb ab) und `crit` 80 (rot ab) in % |
| `battery_warn` | `20` | Batteriewarnung unter diesem Wert (%) |
| `floors` | – | Liste mit `name` (wie bei `rooms.floor`), `label` (Anzeigename), `icon` (optional), `width` (Breite in Kacheln, sonst so viele wie Räume), `new_row` (in neuer Zeile beginnen); legt Reihenfolge fest. Ohne Liste sortiert die Karte nach Etagenhöhe aus Home Assistant, oberstes Stockwerk zuerst |
| `rooms` | – | Liste der Räume, siehe unten |

Je Raum (`rooms`):

| Option | Beschreibung |
|---|---|
| `name` | Anzeigename (sonst Name des Bereichs) |
| `area` | Bereich in Home Assistant; liefert das Stockwerk |
| `floor` | Stockwerk, überschreibt den Bereich (z. B. `Außen`) |
| `icon` | Symbol: `shi:<name>` (3D aus den Smart-Home-Icons, z. B. `shi:sofa`) oder ein Home-Assistant-Symbol wie `mdi:sofa`; leer = automatisch nach Raumname |
| `temperature`, `humidity`, `mold`, `battery` | Sensoren des Raums; alle optional außer mindestens einem |
| `fields` | Angezeigte Werte nur für diesen Raum |
| `color_mode` | `subtle`, `comfort`, `gradient` oder `off` nur für diesen Raum |
| `temp_min`, `temp_max`, `hum_min`, `hum_max` | Komfortbereich nur für diesen Raum |

Der Schimmelindikator ist der Wert des jeweiligen Sensors in Prozent; die Schwellen unter `mold` passen die Farben an dessen Skala an.

## Weitere Karten dieser Reihe

- [Shutter Plan](https://github.com/LinnFidelius/shutter-plan): Rollläden nach Sonne und Zeitfenster
- [Energiefluss Card](https://github.com/LinnFidelius/energiefluss-card): Energiefluss im Stil der SMA-App
- [Server Card](https://github.com/LinnFidelius/server-card): Hypervisor und NAS auf einen Blick
- [Smart-Home-Icons](https://github.com/LinnFidelius/smart-home-icons): Symbole und Icons im einheitlichen Stil

## Hinweise

- Code und Texte dieses Projekts wurden mit Claude (KI von Anthropic) erstellt und vom Betreiber des Repositorys geprüft und getestet.
- Privates Hobbyprojekt ohne Gewähr und ohne Support-Zusage. Nutzung auf eigene Verantwortung.
- Kein offizielles Home-Assistant-Projekt und mit keinem Hersteller verbunden.
- Die Karte liest Werte und den Verlauf aus Home Assistant und sendet keine Daten nach außen.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
