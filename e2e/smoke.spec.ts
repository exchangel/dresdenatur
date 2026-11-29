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
