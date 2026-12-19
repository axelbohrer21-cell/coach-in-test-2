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
  const savedCoachSettingsKey = 'coach-in-e2e-settings:' + user.id;
  const readSavedCoachSettings = () => {
    try { return JSON.parse(localStorage.getItem(savedCoachSettingsKey) || 'null'); }
    catch { return null; }
  };
  const query = (table) => {
    let builder;
    builder = new Proxy({}, {
      get(_target, property) {
        if (property === 'single') {
          return async () => {
            const inserted = [...window.__e2eDbCalls].reverse().find(call => call.table === table && call.operation === 'insert');
            const upserted = [...window.__e2eDbCalls].reverse().find(call => call.table === table && call.operation === 'upsert');
            const evaluation = table === 'evaluations' && inserted
              ? { ...inserted.payload, id: 'evaluation-e2e', evaluated_at: '2026-12-17T09:00:00Z', created_at: '2026-12-17T09:00:00Z' }
              : null;
            const session = table === 'training_sessions' && inserted
              ? { ...inserted.payload, id: 'session-e2e' }
              : null;
            const coachSettings = table === 'coach_settings'
              ? (upserted ? { ...upserted.payload } : readSavedCoachSettings())
              : null;
            return { data: table === 'profiles' ? profile : table === 'coach_weekly_availability' ? window.__e2eAvailabilityRow : coachSettings || evaluation || session, error: null };
          };
        }
        if (property === 'maybeSingle') {
          return async () => {
            const saved = [...window.__e2eDbCalls].reverse().find(call => call.table === table && call.operation === 'upsert');
            return { data: table === 'coach_settings' ? (saved?.payload || readSavedCoachSettings()) : null, error: null };
          };
        }
        if (property === 'then') {
          const rows = table === 'coach_weekly_availability' && role === 'coach' ? [window.__e2eAvailabilityRow] : [];
          const error = (table === 'evaluation_criteria' && window.__e2eFailEvaluationCriteria)
            || (table === 'coach_session_notes' && window.__e2eFailPrivateSessionNote)
            ? { message: 'related record insert unavailable' }
            : null;
          return (resolve, reject) => Promise.resolve({ data: rows, error }).then(resolve, reject);
        }
        if (['insert', 'update', 'delete', 'upsert'].includes(property)) {
          return (payload) => {
            window.__e2eDbCalls.push({ table, operation: property, payload });
            if (property === 'upsert' && table === 'coach_settings') localStorage.setItem(savedCoachSettingsKey, JSON.stringify(payload));
            if (property === 'update' && table === 'coach_weekly_availability') window.__e2eAvailabilityRow = { ...window.__e2eAvailabilityRow, ...payload };
            return builder;
          };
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
      if (name === 'update_coach_profile') {
        if (window.__e2eFailProfileRpc) return { data: null, error: { message: 'profile update failed' } };
        const updated = { ...profile, first_name: args.p_first_name, last_name: args.p_last_name, avatar_url: args.p_avatar_url };
        Object.assign(profile, updated);
        return { data: [updated], error: null };
      }
      if (name === 'notify_player_existing_evaluation' && window.__e2eFailEvaluationNotification) {
        return { data: null, error: { message: 'notification service unavailable' } };
      }
      return { data: name === 'request_private_booking' ? 'e2e-booking-id' : [], error: null };
    },
    storage: {
      from: (bucket) => ({
        upload: async (path, file, options) => {
          window.__e2eStorageCalls ||= [];
          window.__e2eStorageCalls.push({ operation: 'upload', bucket, path, fileType: file.type, fileSize: file.size, options });
          if (window.__e2eFailStorageUpload) return { error: { message: 'upload failed' } };
          window.__e2eStoredPhotos ||= [];
          window.__e2eStoredPhotos.push({ bucket, path });
          return { data: { path }, error: null };
        },
        createSignedUrls: async () => ({ data: [], error: null }),
        createSignedUrl: async (path, expiresIn) => {
          window.__e2eStorageCalls ||= [];
          window.__e2eStorageCalls.push({ operation: 'sign', bucket, path, expiresIn });
          if (window.__e2eFailSignedUrl) return { data: null, error: { message: 'sign failed' } };
          return { data: { signedUrl: 'https://signed.coach-in.test/' + encodeURIComponent(path) }, error: null };
        },
        remove: async (paths) => {
          window.__e2eStorageCalls ||= [];
          window.__e2eStorageCalls.push({ operation: 'remove', bucket, paths });
          if (window.__e2eFailStorageRemove) return { data: null, error: { message: 'remove failed' } };
          window.__e2eStoredPhotos = (window.__e2eStoredPhotos || []).filter(photo => !paths.includes(photo.path));
          return { data: paths.map(path => ({ name: path })), error: null };
        }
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
  await expect(page.locator('#navigation')).toContainText('Paramètres');
  await page.locator('#navigation [data-page="settings"]').click();
  await expect(page.locator('#page-title')).toHaveText('Paramètres et gestion');
  const settings = page.locator('#coach-settings-hub-form');
  await expect(settings).toBeVisible();
  for (const category of ['profile','planning','groups','sessions','visual']) {
    await expect(settings.locator('[data-settings-pane="'+category+'"]')).toBeAttached();
    await expect(page.locator('[data-settings-tab="'+category+'"]')).toBeVisible();
  }
  await expect(settings.locator('[name="avatar_file"]')).toBeVisible();
  await page.locator('[data-settings-tab="planning"]').click();
  await expect(settings.locator('[data-settings-pane="planning"] [name="planning_start"]')).toBeVisible();
  await expect(settings.locator('[name="counter_start"]')).toBeAttached();
  await expect(settings.locator('[name="session_balance"]')).toBeAttached();
  await expect(settings.locator('[name="color_pending"]')).toBeAttached();
});

test('un coach peut enregistrer son profil et ses coordonnées personnelles', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  await page.locator('#navigation [data-page="settings"]').click();

  const form = page.locator('#coach-settings-hub-form');
  await form.locator('input[name="first_name"]').fill('Axel');
  await form.locator('input[name="last_name"]').fill('Coach');
  await form.locator('input[name="phone"]').fill('06 00 00 00 00');
  await form.locator('input[name="professionalTitle"]').fill('Coach tennis');
  await form.locator('textarea[name="bio"]').fill('Présentation de test');
  await form.locator('button[type="submit"]').click();
  await expect.poll(async () => page.evaluate(() => window.__e2eRpcCalls.some(call =>
    call.name === 'update_coach_profile' && call.args.p_first_name === 'Axel' && call.args.p_last_name === 'Coach'
  ))).toBe(true);

  await expect.poll(async () => page.evaluate(() => window.__e2eDbCalls.some(call =>
    call.table === 'coach_settings' && call.operation === 'upsert'
      && call.payload.phone === '06 00 00 00 00'
      && call.payload.professional_title === 'Coach tennis'
      && call.payload.bio === 'Présentation de test'
  ))).toBe(true);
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
  await expect(page.locator('#navigation')).not.toContainText('Paramètres');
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
  await page.waitForFunction(() => getComputedStyle(document.body).position !== 'fixed' && getComputedStyle(document.documentElement).overflow !== 'hidden');
  expect(insert.payload.weekday).toBe(2);
  expect(insert.payload.start_time).toBe('14:00');
  await page.evaluate(async () => { const {state}=await import('/src/core/state.js'); state.groupSessions=[{id:'group-protected',coach_id:'coach-a',session_date:'2099-12-08',start_time:'14:00',end_time:'15:00',status:'scheduled'}]; });
  await page.locator('#page-content [name="date"]').fill('2099-12-08');
  await page.locator('#page-content [name="start_time"]').fill('14:00');
  await page.locator('#page-content [name="end_time"]').fill('15:00');
  const blockActionsPosition=await page.locator('#page-content #unavailability-form .dialog-actions').evaluate(el=>getComputedStyle(el).position);
  expect(blockActionsPosition).not.toBe('sticky');
  await page.locator('#page-content #unavailability-form button[type="submit"]').click({ force: true });
  let blocks = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_unavailability' && call.operation === 'insert').length);
  expect(blocks).toBe(0);
  await page.locator('#page-content [name="start_time"]').fill('15:00');
  await page.locator('#page-content [name="end_time"]').fill('16:00');
  await page.locator('#page-content #unavailability-form button[type="submit"]').click({ force: true });
  blocks = await page.evaluate(() => window.__e2eDbCalls.filter(call => call.table === 'coach_unavailability' && call.operation === 'insert').length);
  expect(blocks).toBe(1);
  await page.locator('#page-content [data-action="back-to-planning"]').click({ force: true });
  await expect(page.locator('#page-content [data-action="manage-availability"]')).toBeVisible();
});

test('les cours particuliers restent possibles pendant les vacances hors stages, jours fériés et dimanches bloqués', async ({ page }) => {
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
    let holidayCourt4Allowed = false;
    try {
      await bookingService.request({
        coachId: 'coach-b', date: '2026-12-21', time: '10:00', duration: 60, court: 4
      });
      holidayCourt4Allowed = true;
    } catch {}
    return { calendarResults, errors, holidayCourt4Allowed, rpcCalls: window.__e2eRpcCalls.length };
  });

  expect(result.calendarResults).toEqual([[4], [], []]);
  expect(result.errors).toHaveLength(3);
  expect(result.holidayCourt4Allowed).toBe(true);
  expect(result.rpcCalls).toBe(1);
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

test('un message est enregistré sans seconde insertion client de notification', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);

  await page.evaluate(async () => {
    const { state } = await import('/src/core/state.js');
    const { dataService } = await import('/src/services/data.js');
    state.playerCoaches = [{
      id: 'coach-a',
      first_name: 'Axel',
      last_name: 'Test',
      email: 'coach-a@coach-in.test'
    }];
    state.messagePartnerId = 'coach-a';
    await dataService.activateCoachConversation('coach-a');
  });

  await page.locator('#navigation [data-page="messages"]').click();
  await expect(page.locator('#page-content #message-form')).toBeVisible();
  await page.locator('#message-form textarea[name="body"]').fill('Message de test');
  await page.locator('#message-form button').click();

  await page.waitForFunction(() => window.__e2eDbCalls.some(call =>
    call.table === 'coach_player_messages' && call.operation === 'insert'
  ));

  const calls = await page.evaluate(() => ({
    messages: window.__e2eDbCalls.filter(call =>
      call.table === 'coach_player_messages' && call.operation === 'insert'
    ),
    notifications: window.__e2eDbCalls.filter(call =>
      ['player_notifications', 'coach_notifications'].includes(call.table) &&
      call.operation === 'insert'
    )
  }));

  expect(calls.messages).toHaveLength(1);
  expect(calls.notifications).toHaveLength(0);
});


test('un échec de notification ne transforme pas un bilan déjà enregistré en échec de sauvegarde', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);

  const result = await page.evaluate(async () => {
    window.__e2eFailEvaluationNotification = true;
    const { progressionService } = await import('/src/services/progression.js');
    const evaluation = await progressionService.saveEvaluation({
      playerId: 'player-a',
      coachId: 'coach-a',
      scores: { technical_score: 15, tactical_score: null, physical_score: null, mental_score: null },
      selectedCriteria: [],
      notifyPlayer: true
    });
    return {
      id: evaluation.id,
      notificationSent: evaluation.notification_sent,
      evaluationInserts: window.__e2eDbCalls.filter(call => call.table === 'evaluations' && call.operation === 'insert').length
    };
  });

  expect(result.id).toBe('evaluation-e2e');
  expect(result.notificationSent).toBe(false);
  expect(result.evaluationInserts).toBe(1);
});

test('un échec des critères ne provoque pas un doublon de bilan si la compensation est impossible', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);

  const result = await page.evaluate(async () => {
    window.__e2eFailEvaluationCriteria = true;
    const { progressionService } = await import('/src/services/progression.js');
    const evaluation = await progressionService.saveEvaluation({
      playerId: 'player-a',
      coachId: 'coach-a',
      scores: { technical_score: 15, tactical_score: null, physical_score: null, mental_score: null },
      selectedCriteria: [{
        criterion_id: 'criterion-a',
        main_theme: 'Technique',
        subtheme: 'Coup droit',
        criterion: 'Régularité',
        criterion_type: 'positive',
        measured_value: ''
      }],
      notifyPlayer: true
    });
    return {
      id: evaluation.id,
      criteriaSaved: evaluation.criteria_saved,
      notificationSent: evaluation.notification_sent,
      evaluationInserts: window.__e2eDbCalls.filter(call => call.table === 'evaluations' && call.operation === 'insert').length,
      evaluationDeletes: window.__e2eDbCalls.filter(call => call.table === 'evaluations' && call.operation === 'delete').length,
      notifications: window.__e2eRpcCalls.filter(call => call.name === 'notify_player_existing_evaluation').length
    };
  });

  expect(result.id).toBe('evaluation-e2e');
  expect(result.criteriaSaved).toBe(false);
  expect(result.notificationSent).toBe(null);
  expect(result.evaluationInserts).toBe(1);
  expect(result.evaluationDeletes).toBe(1);
  expect(result.notifications).toBe(0);
});

test('une séance créée sans note privée reste signalée comme partielle sans relance créatrice de doublon', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);

  const result = await page.evaluate(async () => {
    window.__e2eFailPrivateSessionNote = true;
    const { dataService } = await import('/src/services/data.js');
    const session = await dataService.createSession({
      player_id: 'player-a',
      created_by: 'coach-a',
      session_date: '2026-12-18',
      session_time: '10:00',
      duration_minutes: 60,
      court_number: 1,
      status: 'Prévue',
      coach_private_notes: 'Note privée de test'
    });
    return {
      id: session.id,
      privateNotesSaved: session.private_notes_saved,
      sessionInserts: window.__e2eDbCalls.filter(call => call.table === 'training_sessions' && call.operation === 'insert').length,
      noteInserts: window.__e2eDbCalls.filter(call => call.table === 'coach_session_notes' && call.operation === 'insert').length,
      sessionDeletes: window.__e2eDbCalls.filter(call => call.table === 'training_sessions' && call.operation === 'delete').length
    };
  });

  expect(result.id).toBe('session-e2e');
  expect(result.privateNotesSaved).toBe(false);
  expect(result.sessionInserts).toBe(1);
  expect(result.noteInserts).toBe(1);
  expect(result.sessionDeletes).toBe(1);
});


test('photo coach : téléversement JPG/PNG/WEBP, URL signée et référence privée', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  const result = await page.evaluate(async () => {
    const { state } = await import('/src/core/state.js');
    const { coachSettingsService } = await import('/src/services/coach-settings.js');
    const files = [
      new File(['jpg'], 'portrait.jpg', { type: 'image/jpeg' }),
      new File(['png'], 'portrait.png', { type: 'image/png' }),
      new File(['webp'], 'portrait.webp', { type: 'image/webp' })
    ];
    const uploaded = [];
    for (const file of files) uploaded.push(await coachSettingsService.uploadProfilePhoto(file));
    state.profile.avatar_url = uploaded[0].storageValue;
    const resolved = await coachSettingsService.resolveProfilePhoto();
    return { uploaded, resolved, calls: window.__e2eStorageCalls };
  });
  expect(result.uploaded).toHaveLength(3);
  for (const item of result.uploaded) {
    expect(item.path).toMatch(/^coach-a\/[0-9a-f-]{36}\.(jpg|png|webp)$/);
    expect(item.storageValue).toContain('storage:coach-profile-photos:coach-a/');
    expect(item.signedUrl).toContain('https://signed.coach-in.test/');
  }
  expect(result.resolved).toContain('https://signed.coach-in.test/');
  expect(result.calls.filter(call => call.operation === 'upload')).toHaveLength(3);
  expect(result.calls.filter(call => call.operation === 'sign')).toHaveLength(4);
});

test('photo coach : formats interdits et fichiers de plus de 5 Mo refusés avant upload', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  const result = await page.evaluate(async () => {
    const { coachSettingsService } = await import('/src/services/coach-settings.js');
    const invalid = new File(['x'], 'script.svg', { type: 'image/svg+xml' });
    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' });
    const errors = [];
    for (const file of [invalid, oversized]) {
      try { await coachSettingsService.uploadProfilePhoto(file); } catch (error) { errors.push(error.message); }
    }
    return { errors, uploads: (window.__e2eStorageCalls || []).filter(call => call.operation === 'upload').length };
  });
  expect(result.errors).toHaveLength(2);
  expect(result.errors[0]).toContain('JPG, PNG ou WEBP');
  expect(result.errors[1]).toContain('5 Mo');
  expect(result.uploads).toBe(0);
});

test('photo coach : échec de génération du lien signé supprime le fichier téléversé', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  const result = await page.evaluate(async () => {
    window.__e2eFailSignedUrl = true;
    const { coachSettingsService } = await import('/src/services/coach-settings.js');
    try {
      await coachSettingsService.uploadProfilePhoto(new File(['photo'], 'portrait.jpg', { type: 'image/jpeg' }));
      return { failed: false, calls: window.__e2eStorageCalls };
    } catch (error) {
      return { failed: true, message: error.message, calls: window.__e2eStorageCalls, stored: window.__e2eStoredPhotos || [] };
    }
  });
  expect(result.failed).toBe(true);
  expect(result.calls.map(call => call.operation)).toEqual(['upload', 'sign', 'remove']);
  expect(result.stored).toHaveLength(0);
});

test('photo coach : échec de sauvegarde du profil compense le nouveau téléversement', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  const result = await page.evaluate(async () => {
    window.__e2eFailProfileRpc = true;
    const { coachSettingsService } = await import('/src/services/coach-settings.js');
    const uploaded = await coachSettingsService.uploadProfilePhoto(new File(['photo'], 'portrait.png', { type: 'image/png' }));
    try {
      await coachSettingsService.updateProfile({ firstName: 'Axel', lastName: 'Test', avatarUrl: uploaded.storageValue });
      return { failed: false, uploaded, calls: window.__e2eStorageCalls };
    } catch (error) {
      await coachSettingsService.removeProfilePhoto(uploaded.path);
      return { failed: true, uploaded, calls: window.__e2eStorageCalls, stored: window.__e2eStoredPhotos || [] };
    }
  });
  expect(result.failed).toBe(true);
  expect(result.calls.some(call => call.operation === 'remove' && call.paths.includes(result.uploaded.path))).toBe(true);
  expect(result.stored).toHaveLength(0);
});

test('photo coach : un coach ne peut pas résoudre ni supprimer le fichier privé d’un autre coach', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  const result = await page.evaluate(async () => {
    const { state } = await import('/src/core/state.js');
    const { coachSettingsService } = await import('/src/services/coach-settings.js');
    state.profile.avatar_url = 'storage:coach-profile-photos:coach-b/11111111-2222-3333-4444-555555555555.jpg';
    let resolveRejected = false;
    try { await coachSettingsService.resolveProfilePhoto(); } catch { resolveRejected = true; }
    await coachSettingsService.removeProfilePhoto('coach-b/11111111-2222-3333-4444-555555555555.jpg');
    return { resolveRejected, calls: window.__e2eStorageCalls || [] };
  });
  expect(result.resolveRejected).toBe(true);
  expect(result.calls).toHaveLength(0);
});

test('photo coach : un joueur ne peut utiliser aucun service de photo coach', async ({ page }) => {
  await boot(page, 'player');
  await signIn(page);
  const result = await page.evaluate(async () => {
    const { coachSettingsService } = await import('/src/services/coach-settings.js');
    const file = new File(['photo'], 'portrait.jpg', { type: 'image/jpeg' });
    const outcomes = [];
    for (const action of [
      () => coachSettingsService.uploadProfilePhoto(file),
      () => coachSettingsService.resolveProfilePhoto(),
      () => coachSettingsService.removeProfilePhoto('player-a/11111111-2222-3333-4444-555555555555.jpg')
    ]) {
      try { await action(); outcomes.push('allowed'); } catch { outcomes.push('denied'); }
    }
    return { outcomes, calls: window.__e2eStorageCalls || [] };
  });
  expect(result.outcomes).toEqual(['denied', 'denied', 'denied']);
  expect(result.calls).toHaveLength(0);
});


test('parcours complet interface photo coach : première photo, aperçu, remplacement et suppression de l’ancienne', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  await page.locator('#navigation [data-page="settings"]').click();
  const form = page.locator('#coach-settings-hub-form');
  await expect(form.locator('input[name="avatar_file"]')).toBeVisible();
  await expect(form).toContainText('La photo est enregistrée dans ton espace privé.');

  await form.locator('input[name="first_name"]').fill('Axel');
  await form.locator('input[name="last_name"]').fill('Bohrer');
  await form.locator('input[name="avatar_file"]').setInputFiles({
    name: 'portrait-1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  });
  await form.locator('button[type="submit"]').click();
  await expect(page.getByText('Tes paramètres ont été enregistrés.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__e2eStorageCalls || []).filter(call => call.operation === 'upload').length)).toBe(1);
  const first = await page.evaluate(() => ({
    upload: window.__e2eStorageCalls.find(call => call.operation === 'upload'),
    rpc: [...window.__e2eRpcCalls].reverse().find(call => call.name === 'update_coach_profile'),
    preview: document.querySelector('#coach-settings-hub-form .coach-profile-photo-preview')?.getAttribute('src')
  }));
  expect(first.upload.bucket).toBe('coach-profile-photos');
  expect(first.upload.path).toMatch(/^coach-a\/[0-9a-f-]{36}\.jpg$/);
  expect(first.rpc.args.p_avatar_url).toBe('storage:coach-profile-photos:' + first.upload.path);
  expect(first.preview).toContain('https://signed.coach-in.test/');

  await page.locator('#navigation [data-page="settings"]').click();
  const replacementForm = page.locator('#coach-settings-hub-form');
  await replacementForm.locator('input[name="avatar_file"]').setInputFiles({
    name: 'portrait-2.webp', mimeType: 'image/webp', buffer: Buffer.from('RIFF0000WEBP')
  });
  await replacementForm.locator('button[type="submit"]').click();
  await expect(page.getByText('Tes paramètres ont été enregistrés.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__e2eStorageCalls || []).filter(call => call.operation === 'remove').length)).toBe(1);
  const replacement = await page.evaluate(() => ({
    uploads: window.__e2eStorageCalls.filter(call => call.operation === 'upload'),
    removal: window.__e2eStorageCalls.find(call => call.operation === 'remove'),
    rpc: [...window.__e2eRpcCalls].reverse().find(call => call.name === 'update_coach_profile'),
    preview: document.querySelector('#coach-settings-hub-form .coach-profile-photo-preview')?.getAttribute('src')
  }));
  expect(replacement.uploads).toHaveLength(2);
  expect(replacement.uploads[1].path).toMatch(/^coach-a\/[0-9a-f-]{36}\.webp$/);
  expect(replacement.removal.paths).toEqual([first.upload.path]);
  expect(replacement.rpc.args.p_avatar_url).toBe('storage:coach-profile-photos:' + replacement.uploads[1].path);
  expect(replacement.preview).toContain('https://signed.coach-in.test/');
});


test('la photo coach sélectionnée reste visible immédiatement avant enregistrement', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  await page.locator('#navigation [data-page="settings"]').click();
  const form = page.locator('#coach-settings-hub-form');
  const picker = form.locator('input[name="avatar_file"]');
  await picker.setInputFiles({ name: 'portrait-preview.png', mimeType: 'image/png', buffer: Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]) });
  const preview = form.locator('[data-coach-photo-preview] img.coach-profile-photo-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute('src', /^blob:/);
  await expect(form.locator('[data-photo-filename]')).toContainText('portrait-preview.png');
  await expect(form.locator('[data-photo-filename]')).toContainText('prêt à être enregistré');
  await expect.poll(() => page.evaluate(() => (window.__e2eStorageCalls || []).filter(call => call.operation === 'upload').length)).toBe(0);
});

test('un coach personnalise son accueil et les valeurs par défaut de sa préparation physique', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);
  await page.locator('#navigation [data-page="settings"]').click();
  const form = page.locator('#coach-settings-hub-form');
  await expect(form).toBeVisible();
  await form.locator('[name="home_page"]').selectOption('planning');
  await page.locator('[data-settings-tab="sessions"]').click();
  await form.locator('[name="default_session_profile"]').selectOption('adult');
  await form.locator('[name="default_session_level"]').selectOption('competition');
  await form.locator('[name="session_balance"]').selectOption('physical');
  await form.locator('[name="session_duration"]').selectOption('90');
  await form.locator('button[type="submit"]').click();
  await expect(page.getByText('Tes paramètres ont été enregistrés.')).toBeVisible();
  const saved = await page.evaluate(() => [...window.__e2eDbCalls].reverse().find(call => call.table === 'coach_settings' && call.operation === 'upsert')?.payload);
  expect(saved.preferences.home_page).toBe('planning');
  expect(saved.preferences.default_session_profile).toBe('adult');
  expect(saved.preferences.default_session_level).toBe('competition');
  expect(saved.preferences.session_balance).toBe('physical');
  expect(saved.preferences.session_duration).toBe('90');
  await page.locator('#navigation [data-page="settings"]').click();
  await page.locator('[data-settings-tab="sessions"]').click();
  await expect(page.locator('#coach-settings-hub-form [name="default_session_profile"]')).toHaveValue('adult');
  await expect(page.locator('#coach-settings-hub-form [name="default_session_level"]')).toHaveValue('competition');
  await expect(page.locator('#coach-settings-hub-form [name="session_balance"]')).toHaveValue('physical');
  await expect(page.locator('#coach-settings-hub-form [name="session_duration"]')).toHaveValue('90');
  await page.reload();
  await signIn(page);
  await expect(page.locator('#page-title')).toHaveText('Planning des coachs');
});


test('le formulaire de cours collectif déclenche le flux et actualise l’interface (persistance simulée)', async ({ page }) => {
  await boot(page, 'coach');
  await signIn(page);

  await page.evaluate(async () => {
    const [{ dataService }, { state }, { buildSeriesOccurrences }] = await Promise.all([
      import('/src/services/data.js'),
      import('/src/core/state.js'),
      import('/src/domain/group-series.js')
    ]);
    const capacitySeries = buildSeriesOccurrences({
      id: 'capacity-fixture',
      coach_id: state.user.id,
      title: 'Test adultes lundi',
      audience: 'adultes',
      weekday: 1,
      start_time: '18:00',
      end_time: '19:00',
      court_count: 1,
      target_sessions: 28,
      season_start: '2026-09-14',
      season_end: '2027-06-20'
    }, { coachType: 'coach_a' });
    const today = new Date().toISOString().slice(0, 10);
    state.supportsCourtCapacity = true;
    state.clubCourtCapacity = capacitySeries
      .filter(row => row.session_date >= today)
      .flatMap(row => {
        const [startHour, startMinute] = row.start_time.split(':').map(Number);
        const [endHour, endMinute] = row.end_time.split(':').map(Number);
        const start = startHour * 60 + startMinute;
        const end = endHour * 60 + endMinute;
        return Array.from({ length: Math.ceil((end - start) / 30) }, (_, index) => {
          const minute = start + index * 30;
          return {
            session_date: row.session_date,
            slot_start: String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0') + ':00',
            available_courts: 4,
            capacity_known: true
          };
        });
      });
    window.__e2eGroupCreation = { series: [], sessions: [], verification: null, requestIds: [] };
    state.coachSettings = { ...(state.coachSettings || {}), coach_schedule_type: 'coach_a' };
    state.supportsCourtCapacity = true;
    const capacityRows = [];
    const capacityToday = new Date();
    const capacityCursor = new Date(Date.UTC(capacityToday.getUTCFullYear(), capacityToday.getUTCMonth(), capacityToday.getUTCDate(), 12));
    const capacitySeasonEnd = new Date('2027-06-20T12:00:00Z');
    for (; capacityCursor <= capacitySeasonEnd; capacityCursor.setUTCDate(capacityCursor.getUTCDate() + 1)) {
      if (capacityCursor.getUTCDay() !== 1) continue;
      const sessionDate = capacityCursor.toISOString().slice(0, 10);
      for (const slotStart of ['18:00', '18:30']) {
        capacityRows.push({ session_date: sessionDate, slot_start: slotStart, available_courts: 4, capacity_known: true });
      }
    }
    state.clubCourtCapacity = capacityRows;
    dataService.createGroupSeriesWithSessions = async (seriesPayload, sessionsPayload, requestId) => {
      window.__e2eGroupCreation.requestIds.push(requestId);
      const series = { ...seriesPayload, id: 'group-series-e2e', active: true };
      const sessions = sessionsPayload.map((row, index) => ({
        ...row, id: 'group-session-e2e-' + index, series_id: series.id, status: 'scheduled'
      }));
      window.__e2eGroupCreation.series.push(series);
      window.__e2eGroupCreation.sessions.push(...sessions);
      return { series, savedCount: sessions.length };
    };
    dataService.verifyGroupSeriesCreation = async (seriesId, coachId, expectedSessionCount) => {
      const series = window.__e2eGroupCreation.series.find(row => row.id === seriesId && row.coach_id === coachId);
      const sessions = window.__e2eGroupCreation.sessions.filter(row => row.series_id === seriesId && row.coach_id === coachId);
      if (!series || sessions.length !== expectedSessionCount) throw new Error('Vérification E2E simulée de la série et des séances échouée.');
      window.__e2eGroupCreation.verification = { seriesId, coachId, expectedSessionCount, savedCount: sessions.length };
      return { series, savedCount: sessions.length };
    };
    dataService.loadCoachWorkspace = async coachId => {
      state.groupSeries = window.__e2eGroupCreation.series.filter(row => row.coach_id === coachId);
      state.groupSessions = window.__e2eGroupCreation.sessions.filter(row => row.coach_id === coachId);
      return state;
    };
  });

  await page.locator('#navigation [data-page="settings"]').click();
  await page.locator('[data-settings-tab="groups"]').click();
  await page.locator('[data-action="add-group-series"]').click();

  const form = page.locator('#dialog-content #group-series-form');
  await expect(form).toBeVisible();
  await form.locator('[name="title"]').fill('Test adultes lundi');
  await form.locator('select[name="audience"]').selectOption('adultes');
  await form.locator('select[name="weekday"]').selectOption('1');
  await form.locator('[name="start_time"]').fill('18:00');
  await form.locator('[name="end_time"]').fill('19:00');
  await form.locator('[name="court_count"]').selectOption('1');
  await form.locator('[name="target_sessions"]').fill('28');
  const diagnostics = await page.evaluate(async () => {
    const [{ state }, { buildSeriesOccurrences, hasGroupCourtCapacity }, { getCoachSeason }, { getCoachScheduleType }] = await Promise.all([
      import('/src/core/state.js'),
      import('/src/domain/group-series.js'),
      import('/src/domain/seasons.js'),
      import('/src/domain/coach-schedule.js')
    ]);
    const form = document.querySelector('#group-series-form');
    const values = Object.fromEntries(new FormData(form));
    const season = getCoachSeason(new Date());
    const coachType = getCoachScheduleType(state.profile, state.user, state.coachSettings);
    const occurrences = buildSeriesOccurrences({
      id: 'diagnostic-series', coach_id: state.user.id, title: values.title,
      audience: values.audience, weekday: Number(values.weekday),
      start_time: values.start_time, end_time: values.end_time,
      court_count: Number(values.court_count), target_sessions: Number(values.target_sessions),
      season_start: season.start, season_end: season.end
    }, { coachType });
    const today = new Date().toISOString().slice(0, 10);
    const future = occurrences.filter(row => row.session_date >= today);
    return {
      valid: form.checkValidity(), values, coachType, season,
      supportsCourtCapacity: state.supportsCourtCapacity,
      capacityRows: state.clubCourtCapacity.length,
      occurrences: occurrences.length,
      future: future.length,
      capacityMatches: future.filter(row => hasGroupCourtCapacity(row, state.clubCourtCapacity, Number(values.court_count))).length,
      stateCounts: { sessions: state.sessions.length, groupSessions: state.groupSessions.length, bookings: state.bookingRequests.length }
    };
  });
  console.log('GROUP_SERIES_E2E_DIAGNOSTICS', JSON.stringify(diagnostics));
  await page.evaluate(() => {
    const formElement = document.querySelector('#group-series-form');
    window.__e2eSubmitSeen = false;
    formElement?.addEventListener('submit', () => { window.__e2eSubmitSeen = true; }, { once: true });
  });
  await form.locator('button[type="submit"]').click();

  const debug = await page.evaluate(async () => {
    const { state } = await import('/src/core/state.js');
    return {
      toast: document.querySelector('#toast')?.textContent || '',
      capacitySupported: state.supportsCourtCapacity,
      capacityRows: state.clubCourtCapacity?.length || 0,
      firstCapacity: state.clubCourtCapacity?.[0] || null,
      createdSeries: window.__e2eGroupCreation?.series?.length || 0,
      createdSessions: window.__e2eGroupCreation?.sessions?.length || 0,
      requestIds: window.__e2eGroupCreation?.requestIds || [],
      formId: document.querySelector('#group-series-form')?.id || null,
      stateSeries: state.groupSeries?.length || 0,
      stateSessions: state.groupSessions?.length || 0,
      submitSeen: window.__e2eSubmitSeen,
      formPresent: !!document.querySelector('#group-series-form'),
      formDataset: document.querySelector('#group-series-form') ? { ...document.querySelector('#group-series-form').dataset } : null,
      randomUUID: typeof crypto?.randomUUID,
      bodyTail: document.body.innerText.slice(-250),
      submitting: document.querySelector('#group-series-form')?.dataset.submitting || null,
      submitDisabled: document.querySelector('#group-series-form button[type="submit"]')?.disabled ?? null,
      formValid: document.querySelector('#group-series-form')?.checkValidity?.() ?? null
    };
  });
  console.log('GROUP SERIES E2E DEBUG', JSON.stringify(debug));
  await expect.poll(() => page.evaluate(() => window.__e2eGroupCreation?.verification?.savedCount || 0)).toBeGreaterThan(0);
  const result = await page.evaluate(() => window.__e2eGroupCreation);
  expect(result.series).toHaveLength(1);
  expect(result.series[0]).toMatchObject({
    coach_id: 'coach-a',
    title: 'Test adultes lundi',
    audience: 'adultes',
    weekday: 1,
    start_time: '18:00',
    end_time: '19:00',
    court_count: 1,
    target_sessions: 28,
    active: true
  });
  expect(result.sessions.length).toBeGreaterThan(0);
  expect(result.sessions.every(row =>
    row.coach_id === 'coach-a'
    && row.series_id === 'group-series-e2e'
    && row.status === 'scheduled'
    && row.start_time === '18:00'
    && row.end_time === '19:00'
  )).toBe(true);
  expect(result.verification.savedCount).toBe(result.sessions.length);
  expect(result.requestIds).toHaveLength(1);
  expect(result.requestIds[0]).toMatch(/^[0-9a-f-]{36}$/i);
  await expect(page.locator('#coach-settings-hub-form')).toContainText('Test adultes lundi');
  await expect(page.locator('#coach-settings-hub-form')).toContainText(result.sessions.length + ' date(s) matérialisée(s) dans le planning');
});
