# Floralia Studio · Generator 2

Lokale, deutschsprachige Anwendung für unabhängige generative Druckgrafiken aus Kreisen, Linien und Silhouetten. Generator 2 ersetzt die alte Baumgeometrie vollständig durch drei eigene Bildtypen. Alle drei teilen ein Merkmal: eine unbedruckte, frei geformte **Bahn** (2–5 ziehbare Punkte). Sie ist keine darübergelegte weiße Form. Das Wachstum richtet sich an ihr aus, und an ihren Rändern verdichten sich Zielpunkte und Kreise.

| Bildtyp | Ordnungsprinzip | Startpalette | Format |
|---|---|---|---|
| **Mineralgarten** | Space Colonization mit eigenen Startpunkten, anisotropen Zielpunkten, 3–5 Adern, Inseln aus gepackten Kreisen, optionale Facetten in höchstens vier großen Inseln | Turmalin | quer |
| **Sonnenstand** | Phyllotaxis im goldenen Winkel π(3−√5), Radius ∝ √Index, unvollständige Ringzone mit 2–3 niederfrequenten Wellen, Delaunay-begrenzte Spiralzüge, kein Stamm | Mondstein | quer |
| **Begegnung** | zwei Seeds, zwei verschiedene Pflanzen von gegenüberliegenden Kanten, schmaler gekrümmter Zwischenraum, gegenüberliegende Endpunktpaare mit gemeinsamem Akzent | Saphir & Kupfer | hoch |

Zur Laufzeit gibt es keine Netzwerkanfragen, keine Bild-KI, keine fremden Bilder als Eingabe und keine Künstlernamen als Stilregler.

## Start

```bash
npm ci                 # Abhängigkeiten aus package-lock.json
npm run dev            # Entwicklungsserver, http://localhost:5173
npm run build          # Typecheck (tsc -b) und Produktionsbuild nach dist/
npm run preview        # Produktionsbuild lokal ansehen
npm run typecheck      # nur TypeScript (Strict Mode)
npm test               # Vitest: Engine, Mengen, Regler, Bahn, Export, Projekt, Worker, Auswahl
npm run test:browser   # Playwright: 1440 × 900 und 390 × 844 (baut vorher)
npm run outputs        # Beispielausgaben, Tafeln, Renderer-Abgleich nach outputs/ (ca. 1 Minute)
npm run einzelbilder   # Einzelbilder mit je einer Pflanze nach outputs/einzelbilder/
BACKDROP=nebel npm run einzelbilder   # dieselben Einzelbilder mit Hintergrundfläche (nebel, lichtpunkte, zweige, horizont)
```

`npm run outputs` braucht Chromium (Playwright) und `@resvg/resvg-js`. Sind `rsvg-convert`, ImageMagick (`convert`, `montage`) und Inkscape installiert, prüft es auch mit diesen Programmen. Fehlt eines, steht das im Bericht als „nicht geprüft“.

## Ergebnisse

**Drei geprüfte SVG-Dateien** (je 3 mm Beschnitt):

- [Mineralgarten, Turmalin, 600 × 450 mm](outputs/floralia_mineralgarten_seed-817_turmalin_600x450mm_beschnitt-3mm.svg)
- [Sonnenstand, Mondstein, 600 × 450 mm](outputs/floralia_sonnenstand_seed-41_mondstein_600x450mm_beschnitt-3mm.svg)
- [Begegnung, Saphir & Kupfer, 450 × 600 mm (Hochformat)](outputs/floralia_begegnung_seed-6021-2909_saphir-und-kupfer_450x600mm_beschnitt-3mm.svg)

Die Gegenstücke ohne Beschnitt liegen in `outputs/pruefung/`.

**Tafeln:**

- [3 × 3: Bildtypen × Seeds 41, 817, 6021 in derselben neutralen Palette](outputs/vergleichstafel-3x3-neutral.png), dazu in [Graustufen](outputs/vergleichstafel-3x3-graustufen.png) und in [Briefmarkengröße](outputs/vergleichstafel-3x3-briefmarke.png)
- Sechs neue Paletten bei identischer Geometrie: [Mineralgarten](outputs/paletten-mineral.png), [Sonnenstand](outputs/paletten-sonne.png), [Begegnung](outputs/paletten-begegnung.png)
- [Ast- und Blütenmenge 0/25/50/75/100 %](outputs/mengen-0-25-50-75-100.png)
- [Masken der freien Bahn](outputs/pruefung/bahn-masken.png): blau = freie Bahn, rot wäre bedruckte Bahn (es gibt keine roten Pixel)

**Einzelbilder** in [`outputs/einzelbilder/`](outputs/einzelbilder/) ([Übersicht](outputs/einzelbilder/uebersicht.png)): je Bildtyp drei Bilder mit nur einer Pflanze, jeweils in einer eigenen Farbwelt. Erzeugt mit `npm run einzelbilder` (nach `npm run outputs` erneut ausführen, weil dieses `outputs/` leert). Die Pflanzen kommen unverändert aus der Engine. Das Skript wählt nur aus und rahmt neu: Mineralgarten mit einer einzigen Ader und den daran hängenden Inseln, Sonnenstand als Blütenkopf ohne Bahnsaum, Begegnung nur mit dem ersten, feinen Feld und einem Stamm. Mineralgarten und Begegnung wachsen von unten ins Bild, der Stamm läuft in den Beschnitt. Formate: Mineralgarten 450 × 600 mm, die anderen 600 × 450 mm, jeweils 3 mm Beschnitt.

**Hintergrundflächen** (optional, im Editor unter „Freie Bahn und Punkte“ → *Hintergrundfläche*, mit Regler *Stärke der Fläche*): vier Varianten, die hinter den Pflanzen liegen und den Weißraum auflockern, angelehnt an Lippmanns Hintergründe, aber eigenständig. *Farbnebel*: aquarellartige Wolken in Palettentönen, kühl oben, warm unten, mit hellen Aussparungen. *Lichtpunkte*: weich überlagerte, in Nestern verdichtete Punkte und blasse Ringe. *Schattenzweige*: blasse, verzweigte Silhouetten weit hinter dem Motiv über einem leichten Bodenschleier. *Horizont*: ein kühler Schleier oben, ein warmer unten, dazwischen helle Tupfen. Alles besteht nur aus transparenten Kreisen und Kurven (kein Filter, kein Verlauf), liegt als unterste Ebene „Hintergrund · Fläche · …“ im SVG und hält die freie Bahn frei. Die Anordnung folgt dem Seed, der Regler ändert nur die Deckkraft. Standard ist „Ohne“; ältere Projektdateien laden unverändert. Vergleich: [`outputs/hintergrundflaechen-vergleich.png`](outputs/hintergrundflaechen-vergleich.png), Einzelbilder mit Fläche in `outputs/einzelbilder-flaeche-*/`.

| Bildtyp | Farbwelt · Seed |
|---|---|
| Mineralgarten | Turmalin · 41, Alexandrit · 3, Madeira · 99 |
| Sonnenstand | Mondstein · 99, Blauregen (Wada 324) · 77, Granatapfel & Teich (Wada 271) · 3 |
| Begegnung (Feldverhältnis 78 %) | Saphir & Kupfer · 99, Kamelie · 77, Mondstein · 12 |

Hinweis: Das eingebettete Projekt in diesen SVGs beschreibt die Ausgangsszene. In der App geladen, zeigt es das vollständige Bild ohne Freistellung.

**Druck-PNGs** in `outputs/druck/`: 4800 × 3600 bzw. 3600 × 4800 je Bildtyp, dazu ein 400-%-Ausschnitt je Bild.

**Beispielprojekte** in `outputs/projekte/` (eins je Bildtyp). Messwerte stehen in [`outputs/pruefung/bericht.json`](outputs/pruefung/bericht.json).

### Messwerte der Druckabnahme

| Prüfung | Ergebnis |
|---|---|
| XML, Namensraum, Maße, viewBox, IDs, Verweise, Zahlen, verbotene Elemente | alle drei SVGs ohne Befund. Beispiel Mineralgarten: `width="606mm" height="456mm" viewBox="-6 -6 1212 912"` |
| Kreise im SVG = beabsichtigte Zeichenoperationen | 823 / 1 395 / 1 851, jeweils gleich |
| Canvas (Chromium) gegen gespeicherte SVG (resvg), 2424 × 1824 bzw. 1824 × 2424 | mittlere Abweichung 0,18–0,24 / 255 (Grenze 3) |
| Beschnitt: 2424 × 1824, 12 px je Seite abgeschnitten, gegen 2400 × 1800 ohne Beschnitt | 0,000 / 255 (resvg und Canvas), Hochformat 0,001 / 255 |
| Testkreis außerhalb der Fläche | nur mit Beschnitt im SVG, dort als rotes Pixel gerendert |
| zweites Programm: rsvg-convert 2.58 (librsvg) | 0,22–0,27 / 255 gegen resvg, 0,26–0,31 / 255 gegen Canvas |
| drittes Programm: Inkscape 1.2.2 | 0,22–0,27 / 255 gegen resvg. Inkscape findet alle Ebenen und alle Kreise (822 / 1 393 / 1 821 ohne Beschnitt). Ein Vektor-PDF-Export funktioniert. |
| ImageMagick 6.9 (librsvg-Delegat) | 0,38 / 255 gegen resvg |
| Druckvorprüfung (Schwelle 0,10 mm) | schmalste Konturen 0,12–0,13 mm, schmalste Äste 0,21–0,26 mm, keine kritischen Elemente |
| freie Bahn, sechs Extremfälle (2 % und 35 % Breite, steile Kurve, hohe Dichte, 16:9, 9:16) | kein bedrucktes Bahnpixel; kleinster Abstand zum Bahnrand ≥ 0,30 Einheiten |
| Produktionsbuild | keine Bilder, keine Altgeometrie, keine Referenzdateien |

Unterschiede an einzelnen Pixeln (Höchstwerte 50–120 / 255) entstehen durch die Kantenglättung der Renderer bei sehr feinen Linien. Ihr Anteil liegt unter 0,04 % der Pixel. Die 400-%-Detailbilder und Differenzbilder liegen in `outputs/pruefung/`.

### Tests

- **Unit-Tests (Vitest, 164):** Determinismus, Seeds 41/817/6021 unterscheidbar, Palettenwechsel ändert keine Koordinate (alle sechs neuen Paletten, Wada und eigene Palette). Astmenge 0/25/50/75/100 ergibt wachsende Teilmengen fester IDs. Die Mittellinien hängen nicht von den Mengen ab. Verankerte Blüten bleiben unverändert und verschwinden mit ihrem Ast. Bei 0 % Ästen bleiben nur Grundformen, bei 0 % Blüten gibt es keine dekorativen Kreise. Jeder sichtbare Regler wirkt. Die Bahnabstände werden unabhängig nachgerechnet (Kreis mit Radius und halber Strichbreite, Linien, Kurven, Polygone; 2 % und 35 % Breite, steile Kurve, zwei Punkte, hohe Dichte, 250 % Ausschnitt, 16:9, 9:16, 1:1). Dazu kommen eine gerenderte Maske, Beschnittgeometrie, Testkreis, SVG-Abnahme, Dateinamen ohne Text, Druckvorprüfung und Mindeststrichkorrektur. Ebenfalls geprüft: Projekt-Rundreise, 13 Arten beschädigter Dateien, Migration der alten Beispielprojekte, Verlauf, Abbruch veralteter Worker-Aufträge, schnelle Eingaben, höchste Detailstufe, interaktive Auswahl, Werkprotokoll und Textseeds. Kein `Math.random` in Engine und Zustand, keine Archivimporte im Quelltext.
- **Browsertests (Playwright, 11 Fälle × Desktop 1440 × 900 und Mobil 390 × 844):** Startmotiv, drei Bildtypen, Bahnpunkt ziehen und rückgängig machen, Griffe per Tastatur, Mengen 0 %, Gruppen anheften, skalieren und ausblenden samt Palettenwechsel, interaktive Auswahl, SVG-Download, Projekt speichern und laden, beschädigte Datei, Altprojekt, Neuladen, schnelle Eingaben, Werkprotokoll.

### Nicht oder nur eingeschränkt geprüft

- Kein Ausdruck auf Papier, kein Softproof mit einem ICC-Profil und keine PDF/X-Ausgabe aus einem Layoutprogramm. Die Druckprüfung im engeren Sinn steht noch aus.
- Safari und Firefox sind nicht getestet, nur Chromium (Playwright).
- Echte Touch-Gesten auf einem Telefon sind nicht getestet. Geprüft sind Mausziehen und Tastatur im Mobil-Viewport.
- Adobe Illustrator und Affinity sind nicht getestet. Als Vektorprogramm geprüft ist nur Inkscape.
- Die Seeds innerhalb eines Bildtyps sind unterscheidbar, folgen aber erkennbar derselben Grundordnung. Ob die Varianz genügt, ist eine gestalterische Entscheidung.

## Architektur

```
src/engine/      DOM-frei, deterministisch
  random.ts      Zufallsströme je Seed · Algorithmusversion · Bildtyp · Abschnitt · Objekt-ID · Merkmal
  params.ts      Bildtypen, Regler (Bereiche, Startwerte, Sichtbarkeit, Begriffe je Bildtyp)
  path.ts        freie Bahn: Catmull-Rom durch 2–5 Punkte, variable Breite, Abstandsfeld über ganze Strecken
  geom.ts        Bézier (stetige Tangenten, begrenzte Kontrollpunkte), Poisson-Disk, Delaunay, Linien-Kreis-Schnitt
  colonize.ts    Space Colonization, Astzerlegung mit stabilen IDs und Prioritäten, Verjüngung, Silhouetten
  packing.ts     Kreispackung, Innenringe, Facetten, Samenköpfe
  mineral.ts · sonne.ts · begegnung.ts   Kompositionen der drei Bildtypen
  generate.ts    Szene: Ebenen, Aktivierung nach Mengen, Freiraumbegrenzung, Farben, Zähler
  palettes.ts · color.ts   Paletten mit Quellen, OKLab/OKLCH-Rampen, Graustufen
  scene.ts       geordnete Szene (circle, line, curve, polygon), Geometrie-Hash, Hilfsgeometrie
src/render/      Canvas- und SVG-Ausgabe aus derselben Szene, Druckgeometrie, Vorprüfung
src/state/       Projekt (Schema 2, Migration, Verlauf), interaktive Auswahl, Werkprotokoll
src/workers/     Generator-Worker und Client (Abbruch veralteter Aufträge)
src/ui/          React-Oberfläche
archiv/          Generator 1 (nicht im Build, nicht importiert)
```

**Ablauf:** Einstellungen → Komposition (gespeichert je geometrischem Schlüssel) → Gruppeninhalte → Szene. Ast- und Blütenmenge, Farbe, Deckkraft und Strich verändern die Komposition nicht. Sie schalten nur Teile frei oder färben sie um. Vorschau, PNG und SVG lesen dieselbe Szene.

**Wesentliche Regeln:**

- Das Skelett wird einmal vollständig berechnet und hat stabile IDs. Eltern bekommen eine niedrigere Aktivierungsschwelle als ihre Kinder. Die Astmenge aktiviert in dieser Reihenfolge.
- Die Blütenmenge wirkt nur auf Gruppen, deren Ankerast aktiv ist. Blüten verschwinden mit ihren Ästen. Angeheftete Gruppen halten ihren Ast.
- Ragt ein Kreis in den geschützten Freiraum, wird er dort verkleinert oder weggelassen. Er wird nicht verschoben. Die Anzahl erscheint in der Oberfläche, und die Kollisionsanzeige markiert die betroffenen Gruppen.
- Die Farbe beeinflusst nie die Geometrie. Jedes zusammenhängende Feld hat eine dominante Farbe. Akzente sind selten und räumlich begründet (nahe Schwerpunkt bzw. Bahn). Es gibt keine Zufallsfarbe je Kreis.
- Der Worker bearbeitet einen Auftrag zur Zeit. Von den wartenden gilt nur der jüngste. Ein endgültiger Auftrag (Loslassen, Export) beendet einen veralteten laufenden Auftrag.

## Bedienung

- **Vorschau** mit Hilfsebene: Bahn als Band mit Mittellinie, Griffe für Bahnpunkte, Startpunkte, Zentrum (Sonnenstand) und Schwerpunkt. Ziehen zeigt eine Vorschau, nach dem Loslassen wird in voller Auflösung gerechnet. Doppelklick auf die Bahn fügt einen Punkt hinzu. Alt-Klick oder Entf entfernt einen Punkt. Pfeiltasten verschieben einen fokussierten Griff. Gefüllte Griffe sind bewusst gesetzt, hohle automatisch. Die Hilfsebene gelangt nie in den Export.
- **Ast- und Blütenmenge** stehen direkt unter der Vorschau, mit Zählern für Äste bzw. Verbindungslinien, Gruppen, Kreise und begrenzte Kreise.
- Der **Ansichtszoom** ist vom exportwirksamen Ausschnitt (Regler 100–250 %) getrennt.
- **Regler** sind nach Wachstum, Kreise, Farbe und Linie, Komposition und Bildtyp gruppiert, jeweils mit Zahleneingabe, Zurücksetzen und Tastaturbedienung. Ausgeblendet ist, was im Bildtyp nicht wirkt. Sonnenstand verwendet die Begriffe „Verbindungslinien“ und „Kreisgruppen“.
- **Gruppen:** Ein Klick wählt eine Kreisgruppe über ihre stabile ID. Sie lässt sich anheften, skalieren (50–200 %) und ausblenden. Überschneidungen und Begrenzungen werden angezeigt.
- **Auswahl:** Neun Varianten erzeugen, zwei Favoriten wählen, die Grundkomposition ausdrücklich bestimmen, kombinieren (ganze Parametergruppen von A oder B, Mutation innerhalb der Reglergrenzen) und übernehmen. Festhalten lassen sich Bahn und Punkte, Palette und Freiraum. Eltern, Seed, übernommene und veränderte Werte stehen im Projekt.
- **Farben:** 6 neue und 12 bisherige Paletten (davon 8 nach Wada), eine eigene Fünffarbpalette, eine Vergleichsansicht derselben Geometrie und ein Graustufenmodus (nur Ansicht).
- **Begegnung:** zweiter Seed sowie zwei optionale Texteingaben, aus denen reproduzierbare Seeds abgeleitet werden. Gespeichert und exportiert werden nur die Zahlen. Die Oberfläche warnt, dass ein abgeleiteter Seed keine sichere Anonymisierung ist.
- **Verlauf und Speicher:** Rückgängig und Wiederholen (Strg+Z, Strg+Umschalt+Z), JSON-Import und -Export, benannte Varianten. Der lokale Speicher liegt unter dem Schlüssel `floralia-projekt-v2`. Der alte Schlüssel `-v1` wird nur gelesen.

## Werkprotokoll und Prüfliste

Das optionale Protokoll im Reiter „Protokoll“ lässt sich als Markdown oder JSON herunterladen. Es enthält Projekt- und Generatorversion, Seed, wirksame Einstellungen, bewusst gesetzte Punkte und Eingriffe (getrennt von automatisch abgeleiteten), die Herkunft aus der interaktiven Auswahl, benannte Varianten, Quellen und ein Freitextfeld. Dazu gehört eine Prüfliste mit fünf Fragen und den Ständen offen, überarbeiten und geprüft.

Das Protokoll ist keine rechtliche Prüfung. Es gibt keine Ähnlichkeitsquote, und der Export wird nie gesperrt. Notizen, Prüfliste und Verlauf gelangen nicht in das SVG; dort stehen nur die Erzeugungsangaben. Zum Nachlesen sind verlinkt: [§ 23 UrhG](https://www.gesetze-im-internet.de/urhg/__23.html), EuGH C-580/23 und C-795/23 (Rn. 86–91) und [§ 4 Nr. 3 UWG](https://www.gesetze-im-internet.de/uwg_2004/__4.html).

## Export und Druck

- **Endformat:** A4 bis A1, 400 × 300, 600 × 450, 800 × 600 mm oder frei, im Hoch- oder Querformat, mit Sperre für das Seitenverhältnis. Der Beschnitt (0–10 mm je Seite) wird außen addiert. Beispiel: 1200 × 900 Einheiten → 600 × 450 mm, mit 3 mm Beschnitt `width="606mm" height="456mm" viewBox="-6 -6 1212 912"`. Ein Wechsel von 0 auf 3 mm verschiebt und verkleinert nichts.
- **Seitenverhältnis:** Weicht das Endformat ab, wird entweder füllend beschnitten (mit Fokuspunkt) oder vollständig eingepasst. In beiden Fällen gibt es einen einzigen Maßstab für beide Achsen.
- **Vorschau** mit ausblendbarer Schnittkante. Schnittmarken gibt es standardmäßig nicht.
- **SVG:** UTF-8 und eigenständig. Jeder Kreis ist ein echtes `circle`, dazu kommen `path` (Silhouetten, Bézier-Linien) und `line` (Facetten). Präsentationsattribute stehen explizit am Element. Es gibt keine Gruppen-Opacity, kein CSS, keine CSS-Variablen, Skripte, Fonts, `foreignObject`, Bilder, Daten-URLs, Filter oder Mischmodi. Zahlen haben bis zu vier Nachkommastellen mit Dezimalpunkt, Texte sind XML-escaped. Die Inkscape-Ebenen sind Papier, „Hintergrund · …“ und „Hauptmotiv · …“. Wahlweise wird mit Papierfläche oder transparent exportiert. Die blassen Hintergrundlinien lassen sich getrennt abschalten. Der Dateiname enthält Bildtyp, Seed(s), Palette, Endmaß und Beschnitt, aber keine Namen und keine Daten.
- **PNG:** Bildpixel (4800 × 3600 bei 4:3) oder nach Endformat mit `round(mm / 25,4 × ppi)`, jeweils mit Speicherschätzung. Ist das PNG zu groß, bleibt die SVG verfügbar.
- **Druckvorprüfung:** Sie meldet schmalste Kontur, schmalsten Ast, kleinsten Kreis, Anzahl und Lage kritischer Elemente (Schwelle 0,10 mm, einstellbar). Die optionale Mindeststrichkorrektur verbreitert sichtbar und bietet einen Vorher/Nachher-Vergleich.

### Weiterverarbeitung für den Druck

Die SVG ist sRGB mit erhaltener Transparenz. Sie ist **keine** CMYK- oder PDF/X-Druckfreigabe. Papier, Druckverfahren und ICC-Profil beeinflussen das Farbergebnis. Empfohlener Weg:

1. Die SVG in ein Layoutprogramm übernehmen (InDesign, Affinity Publisher, Scribus) oder in Inkscape nachbearbeiten.
2. Das Dokument auf das Endformat anlegen, den Beschnitt laut Dateiname einstellen und die SVG bündig an der Beschnittkante platzieren.
3. Das Ausgabeprofil beim Dienstleister erfragen (z. B. PSO Coated v3 oder ein Fine-Art-Profil) und einen Softproof machen.
4. Als PDF/X-4 mit TrimBox (Endformat) und BleedBox (Endformat plus Beschnitt) ausgeben. Die Farbumrechnung übernimmt das Layoutprogramm oder die Druckerei.
5. Feine Linien gegen die Mindeststrichstärke des Dienstleisters prüfen.

## Projektformat (Schema 2)

```json
{
  "format": "floralia-projekt", "schema": 2, "generatorVersion": "2.0.0", "algorithm": "geo-2.0", "prng": "floralia-prng-2",
  "settings": {
    "kind": "mineral", "seed": 817, "seedB": 0, "paletteId": "turmalin", "customColors": ["#…", "…"], "aspect": "4:3",
    "focusX": 0.5, "focusY": 0.5, "path": null, "starts": null, "startsB": null, "center": null, "emphasis": null,
    "facets": true, "showBackground": true, "params": { "branchAmount": 72, "…": "…" }, "overrides": { "<Gruppen-ID>": { "pinned": true, "scale": 1.2 } }
  },
  "export": { "widthMm": 600, "heightMm": 450, "bleedMm": 3, "fit": "cover", "transparent": false, "…": "…" },
  "variants": [], "lineage": [], "notes": "", "review": [{ "state": "offen", "comment": "" }]
}
```

`null` bei Punkten heißt: automatisch aus dem Seed. Projekte mit anderem Schema, anderer Hauptversion, anderem Algorithmus oder anderem Zufallsgenerator werden mit einer klaren Meldung abgelehnt.

## Migration von Generator 1

- Alte Projektdateien (Schema 1) und der alte lokale Speicher bleiben unverändert. Beim Laden erkennt die App die alte Version und übernimmt verträgliche Werte **als Kopie**: Seed, Palette, eigene Farben (4 → 5 Rollen), Seitenverhältnis, Fokus, Exporteinstellungen und sinngemäße Regler. Vor der Übernahme erklärt ein Dialog, was übernommen wird, was entfällt und dass die Geometrie neu berechnet wird und anders aussieht.
- Gleiche Seeds ergeben keine alten Koordinaten. Seed 2319 und die 17 152 Kreise der alten Referenz sind nur noch historisch.
- Entfallen sind Klassik-Modus, Referenzvergleich, alte Startmotive, Varianten (weite Krone usw.), Silhouetten- und Rauchebenen sowie mehrere Pflanzen. Es gibt keinen versteckten Rückfall auf die alte Engine.
- Der alte Code, die Referenz-HTML, die alten Tests und Ausgaben liegen unter [`archiv/generator-1/`](archiv/generator-1/). Sie gehören nicht zum Build und werden nicht importiert.

## Herkunft und Lizenzen

- **Eigener Code:** Floralia Studio. Laufzeitbibliotheken sind React und React DOM (MIT).
- **Werkzeuge** (nicht im ausgelieferten Bild): Vite, Vitest, esbuild, tsx, pngjs, xmldom (MIT); TypeScript, Playwright (Apache-2.0); resvg-js (MPL-2.0). Die genauen Versionen stehen in `package-lock.json`.
- **Edelstein-Paletten:** Die Farbwerte stammen aus dem Änderungsauftrag. Die Reihenfolge ist Papier, Struktur, Haupt-, Begleit- und Akzentfarbe.
- **Wada-Paletten:** digitale Näherungen nach Sanzō Wada, *A Dictionary of Color Combinations* (Referenz `https://wadacolors.com/combinations/<Nr>/`), lokal hinterlegt. Die deutschen Namen sind Arbeitstitel.
- **Bisherige Floralia-Reihen** (Kamelie, Indigo, Herbstgold, Tusche): eigene Farbreihen aus Generator 1.
