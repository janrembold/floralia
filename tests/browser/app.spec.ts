import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('artboard-canvas')).toHaveAttribute('data-rendered', /\d+/, { timeout: 30000 });
  await settled(page);
}

async function settled(page: Page) {
  await expect(page.locator('.art-canvas.is-stale')).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator('.busy')).toHaveText('', { timeout: 30000 });
}

const num = (page: Page, id: string) => page.getByTestId(id).innerText().then((t) => parseInt(t.replace(/\./g, ''), 10));

async function setNumber(page: Page, testId: string, value: number) {
  const input = page.getByTestId(testId).locator('.slider-number');
  await input.scrollIntoViewIfNeeded();
  await input.fill(String(value));
  await input.press('Enter');
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('floralia-test-init')) {
      localStorage.clear();
      sessionStorage.setItem('floralia-test-init', '1');
    }
  });
});

test('Startmotiv: Mineralgarten erscheint, Leinwand bemalt, keine Überbreite', async ({ page }) => {
  await ready(page);
  expect(await num(page, 'stat-branches')).toBeGreaterThan(20);
  expect(await num(page, 'stat-groups')).toBeGreaterThan(10);
  expect(await num(page, 'stat-circles')).toBeGreaterThan(300);
  const distinct = await page.getByTestId('artboard-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const set = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return set.size;
  });
  expect(distinct).toBeGreaterThan(50);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // Ast- und Blütenmenge direkt sichtbar
  await expect(page.getByTestId('quick-branchAmount')).toBeVisible();
  await expect(page.getByTestId('quick-bloomAmount')).toBeVisible();
});

test('alle drei Bildtypen, eigene Begriffe und ausgeblendete Regler', async ({ page }) => {
  await ready(page);
  await page.getByTestId('kind-sonne').click();
  await settled(page);
  await expect(page.getByTestId('stats')).toContainText('Verbindungslinien');
  await expect(page.getByTestId('stats')).toContainText('Kreisgruppen');
  await expect(page.getByTestId('slider-depth')).toHaveCount(0);
  await expect(page.getByTestId('slider-opening')).toHaveCount(1);
  await expect(page.getByTestId('palette-select')).toHaveValue('mondstein');
  await page.getByTestId('kind-begegnung').click();
  await settled(page);
  await expect(page.getByTestId('palette-select')).toHaveValue('saphir-kupfer');
  await expect(page.getByTestId('seed-b')).toBeVisible();
  const box = await page.getByTestId('artboard-canvas').boundingBox();
  expect(box!.height).toBeGreaterThan(box!.width); // Hochformat
});

test('Bahnpunkt ziehen setzt die Bahn, Rückgängig stellt die Automatik her', async ({ page }) => {
  await ready(page);
  const h = page.getByTestId('handle-bahn-1');
  await expect(h).not.toHaveClass(/is-manual/);
  const b = (await h.boundingBox())!;
  const before = await num(page, 'stat-circles');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(b.x + b.width / 2 + i * 4, b.y + b.height / 2 - i * 6);
  await page.mouse.up();
  await settled(page);
  await expect(page.getByTestId('handle-bahn-1')).toHaveClass(/is-manual/);
  const after = await num(page, 'stat-circles');
  expect(after).not.toBe(before);
  await page.getByTestId('undo').click();
  await settled(page);
  await expect(page.getByTestId('handle-bahn-1')).not.toHaveClass(/is-manual/);
  expect(await num(page, 'stat-circles')).toBe(before);
});

test('Griffe per Tastatur: Pfeiltasten verschieben, Entf entfernt einen Bahnpunkt', async ({ page }) => {
  await ready(page);
  await page.getByTestId('handle-schwerpunkt-0').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await settled(page);
  await expect(page.getByTestId('handle-schwerpunkt-0')).toHaveClass(/is-manual/);
  const count = await page.locator('[data-testid^=handle-bahn-]').count();
  await page.getByTestId('handle-bahn-1').focus();
  await page.keyboard.press('Delete');
  await settled(page);
  await expect(page.locator('[data-testid^=handle-bahn-]')).toHaveCount(count - 1);
});

test('Mengen 0 %: nur Grundformen bzw. keine Kreise', async ({ page }) => {
  await ready(page);
  const full = await num(page, 'stat-branches');
  await setNumber(page, 'quick-branchAmount', 0);
  await settled(page);
  const base = await num(page, 'stat-branches');
  expect(base).toBeGreaterThan(0);
  expect(base).toBeLessThan(full);
  await setNumber(page, 'quick-bloomAmount', 0);
  await settled(page);
  expect(await num(page, 'stat-groups')).toBe(0);
  await expect(page.locator('.notice')).toContainText(['0 %']);
});

test('Gruppe anklicken, anheften, skalieren, ausblenden; Palettenwechsel behält Eingriffe', async ({ page }) => {
  await ready(page);
  // größte Gruppe über die Szene ermitteln: Klick auf eine Markierung der Kollisionen ist nicht nötig, wir nutzen das Overlay
  const overlay = page.getByTestId('overlay');
  const ob = (await overlay.boundingBox())!;
  // systematisch suchen, bis eine Gruppe getroffen wird
  let found = false;
  for (let y = 0.15; y < 0.9 && !found; y += 0.07) {
    for (let x = 0.1; x < 0.95 && !found; x += 0.07) {
      await page.mouse.click(ob.x + ob.width * x, ob.y + ob.height * y);
      found = await page.getByTestId('group-detail').isVisible().catch(() => false);
    }
  }
  expect(found).toBe(true);
  await page.getByTestId('group-pin').check();
  await settled(page);
  const slider = page.getByTestId('group-scale');
  await slider.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await settled(page);
  await expect(page.getByTestId('group-panel')).toContainText('Alle Eingriffe (1)');
  const circles = await num(page, 'stat-circles');
  await page.getByTestId('palette-select').selectOption('padparadscha');
  await settled(page);
  expect(await num(page, 'stat-circles')).toBe(circles);
  await expect(page.getByTestId('group-panel')).toContainText('Alle Eingriffe (1)');
  await page.getByTestId('group-hide').click();
  await settled(page);
  expect(await num(page, 'stat-circles')).toBeLessThan(circles);
});

test('interaktive Auswahl: neun Varianten, zwei Favoriten, Basis, kombinieren, übernehmen', async ({ page }) => {
  await ready(page);
  await page.getByTestId('tab-auswahl').click();
  await page.getByTestId('evolve-start').click();
  await expect(page.getByTestId('candidate')).toHaveCount(9);
  const picks = page.locator('.cand-pick');
  await picks.nth(1).click();
  await picks.nth(4).click();
  await page.getByTestId('basis-a').click();
  await page.getByTestId('evolve-combine').click();
  await expect(page.getByTestId('candidate')).toHaveCount(9);
  // alle neun Vorschaubilder werden tatsächlich gezeichnet (Standardgröße einer leeren Leinwand ist 300 × 150)
  await expect.poll(() => page.locator('.cand-pick canvas').evaluateAll((cs) => cs.filter((c) => (c as HTMLCanvasElement).height !== 150).length), { timeout: 30000 }).toBe(9);
  await page.locator('.cand .link-btn').nth(2).click();
  await expect(page.getByTestId('banner')).toContainText('übernommen');
  await page.getByTestId('tab-protokoll').click();
  await expect(page.getByTestId('protocol-panel')).toContainText('Übernahmen aus der interaktiven Auswahl');
});

test('Export: SVG mit Beschnitt, Dateiname mit Bildtyp, Seed, Palette, Maß', async ({ page }) => {
  await ready(page);
  await page.getByTestId('open-export').click();
  await expect(page.getByTestId('preflight')).toBeVisible({ timeout: 30000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-svg').click()]);
  expect(dl.suggestedFilename()).toBe('floralia_mineralgarten_seed-817_turmalin_600x450mm_beschnitt-3mm.svg');
  const svg = readFileSync((await dl.path())!, 'utf8');
  expect(svg).toContain('width="606mm" height="456mm" viewBox="-6 -6 1212 912"');
  expect(svg).not.toMatch(/<script|<image|<style|foreignObject/);
});

test('Projekt speichern und laden, beschädigte Datei, Altprojekt als Kopie', async ({ page }) => {
  await ready(page);
  await page.getByTestId('seed').fill('4242');
  await page.getByTestId('seed').press('Enter');
  await settled(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-json').click()]);
  const json = readFileSync((await dl.path())!, 'utf8');
  expect(JSON.parse(json).settings.seed).toBe(4242);
  // beschädigt
  await page.getByTestId('file-input').setInputFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"floralia-projekt",') });
  await expect(page.getByTestId('banner')).toContainText('Import fehlgeschlagen');
  await expect(page.getByTestId('seed')).toHaveValue('4242');
  // Altprojekt
  const legacy = readFileSync('archiv/generator-1/outputs/referenzprojekt-studio.json');
  await page.getByTestId('file-input').setInputFiles({ name: 'alt.json', mimeType: 'application/json', buffer: legacy });
  await expect(page.getByTestId('migration-dialog')).toBeVisible();
  await expect(page.getByTestId('migration-dialog')).toContainText('neu berechnet');
  await page.getByTestId('migration-accept').click();
  await settled(page);
  await expect(page.getByTestId('banner')).toContainText('Kopie');
  // eigenes Projekt wieder laden
  await page.getByTestId('file-input').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await settled(page);
  await expect(page.getByTestId('seed')).toHaveValue('4242');
  // Neu laden: Zustand bleibt lokal erhalten
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByTestId('artboard-canvas')).toHaveAttribute('data-rendered', /\d+/, { timeout: 30000 });
  await expect(page.getByTestId('seed')).toHaveValue('4242');
});

test('schnelle Eingaben: das Bild entspricht am Ende dem letzten Wert', async ({ page }) => {
  await ready(page);
  const input = page.getByTestId('quick-branchAmount').locator('input[type=range]');
  await input.focus();
  for (let i = 0; i < 25; i++) await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowDown');
  await settled(page);
  const v = await input.inputValue();
  const shown = await num(page, 'stat-branches');
  await setNumber(page, 'quick-branchAmount', Number(v) === 30 ? 31 : 30);
  await setNumber(page, 'quick-branchAmount', Number(v));
  await settled(page);
  expect(await num(page, 'stat-branches')).toBe(shown);
});

test('Werkprotokoll und Prüfliste bleiben lokal', async ({ page }) => {
  await ready(page);
  await page.getByTestId('tab-protokoll').click();
  await page.getByTestId('notes').fill('Bahn bewusst nach unten gelegt.');
  await page.getByTestId('review-0-geprueft').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('protocol-md').click()]);
  const md = readFileSync((await dl.path())!, 'utf8');
  expect(md).toContain('Bahn bewusst nach unten gelegt.');
  expect(md).toContain('**geprüft**');
  await expect(page.getByTestId('protocol-panel')).toContainText('keine rechtliche Prüfung');
});
