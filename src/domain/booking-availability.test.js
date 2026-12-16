import test from 'node:test';
import assert from 'node:assert/strict';
import { getAvailableBookingOptions, canCancelBookingInParis, isBookingStartAllowedInParis } from './booking-availability.js';

const coachId = 'coach-a';
const availability = [{
  coach_id: coachId, weekday: 1, start_time: '08:00:00',
  end_time: '12:00:00', court_number: null, active: true
}];

test('planning : convertit correctement lundi JavaScript en lundi ISO', () => {
  const now = new Date('2026-12-07T08:00:00+01:00');
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability, now
  });
  assert.deepEqual(result.courts, [1, 2, 3, 4]);
  assert.deepEqual(result.durationsByCourt[1], [60, 90, 120]);
});

test('durées : respecte la fin de disponibilité du coach', () => {
  const now = new Date('2026-12-07T08:00:00+01:00');
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '11:00',
    weeklyAvailability: [{ ...availability[0], end_time: '12:30:00' }], now
  });
  assert.deepEqual(result.durationsByCourt[1], [60, 90]);
});

test('occupation : bloque uniquement le terrain concerné lorsqu’il est identifié', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '11:00:00', end_time: '12:00:00',
      court_number: 1, status: 'scheduled'
    }]
  });
  assert.deepEqual(result.durationsByCourt[1], [60]);
  assert.deepEqual(result.durationsByCourt[2], [60, 90, 120]);
});

test('occupation : un terrain non attribué bloque prudemment les quatre terrains', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '10:30:00', end_time: '12:00:00',
      court_number: null, court_count: 1, status: 'scheduled'
    }]
  });
  assert.deepEqual(result.courts, []);
  assert.deepEqual(result.durationsByCourt, {});
});

test('indisponibilité : tient compte de l’heure Europe/Paris sur toute la durée', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    unavailability: [{
      coach_id: coachId,
      starts_at: '2026-12-07T10:30:00+01:00',
      ends_at: '2026-12-07T11:30:00+01:00'
    }]
  });
  assert.deepEqual(result.courts, []);
  assert.deepEqual(result.durationsByCourt, {});
});



test('capacité partagée : autorise un terrain restant malgré un collectif non affecté d’un autre coach', () => {
  const capacity = ['10:00','10:30','11:00','11:30'].map(slot_start => ({
    session_date: '2026-12-07', slot_start, available_courts: 1, capacity_known: true
  }));
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '10:00:00', end_time: '12:00:00',
      court_number: null, court_count: 3, source_kind: 'group_session', status: 'scheduled'
    }],
    clubCourtCapacity: capacity,
    capacitySupported: true
  });
  assert.deepEqual(result.courts, [1, 2, 3, 4]);
  assert.deepEqual(result.durationsByCourt[1], [60, 90, 120]);
});

test('capacité partagée : bloque les réservations si une occupation a une capacité inconnue', () => {
  const capacity = ['10:00','10:30','11:00','11:30'].map(slot_start => ({
    session_date: '2026-12-07', slot_start, available_courts: 0, capacity_known: false
  }));
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '10:00:00', end_time: '12:00:00',
      court_number: null, court_count: null, source_kind: 'group_session', status: 'scheduled'
    }],
    clubCourtCapacity: capacity,
    capacitySupported: true
  });
  assert.deepEqual(result.courts, []);
});

test('capacité partagée : ferme un créneau si une demi-heure de la durée est saturée', () => {
  const capacity = ['10:00','10:30','11:00','11:30'].map((slot_start,index) => ({
    session_date: '2026-12-07', slot_start, available_courts: index===1?0:1, capacity_known: true
  }));
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    clubCourtCapacity: capacity,
    capacitySupported: true
  });
  assert.deepEqual(result.courts, []);
});



test('occupation anonymisée d’un autre coach : bloque uniquement le terrain affecté', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    occupancy: [{
      coach_id: null, session_date: '2026-12-07',
      start_time: '10:00:00', end_time: '11:00:00',
      court_number: 2, source_kind: 'group_session', status: 'scheduled'
    }]
  });
  assert.deepEqual(result.courts, [1, 3, 4]);
});

test('occupation anonymisée sans terrain affecté : bloque tous les terrains', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    now: new Date('2026-12-01T08:00:00+01:00'),
    occupancy: [{
      coach_id: null, session_date: '2026-12-07',
      start_time: '10:00:00', end_time: '11:00:00',
      court_number: null, source_kind: 'group_session', status: 'scheduled'
    }]
  });
  assert.deepEqual(result.courts, []);
});

test('un joueur ne peut pas réserver deux coachs sur des créneaux qui se chevauchent', () => {
  const now = new Date('2026-12-07T08:00:00+01:00');
  const playerBookings = [{
    coach_id: 'coach-b', session_date: '2026-12-07',
    start_time: '10:00:00', duration_minutes: 60, status: 'pending'
  }];
  const base = { coachId, date: '2026-12-07', weeklyAvailability: availability, playerBookings, now };
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '10:00' }).courts, []);
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '11:00' }).courts, [1, 2, 3, 4]);
});

test('un cours déjà planifié du joueur bloque aussi une nouvelle réservation', () => {
  const now = new Date('2026-12-07T08:00:00+01:00');
  const playerSessions = [{
    created_by: 'coach-b', session_date: '2026-12-07',
    session_time: '10:30:00', duration_minutes: 60, status: 'scheduled'
  }];
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability, playerSessions, now
  });
  assert.deepEqual(result.courts, []);
});

test('capacité partagée : une valeur capacity_known nulle bloque par sécurité', () => {
  const capacity = ['10:00','10:30'].map(slot_start => ({
    session_date: '2026-12-07', slot_start, available_courts: 1, capacity_known: null
  }));
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    clubCourtCapacity: capacity,
    capacitySupported: true
  });
  assert.deepEqual(result.courts, []);
});

test('délai : exige 30 minutes exactement, en heure Europe/Paris', () => {
  const now = new Date('2026-12-07T08:00:00+01:00');
  const base = { coachId, date: '2026-12-07', weeklyAvailability: availability, now };
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '08:00' }).courts, []);
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '08:30' }).courts, [1, 2, 3, 4]);
});

test('créneau : refuse une date invalide, les départs hors demi-heure et les secondes non nulles', () => {
  assert.deepEqual(getAvailableBookingOptions({
    coachId, date: '2026-02-31', time: '10:00', weeklyAvailability: availability
  }).courts, []);
  assert.deepEqual(getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:15', weeklyAvailability: availability
  }).courts, []);
});


test('réservation : pendant les vacances, le stage bloque les terrains 1–3 et libère le terrain 4', () => {
  const now = new Date('2026-12-07T08:00:00+01:00');
  const holidayAvailability = [{ coach_id: coachId, weekday: 1, start_time: '08:00:00', end_time: '22:00:00', active: true }];
  const duringStage = getAvailableBookingOptions({
    coachId, date: '2026-12-21', time: '10:00', weeklyAvailability: holidayAvailability, now
  });
  assert.deepEqual(duringStage.courts, [4]);
  assert.deepEqual(duringStage.durationsByCourt[4], [60, 90, 120]);
  const beforeStageLongLesson = getAvailableBookingOptions({
    coachId, date: '2026-12-21', time: '08:30', weeklyAvailability: holidayAvailability, now
  });
  assert.deepEqual(beforeStageLongLesson.durationsByCourt[1], [60]);
  assert.deepEqual(beforeStageLongLesson.durationsByCourt[4], [60, 90, 120]);
  const beforeStage = getAvailableBookingOptions({
    coachId, date: '2026-12-21', time: '08:00', weeklyAvailability: holidayAvailability, now
  });
  assert.deepEqual(beforeStage.courts, [1, 2, 3, 4]);
  const afterStage = getAvailableBookingOptions({
    coachId, date: '2026-12-21', time: '16:30', weeklyAvailability: holidayAvailability, now
  });
  assert.deepEqual(afterStage.courts, [1, 2, 3, 4]);
});

test('réservation : les jours fériés sont bloqués, sauf le 8 mai', () => {
  const now = new Date('2027-05-01T08:00:00+02:00');
  const holiday = getAvailableBookingOptions({
    coachId, date: '2027-05-17', time: '10:00',
    weeklyAvailability: availability, now
  });
  assert.deepEqual(holiday.courts, []);

  const saturdayAvailability = [{
    coach_id: coachId, weekday: 6, start_time: '08:00:00',
    end_time: '12:00:00', court_number: null, active: true
  }];
  const may8 = getAvailableBookingOptions({
    coachId, date: '2027-05-08', time: '10:00',
    weeklyAvailability: saturdayAvailability, now
  });
  assert.deepEqual(may8.courts, [1, 2, 3, 4]);
});


test('délai de réservation : utilise le fuseau Europe/Paris, pas celui de l’appareil', () => {
  const now = new Date('2026-12-07T08:00:00Z'); // 09:00 à Paris
  assert.equal(isBookingStartAllowedInParis('2026-12-07','09:30',now),true);
  assert.equal(isBookingStartAllowedInParis('2026-12-07','09:29',now),false);
});

test('délai de réservation : ne se trompe pas lors du passage à l’heure d’été', () => {
  const now = new Date('2027-03-28T00:45:00Z'); // 01:45 à Paris, avant le saut à 03:00
  assert.equal(isBookingStartAllowedInParis('2027-03-28','03:00',now),false);
});

test('annulation : applique le délai de 24 heures en heure Europe/Paris', () => {
  const now = new Date('2026-12-01T10:00:00+01:00');
  assert.equal(canCancelBookingInParis('2026-12-02','10:00',now), true);
  assert.equal(canCancelBookingInParis('2026-12-02','09:59',now), false);
  assert.equal(canCancelBookingInParis('2026-12-02','10:01',now), true);
});

test('annulation : calcule 24 heures réelles lors du passage à l’heure d’été', () => {
  const beforeTransition = new Date('2026-03-28T10:00:00+01:00');
  const exactly24Hours = new Date('2026-03-28T09:00:00+01:00');
  assert.equal(canCancelBookingInParis('2026-03-29','10:00',beforeTransition), false);
  assert.equal(canCancelBookingInParis('2026-03-29','10:00',exactly24Hours), true);
});

test('après un cours collectif : le cours particulier redevient réservable jusqu’à 22 h', () => {
  const now = new Date('2026-12-07T18:00:00+01:00');
  const eveningAvailability = [{ coach_id: coachId, weekday: 1, start_time: '21:00:00', end_time: '22:00:00', court_number: null, active: true }];
  const capacity = ['21:00', '21:30'].map(slot_start => ({ session_date: '2026-12-07', slot_start, available_courts: 4, capacity_known: true }));
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '21:00',
    weeklyAvailability: eveningAvailability,
    occupancy: [{ coach_id: coachId, session_date: '2026-12-07', start_time: '17:00', end_time: '21:00', source_kind: 'group_session', court_count: 2, status: 'scheduled' }],
    clubCourtCapacity: capacity, capacitySupported: true, now
  });
  assert.deepEqual(result.courts, [1, 2, 3, 4]);
  assert.deepEqual(result.durationsByCourt[1], [60]);
});

test('après un cours collectif : un blocage ponctuel du coach reste prioritaire', () => {
  const now = new Date('2026-12-07T18:00:00+01:00');
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '21:00',
    weeklyAvailability: [{ coach_id: coachId, weekday: 1, start_time: '21:00', end_time: '22:00', active: true }],
    unavailability: [{ coach_id: coachId, starts_at: '2026-12-07T21:30:00+01:00', ends_at: '2026-12-07T22:00:00+01:00' }],
    now
  });
  assert.deepEqual(result.courts, []);
});


test('disponibilités réelles Axel mercredi : pause 12h30–14h réservée, collectif à 14h bloqué, reprise 21h', () => {
  const date='2026-12-09';
  const now=new Date('2026-12-08T18:00:00+01:00');
  const weeklyAvailability=[
    {coach_id:'axel',weekday:3,start_time:'09:30:00',end_time:'14:00:00',active:true},
    {coach_id:'axel',weekday:3,start_time:'21:00:00',end_time:'22:00:00',active:true}
  ];
  const occupancy=[
    {coach_id:'axel',session_date:date,start_time:'09:30:00',end_time:'12:30:00',court_count:2,source_kind:'group_session',status:'scheduled'},
    {coach_id:'axel',session_date:date,start_time:'14:00:00',end_time:'15:00:00',court_count:1,source_kind:'group_session',status:'scheduled'}
  ];
  const capacity=['12:30','13:00','13:30','21:00','21:30'].map(slot_start=>({session_date:date,slot_start,available_courts:4,capacity_known:true}));
  const base={coachId:'axel',date,weeklyAvailability,occupancy,clubCourtCapacity:capacity,capacitySupported:true,now};
  const lunch=getAvailableBookingOptions({...base,time:'12:30'});
  assert.deepEqual(lunch.durationsByCourt[1],[60,90]);
  assert.deepEqual(getAvailableBookingOptions({...base,time:'13:30'}).courts,[]);
  assert.deepEqual(getAvailableBookingOptions({...base,time:'21:00'}).durationsByCourt[1],[60]);
});

test('disponibilités réelles Margaux mercredi : seule la pause 12h30–13h30 est libre avant reprise à 21h', () => {
  const date='2026-12-09';
  const now=new Date('2026-12-08T18:00:00+01:00');
  const weeklyAvailability=[
    {coach_id:'margaux',weekday:3,start_time:'09:30:00',end_time:'19:30:00',active:true},
    {coach_id:'margaux',weekday:3,start_time:'21:00:00',end_time:'22:00:00',active:true}
  ];
  const occupancy=[
    {coach_id:'margaux',session_date:date,start_time:'09:30:00',end_time:'11:00:00',court_count:1,source_kind:'group_session',status:'scheduled'},
    {coach_id:'margaux',session_date:date,start_time:'11:00:00',end_time:'12:30:00',court_count:1,source_kind:'group_session',status:'scheduled'},
    {coach_id:'margaux',session_date:date,start_time:'13:30:00',end_time:'15:00:00',court_count:1,source_kind:'group_session',status:'scheduled'},
    {coach_id:'margaux',session_date:date,start_time:'15:00:00',end_time:'16:30:00',court_count:1,source_kind:'group_session',status:'scheduled'},
    {coach_id:'margaux',session_date:date,start_time:'16:30:00',end_time:'18:00:00',court_count:1,source_kind:'group_session',status:'scheduled'},
    {coach_id:'margaux',session_date:date,start_time:'18:00:00',end_time:'19:30:00',court_count:3,source_kind:'group_session',status:'scheduled'}
  ];
  const capacity=['12:30','13:00','13:30','21:00','21:30'].map(slot_start=>({session_date:date,slot_start,available_courts:4,capacity_known:true}));
  const base={coachId:'margaux',date,weeklyAvailability,occupancy,clubCourtCapacity:capacity,capacitySupported:true,now};
  assert.deepEqual(getAvailableBookingOptions({...base,time:'12:30'}).durationsByCourt[1],[60]);
  assert.deepEqual(getAvailableBookingOptions({...base,time:'13:30'}).courts,[]);
  assert.deepEqual(getAvailableBookingOptions({...base,time:'21:00'}).durationsByCourt[1],[60]);
});


test('disponibilités : ignore les règles inactives, celles d’un autre coach et celles d’un autre jour', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: [
      { ...availability[0], active: false },
      { ...availability[0], coach_id: 'coach-b' },
      { ...availability[0], weekday: 2 }
    ],
    now: new Date('2026-12-01T08:00:00+01:00')
  });
  assert.deepEqual(result, { courts: [], durationsByCourt: {}, maxDurationByCourt: {} });
});

test('réservation joueur : une demande annulée ne bloque plus le créneau', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    playerBookings: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '10:00:00', duration_minutes: 120, status: 'cancelled'
    }],
    now: new Date('2026-12-01T08:00:00+01:00')
  });
  assert.deepEqual(result.durationsByCourt[1], [60, 90, 120]);
});

test('occupation : une séance collective annulée ne bloque plus les terrains', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    occupancy: [{
      coach_id: coachId, session_date: '2026-12-07',
      start_time: '10:00:00', end_time: '12:00:00',
      court_number: 1, source_kind: 'group_session', status: 'cancelled'
    }],
    now: new Date('2026-12-01T08:00:00+01:00')
  });
  assert.deepEqual(result.durationsByCourt[1], [60, 90, 120]);
});

test('chevauchement : une séance qui commence exactement à la fin ne bloque pas la durée adjacente', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '11:00:00', end_time: '12:00:00',
      court_number: 1, status: 'scheduled'
    }],
    now: new Date('2026-12-01T08:00:00+01:00')
  });
  assert.deepEqual(result.durationsByCourt[1], [60]);
});

test('chevauchement : une séance qui commence 30 minutes avant la fin bloque la durée supérieure', () => {
  const result = getAvailableBookingOptions({
    coachId, date: '2026-12-07', time: '10:00',
    weeklyAvailability: availability,
    occupancy: [{
      coach_id: 'coach-b', session_date: '2026-12-07',
      start_time: '10:30:00', end_time: '11:30:00',
      court_number: 1, status: 'scheduled'
    }],
    now: new Date('2026-12-01T08:00:00+01:00')
  });
  assert.deepEqual(result.courts, [2, 3, 4]);
  assert.equal(result.durationsByCourt[1], undefined);
});

test('créneau : refuse les heures hors journée et les formats ambigus', () => {
  for (const time of ['24:00', '10:60', '10:00:01', '9:30', '']) {
    assert.deepEqual(getAvailableBookingOptions({
      coachId, date: '2026-12-07', time,
      weeklyAvailability: availability,
      now: new Date('2026-12-01T08:00:00+01:00')
    }).courts, [], `heure rejetée : ${time}`);
  }
});

test('délai : valide le seuil réel de 30 minutes après le saut à l’heure d’été', () => {
  const now = new Date('2027-03-28T00:45:00Z'); // 01:45 à Paris ; 03:15 après le saut
  assert.equal(isBookingStartAllowedInParis('2027-03-28', '03:30', now), true);
  assert.equal(isBookingStartAllowedInParis('2027-03-28', '03:00', now), false);
});


test('cours collectif du coach : bloque tous ses terrains pendant le collectif, puis libère les créneaux suivants', () => {
  const fullDayAvailability = [{
    coach_id: coachId, weekday: 1, start_time: '08:00:00',
    end_time: '22:00:00', court_number: null, active: true
  }];
  const groupOccupancy = [{
    coach_id: coachId, session_date: '2026-12-07',
    start_time: '10:00:00', end_time: '11:30:00',
    court_number: 2, court_count: 1, source_kind: 'group_session', status: 'scheduled'
  }];
  const base = {
    coachId, date: '2026-12-07',
    weeklyAvailability: fullDayAvailability,
    occupancy: groupOccupancy,
    now: new Date('2026-12-01T08:00:00+01:00')
  };
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '10:00' }).courts, []);
  assert.deepEqual(getAvailableBookingOptions({ ...base, time: '11:30' }).courts, [1, 2, 3, 4]);
});
