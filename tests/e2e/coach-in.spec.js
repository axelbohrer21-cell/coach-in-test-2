import { test, expect } from '@playwright/test';

const supabaseStub = `(() => {
  const role = window.__E2E_ROLE__ || 'player';
  const user = { id: role === 'coach' ? 'coach-a' : 'player-a', email: role + '@coach-in.test' };
  const profile = {
    id: user.id,
    role,
    first_name: role === 'coach' ? 'Axel' : 'Joueur',
    last_name: 'Test',
    is_admin: false,
    archived_at: null
  };

  const query = (table) => {
    let builder;
    builder = new Proxy({}, {
      get(_target, property) {
        if (property === 'single') {
          return async () => ({ data: table === 'profiles' ? profile : null, error: null });
        }
        if (property === 'maybeSingle') {
          return async () => ({ data: null, error: null });
        }
        if (property === 'then') {
          return (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject);
        }
        return () => builder;
      }
    });
    return builder;
  };

  window.__e2eRpcCalls = [];
  const client = {
    auth: {
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user }, error: null }),
      signInWithPassword: async () => ({ data: { user, session: { user } }, error: null }),
      signOut: async () => ({ error: null })
    },
    from: query,
    rpc: async (name, args) => {
      window.__e2eRpcCalls.push({ name, args });
      return { data: name === 'request_private_booking' ? 'e2e-booking-id' : [], error: null };
    },
    storage: {
      from: () => ({
        createSignedUrls: async () => ({ data: [], error: null }),
        createSignedUrl: async () => ({ data: { signedUrl: null }, error: null })
      })
    },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: async () => ({})
  };

  window.supabase = { createClient: () => client };
})();`;

async function mockBootstrap(page, { configStatus = 200 } = {}) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config') {
      return route.fulfill({
        status: configStatus,
        contentType: 'application/json',
        body: JSON.stringify(configStatus === 200
          ? { supabaseUrl: 'https://coach-in-e2e.supabase.co', supabaseAnonKey: 'e2e-public-anon-key-1234567890-for-browser-tests-1234567890' }
          : { error: 'configuration unavailable' })
      });
    }
    if (url.pathname === '/src/bootstrap.js') {
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        body: `${supabaseStub}
          try {
            await import('./app.js');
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
}

async function boot(page, role = 'player') {
  page.on('pageerror', error => console.log('[browser pageerror]', error.message));
  page.on('console', message => { if (message.type() === 'error') console.log('[browser console]', message.text()); });
  await page.addInitScript((selectedRole) => {
    window.__E2E_ROLE__ = selectedRole;
    localStorage.setItem('coach-in-permissions-v1-coach-a', 'seen');
    localStorage.setItem('coach-in-permissions-v1-player-a', 'seen');
  }, role);
  await mockBootstrap(page);
  await page.goto('/');
}

async function signIn(page) {
  const bootError = (await page.locator('#auth-error').textContent())?.trim();
  if (bootError) throw new Error('Application boot failed: ' + bootError);
  await page.locator('input[name="email"]').fill('test@coach-in.test');
  await page.locator('input[name="password"]').fill('test-password-123');
  await page.locator('#auth-submit').click();
  await page.waitForTimeout(250);
  const authError = (await page.locator('#auth-error').textContent())?.trim();
  if (authError) throw new Error('Mock authentication/workspace error: ' + authError);
  await expect(page.locator('#navigation .nav-item').first()).toBeVisible();
}

test('configuration indisponible : l’application échoue proprement sans basculer vers une autre base', async ({ page }) => {
  await mockBootstrap(page, { configStatus: 503 });

  await page.goto('/');
  await expect(page.locator('#auth-error')).toBeVisible();
  await expect(page.locator('#auth-error')).toContainText('n’a pas pu démarrer');
});

test('un coach ne reçoit que la navigation coach', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);

  await expect(page.locator('#navigation')).toContainText('Cours collectifs');
  await expect(page.locator('#navigation')).toContainText('Analyse vidéo');
  await expect(page.locator('#navigation')).toContainText('Réservations');
  await expect(page.locator('#navigation')).not.toContainText('Journal de match');
});

test('un joueur voit son planning et ses réservations, sans les outils privés du coach', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  await expect(page.locator('#navigation')).toContainText('Planning des coachs');
  await expect(page.locator('#navigation')).toContainText('Réservations');
  await expect(page.locator('#navigation')).toContainText('Vidéos');
  await expect(page.locator('#navigation')).not.toContainText('Cours collectifs');
  await expect(page.locator('#navigation')).not.toContainText('Bibliothèque');
  await expect(page.locator('#navigation')).not.toContainText('Analyse vidéo');
});


test('responsive mobile viewport stays within screen width after player sign-in', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));

  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  await expect(page.locator('#app-view')).toBeVisible();
});

test('une demande de cours passe par la RPC atomique avec le coach, le créneau, la durée et le court choisis', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  const result = await page.evaluate(async () => {
    const { bookingService } = await import('/src/services/booking.js');
    const id = await bookingService.request({
      coachId: 'coach-b',
      date: '2099-12-02',
      time: '10:00',
      duration: 60,
      court: 2
    });
    return { id, calls: window.__e2eRpcCalls };
  });

  expect(result.id).toBe('e2e-booking-id');
  expect(result.calls).toHaveLength(1);
  expect(result.calls[0].name).toBe('request_private_booking');
  expect(result.calls[0].args).toMatchObject({
    p_coach_id: 'coach-b',
    p_session_date: '2099-12-02',
    p_start_time: '10:00',
    p_duration_minutes: 60,
    p_court_number: 2
  });
});

test('une durée non autorisée est bloquée avant tout appel réseau', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  const result = await page.evaluate(async () => {
    const { bookingService } = await import('/src/services/booking.js');
    try {
      await bookingService.request({
        coachId: 'coach-b',
        date: '2099-12-02',
        time: '10:00',
        duration: 45,
        court: 2
      });
      return { error: null, calls: window.__e2eRpcCalls.length };
    } catch (error) {
      return { error: error.message, calls: window.__e2eRpcCalls.length };
    }
  });

  expect(result.error).toBeTruthy();
  expect(result.calls).toBe(0);
});


test('toutes les entrées de navigation coach ouvrent leur rubrique sans erreur', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await boot(page, 'coach');
  await signIn(page);

  const count = await page.locator('#navigation .nav-item').count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const item = page.locator('#navigation .nav-item').nth(index);
    const destination = await item.getAttribute('data-page');
    // iPhone navigation is a horizontally scrollable strip: center each item
    // in the strip before tapping, as a user would after swiping it into view.
    await page.locator('#navigation').evaluate((nav, targetPage) => {
      const target = [...nav.querySelectorAll('.nav-item')].find(button => button.dataset.page === targetPage);
      if (!target) return;
      const navRect = nav.getBoundingClientRect();
      const itemRect = target.getBoundingClientRect();
      nav.style.scrollBehavior = 'auto';
      nav.scrollLeft = Math.max(0, Math.min(nav.scrollWidth - nav.clientWidth, nav.scrollLeft + itemRect.left + itemRect.width / 2 - (navRect.left + navRect.width / 2)));
    }, destination);
    await item.click();
    await expect(page.locator('#navigation .nav-item.active')).toHaveAttribute('data-page', destination);
    await expect(page.locator('#page-title')).not.toBeEmpty();
    await expect(page.locator('#page-content')).toBeVisible();
  }
  expect(pageErrors).toEqual([]);
});

test('toutes les entrées de navigation joueur ouvrent leur rubrique sans erreur', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await boot(page, 'player');
  await signIn(page);

  const count = await page.locator('#navigation .nav-item').count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const item = page.locator('#navigation .nav-item').nth(index);
    const destination = await item.getAttribute('data-page');
    // iPhone navigation is a horizontally scrollable strip: center each item
    // in the strip before tapping, as a user would after swiping it into view.
    await page.locator('#navigation').evaluate((nav, targetPage) => {
      const target = [...nav.querySelectorAll('.nav-item')].find(button => button.dataset.page === targetPage);
      if (!target) return;
      const navRect = nav.getBoundingClientRect();
      const itemRect = target.getBoundingClientRect();
      nav.style.scrollBehavior = 'auto';
      nav.scrollLeft = Math.max(0, Math.min(nav.scrollWidth - nav.clientWidth, nav.scrollLeft + itemRect.left + itemRect.width / 2 - (navRect.left + navRect.width / 2)));
    }, destination);
    await item.click();
    await expect(page.locator('#navigation .nav-item.active')).toHaveAttribute('data-page', destination);
    await expect(page.locator('#page-title')).not.toBeEmpty();
    await expect(page.locator('#page-content')).toBeVisible();
  }
  expect(pageErrors).toEqual([]);
});
