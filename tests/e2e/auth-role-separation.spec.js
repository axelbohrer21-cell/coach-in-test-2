import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          supabaseUrl: 'https://coach-in-e2e.supabase.co',
          supabaseAnonKey: 'e2e-public-anon-key-for-tests-1234567890'
        })
      });
    }
    if (url.pathname === '/src/bootstrap.js') {
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        body: `
          window.supabase = {
            createClient: () => ({
              auth: {
                onAuthStateChange: (callback) => {
                  callback('INITIAL_SESSION', null);
                  return { data: { subscription: { unsubscribe() {} } } };
                },
                getSession: async () => ({ data: { session: null }, error: null }),
                signUp: async (args) => {
                  window.__lastSignUp = args;
                  return { data: { user: { user_metadata: args.options?.data || {} }, session: null }, error: null };
                },
                signInWithPassword: async () => ({
                  data: null,
                  error: { message: 'Identifiants invalides' }
                }),
                signOut: async () => ({ error: null })
              },
              rpc: async () => ({ data: 'mock-coach-invite-token', error: null })
            })
          };
          try {
            await import('./app.js');
            window.__coachInAppLoaded = true;
          } catch (error) {
            const box = document.getElementById('auth-error');
            if (box) {
              box.textContent = 'Coach In n’a pas pu démarrer correctement. ' + error.message;
              box.classList.remove('hidden');
            }
          }
        `
      });
    }
    return route.continue();
  });
});

test('unauthenticated visitor sees the player sign-up route, not an open coach sign-up', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('#auth-title')).toHaveText('Connexion');
  await expect(page.locator('#auth-toggle')).toHaveText('Créer un compte joueur');
  await expect(page.locator('#auth-toggle')).toBeVisible();
  await expect(page.locator('#auth-error')).toHaveClass(/hidden/);
  await expect(page.locator('#app-view')).toHaveClass(/hidden/);
});

test('coach account creation is available only through a coach invitation link', async ({ page }) => {
  await page.goto('/invitation/123e4567-e89b-12d3-a456-426614174000');

  await expect(page.locator('#auth-title')).toHaveText('Créer mon compte coach');
  await expect(page.locator('#signup-fields')).toBeVisible();
  await expect(page.locator('#auth-toggle')).toBeHidden();
  await expect(page.locator('#auth-note')).toContainText('Invitation Coach In');
});

test('invalid credentials are reported without opening an authenticated workspace', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__coachInAppLoaded === true), { timeout: 10000 }).toBe(true);
  await page.locator('input[name="email"]').fill('joueur@example.test');
  await page.locator('input[name="password"]').fill('motdepasse-invalide');
  await page.locator('#auth-submit').click();

  await expect(page.locator('#auth-error')).toHaveText('Identifiants invalides');
  await expect(page.locator('#app-view')).toBeHidden();
});

test('player self-signup requires choosing a primary coach and saves that preference', async ({ page }) => {
  await page.goto('/');
  // The mocked bootstrap exposes readiness only after app.js has installed its event handlers.
  await expect.poll(() => page.evaluate(() => window.__coachInAppLoaded)).toBe(true);
  await page.locator('#auth-toggle').click();

  await expect(page.locator('#auth-title')).toHaveText('Créer mon compte joueur');
  await expect(page.locator('#player-coach-choice')).toBeVisible();
  await expect(page.locator('#signup-primary-coach option')).toHaveCount(3);

  await page.locator('input[name="first_name"]').fill('Camille');
  await page.locator('input[name="last_name"]').fill('Test');
  await page.locator('input[name="email"]').fill('camille@example.test');
  await page.locator('input[name="password"]').fill('motdepasse-test');

  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toHaveText('Choisis Axel ou Margaux comme coach principal pour continuer.');

  await page.locator('#signup-primary-coach').selectOption('margaux');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-error')).toContainText('Compte joueur créé');
  await expect.poll(() => page.evaluate(() => window.__lastSignUp?.options?.data?.primary_coach)).toBe('margaux');
});
