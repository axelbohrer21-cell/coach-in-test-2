import { test, expect } from '@playwright/test';

test.describe('Mental Performance — univers joueur', () => {
  test('charge le monde et ouvre une mission une seule fois sur mobile', async ({ page, isMobile }) => {
    await page.goto('/mental-preview/index.html');
    await expect(page.locator('#worldMap')).toBeVisible();
    await expect(page.locator('#mapCompanion')).toBeVisible();

    const mission = page.locator('#start0');
    await expect(mission).toBeEnabled();
    await mission.click();

    const overlay = page.locator('#overlay');
    await expect(overlay).toHaveClass(/open/);
    await expect(page.locator('#game')).toBeVisible();
    await expect(page.locator('#game .question')).toBeVisible();
    await expect(page.locator('#overlay .modal')).toHaveCount(1);

    await page.locator('#game .choice').first().click();
    await page.getByRole('button', { name: /observer|valider|découvrir|continuer/i }).first().click();
    await expect(page.locator('#feedback')).toHaveClass(/show/);
  });

  test('le parcours garde les missions suivantes verrouillées au départ', async ({ page }) => {
    await page.goto('/mental-preview/index.html');
    await expect(page.locator('#start0')).toBeEnabled();
    await expect(page.locator('#start1')).toBeDisabled();
    await expect(page.locator('#start2')).toBeDisabled();
  });
});
