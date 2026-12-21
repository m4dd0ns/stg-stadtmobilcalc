# Fahrtkosten-Rechner für stuttgart.stadtmobil.de

Ein Firefox-Add-on (Manifest V3), das auf allen Seiten von `https://stuttgart.stadtmobil.de/` eine zusätzliche Leiste am unteren Rand einblendet. Dort lassen sich Tarif, Fahrzeugklasse, Dauer und Entfernung eingeben bzw. auswählen und die voraussichtlichen Fahrtkosten ablesen.

Die Preise und Tarifnamen werden **nicht fest im Add-on hinterlegt**, sondern live aus den Tariftabellen der Seite gelesen. Die zuletzt gewählte Kombination aus Tarif und Fahrzeugklasse wird gespeichert und beim nächsten Laden wieder vorausgewählt.

> Inoffizielles, privates Add-on – kein Angebot der stadtmobil carsharing AG. Maßgeblich sind die Tarifordnung und die Kostenabschätzung in der stadtmobil-App.

![Fahrtkosten-Rechner auf der Tarifseite (Desktop)](docs/screenshot-desktop.png)

![Fahrtkosten-Rechner auf schmalem Fenster (Mobilansicht)](docs/screenshot-mobile.png)

## Funktionen

- **Zusätzliche Leiste auf `stuttgart.stadtmobil.de`** – auf allen Seiten des Auftritts, einklappbar zu einer kleinen Anzeige mit weiter sichtbarem Preis.
- **Live-Preise von der Seite**
  - Auf `/privatkunden/preise-tarife/` wird das aktuelle DOM der Seite direkt ausgelesen.
  - Auf allen anderen Seiten wird die Tarifseite von `stuttgart.stadtmobil.de` nachgeladen. Ein lokaler Zwischenspeicher (6 Stunden) sorgt für sofortige Anzeige; veraltete Daten werden im Hintergrund aktualisiert.
  - Der Refresh-Button (↻) lädt die Tarifseite jederzeit neu.
- **Eingaben**
  - Tarif (Shorty, Classic, Basic, Easy, Business – dynamisch aus der Seite)
  - Fahrzeugklasse (abhängig vom Tarif verfügbar; Bezeichnungen aus der Seite, z. B. „B · Klein-, Kastenwagen, Elektro“)
  - Dauer in Stunden oder Minuten (Dezimalkomma erlaubt, z. B. `1,5` Stunden)
  - Entfernung in Kilometern (Dezimalkomma erlaubt)
  - Fahrtbeginn – erscheint nur bei Tarifen mit zeitabhängigen Stundenpreisen (z. B. Classic, Basic, Business); Standard ist die nächste halbe Stunde, „jetzt“ setzt zurück.
- **Ergebnis mit Aufschlüsselung**
  - Voraussichtliche Fahrtkosten (brutto, inkl. MwSt. laut Seite)
  - Zeitkosten inkl. gewähltem Bestpreis (z. B. `1 × 24 Std. + 2 Std.` oder `1 Woche`)
  - Kilometerkosten inkl. angewandter Staffel
  - Buchungsgebühr (nur falls auf der Seite ausgewiesen, derzeit 1,00 € bei shortys)
- **Best-Case-Abrechnung**
  - Stationsfahrzeuge: Mindestbuchungszeit 1 Stunde, halbe Stunden, günstigste Kombination aus Stunden-, 24-Std.- und Wochentarif.
  - shortys: 10-Minuten-Takt, Vergleich mit Stundentarif; bei der ab 2027 gültigen Tarifstruktur zusätzlich 24-Std.-/Wochentarif und Kilometerstaffel.
- **Tarifhinweis und Gültigkeit**
  - Hinweis aus der Seite (aktuell: Tarifordnung gültig bis 31.12.2026, neue Tarifordnung ab 01.01.2027).
  - Warnung, wenn die geplante Fahrt nach dem auf der Seite genannten Gültigkeitsende liegt.
- **Speicherung**
  - Tarif und Fahrzeugklasse werden in `browser.storage.local` gespeichert und beim nächsten Laden vorausgewählt.
  - Der Einklapp-Zustand wird ebenfalls gespeichert.
  - Dauer und Entfernung werden bewusst nicht gespeichert und starten mit `2 Std.` und `20 km`.
- **Kapselung im Shadow DOM** – das Aussehen der Seite und ihre Stylesheets beeinflussen die Leiste nicht.

## Installation

### Variante A: Sofort ausprobieren (temporäres Add-on)

1. Firefox öffnen und `about:debugging#/runtime/this-firefox` aufrufen.
2. Auf **„Temporäres Add-on laden …“** klicken.
3. Die fertige Paketdatei `dist/stadtmobil-fahrtkostenrechner-1.0.0.xpi` auswählen (alternativ `extension/manifest.json`).
4. `https://stuttgart.stadtmobil.de/` öffnen – die Leiste erscheint unten.

Temporär geladene Add-ons bleiben nur bis zum Neustart von Firefox aktiv. Voraussetzung ist Firefox 142 oder neuer.

### Variante B: Dauerhaft in Release-Firefox

Release-Firefox lädt unsignierte Add-ons nur temporär. Für eine dauerhafte Installation muss das Add-on bei Mozilla signiert werden:

- über [addons.mozilla.org](https://addons.mozilla.org/developer/) (XPI dort hochladen, Option **„Selbständig“** wählen) oder
- mit [`web-ext sign`](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/#web-ext-sign) und API-Zugangsdaten.

Bei der Option **„Selbständig“** (self-hosted) signiert Mozilla das XPI, du lädst es im Entwicklercenter herunter und verteilst es selbst. Das Manifest enthält dafür `browser_specific_settings.gecko.id` mit `stuttgart-stadtmobilcalc@m4dd0ns` und `browser_specific_settings.gecko.update_url` mit `https://github.com/m4dd0ns/stg-stadtmobilcalc`. Für die reine Signatur genügt der Eintrag; damit Firefox automatische Updates findet, muss unter dieser URL tatsächlich ein öffentlich erreichbares Update-Manifest (JSON) liegen. Die URL zeigt auf die Repository-Startseite und nicht auf ein solches Manifest; sie ist daher nur als Platzhalter für die Selbstverteilung geeignet.

In Firefox Developer Edition oder Nightly kann man alternativ `xpinstall.signatures.required` in `about:config` auf `false` setzen und die XPI über `about:addons` installieren.

### Variante C: Direkt aus dem Quellcode starten

```bash
npm install
npm start        # startet Firefox mit temporärem Add-on (web-ext run)
```

## Nutzung

1. Seite auf `stuttgart.stadtmobil.de` öffnen. Die Leiste lädt die aktuellen Tarifdaten (Status oben rechts: „Live von dieser Seite“, „Preise live geladen“ oder „Zwischengespeichert“).
2. Tarif und Fahrzeugklasse auswählen.
3. Dauer (Std. oder Min.) und Entfernung (km) eingeben. Bei zeitabhängigen Tarifen den Fahrtbeginn prüfen.
4. Die voraussichtlichen Fahrtkosten und die Aufschlüsselung erscheinen rechts bzw. darunter.
5. Mit dem Chevron (⌄) einklappen; die kleine Anzeige unten rechts zeigt weiterhin den Preis und öffnet die Leiste per Klick wieder.
6. Mit ↻ die Tarifseite neu laden, falls sich Preise geändert haben.

Tastatur- und Fokusbedienung sind berücksichtigt; Eingaben in der Leiste lösen keine Tastenkürzel der Seite aus.

## Berechnungslogik

Die verwendeten Preise stammen ausschließlich aus den Tabellen der Seite. Der Rechner wendet folgende Regeln an:

| Bereich | Regel |
| --- | --- |
| Stationsfahrzeuge (A–F) | Mindestbuchungszeit 1 Stunde; danach Abrechnung in angefangenen halben Stunden mit dem zum Zeitpunkt gültigen Stundenpreis. |
| 24-Std.- und Wochentarif | Werden als Pakete (24 Stunden bzw. 7 Tage, Beginn beliebig) mit den Stundenblöcken kombiniert. Der günstigste Gesamtpreis gewinnt (Best Case). |
| Zeitfenster | Classic/Basic (0–7 Uhr, 7–24 Uhr) und Business (Mo–Fr 7–16 Uhr, Sa–So 7–16 Uhr, 16–24 Uhr, 0–7 Uhr) werden anhand des Fahrtbeginns blockweise berücksichtigt. Bei Easy (0–24 Uhr) ist keine Startzeit nötig. |
| shortys (S) | 10-Minuten-Takt, Vergleich mit Stundentarif. Bei der Tarifstruktur ab 2027 zusätzlich Vergleich mit 24-Std.-/Wochentarif. Hinweis bei mehr als 24 Stunden, sofern kein 24-Std.-Tarif auf der Seite steht. |
| Kilometer | Staffeln werden aus den Spaltenüberschriften gelesen (2026: bis 100 km / ab 101. km / ab 701. km; 2027: bis 100 km / ab 101. km / ab 301. km) und anteilig berechnet. Einzelne „pro km“-Spalten (Easy/Business) gelten für alle Kilometer. |
| Buchungsgebühr | Wird übernommen, wenn die Seite eine Spalte „Buchungsgebühr pro Buchung“ ausweist (derzeit 1,00 € bei shortys). |

**Hinweis zur neuen Tarifordnung ab 01.01.2027:** Die Tarifseite weist bereits darauf hin, zeigt aber (Stand 19.12.2026) noch die bis 31.12.2026 gültigen Tabellen. Das Add-on übernimmt genau diese Seiteninhalte. Endet eine geplante Fahrt nach dem 31.12.2026, erscheint eine Warnung. Sobald die Seite auf die neuen Tabellen umgestellt ist, liest das Add-on sie automatisch ein; die 2027-Struktur (u. a. 301-km-Staffel sowie 24-Std.-/Wochentarif für shortys) wird bereits unterstützt und ist durch Tests abgedeckt.

**Nicht enthalten:** Grundkosten (Aufnahmegebühr, Monatsbeiträge), Quernutzung, Stornogebühren, Zusatzentgelte, Maut-/Parkkosten und individuelle Rabatte. Die Berechnung ist eine Orientierungshilfe ohne Gewähr.

## Datenschutz

- Keine Tracking- oder Analysedienste, keine externen Server.
- Netzwerkzugriff ausschließlich auf `https://stuttgart.stadtmobil.de/privatkunden/preise-tarife/` zum Laden der öffentlichen Preise.
- Lokale Speicherung nur im Browser (`browser.storage.local`): zuletzt gewählter Tarif und Fahrzeugklasse, Einklapp-Zustand sowie der Preis-Zwischenspeicher.
- Im Manifest ist `data_collection_permissions.required = ["none"]` gesetzt.

## Entwicklung

```bash
npm install
npm test         # 25 Unit-Tests für Parser und Rechner (node --test)
npm run lint     # web-ext lint --self-hosted (erlaubt update_url)
npm run check    # Tests + Lint
npm run build    # erzeugt dist/stadtmobil-fahrtkostenrechner-1.0.0.xpi
```

Zusätzlich wurde das Add-on in Firefox 162 mit Selenium getestet: Laden der Tarifseite, Live-Laden von der Startseite, alle Tarif-/Klassenwechsel, Dezimalkomma, Validierung, Gültigkeitswarnung, Speichern von Tarif/Klasse und Einklappzustand über Reloads, Refresh-Button, echte Maus-/Tastaturinteraktionen im Shadow DOM sowie Layouts bei 1440, 1280, 1024, 768 und 390 Pixeln Breite.

### Projektstruktur

```
extension/                     Add-on-Quellcode (wird als XPI gepackt)
  manifest.json
  shared/parser.js             Liest Tariftabellen, Klassen, Gültigkeit aus HTML/DOM
  shared/calculator.js         Best-Case-Zeit-, Kilometer- und Gesamtkostenberechnung
  content/styles.js            CSS im Shadow DOM
  content/content.js           Leiste, Eingaben, Speicherung, Laden/Aktualisieren
  icons/                       Add-on-Icons (48, 96, 128 px)
tests/
  parser.test.cjs              Parser-Tests inkl. 2026-Seite und 2027-Struktur
  calculator.test.cjs          Rechner-Tests (Best Case, Zeitfenster, Staffeln, Hinweise)
  fixtures/
    preise-privat-2026.html    Realer Seitenstand vom 19.12.2026
    preise-privat-2027-synthetic.html  Nachbildung der 2027-Tabellenstruktur
docs/                          Screenshots für diese README
scripts/generate_icons.py      Erzeugt die Icons
dist/                          Fertiges XPI-Paket
```

### Parser anpassen

Der Parser (`extension/shared/parser.js`) erkennt Tabellen anhand ihrer Überschriften (z. B. „Fahrzeugtarifklasse“, „pro Stunde 0-7 Uhr“, „24 Std.“, „Woche“, „pro km ab 101. km“, „Buchungsgebühr“). Solange die Tarifseite diese Begriffe in den Tabellenköpfen verwendet, werden neue Preise und Tarifnamen automatisch übernommen. Die Klassenbezeichnungen kommen aus der Tabelle „Unsere Fahrzeugklassen“.

### Bekannte Grenzen

- Unterstützt werden die **Privatkundentarife** der Seite `/privatkunden/preise-tarife/`. Firmen-Tarife („Classic Firma“, „Business Firma“) sind nicht enthalten.
- Auf Seiten außerhalb der Tarifseite können die Preise bis zu 6 Stunden alt sein, sofern kein Refresh ausgelöst wird; bei älteren Cache-Ständen wird automatisch im Hintergrund aktualisiert.
- Die Tarifseite muss erreichbar sein; ohne Netz und ohne vorhandenen Zwischenspeicher zeigt die Leiste eine Fehlermeldung mit „Erneut versuchen“.
