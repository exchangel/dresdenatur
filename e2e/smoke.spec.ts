import { expect, test } from '@playwright/test';

test('week list, language switch and a check', async ({ page }) => {
  await page.goto('#/week?today=2027-03-20');
  await expect(page.locator('.row').first()).toBeVisible();

  await page.goto('#/settings');
  await page.getByRole('button', { name: 'Deutsch' }).click();
  await page.goto('#/event/toad-migration');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Krötenwanderung');

  await page.getByRole('button', { name: 'Abhaken' }).click();
  await page.getByRole('textbox', { name: 'Notiz' }).fill('Viele Erdkröten am Zaun');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Viele Erdkröten am Zaun')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Viele Erdkröten am Zaun')).toBeVisible();

  await page.goto('#/settings');
  await page.getByRole('button', { name: 'Türkçe' }).click();
  await page.goto('#/event/toad-migration');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Kurbağa göçü: gönüllü taşıma (Krötenwanderung)',
  );
});

test('foraging card puts look-alikes first', async ({ page }) => {
  await page.goto('#/event/baerlauch');
  const danger = page.locator('.danger');
  await expect(danger).toContainText('Lily of the valley');
  const dangerTop = (await danger.boundingBox())!.y;
  const whenTop = (await page.getByText('When').boundingBox())!.y;
  expect(dangerTop).toBeLessThan(whenTop);
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('#/trees');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByText('Small-leaved lime')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Small-leaved lime')).toBeVisible();
  await page.goto('#/place/bastei');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bastei');
});

test('yearbook renders for a range', async ({ page }) => {
  await page.goto('#/yearbook');
  await expect(page.getByRole('heading', { name: 'Yearbook' })).toBeVisible();
  await expect(page.locator('svg.walked')).toBeVisible();
});

test('my photos stay in the yearbook', async ({ page }) => {
  await page.goto('#/place/bastei');
  await page.getByRole('button', { name: 'Check', exact: true }).first().click();
  await page.getByRole('button', { name: 'Save check' }).click();
  await page.goto('#/yearbook');
  // only dates inside the range are listed, so widen it to be safe
  await page.getByLabel('To', { exact: true }).fill('2099-12-31');
  await page.locator('.my-photos input').setInputFiles('public/icons/icon-512.png');
  await expect(page.locator('.my-photos img')).toHaveCount(1);
  await page.reload();
  await page.getByLabel('To', { exact: true }).fill('2099-12-31');
  await expect(page.locator('.my-photos img')).toHaveCount(1);
  await page.locator('.my-photos input').setInputFiles('package.json');
  await expect(page.getByText('package.json could not be read as a picture.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await expect(page.locator('.my-photos img')).toHaveCount(0);
});

test('a check can get a new date and be taken back', async ({ page }) => {
  await page.goto('#/place/pfaffenstein');
  const tower = page.locator('.children li', { hasText: 'Lookout tower' });
  await tower.getByRole('button', { name: 'Check' }).click();
  await tower.getByRole('button', { name: 'Change' }).click();
  await tower.locator('input[type=date]').fill('2026-12-31');
  await tower.getByRole('button', { name: 'Save' }).click();

  await page.goto('#/checks');
  await expect(page.getByText('Lookout tower (Pfaffenstein)')).toBeVisible();
  await expect(page.locator('.check-list')).toContainText('2026');
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(page.getByText('Lookout tower (Pfaffenstein)')).toHaveCount(0);
});

test('larch and sloe card shows photos, tips and where they were recorded', async ({ page }) => {
  await page.goto('#/event/larch-gold');
  await expect(page.locator('.photo img').first()).toBeVisible();
  await expect(page.getByText('How to tell').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Where it was recorded' })).toBeVisible();
  await expect(page.locator('.spots li').first()).toContainText('km');
  await page.locator('.spots').first().getByRole('link', { name: 'Map and route' }).first().click();
  await expect(page.locator('.sheet .checks')).toContainText('Recorded spot');
});

test('things to pick fold into one line', async ({ page }) => {
  await page.goto('#/week?today=2027-08-20');
  const fold = page.locator('.to-pick');
  await expect(fold.locator('.row').first()).toBeHidden();
  await fold.locator('summary').click();
  await expect(fold).toContainText('Blackberries');
  await expect(fold).not.toContainText('Red deer');
});

test('the week moves by arrows and by day', async ({ page }) => {
  await page.goto('#/week?today=2027-09-15');
  await expect(page.locator('h1')).toHaveText('15 September');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('h1')).toHaveText('22 September');
  await page.getByRole('button', { name: /^Sun/ }).click();
  await expect(page.locator('h1')).toHaveText('26 September');
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.locator('h1')).toHaveText('15 September');
});

test('the busiest day of the year stays short', async ({ page }) => {
  await page.goto('#/week?today=2027-09-15');
  await expect(page.locator('.row').first()).toBeVisible();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThan(1700);
});

test('nothing sticks out on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['week', 'places', 'place/bastei', 'event/baerlauch', 'sunday', 'settings']) {
    await page.goto(`#/${path}`);
    await expect(page.locator('h1')).toBeVisible();
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(extra, path).toBe(0);
  }
});

test('checking the stops of a route', async ({ page }) => {
  await page.goto('#/map/route/bastei,schwedenloecher');
  await page.getByRole('button', { name: 'I was at these stops today' }).click();
  await expect(page.getByText('Checked for today.')).toBeVisible();
  await page.goto('#/checks');
  await expect(page.locator('.check-list')).toContainText('Schwedenlöcher');
  await expect(page.locator('.check-list')).toContainText('Bastei');
});

test('the map fills a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('#/map');
  const box = (await page.locator('.map-wrap').boundingBox())!;
  expect(box.width).toBeGreaterThan(1300);
});

test('Gamrig can be added to the Bastei route', async ({ page }) => {
  await page.goto('#/map/route/bastei');
  await page.getByLabel('Add a stop').selectOption('gamrig');
  await expect(page.locator('.sheet .checks')).toContainText('Gamrig');
  await expect(page.getByRole('button', { name: 'Get route' })).toBeEnabled();
});

// Talks to the live BRouter server, so it is only run by hand (npm run e2e), not in CI.
test('Bastei and Schwedenlöcher give a time and a GPX', async ({ page }) => {
  await page.goto('#/map/route/bastei,schwedenloecher');
  await page.getByRole('button', { name: 'Get route' }).click();
  await expect(page.locator('.stats')).toContainText('km', { timeout: 30_000 });
  await expect(page.locator('.stats')).toContainText('min');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download GPX' }).click(),
  ]);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  const gpx = readFileSync(path!, 'utf8');
  expect(gpx).toContain('<trkpt');
  expect(gpx).toContain('Schwedenlöcher');
  console.log(await page.locator('.stats').innerText());
});
