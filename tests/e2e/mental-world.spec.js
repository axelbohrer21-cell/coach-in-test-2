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
    await page.getByRole('button', { name: 'Valider mon choix' }).click();
    await expect(page.locator('#feedback')).toHaveClass(/show/);
  });

  test('la balle suit un trajet ascendant des trois missions jusqu’au portail', async ({ page }) => {
    await page.goto('/mental-preview/index.html');
    const geometry = await page.evaluate(() => {
      const centerY = selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return r.top + r.height / 2;
      };
      const path = document.querySelector('.route-desktop');
      const exit = document.querySelector('#worldExit').getBoundingClientRect();
      const end = path.getPointAtLength(path.getTotalLength());
      const svg = path.ownerSVGElement.getBoundingClientRect();
      return {
        first: centerY('#start0 .island'),
        second: centerY('#start1 .island'),
        third: centerY('#start2 .island'),
        exit: exit.top + exit.height / 2,
        routeEndY: svg.top + end.y / 250 * svg.height
      };
    });
    expect(geometry.first).toBeGreaterThan(geometry.second);
    expect(geometry.second).toBeGreaterThan(geometry.third);
    expect(geometry.third).toBeGreaterThan(geometry.exit);
    expect(Math.abs(geometry.routeEndY - geometry.exit)).toBeLessThan(3);
  });

  test('le parcours garde les missions suivantes verrouillées au départ', async ({ page }) => {
    await page.goto('/mental-preview/index.html');
    await expect(page.locator('#start0')).toBeEnabled();
    await expect(page.locator('#start1')).toBeDisabled();
    await expect(page.locator('#start2')).toBeDisabled();
  });
});
