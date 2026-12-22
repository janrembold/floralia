# Blütenbild aus Sechsecken

Einzelbild in Anlehnung an Holger Lippmann: rote, rosa und lachsfarbene Blüten, schwarze Äste, heller Hintergrund aus kühlen und warmen Schleiern. Statt Kreisen gibt es ausschließlich Sechsecke, gefüllt oder als Umriss, auch in den Blütenmitten und im Hintergrund. Die Äste sind spitz zulaufende Vielecke ohne runde Enden.

```bash
# im Projektordner, nach npm ci
python3 skizzen/bluetenbild-sechsecke/gen.py 42 bild.svg
node skizzen/gesicht-aus-kreisen/render.mjs bild.svg bild.png 4800
```

Die erste Zahl ist der Seed: ein anderer Seed ergibt ein anderes Bild mit derselben Komposition. Farben, Trauben und Äste stehen als Listen in `gen.py`.
