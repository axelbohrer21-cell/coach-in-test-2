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

  window.__e2eAvailabilityRow = { id: 'availability-a', coach_id: 'coach-a', weekday: 1, start_time: '08:00:00', end_time: '12:00:00', court_number: 1, active: true };
  window.__e2eDbCalls = [];
  const query = (table) => {
    let builder;
    builder = new Proxy({}, {
      get(_target, property) {
        if (property === 'single') {
          return async () => ({ data: table === 'profiles' ? profile : table === 'coach_weekly_availability' ? window.__e2eAvailabilityRow : null, error: null });
        }
        if (property === 'maybeSingle') {
          return async () => ({ data: null, error: null });
        }
        if (property === 'then') {
          const rows = table === 'coach_weekly_availability' && role === 'coach' ? [window.__e2eAvailabilityRow] : [];
          return (resolve, reject) => Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        }
        if (['insert', 'update', 'delete'].includes(property)) {
          return (payload) => { window.__e2eDbCalls.push({ table, operation: property, payload }); if (property === 'update' && table === 'coach_weekly_availability') window.__e2eAvailabilityRow = { ...window.__e2eAvailabilityRow, ...payload }; return builder; };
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

  window.__e2eClient = client;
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
          ? { supabaseUrl: 'https://coach-in-e2e.supabase.co', supabaseAnonKey: 'e2e-public-anon-key-for-tests-1234567890' }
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
  await expect(page.locator('#navigation')).toContainText('Planning');
  await expect(page.locator('#navigation')).not.toContainText('Réservations');
  await expect(page.locator('#navigation')).not.toContainText('Journal de match');
});

test('un joueur voit son planning et ses réservations, sans les outils privés du coach', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  await expect(page.locator('#navigation')).toContainText('Planning des coachs');
  await expect(page.locator('#navigation')).toContainText('Mes réservations');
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


test('coach peut gérer ses disponibilités depuis Planning et modifier un créneau sur mobile', async ({ page }) => {
  test.setTimeout(30000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page, 'coach');
  await signIn(page);
  await page.locator('#navigation [data-page="planning"]').click();
  await expect(page.locator('#page-content [data-action="manage-availability"]')).toBeVisible();
  await expect(page.locator('#page-content [data-action="add-availability"]')).toBeVisible();
  await page.evaluate(async () => { const {state}=await import('/src/core/state.js'); state.bookingRequests=[{id:'booking-protected',coach_id:'coach-a',session_date:'2099-12-07',start_time:'10:00',duration_minutes:60,court_number:1,status:'pending'}]; });
  await page.locator('#page-content [data-action="manage-availability"]').click();
  await expect(page.locator('#page-title')).toHaveText('Mes disponibilités');
  await expect(page.locator('#page-content')).toContainText('Lundi');
  await expect(page.locator('#page-content')).toContainText('08:00 – 12:00');
  await page.locator('#page-content [data-edit-availability="availability-a"]').click();
  await expect(page.locator('#dialog-content h2')).toHaveText('Modifier ma disponibilité');
  await expect(page.locator('#dialog-content [name="weekday"]')).toHaveValue('1');
  await page.locator('#dialog-content [name="end_time"]').fill('09:30');
  await page.locator('#dialog-content [type="submit"]').click();
  const blockedUpdate = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_weekly_availability' && call.operation === 'update').length);
  expect(blockedUpdate).toBe(0);
  await page.locator('#dialog-content [name="end_time"]').fill('13:30');
  await page.locator('#dialog-content [type="submit"]').click();
  await expect(page.locator('#page-content')).toContainText('08:00 – 13:30');
  const update = await page.evaluate(() => window.__e2eDbCalls.find(call => call.table === 'coach_weekly_availability' && call.operation === 'update'));
  expect(update.payload.end_time).toBe('13:30');
  expect(update.payload.weekday).toBe(1);
  await page.evaluate(async () => { const {state}=await import('/src/core/state.js'); state.bookingRequests=[{id:'booking-protected',coach_id:'coach-a',session_date:'2099-12-07',start_time:'10:00',duration_minutes:60,court_number:1,status:'pending'}]; });
  await page.locator('#page-content [data-delete-availability="availability-a"]').click();
  const blockedDelete = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_weekly_availability' && call.operation === 'delete').length);
  expect(blockedDelete).toBe(0);
  await page.locator('#page-content [data-action="add-availability"]').click();
  await page.locator('#dialog-content [name="weekday"]').selectOption('1');
  await page.locator('#dialog-content [name="start_time"]').fill('10:00');
  await page.locator('#dialog-content [name="end_time"]').fill('12:00');
  await page.locator('#dialog-content [type="submit"]').click();
  const duplicateInsert = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_weekly_availability' && call.operation === 'insert').length);
  expect(duplicateInsert).toBe(0);
  await page.locator('#dialog-content [data-close]').first().click();
  await page.locator('#page-content [data-action="add-availability"]').click();
  await page.locator('#dialog-content [name="weekday"]').selectOption('2');
  await page.locator('#dialog-content [name="start_time"]').fill('14:00');
  await page.locator('#dialog-content [name="end_time"]').fill('16:00');
  await page.locator('#dialog-content [type="submit"]').click({ force: true });
  const insert = await page.evaluate(() => window.__e2eDbCalls.find(call => call.table === 'coach_weekly_availability' && call.operation === 'insert'));
  expect(insert.payload.weekday).toBe(2);
  expect(insert.payload.start_time).toBe('14:00');
  await page.evaluate(async () => { const {state}=await import('/src/core/state.js'); state.groupSessions=[{id:'group-protected',coach_id:'coach-a',session_date:'2099-12-08',start_time:'14:00',end_time:'15:00',status:'scheduled'}]; });
  await page.locator('#page-content [name="date"]').fill('2099-12-08');
  await page.locator('#page-content [name="start_time"]').fill('14:00');
  await page.locator('#page-content [name="end_time"]').fill('15:00');
  await page.locator('#page-content #unavailability-form button[type="submit"]').evaluate(button => button.click());
  let blocks = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_unavailability' && call.operation === 'insert').length);
  expect(blocks).toBe(0);
  await page.locator('#page-content [name="start_time"]').fill('15:00');
  await page.locator('#page-content [name="end_time"]').fill('16:00');
  await page.locator('#page-content #unavailability-form button[type="submit"]').evaluate(button => button.click());
  blocks = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_unavailability' && call.operation === 'insert').length);
  expect(blocks).toBe(1);
  await page.locator('#page-content [data-action="back-to-planning"]').evaluate(button => button.click());
  await expect(page.locator('#page-title')).toHaveText('Planning des coachs');
  await expect(page.locator('#page-content [data-action="manage-availability"]')).toBeVisible();
});

test('les vacances, les jours fériés et les dimanches sont bloqués dans le calendrier et avant la RPC', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  const result = await page.evaluate(async () => {
    const { bookingService } = await import('/src/services/booking.js');
    const { getAvailableBookingOptions } = await import('/src/domain/booking-availability.js');
    const weeklyAvailability = [{
      coach_id: 'coach-b', weekday: 1, start_time: '08:00:00',
      end_time: '12:00:00', court_number: null, active: true
    }];
    const dates = ['2026-12-21', '2027-05-17', '2027-05-09'];
    const calendarResults = dates.map(date => getAvailableBookingOptions({
      coachId: 'coach-b', date, time: '10:00', weeklyAvailability,
      now: new Date('2026-12-01T08:00:00+01:00')
    }).courts);
    const errors = [];
    for (const date of dates) {
      try {
        await bookingService.request({
          coachId: 'coach-b', date, time: '10:00', duration: 60, court: 1
        });
      } catch (error) {
        errors.push(error.message);
      }
    }
    return { calendarResults, errors, rpcCalls: window.__e2eRpcCalls.length };
  });

  expect(result.calendarResults).toEqual([[], [], []]);
  expect(result.errors).toHaveLength(3);
  expect(result.rpcCalls).toBe(0);
});

test('le 8 mai reste réservable malgré le jour férié', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  const result = await page.evaluate(async () => {
    const { bookingService } = await import('/src/services/booking.js');
    const { getAvailableBookingOptions } = await import('/src/domain/booking-availability.js');
    const weeklyAvailability = [{
      coach_id: 'coach-b', weekday: 6, start_time: '08:00:00',
      end_time: '12:00:00', court_number: null, active: true
    }];
    const courts = getAvailableBookingOptions({
      coachId: 'coach-b', date: '2027-05-08', time: '10:00',
      weeklyAvailability, now: new Date('2027-05-01T08:00:00+02:00')
    }).courts;
    const id = await bookingService.request({
      coachId: 'coach-b', date: '2027-05-08', time: '10:00',
      duration: 60, court: 1
    });
    return { courts, id, rpcCalls: window.__e2eRpcCalls };
  });

  expect(result.courts).toEqual([1, 2, 3, 4]);
  expect(result.id).toBe('e2e-booking-id');
  expect(result.rpcCalls).toHaveLength(1);
});



test('un joueur lié à Axel et Margaux charge les deux plannings séparément et réserve auprès du coach choisi', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  const result = await page.evaluate(async () => {
    const { state } = await import('/src/core/state.js');
    const { dataService } = await import('/src/services/data.js');
    const { bookingService } = await import('/src/services/booking.js');
    const { getAvailableBookingOptions } = await import('/src/domain/booking-availability.js');

    state.playerCoaches = [
      { id: 'coach-a', first_name: 'Axel', last_name: 'Test' },
      { id: 'coach-b', first_name: 'Margaux', last_name: 'Test' }
    ];

    const fixtures = {
      booking_requests: [],
      shared_court_occupancy: [
        { id: 'occupancy-a', coach_id: 'coach-a', session_date: '2099-12-02', start_time: '09:00:00', end_time: '10:00:00', court_number: 1, status: 'scheduled' },
        { id: 'occupancy-b', coach_id: 'coach-b', session_date: '2099-12-02', start_time: '11:00:00', end_time: '12:00:00', court_number: 2, status: 'scheduled' }
      ],
      coach_weekly_availability: [
        { id: 'availability-a', coach_id: 'coach-a', weekday: 3, start_time: '08:00:00', end_time: '12:00:00', court_number: null, active: true },
        { id: 'availability-b', coach_id: 'coach-b', weekday: 3, start_time: '10:00:00', end_time: '18:00:00', court_number: null, active: true }
      ]
    };
    const queries = [];
    window.__e2eClient.from = (table) => {
      const query = { table, filters: [] };
      const builder = {
        select() { return this; },
        eq(column, value) { query.filters.push({ type: 'eq', column, value }); return this; },
        in(column, values) { query.filters.push({ type: 'in', column, values: [...values] }); return this; },
        order() { return this; },
        then(resolve, reject) {
          queries.push(query);
          return Promise.resolve({ data: fixtures[table] || [], error: null }).then(resolve, reject);
        }
      };
      return builder;
    };
    window.__e2eClient.rpc = async (name, args) => {
      if (name === 'get_club_court_capacity') {
        return { data: null, error: { code: 'PGRST202', message: 'function not available in isolated test' } };
      }
      if (name === 'get_player_coach_unavailability' || name === 'get_player_coach_schedule_labels' || name === 'get_player_other_coach_occupancy') {
        return { data: [], error: null };
      }
      window.__e2eRpcCalls.push({ name, args });
      return { data: 'e2e-booking-id', error: null };
    };

    await dataService.refreshPlayerSchedule();
    const loadedCoachIds = [...new Set([
      ...state.weeklyAvailability.map(row => row.coach_id),
      ...state.sharedCourtOccupancy.map(row => row.coach_id)
    ])].sort();
    const availabilityByCoach = Object.fromEntries(
      ['coach-a', 'coach-b'].map(id => [id, state.weeklyAvailability.filter(row => row.coach_id === id).map(row => row.id)])
    );
    const occupancyByCoach = Object.fromEntries(
      ['coach-a', 'coach-b'].map(id => [id, state.sharedCourtOccupancy.filter(row => row.coach_id === id).map(row => row.id)])
    );

    const coachAOptions = getAvailableBookingOptions({
      coachId: 'coach-a', date: '2099-12-02', time: '09:00',
      weeklyAvailability: state.weeklyAvailability, occupancy: state.sharedCourtOccupancy,
      now: new Date('2099-12-01T08:00:00+01:00')
    });
    const coachBOptions = getAvailableBookingOptions({
      coachId: 'coach-b', date: '2099-12-02', time: '11:00',
      weeklyAvailability: state.weeklyAvailability, occupancy: state.sharedCourtOccupancy,
      now: new Date('2099-12-01T08:00:00+01:00')
    });

    const id = await bookingService.request({
      coachId: 'coach-b',
      date: '2099-12-02',
      time: '13:00',
      duration: 60,
      court: 3
    });

    return {
      linkedCoachIds: state.playerCoaches.map(row => row.id).sort(),
      loadedCoachIds,
      availabilityByCoach,
      occupancyByCoach,
      coachAAvailableCourts: coachAOptions.courts,
      coachBAvailableCourts: coachBOptions.courts,
      coachIdFilter: queries.find(query => query.table === 'shared_court_occupancy' && query.filters.some(filter => filter.type === 'in'))?.filters.find(filter => filter.type === 'in'),
      bookingId: id,
      bookingRpc: window.__e2eRpcCalls.find(call => call.name === 'request_private_booking')
    };
  });

  expect(result.linkedCoachIds).toEqual(['coach-a', 'coach-b']);
  expect(result.loadedCoachIds).toEqual(['coach-a', 'coach-b']);
  expect(result.availabilityByCoach).toEqual({
    'coach-a': ['availability-a'],
    'coach-b': ['availability-b']
  });
  expect(result.occupancyByCoach).toEqual({
    'coach-a': ['occupancy-a'],
    'coach-b': ['occupancy-b']
  });
  expect(result.coachAAvailableCourts).toEqual([2, 3, 4]);
  expect(result.coachBAvailableCourts).toEqual([1, 3, 4]);
  expect(result.coachIdFilter).toMatchObject({
    type: 'in',
    column: 'coach_id',
    values: ['coach-a', 'coach-b']
  });
  expect(result.bookingId).toBe('e2e-booking-id');
  expect(result.bookingRpc.args).toMatchObject({
    p_coach_id: 'coach-b',
    p_session_date: '2099-12-02',
    p_start_time: '13:00',
    p_duration_minutes: 60,
    p_court_number: 3
  });
});
