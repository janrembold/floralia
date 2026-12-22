# Skizze: Gesicht aus Kreisen (Stufe 1)

Erster Bildentwurf, noch keine App. Eine stilisierte, leicht geneigte Frauenmaske mit geschlossenen Augen, nur aus Kreisen.

- `face.py` – Gesichtsmaske als Höhenfeld (Grundoval plus Merkmale wie Augenhöhlen, Wangenknochen, Nase und Lippen), Licht von oben links, dazu Lidstrich, Brauen und Haar-Silhouette.
- `gen.py` – macht aus der Licht-/Farbkarte eine Collage. Hintergrund: graue Nester, Ringe und ausgestanzte Papierkreise nach Lippmann-Art. Motiv: sechs Durchgänge von groß (26 mm) bis klein (2 mm). Ein Kreis wird nur gesetzt, wenn er das Bild der Zielkarte näherbringt. Typen: gefüllt (transparent), Umriss, ausgestanzt (Papier).
- Regler-Vorläufer: `count` (Menge) und `size` (mittlere Größe).

```bash
python3 gen.py saphir-kupfer 7 1 1 gesicht.svg   # Palette, Seed, Menge, Größe
node render.mjs gesicht.svg gesicht.png 1800     # braucht @resvg/resvg-js (npm ci im Repo-Stamm)
```

Format 450 × 600 mm, 1 Einheit = 1 mm.

## Variante 2: Kopf von vorne, ohne Haare

Vorlage war eine Kopfskulptur mit glattem Schädel und geschlossenen Augen. `kopf.py` modelliert den Kopf als Relief mit kräftigem Licht von oben links, Schlagschatten und abgedunkelten Kanten. `kopf_gen.py` legt dasselbe Gesicht in drei Kreisgrößen an (klein, mittel, groß). Hintergrund und Gesicht sind in allen drei Bildern gleich.

```bash
python3 kopf_gen.py saphir-kupfer mittel kopf_mittel.svg   # klein | mittel | gross
```
