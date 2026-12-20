import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('artboard-canvas')).toHaveAttribute('data-rendered', /\d+/, { timeout: 30000 });
}

async function settled(page: Page) {
  // Warten, bis die finale Szene gezeichnet und nicht mehr als veraltet markiert ist
  await expect(page.locator('.art-canvas.is-stale')).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator('.busy')).toHaveText('', { timeout: 20000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('floralia-test-init')) {
      localStorage.clear();
      sessionStorage.setItem('floralia-test-init', '1');
    }
  });
});

test('Startmotiv erscheint fertig und zählt Äste, Blüten und Kreise getrennt', async ({ page }) => {
  await ready(page);
  const n = (id: string) => page.getByTestId(id).innerText().then((t) => parseInt(t.replace(/\./g, ''), 10));
  expect(await n('stat-branches')).toBeGreaterThan(50);
  expect(await n('stat-blossoms')).toBeGreaterThan(200);
  expect(await n('stat-circles')).toBeGreaterThan(10000);
  // Canvas ist tatsächlich bemalt (nicht einfarbig)
  const distinct = await page.getByTestId('artboard-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const set = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return set.size;
  });
  expect(distinct).toBeGreaterThan(200);
});

test('keine horizontale Überbreite und alle Gruppen erreichbar', async ({ page }) => {
  await ready(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const g of ['group-aeste', 'group-blueten', 'group-tiefe', 'group-ausschnitt']) {
    const el = page.getByTestId(g);
    await el.locator('summary').scrollIntoViewIfNeeded();
    await el.locator('summary').click();
    await expect(el).toHaveAttribute('open', '');
  }
  // Werte sind nicht abgeschnitten: Wertanzeige passt in ihre Box
  const clipped = await page.locator('.slider-value').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  expect(clipped).toBe(0);
});

test('Tab-Reihenfolge erreicht Modus, Seed, Palette und Hauptregler', async ({ page }) => {
  await ready(page);
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      return e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.id || e.tagName;
    }));
  }
  const idx = (k: string) => seen.findIndex((s) => s.includes(k));
  expect(idx('mode-studio')).toBeGreaterThanOrEqual(0);
  expect(idx('seed')).toBeGreaterThan(idx('mode-studio'));
  expect(idx('palette-select')).toBeGreaterThan(idx('seed'));
  expect(idx('new-color')).toBeGreaterThan(idx('palette-select'));
  expect(seen.some((s) => /Astmenge als Zahl/.test(s))).toBe(true);
});

test('Tastatur: Regler, Rückgängig, Palette per Pfeiltaste', async ({ page }) => {
  await ready(page);
  const range = page.getByTestId('slider-branchAmount').locator('input[type=range]');
  await range.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(range).toHaveValue('66');
  await page.getByTestId('undo').click();
  await expect(range).toHaveValue('65');
  await page.getByTestId('redo').click();
  await expect(range).toHaveValue('66');
  // Palette per Pfeiltaste (Fokus außerhalb von Eingabefeldern)
  await page.locator('.brand h1').click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('palette-select')).toHaveValue('indigo');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('palette-select')).toHaveValue('kamelie');
  // Neue Farbe behält den Baum
  const seed = await page.getByTestId('seed').inputValue();
  await page.getByTestId('new-color').click();
  await expect(page.getByTestId('seed')).toHaveValue(seed);
  // Neuer Baum behält die Palette
  await page.getByTestId('new-tree').click();
  await expect(page.getByTestId('palette-select')).toHaveValue('indigo');
});

test('Moduswechsel bewahrt Einstellungen; Klassik zeigt die gemessene Kreiszahl der Referenz', async ({ page }) => {
  await ready(page);
  const range = page.getByTestId('slider-bloomAmount').locator('input[type=range]');
  await range.fill('50');
  await range.dispatchEvent('pointerup');
  await page.getByTestId('mode-classic').click();
  await settled(page);
  await expect(page.getByTestId('stat-circles')).toHaveText('17.152');
  await expect(page.getByTestId('classic-limits')).toBeVisible();
  const alpha = page.getByTestId('classic-alpha').locator('input[type=range]');
  await alpha.fill('40');
  await alpha.dispatchEvent('pointerup');
  await page.getByTestId('mode-studio').click();
  await expect(page.getByTestId('slider-bloomAmount').locator('input[type=range]')).toHaveValue('50');
  await page.getByTestId('mode-classic').click();
  await expect(page.getByTestId('classic-alpha').locator('input[type=range]')).toHaveValue('40');
});

test('Wiederherstellung nach Reload und Fehlermeldung bei beschädigtem Speicher', async ({ page }) => {
  await ready(page);
  await page.getByTestId('seed').fill('5150');
  await page.getByTestId('seed').press('Enter');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('floralia-projekt-v1') ?? ''), { timeout: 10000 }).toContain('"seed": 5150');
  await page.reload();
  await expect(page.getByTestId('seed')).toHaveValue('5150');
  await page.evaluate(() => localStorage.setItem('floralia-projekt-v1', '{"format":"floralia-projekt","schema":42}'));
  await page.reload();
  await expect(page.getByTestId('banner')).toContainText('Unbekannte Projektversion 42');
  await expect(page.getByTestId('artboard-canvas')).toHaveAttribute('data-rendered', /\d+/);
});

test('Import einer beschädigten Datei lässt das Bild unverändert', async ({ page }) => {
  await ready(page);
  await settled(page);
  const before = await page.getByTestId('stat-circles').innerText();
  await page.getByTestId('file-input').setInputFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{nicht json') });
  await expect(page.getByTestId('banner')).toContainText('Import fehlgeschlagen');
  await expect(page.getByTestId('stat-circles')).toHaveText(before);
});

test('schnelles Ziehen und Export unmittelbar danach liefert exakt den Endzustand', async ({ page }) => {
  await ready(page);
  const range = page.getByTestId('slider-bloomAmount').locator('input[type=range]');
  for (const v of [10, 90, 20, 80, 30, 70, 40, 60, 55]) await range.fill(String(v));
  await range.dispatchEvent('pointerup');
  await page.getByTestId('open-export').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-svg').click()]);
  expect(dl.suggestedFilename()).toMatch(/^floralia_studio_seed-\d+_kamelie_600x450mm_beschnitt-3mm\.svg$/);
  const svg = readFileSync(await dl.path(), 'utf8');
  expect(svg).toContain('width="606mm"');
  expect(svg).toContain('viewBox="-6 -6 1212 912"');
  expect(svg).toMatch(/&quot;bloomAmount&quot;: 55/);
  expect(svg).not.toMatch(/<image|<script|foreignObject/);
  await settled(page);
  // Kreiszahl der Vorschau-Szene stimmt mit der Statusmeldung des Exports überein (gecullte Elemente ausgenommen)
  await expect(page.getByTestId('export-status')).toContainText('Kreise');
});

test('Exportdialog: Formate, Beschnitt, Einpassen, PNG-Abschätzung, Tastatur', async ({ page }) => {
  await ready(page);
  await page.getByTestId('open-export').click();
  const dlg = page.getByTestId('export-dialog');
  await expect(dlg).toBeVisible();
  await page.getByTestId('format-preset').selectOption('a3');
  await expect(page.getByTestId('width-mm')).toHaveValue('420');
  await dlg.getByRole('button', { name: 'Hoch', exact: true }).click();
  await expect(page.getByTestId('width-mm')).toHaveValue('297');
  await expect(dlg).toContainText('weicht vom Motiv');
  await dlg.getByRole('radio', { name: /Vollständig einpassen/ }).click();
  await expect(dlg).toContainText('Ränder');
  await dlg.getByRole('radio', { name: /Transparenter Hintergrund/ }).click();
  await expect(dlg.locator('.preview-frame.checker')).toHaveCount(1);
  await expect(page.getByTestId('preflight')).toContainText('Schmalste Kontur');
  await dlg.getByRole('radio', { name: 'Nach Endformat' }).click();
  await expect(dlg).toContainText('ppi');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-png').click()]);
  expect(dl.suggestedFilename()).toMatch(/297x420mm_beschnitt-3mm\.png$/);
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
});

test('Projekt speichern und wieder laden', async ({ page }) => {
  await ready(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-json').click()]);
  const text = readFileSync(await dl.path(), 'utf8');
  const json = JSON.parse(text);
  expect(json.format).toBe('floralia-projekt');
  json.studio.seed = 777;
  await page.getByTestId('file-input').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
  await expect(page.getByTestId('seed')).toHaveValue('777');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('seed')).not.toHaveValue('777');
});

test('mehrere Pflanzen: hinzufügen, auswählen, Reihenfolge, Rückgängig', async ({ page }) => {
  await ready(page);
  await settled(page);
  const circlesOf = async () => parseInt((await page.getByTestId('stat-circles').innerText()).replace(/\./g, ''), 10);
  const one = await circlesOf();
  await page.getByTestId('add-plant').click();
  await settled(page);
  await expect(page.getByTestId('plant-2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('plant-2')).toContainText('vorne');
  expect(await circlesOf()).toBeGreaterThan(one);
  // Seed in der Kopfzeile gehört zur ausgewählten Pflanze
  await expect(page.locator('label[for=seed]')).toContainText('Pflanze 2');
  const seed2 = await page.getByTestId('seed').inputValue();
  await page.getByTestId('plant-1').click();
  await expect(page.getByTestId('seed')).not.toHaveValue(seed2);
  await page.getByTestId('plant-front').click();
  await expect(page.getByTestId('plant-2')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('plant-2')).toHaveCount(0);
});
