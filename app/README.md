# Wochenend-Planer

Web-App (PWA) fürs iPhone: Jeden Donnerstag 3 Wochenendvorschläge + 1 Plan B für **Ski (Piste), Skitour, Schneeschuh und Fotografie** in der Schweiz – passend zu Material, Risikostufe, Zeitbudget, Startpunkt und Tagesform. Mit Detailplan, Vorabend-Check und Feedback.

- **Live:** https://fabianlieb.github.io/Weekendplanner/
- **Kein Backend, keine API-Schlüssel, keine Tracker.** Alles rechnet im Browser, Daten liegen nur auf dem Gerät (IndexedDB).
- Konzept: [`../01_Konzept_Wochenend-Planer.md`](../01_Konzept_Wochenend-Planer.md)

---

## Inhalt

1. [Lokal starten](#lokal-starten)
2. [Deployen (GitHub Pages)](#deployen-github-pages)
3. [Auf dem iPhone installieren](#auf-dem-iphone-installieren)
4. [Kurzbefehle-Automation einrichten](#kurzbefehle-automation-einrichten)
5. [Ablauf einer Woche](#ablauf-einer-woche)
6. [Sicherheitsregeln](#sicherheitsregeln)
7. [JSON-Format der eigenen Liste](#json-format-der-eigenen-liste)
8. [Grenzwerte anpassen](#grenzwerte-anpassen)
9. [Projektstruktur](#projektstruktur)
10. [Datenquellen und Lizenzen](#datenquellen-und-lizenzen)
11. [Bekannte Grenzen](#bekannte-grenzen)

---

## Lokal starten

Voraussetzung: **Node.js 24** (Windows reicht, kein Mac nötig).

```powershell
cd D:\Weekendplanner\app
npm ci
npm run dev
```

Dann http://localhost:5173 öffnen (im Browser die Entwicklertools auf Handybreite stellen).

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver mit Hot Reload |
| `npm test` | Alle Tests (Engine, Sicherheitsregeln, Daten, Hilfsfunktionen) |
| `npm run demo` | Druckt Beispielvorschläge mit Testdaten in die Konsole |
| `npm run typecheck` | TypeScript-Prüfung (strict) |
| `npm run build` | Produktions-Build nach `dist/` |
| `npm run preview` | Build lokal ansehen, inkl. Service Worker (offline testbar) |
| `node scripts/make-icons.mjs` | App-Symbole in `public/` neu erzeugen |
| `node scripts/build-catalog.mjs` | Routen-Katalog von geo.admin.ch neu laden (einige Minuten) |

Der Service Worker ist nur im Build aktiv (`npm run build` + `npm run preview`), nicht im Entwicklungsserver.

---

## Deployen (GitHub Pages)

Jeder Push auf `main` startet [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml): `npm ci` → `npm test` → `npm run build` → GitHub Pages. Schlägt ein Test fehl, wird nichts veröffentlicht.

Einmalig im Repo: **Settings → Pages → Source: «GitHub Actions»**. Gratis-Konten brauchen ein **öffentliches** Repo.

Der Basispfad wird automatisch aus dem Repo-Namen gesetzt (`BASE_PATH=/<repo>/`). Lokal mit Basispfad bauen:

```powershell
$env:BASE_PATH='/Weekendplanner/'; npm run build; Remove-Item Env:BASE_PATH
```

Neue Versionen lädt die installierte App beim nächsten Öffnen automatisch (Service Worker `autoUpdate`); notfalls die App einmal ganz schliessen und neu öffnen.

---

## Auf dem iPhone installieren

1. In **Safari** https://fabianlieb.github.io/Weekendplanner/ öffnen.
2. **Teilen** → **«Zum Home-Bildschirm»** → «Als Web-App öffnen» eingeschaltet lassen → **Hinzufügen**.
3. Die App **über das neue Symbol** öffnen und dort einrichten: *Profil* (Sportarten und Niveau, Material, Kondition, früheste Abfahrt, Startpunkte), dann unter *Liste* die Startliste laden oder eigene Einträge anlegen. Die App ist danach in drei Tabs gegliedert: **Wochenende** (Startseite), **Liste**, **Profil** (mit Backup und Auswertung).


**Wichtig:**

- Die Home-Bildschirm-App hat **eigene Daten**, getrennt von Safari. Was du in einem Safari-Tab einträgst, sieht die App nicht. Läuft die Seite in Safari, zeigt sie einen Hinweis.
- Home-Bildschirm-Apps sind von Safaris 7-Tage-Löschung ausgenommen. Trotzdem: **regelmässig ein Backup** machen (*Profil → Präferenzen → Backup und Import → Backup als JSON speichern* → «In Dateien sichern»). Die Startseite erinnert daran: wenn noch nie gesichert wurde und es Einträge gibt, danach 30 Tage nach dem letzten Backup, falls etwas dazugekommen ist (`THRESHOLDS.backup`); «Später» pausiert 7 Tage. Ein abgebrochenes Teilen zählt nicht als Backup.
- Startpunkte: Koordinaten als `47.3769, 8.5417` oder direkt aus swisstopo als LV95 (`2'683'000, 1'248'000`) einfügen, oder «Aktueller Standort».
- Offline: Die App selbst, die zuletzt berechneten Vorschläge und das zuletzt geladene Wetter sind offline verfügbar. Neues Wetter braucht Netz.

---

## Kurzbefehle-Automation einrichten

Ziel: Die App meldet sich zur richtigen Zeit – ohne Server.

### Deep Links

| Link | Öffnet |
|---|---|
| `https://fabianlieb.github.io/Weekendplanner/?view=thursday` | Donnerstag: 4 Angaben |
| `https://fabianlieb.github.io/Weekendplanner/?view=check` | Vorabend-Check |
| `https://fabianlieb.github.io/Weekendplanner/?view=feedback` | Feedback |

### Automationen anlegen

In der App **Kurzbefehle** → **Automation** → **+** → **Tageszeit**:

| Automation | Uhrzeit | Wiederholen | Link |
|---|---|---|---|
| Vorschläge | 18:00 | Wöchentlich, Donnerstag | `?view=thursday` |
| Vorabend-Check | 18:00 | Wöchentlich, Freitag und Samstag | `?view=check` |
| Morgen-Check (optional) | 05:30 | Wöchentlich, Samstag und Sonntag | `?view=check` |
| Feedback | 19:00 | Wöchentlich, Sonntag | `?view=feedback` |

Jeweils: **«Sofort ausführen»** wählen → **Weiter** → Aktion **«URL öffnen»** → den vollen Link einsetzen → **Fertig**. Ist das iPhone gesperrt, muss das Öffnen kurz bestätigt werden.

### Achtung: Safari oder App?

iOS öffnet «URL öffnen» je nach Version **in Safari statt in der installierten App** – und Safari hat nicht deine Daten (siehe oben). Der früher genannte Trick mit `webapp://` funktioniert laut Berichten seit April 2026 nicht mehr. **Teste einmal**, was bei dir passiert:

- **Öffnet sich die App:** fertig, die Links führen direkt auf den richtigen Screen.
- **Öffnet sich Safari:** nimm die Automation nur als Erinnerung (z. B. Aktion «Mitteilung anzeigen» statt «URL öffnen») und **tippe dann aufs App-Symbol**. Die Startseite *Wochenende* zeigt dann von selbst, was ansteht: am Vorabend den Knopf «Vorabend-Check machen» in der Karte «Dein Plan», von Sonntagabend bis Mittwoch die Frage nach dem Feedback.
- **Noch einfacher:** den gewählten Plan mit dem Kalender-Knopf eintragen – der Kalender erinnert dich am Vorabend um 18:00 und 30 min vor der Abfahrt.

---

## Ablauf einer Woche

1. **Donnerstag:** *Wochenende* öffnen. Die Startseite zeigt sofort Vorschläge mit deinen letzten Einstellungen und deinem Standort; sie aktualisiert sich **einmal pro Tag am Morgen** automatisch, sonst über «Aktualisieren».
   - **Risikofarben:** berechnet die App selbst aus SLF-Bulletin und SAC-Grad (siehe «Eigene Risikoberechnung»); nichts einzutragen.
   - **Titel:** Jeder Vorschlag sagt, was es ist und wie lange es etwa dauert – «Skitag Savognin», «Kurze Skitour …» (unter 4 h), «Skitour …», «Lange Skitour …» (über 7 h), «Schneeschuhwanderung …», «Morgenwanderung Rigi Kulm» –, darunter «ca. 4,5 h» Zeit vor Ort (ohne Anreise und Fotostopp).
   - **Einstellungen:** eine Zeile wie «Sa ganz · So frei · 2 h Auto · Normal · Zuhause» – antippen öffnet Zeitbudget, Anreise (Auto oder ÖV, max. Stunden), Tagesform und Startpunkt → **Neu vorschlagen**. Die übliche Anreiseart stellst du unter *Profil → Präferenzen* ein; «Anpassen» ändert sie für ein Wochenende.
   - **Startpunkt «Standort»:** Liegt dein Standort weniger als 10 km von einem gespeicherten Startpunkt entfernt, gelten dessen Anreisezeiten; sonst schätzt die App ab dem Standort. Ohne Standortfreigabe rechnet sie ab dem gespeicherten Startpunkt (mit Hinweis). Der Standort bleibt auf dem Gerät.
   - Jede Karte zeigt das Wetter oben während der Aktivität, z. B. «−5 °C · Böen 25 km/h · 6 h Sonne · 12 cm Neuschnee», bei Bedarf «Nebelmeer wahrscheinlich».
   - Einen Vorschlag öffnen → **Plan wählen** (Leiste unten) → **Kalender-Knopf** (Kalender mit Plus) und **Navigation**. Der Plan erscheint dann oben als **«Dein Plan»** und bleibt erhalten, auch wenn er nach einer Aktualisierung nicht mehr vorgeschlagen würde.
2. **Freitagabend** (bzw. Samstagabend für einen Sonntagsplan): in «Dein Plan» **Vorabend-Check machen** (lädt das Bulletin für den Tag des Plans, erscheint um 17:00). Ergebnis: «Plan steht.» oder «Wechsel auf Plan B» mit Grund → ggf. **Plan B übernehmen**. Lässt sich die Prognose für den Ort nicht neu laden und ist die gespeicherte älter als 3 Stunden (`THRESHOLDS.eveningCheck.maxWeatherAgeHours`), steht «Check nicht möglich» statt eines Urteils; ein zu hohes oder unbekanntes Lawinenrisiko führt trotzdem zum Wechsel.
   **Am Tag selbst** (ab 04:00 bis eine Stunde nach der Abfahrt) bietet «Dein Plan» den **Morgen-Check**: gleiche Prüfung mit dem neuesten Wetter; Plan B nur, wenn er ab jetzt noch erreichbar ist. Für Touren braucht er ein gültiges Bulletin (fail closed) – das SLF-Bulletin nach dem Morgen-Update ansehen.
3. **Unterwegs:** SLF-Bulletin vor dem Start prüfen.
4. **Sonntagabend:** Die Startseite fragt nach dem **Feedback** – umgesetzt? wie viele Vorschläge passten? wie streng war die Tour? Die Auswertung zeigt Umsetzungsrate und Ø passende Vorschläge über die 8 Testwochenenden.

---

### Katalog: Vorschläge ohne eigene Liste

Die App schlägt aus einem **Katalog** vor; die eigene Liste ergänzt ihn (z. B. um Fotospots):

| Quelle | Inhalt | Anzahl (Nov. 2026) |
|---|---|---|
| swisstopo / SAC, Skirouten | Gipfel, Route, SAC-Schwierigkeit, Höhenmeter, Aufstiegszeit, Link ins SAC-Tourenportal | 2472 |
| swisstopo / SAC, Schneeschuhrouten | dito, Schwierigkeit WT1–WT5 (nicht signalisiert → Risikofarbe wird berechnet) | 391 |
| ASTRA / SchweizMobil, Schneeschuhwanderwege | signalisierte Trails mit Länge, Höhenmeter, Zeit, Link zu SchweizMobil | 396 |
| eingebaute Liste | 26 grössere Skigebiete (Koordinaten ungefähr) | 26 |

- **Auswahl:** Vor dem Wetterabruf filtert die App nach Sportart, **Schwierigkeit** (Profil: Skitour bis L/WS/ZS/S, Schneeschuh bis leicht/mittel/schwer), Kondition und geschätzter Anreise und nimmt pro Sportart die nächstgelegenen (bis 40 Skitouren, 30 Schneeschuh, 15 Skigebiete). Merkorte, als gemacht markierte und der gewählte Plan kommen immer mit. Eigene Einträge haben Vorrang: ein Katalog-Eintrag mit Gipfel unter 1 km von einem eigenen fällt weg.
- **Farben:** Touren bekommen ihre Risikofarbe aus der eigenen Berechnung (Bulletin × SAC-Grad).
- **Liste → Katalog:** suchen, nach Sportart filtern, Orte merken (Stern), als gemacht markieren, ausblenden («Nicht vorschlagen») oder «In eigene Liste übernehmen», um Anreisezeiten, Parkplatz und Packliste zu ergänzen.
- **Aktualisierung:** `node scripts/build-catalog.mjs` lädt die Daten über die offene API von geo.admin.ch (ohne Schlüssel) nach `public/catalog/routes.json`, die Routenlinien kompakt nach `scripts/route-lines.json`. Der Deploy-Workflow macht das monatlich automatisch (bei einem Fehler bleibt der gespeicherte Stand).
- **Lizenz:** Open Government Data; die Quellenangabe ist Pflicht und steht auf jeder Seite («Routen: © swisstopo / SAC · Schneeschuhwanderwege: ASTRA / SchweizMobil»). Routenangaben ohne Gewähr – der effektive Verlauf hängt von den Verhältnissen ab.

### Bilder, Sport-Symbole und GPS-Tracks

- **Sport-Symbol** (Ski, Skitour, Schneeschuh, Foto) auf jeder Karte, in «Dein Plan» und im Detailplan.
- **Bild pro Ort:** gesucht in dieser Reihenfolge, das erste passende gilt: (1) **Wikipedia**-Artikel in der Nähe des Ziels, dessen Titel zum Ortsnamen passt – je nach Region zuerst Französisch (Westschweiz), Italienisch (Tessin) oder Deutsch, dann Englisch; (2) **Wikidata**-Eintrag in der Nähe mit passendem Namen und Bild (z. B. «Furggelenstock» zum Furggelen-Trail); (3) **Wikimedia-Commons**-Foto in der Nähe mit dem Ort im Titel; (4) Commons-Landschaftsfoto höchstens 700 m vom Ziel («Foto in der Nähe»). Luftbilder, Karten, Kirchen, Gebäude, Pflanzen, Tiere und Fotos aus dem Flugzeug werden übersprungen. Sonst kein Bild. Im Detailplan stehen Urheber und Lizenz (Pflicht bei CC-Lizenzen). An Wikimedia gehen nur die Koordinaten des Ziels, nie dein Standort. Die Suchen laufen nacheinander (Rücksicht auf die Wikimedia-Limiten); Ergebnisse bleiben 30 Tage auf dem Gerät, «kein Bild» der früheren, engeren Suche wird einmal neu geprüft, eine Sperre («zu viele Anfragen») oder fehlendes Internet nie als «kein Bild» gespeichert.
- **GPS-Track:** Katalog-Routen (SAC, SchweizMobil) haben eine Routenlinie; die App lädt sie bei Bedarf von geo.admin.ch, zeichnet sie im Detailplan (Start = Kreis, Ziel = Dreieck) Eine eigene GPX-Datei (Editor) hat Vorrang. Karten mit Track tragen den Hinweis «GPS-Track». Ohne Track wird nichts angezeigt.
- **Höhenprofil:** Unter der Routenkarte zeigt die App das Höhenprofil aus dem swisstopo-Höhenmodell (Höhendienst api3.geo.admin.ch, swissALTI3D) mit Aufstieg, Abstieg, höchstem Punkt und Länge. Einmal geladen, bleibt es 180 Tage im Gerät; ohne Daten erscheint nichts.
- **Schneehöhe unter dem Höhenprofil:** ein Streifen mit der geschätzten Schneehöhe über die ganze Strecke, dazu Start, höchster Punkt und Ende auf 10 cm gerundet («ca. 70 cm», «kein Schnee»). Gemessen wird nur an den SLF-Messstationen (IMIS, Flachfeld), deshalb eine Schätzung: Stationen im Umkreis von 20 km mit Messung der letzten 2 Tage, gewichtete Gerade Schneehöhe über Höhe (nähere Stationen zählen mehr; weniger Schnee weiter oben gilt als lokal und ergibt keinen Trend). Mindestens 2 Stationen; mehr als 400 m über oder unter allen Stationen keine Schätzung. Die Stationen stehen darunter. Grenzen in `thresholds.ts` (`snowProfile`).
- **Route in der Karten-App öffnen:** Bei Katalog-Routen öffnen die Knöpfe «swisstopo» und «Guru Maps» die Route direkt in der jeweiligen App. Beide Apps laden die GPX-Datei von einer öffentlichen Adresse; deshalb erzeugt `npm run build` (Schritt `scripts/build-gpx.mjs`) aus `scripts/route-lines.json` eine GPX-Datei pro Route unter `catalog/gpx/` (rund 44 MB, wird mit der App auf GitHub Pages veröffentlicht, aber nicht vorgeladen). Links: swisstopo `https://swisstopo.app/u/<GPX-URL in Base64>` (offizieller Routen-Link), Guru Maps `guru://open?url=<GPX-URL>`. Eine eigene GPX-Datei hat keine öffentliche Adresse: «GPX teilen» und im Teilen-Menü die App wählen.

### Neues entdecken und Saisonrückblick

- **Regionen:** die 149 SLF-Warnregionen, nach den ersten zwei Ziffern ihrer Nummer zu rund 20 Gebieten zusammengefasst (Berner Oberland, Oberwallis, Engadin, Glarnerland, Ostschweiz …, `src/engine/areas.ts`). Die Regionsgrenzen lädt die App ohnehin fürs Lawinenbulletin.
- **«Neue Region»:** Sobald das Tourenbuch einen Eintrag hat (gemacht oder vergangen ohne Rückmeldung; «nicht umgesetzt» zählt nicht), bekommt ein Vorschlag aus einem Gebiet, in dem du noch nie warst, einen kleinen Bonus (+4 Punkte), auf der Karte das Zeichen «Neue Region: …» und im Detailplan den Satz «Neue Region für dich: …» (die Begründung selbst bleibt bei ein bis zwei Sätzen). Einer der drei Vorschläge kommt aus einer neuen Region, wenn der beste höchstens 12 Punkte schwächer ist als der schwächste Vorschlag (`THRESHOLDS.selection.newAreaBonus`, `newAreaTolerance`). Eine Hüttentour, die schon so einen Platz bekommen hat, wird dafür nicht verdrängt.
- **Zwei Tage, weitere Anreise:** Für Hüttentouren darf die Anreise 60 min länger sein als die gewählte Maximaldauer (`THRESHOLDS.time.overnightExtraTravelMinutes`), damit ein Wochenende im Wallis oder Engadin möglich wird.
- **Saisonrückblick im Tourenbuch** (Saison August bis Juli): Touren, Höhenmeter, Ziele, Hüttennächte, Regionen der Saison mit den neuen, und die noch nicht besuchten Gebiete. Die Karte zeigt die ganze Schweiz: besuchte Gebiete leicht rot, die anderen nur umrandet – die weissen Flecken.

### Zugang zu Fotospots

Der «Talpunkt» eines Fotospots ist nur der Bezugspunkt für die Nebelmeer-Erkennung, nicht der Ort, an dem du parkierst. Deshalb hat jeder Fotospot einen **Zugang** (`src/engine/photoAccess.ts`, Grenzwerte in `THRESHOLDS.photoAccess`):

- **Zu Fuss** (Standard): ab Parkplatz, ohne Parkplatz ab Talpunkt. Die App rechnet die Gehzeit im Winter selbst nach (Luftlinie × 1,3 mit 3 km/h, 300 Hm/h, Schweizer Formel) und nimmt den längeren Wert als den eingetragenen. Über 90 Minuten: nicht vorgeschlagen («Fussweg zum Fotospot zu lang»). So kann ein Eintrag wie «Chäserrugg, 15 min ab Walenstadt» nicht mehr vorkommen.
- **Bergbahn oder Bahn:** Parkplatz = Talstation; Fussweg ab Bergstation. Im Editor erste Bergfahrt, letzte Talfahrt und Fahrzeit eintragen. Ohne diese Zeiten wird der Spot nicht vorgeschlagen («Bergbahn-Zeiten fehlen»); fährt die Bahn zur Lichtzeit nicht, ebenfalls nicht («Bergbahn fährt zur Lichtzeit nicht»). Der Zeitplan zeigt Bergfahrt und Talfahrt.
- **Schneeschuhtrail:** die automatischen Fotospots (siehe unten).
- **Navigation** geht nie zum Fotostandort selbst, sondern zum Parkplatz, zur Talstation, zum Trailstart oder zum Startpunkt.
- **Fahrpläne nach Saison:** Bahnzeiten können Datumsbereiche haben (Saison, Revision, «vor der Saison geschlossen»). Ausserhalb der bekannten Bereiche gilt der Fahrplan als unbekannt, und der Spot wird nicht vorgeschlagen (fail closed). Im Editor stehen die Bereiche mit Stand und Quelle; änderst du die Zeiten selbst, gelten deine Zeiten das ganze Jahr.
- **Startliste** (Fahrpläne gelesen am 28.11.2026 auf den Seiten der Bahnen bzw. search.ch – vor der Fahrt prüfen):

  | Spot | Talstation | Fahrplan |
  |---|---|---|
  | Chäserrugg | Unterwasser | geschlossen bis 18.12.2026; 19.12.–04.04.2027 erste Bergfahrt 08:00, letzte Talfahrt 16:45 |
  | Hoher Kasten | Brülisau | bis 28.02.2027 08:40–16:40; Revision 01.–24.03.2027; 25.03.–11.06.2027 08:00–17:00 |
  | Säntis | Schwägalp | neue Bahn, geschlossen bis 17.12.2026; ab 18.12. 08:30–17:00 (24.12. bis 15:00); 29.05.–24.10.2027 07:30–17:30 |
  | Rigi Kulm | Arth-Goldau | erster direkter Zug 07:30 (an 08:15), Talfahrt bis 19:00; bekannt bis 09.03.2027 |
  | Uetliberg | Zürich HB SZU | S10 ab 06:20 (34 min), letzte Talfahrt 23:45; bekannt bis 11.12.2027 |
  | Pilatus | Kriens | keine Zeiten gefunden – im Editor eintragen |

  Folge im Winter: Sonnenaufgang ist mit keiner dieser Bahnen möglich; Sonnenuntergang mit Blue Hour nur am Rigi und am Uetliberg. Gespeicherte Einträge der Startliste erhalten die Fahrpläne beim Update (Datenbank Version 7 und 8), sofern du keine eigenen Bahnzeiten eingetragen hast; eigene Notizen bleiben.
- Als Fotostopp bei anderen Touren dienen nur Spots zu Fuss mit plausibler Gehzeit.

### Fotospots auf Schneeschuhtrails

`node scripts/build-photospots.mjs` (nach dem Katalog, monatlich im Workflow) sucht auf allen signalisierten Schneeschuhtrails (ASTRA/SchweizMobil) den höchsten Punkt im swisstopo-Höhenprofil. Ein Fotospot wird daraus, wenn der Fussweg dorthin mit Schneeschuhen höchstens 90 min dauert (3 km/h, 300 Hm/h, Schweizer Formel), der Punkt mindestens 120 m über dem Start liegt und der Horizont Richtung Wintersonne frei ist: höchstens 4° über der Horizontalen gegen Südosten (Sonnenaufgang, Azimut 122°) bzw. Südwesten (Sonnenuntergang, 238°), auf 20 km mit Erdkrümmung. Nur die freien Richtungen werden vorgeschlagen (Morgen, Abend oder beides). Name: Gipfel in 500 m, sonst Grat, Pass, Alp oder Flurname in 300 m (swissNAMES3D), sonst der Trailname. Ergebnis: `public/catalog/photospots.json` (49 Spots).

- In der App: Fotospots wie die eigenen, mit «Morgenwanderung …» bzw. «Abendwanderung …», Seensicht und Lichtzeiten. Sie brauchen **Schneeschuhe** (Profil-Ausrüstung), die Packliste ergänzt Schneeschuhe und Stöcke, die Beschreibung sagt «mit Schneeschuhen auf dem signalisierten Trail». Navigation und Anreise gehen zum Trailstart; der GPS-Track ist der Trail.
- Lawinenbewertung: keine (Fotospot auf dem signalisierten Trail). Nicht als Fotostopp unterwegs bei anderen Touren – das ist eine eigene Unternehmung.

### Schneequalität (Skitouren)

Grobe Schätzung aus der Wetterprognose, kein Schneedeckenmodell (`src/engine/snowQuality.ts`, Grenzwerte in `THRESHOLDS.snowQuality`). Mitte der Tour = Mittel aus Gipfel und Talpunkt.

- **Pulver:** ab 10 cm Neuschnee in 72 h, oben höchstens −2 °C, Böen unter 55 km/h (+5 Punkte). Mit stärkeren Böen: **Triebschnee und Pressschnee**.
- **Sulz** (nur Februar bis Juni, die Wintersonne reicht nicht): klare Nacht mit Frost (00–06 Uhr höchstens −1 °C, Bewölkung unter 50 %), danach Sonne und mindestens 0 °C in der Mitte der Tour. Das **Sulzfenster** beginnt eine Stunde nach dem Aufweichen und dauert höchstens 2½ h, bis +7 °C oder eine Stunde vor Sonnenuntergang (+5 Punkte). Liegt die geplante Abfahrt deutlich davor oder danach: «eher später» bzw. «eher früher abfahren».
- **Nasser Schnee:** keine Abkühlung unter 0 °C in der Nacht (−6 Punkte). **Harsch/Bruchharsch:** Altschnee ohne Sulz-Zyklus (−3 Punkte).
- Anzeige als eigene Zeile auf der Karte und im Detailplan; bei Zweitagestouren für den Sonntag mit der Abfahrt ins Tal.

### Licht am Ziel

Im Detailplan unter «Unterwegs»: Blue Hour, Sonnenaufgang, Golden Hour, Sonnenuntergang und Blue Hour am Abend am Gipfel, Fotospot, höchsten Punkt oder oben im Skigebiet (lokal mit suncalc). Bei Zweitagestouren Samstagabend und Sonntagmorgen bei der Hütte. Am Tourentag zeigt «Dein Plan» die nächsten drei Lichtereignisse ab jetzt.

### Tourenmeldung und Checkliste vor dem Start

Nur bei Skitouren: im Detailplan als aufklappbarer Abschnitt «Tourenmeldung» (zu, solange die Checkliste nicht angefangen ist) und am Vortag bzw. am Tag selbst in «Dein Plan». **Tourenmeldung (WhatsApp)** öffnet WhatsApp mit einer fertigen Nachricht, den Kontakt wählst du dort. Inhalt: Titel und Datum, Route mit Zielhöhe, Höhenmetern und Schwierigkeit, Hütte (bei zwei Tagen), Parkplatz bzw. Startpunkt mit Koordinaten und Kartenlink, Abfahrt und Start vor Ort, geplante Rückkehr am Ausgangspunkt und zu Hause, Lawinenrisiko, «Dabei: LVS, Sonde, Schaufel» (Lawinengelände), Link zum Plan mit Karte und «Falls ich mich bis … nicht gemeldet habe: mich anrufen, … Rega 1414» (Ankunft zu Hause + 60 min, `THRESHOLDS.report`). **Bin zurück** schickt mit einem Tipp «Bin zurück … – alles gut.». Die App selbst sendet nichts.

Darunter eine kurze **Checkliste vor dem Start** (pro Plan abgehakt, nur im Gerät): Tourenmeldung geschickt, Lawinenbulletin von heute gelesen und LVS mit Gruppencheck (nur Lawinengelände), Handy geladen mit Notruf 1414/112, Umkehrzeit (geplante Zeit oben + 30 min), Stirnlampe bei Touren im Dunkeln.

### Planen, wann du willst

Die Vorschläge gelten immer für das kommende bzw. laufende Wochenende (Samstag und Sonntag, an Feiertagen auch Freitag oder Montag), egal an welchem Tag du die App öffnest. Am Wochenende selbst zählt die Uhrzeit: Für heute ist die früheste Abfahrt jetzt plus 20 Minuten (`THRESHOLDS.time.readyMinutes`) – eine Tour kann also auch später starten, wenn das Tageslicht reicht; was nicht mehr geht, steht unter «heute zu spät». Am Samstagabend gibt es so nur noch Vorschläge für Sonntag, am Sonntag nur für den Rest des Sonntags. Ist am Sonntag kein Plan aktiv (oder abgeschlossen) und geht heute nichts mehr – ab Sonnenuntergang (Schweizer Mitte, `THRESHOLDS.time.weekendOverAtSunsetOf`) oder weil für den Rest des Tages nichts passt –, zeigt die App das nächste Wochenende. Abgeschlossene Touren bleiben oben sichtbar.

**Feiertage und verlängerte Wochenenden:** Fällt ein Feiertag auf den Freitag davor oder den Montag danach, plant die App ihn als ganzen Tag mit (Neujahr, Karfreitag, Ostermontag, Pfingstmontag, Bundesfeier, Weihnachten, Stephanstag). Unter «Anpassen» steht der Tag mit dem Namen des Feiertags; dort setzt du ihn auf «Halber Tag» oder «Frei». Einen freien Freitag oder Montag ohne Feiertag nimmst du mit «Freitag oder Montag dazunehmen» dazu – das gilt nur für dieses Wochenende. Kantonale Feiertage (z. B. 2. Januar, 1. Mai, Allerheiligen) und Feiertage mitten in der Woche kennt die App nicht. Zweitagestouren mit Hütte bleiben Samstag–Sonntag.

Automatisch neu gerechnet wird beim Öffnen: ohne Vorschläge, einmal pro Tag ab 05:00 und – solange kein Plan gewählt ist – sobald ein Vorschlag vorbei ist. Ein gewählter Plan bleibt; der Vorabend- und Morgen-Check prüfen ihn wie bisher.

### Tour abschliessen

Am Tag der Tour (und danach) zeigt «Dein Plan» den Knopf **Tour abschliessen** mit Häkchen, ebenso der Detailplan. Ein Tipp trägt die Tour im Tourenbuch als «gemacht» ein, markiert den Ort als «schon gemacht» und beendet den Plan. Danach ist kein Plan mehr aktiv: Die App schlägt den Rest des Wochenendes wieder vor (am Samstag also den Sonntag), und du kannst eine zweite Tour wählen und ebenfalls abschliessen. Oben steht die erledigte Tour mit Häkchen und «Rückgängig» (holt sie als Plan zurück und hebt «schon gemacht» wieder auf, falls es erst dadurch gesetzt wurde). Das Feedback am Sonntagabend bleibt freiwillig.

### Hütten mit Übernachtung (zwei Tage)

Sind Samstag **und** Sonntag frei (Zeitbudget nicht «frei»), schlägt die App auch Zweitagestouren mit einer Nacht in einer Hütte vor, etwa «Zweitages-Skitour Lidernenhütte SAC und Spilauer Stock»: Samstag Anreise und Aufstieg zur Hütte, Sonntag eine Tour ab der Hütte (falls vorhanden) und Abstieg bzw. Abfahrt ins Tal auf dem Zustieg.

- **Daten:** `node scripts/build-huts.mjs` (läuft nach dem Katalog, monatlich im Workflow) lädt die swisstopo-Ebene «Unterkünfte Winter» (`ch.swisstopo.unterkuenfte-winter`, Name, Lage, Link zur SAC-Hüttenseite) und sucht im Katalog pro Hütte und Sportart den **leichtesten Zustieg** (Ziel = Hütte, oberes Ende bei der Hütte) und die **leichteste Tour ab der Hütte** («Von der …hütte», nahe der Hütte beginnend, um 600 Hm). Ergebnis: `public/catalog/huts.json` (147 Hütten). Die App setzt daraus die Zweitageseinträge zusammen (`src/data/huts.ts`).
- **Planung:** Samstag wie eine Tagestour bis zur Hütte, vor Einbruch der Dunkelheit und im Zeitbudget des Samstags. Sonntag Start ab Hütte frühestens 07:00 und höchstens 30 min vor Sonnenaufgang, Tour, 30 min Pause, Abstieg, Heimreise im Zeitbudget des Sonntags und vor Einbruch der Dunkelheit. Der Zeitplan zeigt beide Tage mit Überschrift; Zeiten am Sonntag zählen intern ab Samstag weiter (So 08:00 = 1920 min).
- **Wetter:** beide Tage werden bewertet, der schwächere zählt; Sturm an einem der Tage schliesst aus.
- **Kondition:** zählt der strengere der beiden Tage (Samstag Zustieg, Sonntag Tour plus Abstieg), nicht die Summe.
- **Lawinenrisiko:** wie bei jeder Tour, mit dem **schwierigeren Grad** von Zustieg und Tour und den steileren Hangklassen; ohne Grad und ohne Steilheit unbekannt = nicht vorgeschlagen. Der Detailplan erinnert daran, am Samstagabend in der Hütte Bulletin und Wetter für Sonntag zu prüfen.
- **Auswahl:** eigener Anteil im Pool (10 Hütten), und die beste Hüttentour ersetzt den schwächsten der drei Vorschläge, wenn sie höchstens 10 Punkte schlechter ist (`THRESHOLDS.selection.overnightTolerance`).
- **Detailplan:** Abschnitt «Hütte» mit Links zur SAC-Hüttenseite, zum Zustieg und zur Tour, Hinweis auf Bewartung, Winterraum und Reservation; GPS-Track und Höhenprofil getrennt für Zustieg (Samstag) und Tour (Sonntag). Packliste zusätzlich mit Hüttenschlafsack, Bargeld oder Twint, Ersatzwäsche und Ohrstöpseln.
- **Sonntags-Check:** Ab Samstag 16:00 (Bulletin für Sonntag um 17:00) und am Sonntag bis 11:00 bietet «Dein Plan» den **Sonntags-Check** statt des Morgen-Checks an. Er prüft die Tour ab der Hütte mit der Risikofarbe von heute und dem Wetter am Sonntag (Tour und Abstieg). Passt etwas nicht: «Tour auslassen empfohlen» mit Grund, und die App bewertet den Zustieg als Abstieg separat – innerhalb deiner Stufe («direkt absteigen ist die Alternative»), darüber oder ohne Farbe (mit dem Hüttenwart besprechen, im Zweifel in der Hütte bleiben und das Bulletin vom Morgen abwarten). Die App informiert nur; Internet ist dafür nötig (Mobilnetz oder WLAN der Hütte).
- **Grenzen:** Ob eine Hütte im Winter bewartet ist, weiss die App nicht. Es gibt keine Reservation aus der App. Zustieg und Abstieg laufen über dieselbe Route.

### Was gemacht wird (Kurzbeschreibung)

Im Detailplan steht zwischen Wetter und Zeitplan in ein bis zwei Sätzen, was ansteht, zum Beispiel «Morgenwanderung zum Chäserrugg (2262 m) mit Fotostopp im Morgenlicht und Aussicht auf den Walensee. Rund 15 Minuten Fussweg, am Spot um 07:05; Blue Hour ab 07:20, Sonnenaufgang um 07:52.» Bei Touren: Start und Ziel aus dem Routennamen, Höhenmeter, SAC-Grad, Gipfelzeit, Rückkehr und ein allfälliger Fotostopp.

- **Aussicht auf einen See:** Die App kennt die 77 grösseren Schweizer Seen ab 0,5 km² (swissNAMES3D, einmalig erzeugt mit `node scripts/build-lakes.mjs` → `src/data/lakes.json`, mit Punkten auf dem Wasser und Seehöhe). Genannt wird ein See, wenn er im Verhältnis zu seiner Grösse nah genug ist (`THRESHOLDS.view`), mindestens 150 m tiefer liegt und eine **Sichtlinie** besteht: Das swisstopo-Höhenprofil zwischen Gipfel bzw. Spot und dem Wasser darf nirgends über die Linie ragen (Erdkrümmung und Refraktion eingerechnet; man darf bis 500 m Richtung See und höchstens 200 m tiefer gehen, etwa an den Rand eines Gipfelplateaus). An geo.admin.ch gehen nur die Koordinaten des Orts. Das Ergebnis bleibt pro Ort im Gerät; ohne Internet steht der Satz ohne Aussicht.
- **Artikel:** «auf den Chäserrugg», «aufs Stanserhorn», «zur Carschinahütte» nur, wenn das Geschlecht aus der Namensendung klar ist; sonst neutral «zum Gipfel Schären» bzw. «zum Fotospot Rigi Kulm».

### Kalender

Der Kalender-Knopf (im Detailplan und in «Dein Plan») erzeugt einen Termin (.ics) von der Abfahrt bis zur Rückkehr mit Ort, Wetter, Risikohinweis, Zeitplan, Packliste und Navigationslink sowie zwei Erinnerungen: **am Vorabend um 18:00** («Vorabend-Check») und **30 min vor der Abfahrt**. Er bietet zwei Wege:

- **Im Kalender öffnen:** Die App legt die Datei in ihren Offline-Speicher; der Service Worker liefert sie unter einer echten Adresse der App aus (`…/calendar/….ics`, `text/calendar`), und iOS zeigt «Zum Kalender hinzufügen». (Ein `data:`-Link funktioniert in der installierten App nicht.)
- **Als Datei teilen:** Teilen-Menü → z. B. «In Dateien sichern», die Datei dort öffnen → «Alle hinzufügen». Funktioniert auch, wenn der erste Weg auf einer iOS-Version nicht greift.

Am Computer wird die Datei heruntergeladen.

### Packliste

Jeder Plan hat eine Packliste: Grundausrüstung pro Sportart, angepasst an die Lage (LVS-Set bei Touren und nicht signalisierten Trails, Stirnlampe bei Abend- und Fototouren, Kamera und Stativ beim Fotospot) plus eigene Ergänzungen pro Ort (Editor: «Zusätzlich mitnehmen»). Im Detailplan abhaken; die Liste steht auch im Kalendereintrag.

### Plan teilen

Der Teilen-Knopf schickt einen Link, der den ganzen Plan enthält (nach dem `#`, wird also nie an einen Server übertragen). Wer ihn öffnet, sieht Zeitplan, Wetter, Risikohinweis, Packliste und Navigation – ohne App-Einrichtung, und nichts wird gespeichert. Der Link ist kompakt (`#s=…`, rund 600 statt 1'900 Zeichen): Die Texte zum Risiko baut die App beim Öffnen aus denselben Bausteinen neu auf, Packlisten-Einträge stehen als Nummern drin, und der Inhalt ist komprimiert. Die Route reist mit: eine Katalogroute als kurzer Verweis (die geteilte Ansicht lädt die Linie und zeigt Karte, swisstopo- und Guru-Maps-Knopf), eine eigene GPX-Datei als vereinfachte Linie (höchstens 60 Punkte). Ältere Links (`?view=shared#p=…`) funktionieren weiter.

### Merkliste und Spot-Radar

In der Liste markiert der **Stern** einen Ort für die Merkliste. Bei jeder Aktualisierung prüft die App die nächsten 7 Tage; Merkorte mit sehr guten Bedingungen (z. B. «Nebelmeer wahrscheinlich · Sonnenaufgang 07:34») erscheinen auf der Startseite unter «Merkliste · lohnt sich». Touren im Lawinengelände erscheinen dort bewusst nicht. Koordinaten neuer Orte lassen sich auch als **Google-Maps- oder Apple-Maps-Link** einfügen (z. B. von einem Instagram-Ort); Kurzlinks (maps.app.goo.gl) bitte zuerst im Browser öffnen und den langen Link kopieren.

### Feedback

Am Sonntagabend bewertest du jeden der 3 Vorschläge mit «Passt» oder «Passt nicht», dazu umgesetzt ja/nein und die Strenge. Die Auswertung (Profil → Tourenbuch → Auswertung) zeigt Umsetzungsrate, Ø passende Vorschläge und die Trefferquote pro Sportart.

### Karte

Der Tab **Karte** zeigt die Vorschläge (1–3), Plan B (B), deinen gewählten Plan, gemerkte Orte aus dem Spot-Radar (Kreis) und den Startpunkt (Quadrat) auf der **swisstopo-Winterkarte**, mit den GPS-Tracks der Vorschläge. Oben rechts lassen sich Landeskarte, **Skirouten**, **Schneeschuhrouten**, **Wildruhezonen** und **Jagdbanngebiete** (BAFU) einblenden. Antippen eines Punkts öffnet Name, Tag, Anreise und «Detailplan». Die Karte braucht Internet; die Kartenbibliothek [Leaflet](https://leafletjs.com) wird erst geladen, wenn du den Tab öffnest.

### Gemessene Schneehöhe

Zweimal täglich (ca. 05:20 und 16:20) holt der Deploy-Workflow die Schneehöhen der SLF-Messstationen (IMIS, Versuchsfelder) und legt sie als `data/snow.json` zur App (die SLF-Schnittstelle erlaubt keinen direkten Abruf aus dem Browser). Für jeden Ort nimmt die App die nächste Station im Höhenband der Route (12 km, Start − 200 m bis Gipfel + 300 m, höchstens 2 Tage alt). Der Detailplan zeigt dann z. B. «Schnee gemessen: 51 cm, Neuschnee 3 Tage 0 cm · Station Wanne 1701 m (8 km)». Liegt bei einer **Skitour weniger als 40 cm** bzw. bei einem **Schneeschuh-Trail weniger als 30 cm**, wird der Ort nicht vorgeschlagen («zu wenig Schnee»). Ohne Station in der Nähe oder ohne Daten ändert sich nichts. Für den Dev-Server: `node scripts/build-snow.mjs --public`.

### Lifte und Pisten

Bei Skigebieten zeigt die App, was das Gebiet heute meldet: **offene Lifte, offene Pistenkilometer und Schnee am Berg** – als Zeile auf den Karten und in der Liste («16/17 Lifte · ca. 54/65 km Pisten offen»), im Detailplan und auf der Ortsseite als Block «Lifte und Pisten» mit Stand und Quelle. Die Daten kommen von [LiftRadar](https://liftradar.eu) (drei Aktualisierungen am Tag, ca. 08:20, 09:40 und 13:40); die App fragt höchstens einmal pro Stunde nach und nur, wenn Skigebiete vorkommen. Gesendet wird nichts ausser der Abfrage selbst.

- **Reihenfolge:** Ist wenig offen, rutscht das Gebiet nach hinten: ab 60 % offener Pisten kein Abzug, darunter bis zu 15 Punkte; meldet es geschlossen, 25 Punkte. Der Vorabend-Check nennt den Grund.
- **Geschlossen:** Am Tag der Meldung selbst wird das Gebiet nicht vorgeschlagen. Für das kommende Wochenende bleibt es möglich, weil manche Gebiete nur am Wochenende öffnen.
- **«ca.»** steht vor Pistenkilometern, die LiftRadar aus der Anzahl offener Pisten schätzt.
- **Ohne Meldung** (z. B. Savognin, Stoos) oder bei Angaben, die älter als 48 Stunden sind, zeigt die App keine Zahlen und zieht nichts ab. Schneehöhen, bei denen am Berg weniger liegt als im Tal, werden weggelassen.
- Es ist der **gemeldete Stand, keine Prognose** – vor der Fahrt auf der Website des Skigebiets prüfen.

### Webcams

Detailplan und Ortsseite verlinken bis zu drei Webcams im Umkreis von 8 km (Luftlinie ab Start oder Ziel), dazu die Webcam-Karte von [Windy](https://www.windy.com/-Webcams/webcams) beim Ziel. Die App zeigt nur Links, keine Bilder. Die Liste stammt aus OpenStreetMap: `node scripts/build-webcams.mjs` (monatlich im Workflow) sammelt die Einträge, lässt Flughäfen, Baustellen und Ähnliches weg und entfernt tote Adressen (eine nur vorübergehend überlastete Seite bleibt drin). Fehlt eine Webcam, lässt sie sich in OpenStreetMap mit `contact:webcam` eintragen.

### Profil

Der Tab **Profil** hat drei Seiten:

- **Tourenbuch:** alle Wochenenden mit gewähltem Plan, neueste zuerst, mit Ergebnis aus dem Feedback (gemacht, nicht umgesetzt, ohne Rückmeldung, geplant), Höhenmetern und Bewertung; oben die Summe (gemacht, Höhenmeter, pro Sportart) und eine Karte der gemachten Touren; unten die Auswertung der Testphase.
- **Präferenzen:** ganz oben die **Anreise mit Auto oder ÖV** (gilt für alle Startpunkte); dann, was die App aus deinen Wahlen und Bewertungen gelernt hat (Punkte pro Sportart und Ort) mit «Gelerntes zurücksetzen», dazu Backup und Import.
- **Über mich:** Sportarten und Niveau, Material, Kondition, Startpunkte.

### Die App lernt mit

Was du an früheren Wochenenden mit **«Plan wählen»** gewählt hast (zählt doppelt) und wie du Vorschläge bewertet hast, gibt kleine Zusatzpunkte: pro Sportart höchstens ±8 (erst ab 3 Signalen), pro Ort +2 je Wahl bzw. +3 je «Passt» (max. +6) und −6 je «Passt nicht» (max. −12). Sicherheitsregeln und Filter bleiben davon unberührt; es ändert nur die Reihenfolge. Ab +3 steht beim Vorschlag «Passt zu deinen bisherigen Wahlen».

### Zum Wochenende hinzufügen

In der Liste (Katalog-Ort oder eigener Eintrag) legt **«Zum Wochenende hinzufügen»** den Ort zu den Vorschlägen dieses Wochenendes («Von dir hinzugefügt»), dann lässt er sich wie jeder Vorschlag als Plan wählen. Die App prüft ihn dabei mit denselben Regeln wie die Vorschläge und nimmt den besten möglichen Tag. Passt kein Tag – zum Beispiel ohne Risikofarbe von heute oder mit einem Risiko über deiner Stufe –, wird nichts hinzugefügt und die App nennt den Grund. Hinzugefügte Orte bleiben bei einer Neuberechnung, bis ihr Tag vorbei ist; im Detailplan lassen sie sich wieder entfernen.

### Warum nicht …?

In der Liste (Katalog-Ort oder eigener Eintrag) prüft **«Warum nicht vorgeschlagen?»** den Ort mit den Einstellungen dieses Wochenendes und nennt pro Tag die Gründe (z. B. «keine Risikofarbe von heute, Anreise zu lang») – oder, falls er möglich wäre, seine Punktzahl im Vergleich zu den Vorschlägen. Katalog-Orte zeigen dort auch ihren GPS-Track mit den Knöpfen swisstopo und Guru Maps.

### Notfall

Im Detailplan (Abschnitt «Unterwegs») und am Tourentag in «Dein Plan» öffnet **«Notfall: Rega 1414 · Position»** die Notfall-Karte: grosse Knöpfe zum Anrufen von Rega **1414** und **112**, darunter die eigene Position aus dem GPS in **LV95** (z. B. «2'783'495 / 1'187'388») und WGS84, mit Höhe und Genauigkeit. Die Position funktioniert auch ohne Mobilfunkdaten; die Standortfreigabe muss erteilt sein. Direkt erreichbar über `?view=sos`.

### Plan entfernen

In «Dein Plan» entfernt **«Plan entfernen»** (mit Rückfrage) den gewählten Plan; die Vorschläge bleiben, du kannst einen anderen wählen. Durchgeführte Checks des Plans werden mit entfernt.

### Navigation und Parkplatz

«Navigation (Google Maps)» im Detailplan führt zum **Parkplatz**, falls im Eintrag hinterlegt, sonst zum Startpunkt (Touren, Trails), zur Talstation (Skigebiete) bzw. zum Fotostandort.

---

## Sicherheitsregeln

Umgesetzt in [`src/engine/risk.ts`](src/engine/risk.ts) und abgesichert in [`src/engine/safety.test.ts`](src/engine/safety.test.ts):

1. Die App schreibt **nie** «sicher» – ein Test durchsucht allen App-Code und alle erzeugten Texte.
2. Das Lawinenrisiko **berechnet die App selbst** nach der Grafischen Reduktionsmethode (siehe unten), auf Basis des offiziellen SLF-Bulletins und der Steilheit der Route (SAC-Schwierigkeit). Eine eingetragene Skitourenguru-Farbe zählt zusätzlich – **die vorsichtigere Farbe gilt**. Kein Scraping. Die **SLF-Gefahrenstufe** der Warnregion lädt die App automatisch (Bulletin und Warnregionen von aws.slf.ch, offene Daten) und zeigt sie bei jeder Tour mit Gültigkeit an.
3. **Fail closed:** Eine Farbe gilt nur **am Tag, an dem sie entstanden ist**. Fehlt sie (kein gültiges Bulletin, keine Steilheit), gilt das Risiko als unbekannt – keine Vorschläge, kein Plan B, und der Vorabend-Check wechselt auf Plan B.
4. Filter nach dem Niveau pro Sportart im Profil (Skitour und Schneeschuh je Stufe 1–3): 1 → nur grün · 2 → grün und orange · 3 → zusätzlich rot. Sportarten, die du im Profil ausschaltest, werden nie vorgeschlagen.
5. Rot nur bei Stufe 3 **und** Bestätigung «Du bist in einer geschulten Gruppe?» (wird jedes Wochenende neu gefragt, nie gespeichert). Hinweis: «nur in Gruppen mit geschulten Leuten, nie allein».
6. Jede Tour zeigt Risikofarbe (immer mit Text), Gefahrenstufe und den Hinweis aufs SLF-Bulletin.

Ein Fuzz-Test prüft 300 zufällige Kombinationen aus Farben, Daten und Stufen, ein zweiter 150 Kombinationen aus Gefahrenstufe, Unterstufe, Steilheit und Profil ([`src/engine/grm.test.ts`](src/engine/grm.test.ts)).

### Eigene Risikoberechnung (GRM)

Grundlage ist die **Grafische Reduktionsmethode** aus dem Merkblatt «Achtung Lawinen» (Kernausbildungsteam Lawinen / SLF): Gefahrenstufe × steilste Stelle (ca. 20 m × 20 m) im massgebenden Hangbereich → grün («tiefe Gefahr»), orange («erhöhte Gefahr – Vorsicht, Erfahrung») oder rot («hohe Gefahr – Verzicht empfohlen»).

- **Gefahrenstufe:** aus dem aktuellen SLF-Bulletin der Warnregion, mit Unterstufe (2− · 2 · 2+ liegen bei 2,17 · 2,5 · 2,83 auf der Achse). Stufe 5 ist immer rot.
- **Steilheit im Bereich der Spur** (gering, mässig): aus der **SAC-Schwierigkeit**, die genau über die steilste Stelle definiert ist – Ski: L bis 30°, WS ab 30°, ZS ab 35°, S ab 40°, SS ab 45°; Schneeschuh: WT1/WT2 unter 25°, WT3 unter 30°, WT4 bis 30°, WT5 unter 35°, WT6 über 35°. Die App nimmt jeweils das **obere Ende** des Bereichs (z. B. ZS → 38°, ZS+ → 40°). Ohne SAC-Grad zählt die Geländemessung.
- **Steilheit im ganzen Hang** (erheblich) und **inkl. Auslauf** (gross): SAC-Wert der Spur **+ 5°**, weil der ganze Hang meist steiler ist als die Spur (vorsichtige Annahme).
- **Signalisierte Schneeschuhtrails** (SchweizMobil) bekommen ihre Farbe aus der **Trailfarbe**: blau wie WT1, rot wie WT2, schwarz wie WT3 (bis 25° bzw. 30°, ab erheblich + 5°). Die Geländemessung zählt dort nicht, weil sie vor allem die steilen Hänge neben dem Trail erfasst (bei Stufe 1 wären 119 von 396 Trails rot). Die Farbe filtert wie bei Touren nach deiner Stufe im Profil. Typisch: gering und mässig grün, erheblich orange, gross orange (blau, rot) oder rot (schwarz). Ohne Bulletin oder ohne Trailfarbe bleibt es bei «signalisiert».
- **Geländemessung nur als Ersatz:** Für Routen ohne SAC-Grad wertet der Build die swisstopo-Karte «Hangneigung über 30°» (10-m-Modell) aus (`scripts/build-steepness.mjs`): Spur ±20 m (nur Flächen, welche die Route durchquert), Hang ±150 m und Auslauf ±300 m (nur Flächen, die mit dem Spurbereich zusammenhängen, ohne Fels über 50°), jeweils ab einer zusammenhängenden Fläche von etwa 20 m × 20 m. Ein Abgleich mit den SAC-Graden zeigte, dass diese Messung im alpinen Gelände meist 1–2 Klassen zu steil misst (Gipfelaufbauten, Grate, Felsstufen, die das Modell nicht von Schnee unterscheidet) – deshalb hat der SAC-Grad Vorrang.
- **Verteilung über den Katalog** (3'143 Touren, Stand Ende November 2026): gering 72 % grün / 28 % orange · mässig 29 % grün / 64 % orange / 7 % rot · erheblich 21 % orange / 79 % rot · gross 95 % rot.
- **Grenzen** (aus der offiziellen Grafik gelesen): grün unter 40° bei Stufe 1,0, je Stufe 5° tiefer (35° bei 2,0 · 30° bei 3,0); rot ab 45° bei Stufe 1,87, je Stufe etwa 5,6° tiefer (40° bei 2,7 · 35° bei 3,6 · 30° bei 4,5). Pro Geländeklasse (Ersatzmessung) rechnet die App mit der Mitte (z. B. 37,5° für 35–40°), «unter 30°» mit 29°.
- **Vorsichtig:** keine Erleichterung für günstige Expositionen oder Höhenlagen; ohne gültiges Bulletin oder ohne Steilheit keine Farbe (fail closed); eine eingetragene Skitourenguru-Farbe kann eine berechnete nie verbessern. Eigene Orte ohne Katalogroute: mit SAC-Grad bei gering und mässig berechnet, ab erheblich nur mit eingetragener Farbe.
- **Zeit:** Am Donnerstag gilt das Bulletin von heute mit «am Vorabend neu prüfen»; der Vorabend-Check verlangt ein Bulletin, das den Tag des Plans abdeckt (erscheint um 17:00 am Vortag).
- **Im Detailplan** zeigt der Risikoblock die Lawinenprobleme des Bulletins (z. B. «Triebschnee · N, NO, O · über 2400 m») mit Windrose der kritischen Expositionen und dem Hinweis, ob ihr Höhenbereich die Tour betrifft, sowie eine kleine GRM-Grafik mit dem Punkt der Tour.
- Die Berechnung ist eine Planungshilfe und ersetzt die Beurteilung vor Ort nicht.

---

## JSON-Format der eigenen Liste

Unter *Profil → Präferenzen → Backup und Import → JSON-Datei wählen* lassen sich zwei Formate importieren. Ungültige Dateien werden mit Fehlerliste abgelehnt, es wird dann nichts geändert.

### 1. Kandidatenliste (eigene Liste, wird immer zusammengeführt)

Entweder ein Array `[ … ]` oder ein Objekt `{ "candidates": [ … ] }`:

```json
{
  "candidates": [
    {
      "id": "pizol",
      "name": "Pizol",
      "kind": "ski_tour",
      "region": "Sarganserland",
      "valley": { "lat": 46.985, "lon": 9.425, "elevation": 2220 },
      "summit": { "lat": 46.9703, "lon": 9.3967, "elevation": 2844 },
      "elevationGain": 700,
      "durationHours": 4,
      "travelMinutes": { "home": 75 },
      "eveningPossible": false,
      "done": true,
      "active": true,
      "link": "https://www.sac-cas.ch/de/huetten-und-touren/sac-tourenportal/",
      "note": "Start ab Bergstation"
    },
    {
      "name": "Rigi Kulm",
      "kind": "photo_spot",
      "valley": { "lat": 47.0856, "lon": 8.4419, "elevation": 440 },
      "summit": { "lat": 47.0567, "lon": 8.485, "elevation": 1797 },
      "durationHours": 1.5,
      "approachMinutes": 10
    }
  ]
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | nein | Eindeutige ID. Fehlt sie, wird eine erzeugt. Gleiche ID = Eintrag wird überschrieben. |
| `name` | ja | Name |
| `kind` | ja | `ski_resort` · `ski_tour` · `snowshoe_trail` · `photo_spot` |
| `region` | nein | Text |
| `difficulty` | nein | SAC-Grad, z. B. `WS+` (Ski) oder `WT3` (Schneeschuh) – Grundlage der eigenen Risikoberechnung |
| `valley` | ja | `{ lat, lon, elevation }` – Talstation, Startpunkt, Trailstart; bei Fotospots der **Talpunkt** für die Nebelmeer-Erkennung (tief im Tal davor) |
| `summit` | ja | `{ lat, lon, elevation }` – Bergstation, Gipfel, höchster Punkt bzw. **Fotostandort** |
| `elevationGain` | bei Touren/Trails | Höhenmeter |
| `durationHours` | ja | Zeit vor Ort in Stunden (0.1–24): Tour total, Skitag, bei Fotospots Mindestaufenthalt |
| `approachMinutes` | nein | Fotospots: Zustieg vom Parkplatz, einfach, Minuten |
| `travelMinutes` | nein | `{ "<Startpunkt-ID>": Minuten }`, einfache Fahrt. Fehlt ein Wert, schätzt die App aus der Luftlinie («geschätzt»). Die Startpunkt-IDs stehen im Backup unter `profile.startPoints`. |
| `signposted` | nein | Schneeschuh: signalisierter Trail (`true`) braucht keine Farbe, bekommt aber eine aus der Trailfarbe (`difficulty` blau/rot/schwarz) und dem Bulletin; sonst gilt er als Tour im Lawinengelände |
| `eveningPossible` | nein | Tour/Trail auch nach Sonnenuntergang (klare Nacht, Mond) |
| `priceChf` | nein | Skigebiet: Tageskarte in CHF (wird nur angezeigt) |
| `done` | nein | «schon gemacht» (bewährt), Standard `false` |
| `active` | nein | Wird vorgeschlagen, Standard `true` |
| `parking` | nein | `{ lat, lon }` – Parkplatz für die Navigation (Google Maps) |
| `favorite` | nein | Merkliste (Spot-Radar), Standard `false` |
| `difficulty` | nein | Schwierigkeit: SAC-Skala (`L`, `WS`, `ZS` …, `WT1`–`WT6`) oder Trail-Farbe (`blau`, `rot`, `schwarz`) |
| `packing` | nein | Liste zusätzlicher Gegenstände für die Packliste |
| `photoSpotIds` | nein | IDs zugeordneter Fotospots (sonst automatisch im Umkreis von 10 km) |
| `link` | nein | Muss mit `http://` oder `https://` beginnen |
| `note` | nein | Text |
| `gpx` | nein | GPX-Track als Text (für den GPX-Export im Detailplan) |

Koordinaten in WGS84 (Dezimalgrad), Höhen in Metern über Meer. Im Editor der App kannst du statt Koordinaten auch einen **swisstopo-Link** (map.geo.admin.ch) einfügen – die App liest die Koordinaten daraus. Anreisezeiten aller Einträge trägst du am schnellsten unter *Liste → Anreisezeiten* in einer Tabelle ein (leere Felder zeigen die Schätzung).

### 2. Vollständiges Backup

Erzeugt von *Backup als JSON speichern*; Import wahlweise **zusammenführen** oder **alles ersetzen**:

```json
{
  "format": "wochenend-planer",
  "version": 1,
  "exportedAt": "2026-12-06T19:00:00.000Z",
  "profile": {
    "equipment": ["alpine_ski", "touring_ski", "skins", "avalanche_kit", "snowshoes", "camera", "tripod"],
    "activities": {
      "ski_tour": { "enabled": true, "level": 2 },
      "snowshoe": { "enabled": true, "level": 2 },
      "ski": { "enabled": true, "level": 1 },
      "photo": { "enabled": true, "level": 1 }
    },
    "maxDifficulty": { "ski_tour": "WS", "snowshoe": "mittel" },
    "fitness": { "maxElevationGain": 1200, "maxHours": 6 },
    "earliestStart": 300,
    "startPoints": [{ "id": "home", "name": "Zuhause", "lat": 47.3769, "lon": 8.5417 }]
  },
  "candidates": [],
  "riskEntries": [{ "candidateId": "pizol", "color": "green", "dangerLevel": 2, "date": "2026-12-03", "source": "Skitourenguru (manuell)" }],
  "feedback": [{ "weekend": "2026-12-05", "implemented": true, "fittingSuggestions": 2, "strictness": "fitting" }],
  "weekendPlans": []
}
```

- `activities`: pro Sportart (`ski_tour`, `snowshoe`, `ski`, `photo`) `enabled` und `level` 1–3 (begrenzt bei Skitour und Schneeschuh die Risikofarben). Ältere Backups mit einem einzigen `riskLevel` werden weiterhin gelesen.
- `equipment`: `alpine_ski`, `touring_ski`, `skins`, `avalanche_kit` (LVS, Sonde, Schaufel), `snowshoes`, `camera`, `tripod`
- `earliestStart`: Minuten nach Mitternacht (300 = 05:00)
- `riskEntries[].color`: nur `green`, `orange`, `red`; `dangerLevel` 1–5; `date` = Tag der Eingabe (gilt nur an diesem Tag)
- `feedback[].strictness`: `too_easy`, `fitting`, `too_hard`; `fittingSuggestions` 0–3; optional `ratings`: `[{ suggestionId, candidateId, activity, fits }]`
- Das Wetter wird nicht exportiert (wird neu geladen).

---

## Grenzwerte anpassen

Alle Grenzwerte stehen in **einer** Datei: [`src/engine/thresholds.ts`](src/engine/thresholds.ts). Die wichtigsten:

| Bereich | Wert | Standard |
|---|---|---|
| `time.budgetHours` | Tür zu Tür: ganzer / halber Tag | 12 h / 6 h |
| `time.tourStartPreferred` | Start am Ausgangspunkt | 08:30 |
| `time.daylightMarginMinutes` | Tagestouren zurück vor Sonnenuntergang | 30 min |
| `fitness.dayFormFactor` | locker / normal / stark | 0.7 / 1.0 / 1.15 |
| `fitness.feedbackStep` / `feedbackCap` | Strenge-Feedback verschiebt Kondition | ±5 % / max. ±15 % |
| `weather.ski.gustKnockout` | Böen, ab denen ein Skitag wegfällt | 70 km/h |
| `weather.tour.gustKnockout` | Böen, ab denen eine Tour wegfällt | 60 km/h |
| `fogSea.*` | Nebelmeer: tiefe Wolken im Tal, klarer Gipfel, Inversion | 70 % / 30 % / ≥ 0 °C |
| `scoring.minConditionScore` | Mindestnote Bedingungen | 35 |
| `selection.targetNew` | neue Optionen pro Wochenende | 1 |
| `travelEstimate.*` | Anreise-Schätzung aus der Luftlinie | Auto: Faktor 1.3, 70 km/h, +10 min · ÖV: Faktor 1.4, 40 km/h, +30 min |
| `grm.*` | eigene Risikoberechnung | grün unter 40° − 5°/Stufe · rot ab 45° bei 1,87 − 5,6°/Stufe · Unterstufen 1/6 · 1/2 · 5/6 · ganzer Hang SAC-Wert + 5° |
| `snow.*` | gemessene Schneehöhe | Station ≤ 12 km, Höhenband Start − 200 m bis Gipfel + 300 m, ≤ 2 Tage alt · min. 40 cm Skitour, 30 cm Schneeschuh |
| `routing.*` | berechnete Anreise | Auto × 1.1 + 10 min · Fussweg 4 km/h · max. 60 min zur Haltestelle · erste Abfahrt ÖV 05:30 · 120 Fahrplan-Abfragen pro Berechnung |
| `photoAddOn.radiusKm` | automatische Fotospots im Umkreis | 10 km |

Nach einer Änderung `npm test` laufen lassen und pushen.

---

## Projektstruktur

```
app/
├─ src/
│  ├─ engine/        Reine Funktionen, ohne Browser testbar
│  │  ├─ thresholds.ts   alle Grenzwerte
│  │  ├─ types.ts        Datenmodell
│  │  ├─ risk.ts         Risikofarben, Fail closed, Filter
│  │  ├─ conditions.ts   Wetternoten pro Aktivität
│  │  ├─ fogSea.ts       Nebelmeer-Heuristik
│  │  ├─ timing.ts       Zeitbudget, Startzeit, Tageslicht
│  │  ├─ fit.ts          Kondition, Tagesform, Feedback
│  │  ├─ photoAddOn.ts   Fotospot + Lichtzeit pro Sport-Vorschlag
│  │  ├─ suggest.ts      Ausschluss → Bedingungen → Passung → Auswahl + Plan B
│  │  ├─ eveningCheck.ts Vorabend-Check
│  │  ├─ texts.ts        alle Textbausteine (Deutsch)
│  │  └─ *.test.ts       Tests, inkl. safety.test.ts
│  ├─ data/          IndexedDB (Dexie), Open-Meteo, Backup, Startliste
│  └─ ui/            React-Screens (Wochenende, Liste, Profil), Routing, Stile
├─ public/           App-Symbole
└─ scripts/          Symbol-Generator
```

---

## Datenquellen und Lizenzen

- **Anreise:** Fahrzeiten vom öffentlichen Routenserver [OSRM](https://project-osrm.org/) (Kartendaten © OpenStreetMap-Mitwirkende), ÖV-Fahrplan von [transport.opendata.ch](https://transport.opendata.ch/). Gesendet werden nur der auf ~1 km gerundete Startpunkt und die Koordinaten der Orte; die Ergebnisse bleiben im Gerät (Auto 90 Tage, ÖV 30 Tage).
- **Lawinenbulletin:** [SLF](https://www.slf.ch) Bulletin (CAAML) und Warnregionen über aws.slf.ch, offene Daten – Quellenangabe «Lawinenbulletin: SLF».
- **Hangneigung:** swisstopo «Hangneigung über 30°» (Geobasisdatensatz 41.6), WMTS.
- **Schnee:** [SLF](https://www.slf.ch) Messnetz IMIS (Schneehöhe, Neuschnee), SLF Data Service, CC BY 4.0 – Quellenangabe «Schneedaten: SLF (IMIS)» mit Link auf jeder Seite.
- **Skigebiete:** [LiftRadar](https://liftradar.eu) (offene Lifte, Pisten, Schnee), CC BY 4.0 – Quellenangabe auf jeder Seite, im Detailplan mit Link auf die Seite des Gebiets und die ursprüngliche Quelle.
- **Webcam-Links:** © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende, ODbL.
- **Wetter:** [Open-Meteo](https://open-meteo.com/) – *Weather data by Open-Meteo.com*, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), nicht kommerziell. Modell `meteoswiss_icon_seamless` (MeteoSchweiz ICON-CH1/CH2, ca. 5 Tage), stundenweise ergänzt durch `best_match` (global). Sichtweite stammt immer aus dem globalen Modell (ICON-CH liefert keine). Die Quellenangabe ist auf jedem Screen sichtbar.
- **Lawinenrisiko:** eigene Berechnung (GRM) aus dem SLF-Bulletin und dem SAC-Grad. Farben von [Skitourenguru](https://www.skitourenguru.ch) lassen sich nicht mehr eintragen (ältere Einträge aus Backups zählen weiterhin, die vorsichtigere Farbe gilt). Kein Scraping.
- **Sonne & Mond:** lokal mit [suncalc](https://github.com/mourner/suncalc).
- **Karten:** Links auf [map.geo.admin.ch](https://map.geo.admin.ch) (swisstopo).
- **Bilder:** Wikipedia (de/fr/it/en), Wikidata, Wikimedia Commons – Lizenz und Urheber pro Bild im Detailplan.
- **Hütten:** swisstopo «Unterkünfte Winter» (© swisstopo / SAC), Links auf die SAC-Hüttenseiten.
- **Seen und Sichtlinie:** swisstopo swissNAMES3D (Seenamen und -flächen), swissALTI3D über den Profil- und Höhendienst von api3.geo.admin.ch.
- **Routenlinien:** geo.admin.ch (© swisstopo / SAC, ASTRA / SchweizMobil).
- **Schrift:** Inter (SIL Open Font License), lokal eingebunden.

---

## Bekannte Grenzen

- **Startliste und Skigebiete:** Beispiele bzw. eingebaute Skigebiete mit **ungefähren** Koordinaten – bei Bedarf prüfen («In swisstopo prüfen» im Editor).
- **Katalog-Routen:** Start und Gipfel werden aus der Routenlinie und dem Höhenmodell abgeleitet; Dauer = SAC-Aufstiegszeit plus geschätzte Abfahrt.
- **Anreise Auto:** eigene Minuten (Tabelle *Anreisezeiten*) haben Vorrang, sonst die berechnete Fahrzeit (OSRM, ohne Verkehr und Wintersperren, deshalb × 1.1 + 10 min), sonst eine Schätzung aus der Luftlinie («geschätzt»).
- **Anreise ÖV:** schnellste Verbindung am Samstagmorgen zwischen der Haltestelle beim Startpunkt und der Haltestelle beim Start der Aktivität, plus geschätzter Fussweg. Liegt keine Haltestelle in einer Stunde Fussweg, gilt der Ort als nicht erreichbar. Pro Berechnung werden höchstens 120 Fahrplan-Abfragen gemacht, die aussichtsreichsten Orte zuerst; der Rest wird geschätzt und beim nächsten Mal nachgeholt. Keine Abfahrt vor 05:30 (erste Züge). Der Detailplan zeigt die konkrete Hin- und Rückfahrt; vor der Abfahrt in der SBB-App prüfen.
- **Kalender auf dem iPhone:** ob die installierte App den Dialog «Zum Kalender hinzufügen» direkt öffnet, hängt von der iOS-Version ab – bitte testen.
- **Foto-Zusatz:** Die Fahrt zwischen Fotospot und Aktivität wird vorsichtig aus der Luftlinie geschätzt; Bergketten kennt die App nicht. Fotospots deshalb am besten selbst zuordnen.
- **Skigebiete:** Lifte und Pisten sind der gemeldete Stand von heute, nicht von offizieller Stelle zusammengetragen; Andrang ist nicht berücksichtigt (keine freie Datenquelle).
- **Webcams:** nur, was in OpenStreetMap eingetragen ist (rund 140); eine Webcam in der Nähe kann ein anderes Tal zeigen.
- **Kurzbefehle:** öffnen je nach iOS Safari statt der App (siehe oben).
- **Nebelmeer:** erste, einfache Heuristik – nach den Testwochenenden in `thresholds.ts` kalibrieren.
