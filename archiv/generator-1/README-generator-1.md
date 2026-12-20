# Floralia Studio

Lokal laufende, deutschsprachige Anwendung für generative botanische Kunst aus geometrisch exakten Kreisen. Es gibt zwei Betriebsarten:

- **Klassik** reproduziert die HTML-Referenz ([`reference/floralia-referenz.html`](reference/floralia-referenz.html)) Operation für Operation.
- **Studio** (Standard) baut darauf auf. Es hat unabhängige Regler, eine feinere Verästelung, verschachtelte Kreisgruppen, Tiefenebenen, drei Kompositionsvarianten, Formate, eine eigene Palette und einen druckfähigen SVG-Export.

Zur Laufzeit gibt es keine Netzwerkanfragen, keine externe Bildgenerierung und keine Bitmaps.

## Start

```bash
npm ci                 # Abhängigkeiten aus package-lock.json
npm run dev            # Entwicklungsserver, http://localhost:5173
npm run build          # Typecheck (tsc -b) und Produktionsbuild nach dist/
npm run preview        # Produktionsbuild lokal ansehen
npm run typecheck      # nur TypeScript (Strict Mode)
npm test               # Vitest: Engine, Export, Projekt, Klassik gegen Referenz
npm run test:browser   # Playwright: 1440 × 900 und 390 × 844 (baut vorher)
npm run outputs        # Beispielausgaben, Vergleichstafeln, Renderer-Abgleich nach outputs/
```

`npm run outputs` nutzt Chromium (Playwright) und `@resvg/resvg-js`. Wenn `rsvg-convert`, ImageMagick und Inkscape installiert sind, prüft es auch mit diesen Programmen. Fehlt eines davon, steht das im Bericht als „nicht geprüft“.

## Ergebnisse (Stand dieses Commits)

**Geprüfte SVG-Dateien**

| Datei | Inhalt |
|---|---|
| [Klassik, Seed 2319, 600 × 450 mm, ohne Beschnitt](outputs/floralia_klassik_seed-2319_kamelie_600x450mm_beschnitt-0mm.svg) | Klassik mit Startwerten, Kamelie. `width="600mm" height="450mm" viewBox="0 0 1200 900"` |
| [Studio, Wada 339, 600 × 450 mm, 3 mm Beschnitt](outputs/floralia_studio_seed-1408_wada-339-abend-am-hafen_600x450mm_beschnitt-3mm.svg) | Studio-Startmotiv in „Abend am Hafen · 339“. `width="606mm" height="456mm" viewBox="-6 -6 1212 912"` |
| [Studio, Wada 339, ohne Beschnitt](outputs/floralia_studio_seed-1408_wada-339-abend-am-hafen_600x450mm_beschnitt-0mm.svg) | Gegenstück für den Beschnittvergleich |
| [Hochformat A2, füllend, 3 mm](outputs/floralia_studio_seed-1408_wada-339-abend-am-hafen_420x594mm_beschnitt-3mm.svg) | 420 × 594 mm, abweichendes Seitenverhältnis, beschnitten |
| [Hochformat A3, eingepasst, 3 mm](outputs/floralia_studio_seed-1408_kamelie_297x420mm_beschnitt-3mm.svg) | 297 × 420 mm mit Rändern und Clip-Pfad |

**Weitere Ausgaben:** [Projekt-JSON Studio](outputs/referenzprojekt-studio.json), [Klassik](outputs/referenzprojekt-klassik.json) und [Studio Wada 339](outputs/referenzprojekt-studio-wada-339.json). Dazu PNG-Beispiele in 4800 × 3600 ([Kamelie](outputs/beispiel-studio-kamelie-4800x3600.png), [Wada 339](outputs/beispiel-studio-wada-339-4800x3600.png)) und Vergleichstafeln ([12 Paletten Studio](outputs/vergleich-paletten-studio.png), [12 Paletten Klassik](outputs/vergleich-paletten-klassik.png), [Seeds × Varianten](outputs/vergleich-seeds-varianten.png), [Ast- und Blütenmengen](outputs/vergleich-mengen.png)). Die Messwerte stehen in [`outputs/pruefung/bericht.json`](outputs/pruefung/bericht.json).

**Seeds und Parameter.** Das Studio-Startmotiv ist Seed 1408, Kamelie, Variante „Weite Krone“, 4:3, alle Regler auf den Startwerten der Tabelle unten. Klassik nutzt Seed 2319, Kamelie, Dichte 79, Größe 100, Deckkraft 66, Hintergrund 63, Ausschnitt 100. Die Tafel „Seeds × Varianten“ verwendet die Seeds 1408, 2319 und 90210.

### Messwerte

| Prüfung | Ergebnis |
|---|---|
| Klassik gegen Original: Zeichenoperationen (Seeds 2317, 2319, 2324; Wada-Paletten 241, 287, 324, 339; Extremwerte; Hintergrund 0) | identische Folge von Linien, Füllungen und Konturen (Toleranz 1e-9), gleiche Papierfarbe. Die Referenz meldet bei Seed 2319 „17.152 Kreise“, die Szene zählt ebenso viele. |
| Klassik gegen Original: Pixel, 2400 × 1800 in Chromium | mittlere Abweichung 0,000, maximal 2 von 255 |
| Canvas gegen gespeicherte SVG in resvg, Klassik, 2400 × 1800 | Mittel 0,79 / 255 (R 0,69, G 0,82, B 0,85), Anteil > 32: 0,004 % |
| Canvas gegen SVG in resvg, Studio 339, 2400 × 1800 | Mittel 0,59 / 255 |
| Canvas gegen SVG in resvg, Studio 339 mit Beschnitt, 2424 × 1824 | Mittel 0,59 / 255 |
| Beschnitt: 2424 × 1824, je Seite 12 px ab, gegen Export ohne Beschnitt (2400 × 1800) | resvg Mittel 0,001, Canvas Mittel 0,002 |
| rsvg-convert 2.58 gegen Canvas | Mittel 0,80 / 255 |
| ImageMagick 6.9 (Delegat librsvg, 96 dpi → 2268 × 1701 = 600 mm bei 96 dpi) gegen resvg | Mittel 1,01 / 255 |
| Inkscape 1.2.2: PNG-Export, `--query-all`, PDF-Export | Mittel 0,72 / 255 gegen resvg. 26 563 Objekte, alle sechs Ebenen (`ebene-papier` … `ebene-foreground`) erkannt, Vektor-PDF erzeugt |

Die Differenzbilder und 400-%-Ausschnitte liegen in [`outputs/pruefung/`](outputs/pruefung/). Die Abweichungen sind gleichmäßig verteilte Kantenglättung: Kein Zweig fehlt, es gibt keine falsche Ebene, keine gestauchten Kreise und keine abgeschnittenen Konturen. Einzelne Pixel weichen bis 70 bis 90 ab, und zwar an sehr dünnen, halbtransparenten Ringen, die die Renderer unterschiedlich glätten.

**Kreiszahlen.** Die Klassik-SVG enthält 16 323 `circle`-Elemente, die Szene 17 152 Kreisoperationen. Das Original zeichnet auch Kreise, die vollständig außerhalb der Bildfläche liegen. Der Export lässt Objekte weg, die samt Konturbreite vollständig außerhalb des Dokuments (Endformat plus Beschnitt) liegen. Die Tests prüfen, dass die Zahl der `circle`-Elemente genau den Kreisoperationen entspricht, die für die Ausgabe vorgesehen sind.

### Tests

- `npm test`: 60 Tests grün. Abgedeckt sind Klassik gegen die Referenz, Determinismus (Doppelausführung, JSON-Rundreise, Reload mit geleertem Modulcache), gleicher Geometrie-Hash in allen 12 Paletten (und der eigenen Palette), kein Zeitstempel im SVG und kein `Math.random` in Engine und Renderern. Weiter: beide Mengenregler bei 0, 25, 50, 75 und 100 mit 4 Seeds (monoton, Teilmengen, Positionsstabilität, deutliche Zunahme) und angebundene Kindäste (Abstand zur Elternlinie unter 1e-9). Dazu Größenskalierung um den Anker, getrennte Hintergrundebenen, Grenzfälle (maximaler Detailgrad mit Budgetmeldung, leere Blütenebene, reine Konturen mit 0 % Konturstärke, alle Formate, 120 Seed-Varianten-Kombinationen), Druckgeometrie, SVG-Validierung (XML, Namespace, Maße, viewBox, eindeutige IDs, Referenzen, Zahlen, verbotene Elemente, Kreiszahl), Testkreis im Beschnitt, Projektvalidierung und Verlauf.
- `npm run test:browser`: 20 Tests grün, je 10 Szenarien in 1440 × 900 und 390 × 844. Geprüft werden das fertige Startbild, keine Überbreite, aufklappbare Gruppen, keine abgeschnittenen Werte, die Tab-Reihenfolge, die Tastaturbedienung (Regler, Rückgängig/Wiederholen, Palette per Pfeiltaste), „Neuer Baum“ und „Neue Farbe“, der Moduswechsel, die Wiederherstellung nach Reload, beschädigter Speicher und beschädigter Import, schnelles Ziehen mit sofortigem SVG-Export (die Datei enthält exakt den Endzustand), der Exportdialog (Vorlagen, Hoch/Quer, Einpassen mit Rändern, Transparenz, Vorprüfung, PNG-Download), Projekt speichern und laden.
- `npm run build` und `npm run typecheck` laufen fehlerfrei.

### Nicht oder nur eingeschränkt geprüft

- Manuelles Arbeiten mit echten Touch-Geräten, Screenreadern und Safari/Firefox habe ich nicht getestet. Die Browsertests laufen nur in Chromium, die Mobilansicht ist emuliert.
- Adobe Illustrator, Affinity und ein echter Druck wurden nicht getestet. Geöffnet wurde die SVG in resvg, librsvg (rsvg-convert), ImageMagick (über librsvg), Inkscape 1.2.2 und Chromium.
- Ein Belichtungs- oder Farbproof findet nicht statt. Die Farbwerte sind sRGB ohne Farbverbindlichkeit.
- Inkscape und rsvg-convert rastern beide über Cairo und liefern nahezu gleiche Bilder. Als wirklich unabhängige Renderer zählen deshalb resvg, Cairo und Skia (Chromium).

## Architektur

```
Projektzustand → Geometrie → Farbzuweisung → geordnete Szene → Canvas-Vorschau | SVG | PNG
```

| Modul | Aufgabe |
|---|---|
| `src/engine/random.ts` | Klassik: LCG der Referenz (`Math.imul`, 32-Bit-Überlauf). Studio: `floralia-prng-1` (FNV-1a mit Murmur3-Finalizer über einen Schlüssel aus Seed, Ebene, Astpfad, Knoten, Blüten-ID und Merkmal, dann mulberry32) |
| `src/engine/classic.ts` | verlustarme Extraktion der Referenz. Bildet auch das Canvas-Verhalten nach, dass `globalAlpha` Werte außerhalb von [0, 1] ignoriert |
| `src/engine/composition.ts` | Varianten, Zielregionen, Gewichtsfeld (48 × n) mit Ausschlusszonen und Value Noise |
| `src/engine/skeleton.ts` | Astgerüst, Aktivierungsschwellen, verjüngte Silhouetten (beidseitige Normalen, runde Kappen) |
| `src/engine/blossoms.ts` | Kandidaten, Prioritäten mit Verdrängung, Blütengeometrie (Spirale mit goldenem Winkel, Rekursion) |
| `src/engine/palettes.ts`, `color.ts` | 12 Farbwelten, Rollen, OKLCH-Tonleitern mit Rückführung in den Gamut, eigene Palette |
| `src/engine/studio.ts` | Ebenen und Szene, Cache nach Abhängigkeiten, Budget |
| `src/engine/scene.ts` | Szenentypen (Version, Viewport, Papier, Ebenen, geordnete Befehle mit stabiler ID, Ebene und Eltern-ID) |
| `src/render/canvas.ts`, `svg.ts` | zwei Renderer derselben Szene mit identischem Culling (`output.ts`) |
| `src/render/printGeometry.ts`, `preflight.ts`, `exportFile.ts` | Endformat, Beschnitt, Einpassen/Beschneiden, Pixelmaße, Vorprüfung, Dateiname |
| `src/workers/` | Generator-Worker mit fortlaufender Anfrage-ID. Es ist immer nur eine Anfrage unterwegs, die neueste wird nachgereicht |
| `src/state/project.ts` | JSON-Projekt, Validierung, Verlauf, Dateinamen |
| `src/ui/` | React-Oberfläche: Artboard, Inspector, PalettePicker, ExportDialog |

### Entscheidungen

- **Eine Szene je Zustand.** Canvas und SVG lesen dieselben Befehle, dieselbe Druckgeometrie und dieselbe Sichtbarkeitsprüfung. Der Export fordert vom Client exakt die Szene des aktuellen Zustands an (über einen Cache-Schlüssel) und wartet darauf. Eine vereinfachte Zwischenvorschau gibt es nicht. Beim Ziehen wird der jeweils letzte fertige Zwischenstand leicht abgeblendet gezeigt, danach wechselt die Ansicht zuverlässig in die finale Szene.
- **Stabile Regler.** Äste haben feste Schwellen, wobei die Schwelle eines Kindes immer über der des Elternasts liegt. Bei 0 % bleibt nur der Stamm. Blütenkandidaten werden einmal bewertet: Kronengewicht, Art (Spitze, Knoten, Seitentrieb), Generation, Verdrängung (große Gruppen verdrängen große stärker) und stabiler Zufall. Sie werden mit der ID als letztem Kriterium sortiert, und der Rang ist die Schwelle. Kandidaten in starken Ruhezonen bleiben auch bei 100 % gesperrt. Farbe, Deckkraft, Papier und Hintergrundebenen fließen nicht in die Geometrie ein.
- **Größe.** Die Blütengröße skaliert jede Blüte um ihren Anker, die Rekursionsgrenze wird ohne Skalierung bestimmt. Die Größenstreuung wirkt geometrisch zwischen dem Mittelwert 20 und dem nominalen Radius (Bereiche 3–14, 15–50, 55–130).
- **Bildausschnitt.** Der Zoom der Arbeitsfläche ist reine Ansicht. Der exportwirksame Ausschnitt ist die Motivtransformation `matrix(s 0 0 s tx ty)` der Szene. Klassik übernimmt `translate(600,380) scale(z) translate(-600,-380)` aus dem Original.
- **Formate.** „Neu komponiert“ hält die Fläche von 1 080 000 E² und nutzt normalisierte Anker, zum Beispiel 3:4 = 900 × 1200. „Aus 4:3 beschnitten“ nimmt das größte Fenster innerhalb von 1200 × 900 um den Fokus. Beide Varianten werden im Inspector als echte Vorschau gerendert.
- **Randgeometrie.** Geometrie wird bis 130 Einheiten außerhalb erzeugt. Bei 10 mm Beschnitt reicht das bis zu einem Endformat von rund 92 mm Breite. Das Mindestendformat im Dialog ist 100 mm.
- **Budget.** Das Budget liegt bei 12 000 Ästen und 400 000 Kreisen. Vorab wird eine Obergrenze berechnet. Wird sie überschritten, zählt der Generator genau. Liegt auch die genaue Zahl darüber, erscheint eine verständliche Meldung und das letzte gültige Bild bleibt stehen. Es wird nichts still abgeschnitten.
- **Klassik ist begrenzt.** Die Oberfläche markiert die fehlenden Funktionen und bietet „Zu Studio wechseln“. Klassik ist fest auf 4:3 eingestellt, der Export ist derselbe vollständige SVG-Export.
- **Paletten.** Die deutschen Namen sind Arbeitstitel. Die Werte sind digitale Näherungen nach Sanzō Wada (Referenz: `https://wadacolors.com/combinations/<Nr>/`) und liegen lokal vor. Studio ordnet je Palette Haupt-, Begleit-, Akzent- und Strukturfarbe bewusst zu. Die Familien verteilen sich auf etwa 65/25/10 % der Hauptäste, die Kindäste erben ihre Familie mit 85 %, und große Gruppen sind heller als kleine. Die hellste Tonstufe hält einen Abstand von mindestens 0,07 OKLab-L zum Papier.

## Bedienung

- **Kopfzeile:** Modus, Seed, „Neuer Baum“ (behält die Palette), Palettenauswahl mit ‹ › und Farbfeldern, „Neue Farbe“ (behält den Baum), Rückgängig und Wiederholen (Strg+Z, Strg+Umschalt+Z).
- **Pfeiltasten ← →** wechseln die Palette, solange kein Eingabefeld den Fokus hat.
- **Regler** haben eine Bezeichnung, eine Zahleneingabe, eine Wertanzeige mit Einheit, einen Einzelreset und einen Hilfetext. Ein abgeschlossener Zug ergibt genau einen Verlaufseintrag.
- **Zähler:** Unter der Vorschau stehen getrennt die aktiven Äste, die Hauptblüten und die gezeichneten Kreise.
- **„Alle Farbwelten vergleichen“** rendert dasselbe Motiv in allen 12 Paletten, aber erst beim Aufklappen. Ein Klick übernimmt die Palette.
- **Projekt speichern und laden** arbeitet mit JSON. Der Zustand wird außerdem automatisch lokal gespeichert. Beschädigte oder unbekannte Projekte erzeugen eine Meldung und überschreiben das aktuelle Bild nie.

#### Mehrere Pflanzen (Studio)

Im Abschnitt „Pflanzen“ des Inspektors lassen sich bis zu 6 Pflanzen auf eine Leinwand legen. Die Liste ist die Malreihenfolge: Jede Pflanze wird vollständig mit ihren eigenen Ebenen gezeichnet, die letzte liegt vorne.

- **Auswählen:** Ein Klick wählt die Pflanze. Seed, „Neuer Baum“, Variante, alle Ast- und Blütenregler und die Hintergrundschalter wirken dann auf diese Pflanze.
- **Leinwand:** Palette, Format und Bildausschnitt gelten für alle Pflanzen gemeinsam.
- **Je Pflanze:** Position waagerecht (−50 bis 50 % der Breite), Größe (40 bis 160 %, um die Mitte der Unterkante), Spiegeln, Sichtbarkeit.
- **Reihenfolge:** „Nach vorne“ und „Nach hinten“ verschieben die gewählte Pflanze, „Entfernen“ löscht sie. Alles lässt sich rückgängig machen.
- **Neue Pflanzen** übernehmen die Einstellungen der gewählten Pflanze. Sie bekommen einen eigenen, deterministischen Seed, werden versetzt, auf 80 % verkleinert und gespiegelt. Ihre eigenen Hintergrundebenen sind zunächst aus, damit frühere Pflanzen nicht vernebelt werden.
- **Export:** Jede Pflanze hat eigene Ebenen (`ebene-p2-blossoms` …), deren IDs mit `p{ID}-` beginnen. Eine einzelne, unveränderte Pflanze ergibt exakt die bisherige Szene und SVG. Projekte ohne Pflanzenliste bleiben gültig, das Format ist abwärtskompatibel.

## Studio-Parameter

| Regler | Bereich | Start |
|---|---:|---:|
| Astmenge | 0–100 % | 64 |
| Verzweigungstiefe | 1–8 | 5 |
| Spreizung | 10–85° | 48 |
| Unregelmäßigkeit | 0–100 % | 38 |
| Stammstärke | 1–16 E | 5,6 |
| Feinheit der Zweige | 0–100 % | 72 |
| Blütenmenge | 0–100 % | 79 |
| Blütengröße | 25–200 % | 100 |
| Größenstreuung | 0–100 % | 78 |
| Verschachtelung | 0–4 | 2 |
| Kreise je Hauptblüte | 4–40 | 16 |
| Reine Konturen | 0–100 % | 23 |
| Konturstärke | 0–250 % | 100 |
| Deckkraft | 0–100 % | 66 |
| Hintergrund | 0–100 % | 63 |
| Rauchgraue Ebene | 0–100 % | 60 |
| Freifläche | 0–100 % | 42 |
| Bildausschnitt | 100–250 % | 100 |

Dazu kommen Schalter für die hellen Silhouetten und die rauchgraue Vegetation, die Variante (Weite Krone, Seitlicher Zweig, Hängender Garten), das Format (8 Seitenverhältnisse) samt Formatmodus und das Ausschnittzentrum. Bei 100 % reinen Konturen und 0 % Konturstärke erklärt die Vorschau, warum keine Blüten sichtbar sind.

## Export und Druck

- **Endformat und Dateiformat sind getrennt.** Das Endformat ist die Größe nach dem Schnitt: A4 bis A1, 400 × 300, 600 × 450, 800 × 600 mm oder frei. Dazu gibt es Hoch- und Querformat und eine Sperre für das Seitenverhältnis. Der Beschnitt (0–10 mm je Seite) wird außen addiert.
- **Weicht das Seitenverhältnis ab,** zeigt der Dialog den wegfallenden Anteil („Füllend beschneiden“, mit Fokuspunkt) beziehungsweise die entstehenden Ränder („Vollständig einpassen“). Beide Achsen nutzen denselben Faktor.
- **Die Vorschau** zeigt die Beschnittzone, eine ausblendbare Schnittkante, transparente Bereiche als Schachbrett, kritische Stellen und bei aktiver Mindeststrichkorrektur einen Vorher/Nachher-Vergleich. Schnittmarken landen nie im Kunstwerk.
- **SVG:** UTF-8, eigenständig, `circle` für jeden Kreis, `path` für Astsilhouetten, `line` für Klassik-Äste. Alle Präsentationsattribute stehen explizit am Element. Es gibt keine Gruppen-Opacity, kein CSS, keine Skripte, Bilder, Filter, Fonts oder Daten-URLs. Zahlen haben vier Nachkommastellen mit Dezimalpunkt. Die Ebenen sind Inkscape-Ebenen: Papier, Hintergrund (Silhouetten, Rauch) und Hauptbaum (Äste, Blüten, Vordergrund). Das Projekt-JSON liegt XML-escaped in `<metadata>`. Der Dateiname enthält Modus, Seed, Palette, Endmaß und Beschnitt.
- **PNG:** Entweder 4800 × 3600 Bildpixel (bei 4:3) oder nach Endformat mit `round(mm / 25,4 × ppi)`, jeweils mit Speicherschätzung. Überschreitet die Datei die Canvas-Grenzen des Browsers, wird nur das PNG gesperrt, die SVG-Funktion bleibt verfügbar.
- **Druckvorprüfung:** Sie meldet die schmalste Kontur, den schmalsten Ast und den kleinsten Kreis in Millimetern nach allen Transformationen, dazu Anzahl und Lage der Elemente unter der Schwelle (Voreinstellung 0,10 mm, einstellbar). Die optionale Mindeststrichkorrektur verbreitert nur die Exportdatei: Konturen und Linien bekommen eine größere Strichbreite, Astpolygone eine gleichfarbige Zusatzkontur. Das Projekt bleibt unverändert. Sehr kleine Kreise werden nur gemeldet, nicht vergrößert.

### Weiterverarbeitung für den Druck

Eine SVG hat als Vektorgrafik keine feste Auflösung. Diese Datei ist sRGB mit erhaltener Transparenz und **keine** CMYK- oder PDF/X-Druckfreigabe. Papier, Druckverfahren und ICC-Profil beeinflussen das Farbergebnis. Empfohlener Weg:

1. Die SVG in ein Layoutprogramm übernehmen, zum Beispiel Adobe InDesign, Affinity Publisher oder Scribus. Inkscape eignet sich zum Nachbearbeiten der Vektoren.
2. Das Dokument auf das Endformat anlegen und den Beschnitt mit dem Wert aus dem Dateinamen einstellen. Die SVG bündig mit der Beschnittkante platzieren: Ihr Dokument umfasst bereits Endformat plus Beschnitt.
3. Beim Druckdienstleister das geforderte Ausgabeprofil erfragen (zum Beispiel PSO Coated v3 oder ein Fine-Art-Papierprofil) und einen Softproof mit diesem Profil machen.
4. Als PDF/X-4 ausgeben, das Transparenz erhält, mit korrekt gesetzter TrimBox (Endformat) und BleedBox (Endformat plus Beschnitt). Die Farbumrechnung übernimmt das Layoutprogramm oder die Druckerei anhand des Profils. Eine pauschale CMYK-Umrechnung in Floralia gibt es bewusst nicht.
5. Feine Linien gegen die Mindeststrichstärke des Dienstleisters prüfen. Die Vorprüfung im Exportdialog dient dabei als Orientierung.

## Projektformat

```json
{
  "format": "floralia-projekt",
  "schema": 1,
  "generatorVersion": "1.0.0",
  "prng": "floralia-prng-1",
  "mode": "studio",
  "classic": { "seed": 2319, "palette": 0, "density": 79, "size": 100, "alpha": 66, "depth": 63, "zoom": 100 },
  "studio": { "seed": 1408, "paletteId": "kamelie", "customColors": ["…"], "variant": "weite-krone", "aspect": "4:3", "compose": "neu", "focusX": 0.5, "focusY": 0.45, "showSilhouette": true, "showSmoke": true, "params": { "…": "…" } },
  "export": { "widthMm": 600, "heightMm": 450, "bleedMm": 3, "fit": "cover", "transparent": false, "thresholdMm": 0.1, "minStrokeFix": false, "ppi": 300, "showTrim": true, "lockAspect": true },
  "paletteColors": { "classic": ["…"], "studio": ["…"] }
}
```

Projekte mit einem anderen Schema, einer anderen Hauptversion oder einem anderen PRNG werden mit einer klaren Meldung abgelehnt.
