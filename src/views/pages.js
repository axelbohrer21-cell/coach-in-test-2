import { state } from '../core/state.js';
import { coachSettingsPage } from './coach-settings.js';
import { getCoachSeason } from '../domain/seasons.js';
import { escapeHtml, formatDate, formatTime } from '../core/dom.js';
import { emptyState, playerName, sessionCard, statCard } from './shared.js';
import { toLocalISO, countDistinctValidations } from '../domain/tennis.js';
import { canCancelBookingInParis } from '../domain/booking-availability.js';
import { recommendChallenge, radarPoints, selectRecentObservationDays, aggregateDailyScores } from '../domain/progression.js';
import { buildCoachIntelligence } from '../domain/intelligence.js';
import { OBJECTIVES } from '../domain/session-curriculum.js';
import { recommendSessionExercises } from '../domain/session-recommendations.js';
import { generateOriginalSession } from '../domain/session-generator.js';
import { buildHolidayStageOccurrences, getWeekProgram, GROUP_SEASON, isPublicHoliday, isPrivateLessonDateAllowed, isHolidayStageCourtBlocked, ZONE_B_HOLIDAYS, COACH_A_COUNTER_SLOTS, COACH_B_COUNTER_SLOTS } from '../domain/group-calendar.js';
import { buildDailyGroupCourseSummary, aggregateGroupSessions } from '../domain/group-series.js';
import groupProgram from '../data/group-course-program.js';
import { playerTennisPage, playerUltimateCard, playerGameCardMarkup, playerMatchesPage, clubLifePage } from './player-experience.js';
import { PLAYER_COLORS } from '../domain/player-colors.js';
import { getCoachScheduleType } from '../domain/coach-schedule.js';
import { normalizeVideoTimestampNotes, formatVideoTimestamp, videoPhaseLabel } from '../domain/video-notes.js';
import { normalizeVideoAnnotations, renderVideoAnnotationSvg } from '../domain/video-annotations.js';
import { findVideoCurriculumMatches } from '../domain/video-pedagogy.js';
import { getVideoIndicators } from '../domain/video-indicators.js';
import { buildCustomAngleSeries } from '../domain/video-custom-angles.js';
import { assessVideoMetricCompatibility } from '../domain/video-diagnostic.js';
import { selectAnnotatedPoseKeyframes, selectBestAnnotatedPoseFrame } from '../domain/video-pose.js';
import { PHYSICAL_CRITERIA, physicalTemplates, physicalExercise, buildPhysicalProgram, buildTemplateSession, recommendPhysicalCycles } from '../domain/physical-training.js';

function parisDateTimeParts(value) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  const part=key=>parts.find(item=>item.type===key)?.value||'00';
  return {date:part('year')+'-'+part('month')+'-'+part('day'),time:part('hour')+':'+part('minute')};
}

function timeToMinutes(value) {
  const [hours, minutes] = String(value || '00:00').split(':').map(Number);
  return hours * 60 + (minutes || 0);
}

function currentCoachScheduleType() {
  return getCoachScheduleType(state.profile, state.user);
}

function currentCoachCounterSlots() {
  const type = currentCoachScheduleType();
  if (getCoachSeason(new Date()).start !== GROUP_SEASON.start) return null;
  return type === 'coach_b' ? COACH_B_COUNTER_SLOTS : type === 'coach_a' ? COACH_A_COUNTER_SLOTS : null;
}

function playerAccent(playerId) {
  const player = (state.players || []).find(row => row.id === playerId);
  if (player?.player_color) return player.player_color;
  if (state.profile?.id === playerId && state.profile?.player_color) return state.profile.player_color;
  const ordered = [...(state.players || [])].sort((a,b) => String(a.id).localeCompare(String(b.id)));
  const index = ordered.findIndex(row => row.id === playerId);
  return PLAYER_COLORS[Math.max(0,index) % PLAYER_COLORS.length];
}

export const pageMeta = {
  dashboard: ['Vue d’ensemble', 'Tableau de bord', 'Le résumé de ton activité tennis.'],
  players: ['Effectif', 'Mes joueurs', 'Retrouve les profils et les informations de ton effectif.'],
  planning: ['Organisation', 'Planning des coachs', ''],
  'group-calendar': ['Saison en cours', 'Cours collectifs', 'Calendrier annuel, objectifs de séances et programme pédagogique.'],
  sessions: ['Terrain', 'Séances', 'Prépare et retrouve le contenu des entraînements.'],
  physical: ['Préparation athlétique', 'Préparation physique', 'Des séances physiques de 60 minutes adaptées aux exigences du tennis et aux effectifs de 4 à 10 joueurs.'],
  videos: ['Analyse technique', 'Analyse vidéo', 'Importe une séquence et obtiens des repères locaux à vérifier sur le terrain.'],
  reports: ['Progression', 'Évaluations', 'Observe les compétences travaillées et les progrès.'],
  bookings: ['Réservations', 'Demandes de cours', 'Consulte les demandes et les cours réservés.'],
  notifications: ['Actualités', 'Notifications', 'Retrouve les informations liées à ton activité.'],
  settings: ['Mon compte', 'Paramètres et gestion', 'Gère tes préférences et les paramètres de ton espace coach.'],
  coaches: ['Administration', 'Gestion des coachs', 'Consulte les comptes coachs et leur statut.'],
  availability: ['Organisation', 'Mes disponibilités', 'Définis les plages pendant lesquelles les joueurs peuvent demander un cours.'],
  messages: ['Communication', 'Messages', 'Échange des messages, photos, vidéos et documents avec tes coachs ou tes joueurs.'],
  matches: ['Mon tennis', 'Journal de match', 'Garde une trace de tes matchs, de tes sensations et de tes axes de travail.'],
  club: ['Vie du club', 'Mon club', 'Retrouve les tournois, stages et animations du club.']
};

export function renderPage(page) {
  const isCoach = state.profile.role === 'coach';
  const isAdmin = state.profile.is_admin === true || state.profile.role === 'admin';
  if (isAdmin && page === 'coaches') return adminCoachesPage();
  if (isCoach && page === 'settings') return coachSettingsPage();
  if (page === 'dashboard') return dashboard(isCoach);
  if (page === 'matches' && !isCoach) return playerMatchesPage();
  if (page === 'club') return clubLifePage(isCoach);
  if (page === 'players') return playersPage();
  if (page === 'planning') return planningPage();
  if (page === 'availability') return availabilityPage();
  if (page === 'messages') return messagesPage(isCoach);
  if (page === 'group-calendar') return groupCalendarPage();
  if (page === 'sessions') return sessionsPage(isCoach);
  if (page === 'physical' && isCoach) return physicalTrainingPage();
  if (page === 'videos') return videoAnalysisPage(isCoach);
  if (page === 'reports') return reportsPage(isCoach);
  if (page === 'bookings') return bookingsPage(isCoach);
  if (page === 'notifications') return notificationsPage(isCoach);
  return emptyState('Page inconnue');
}

function dashboardCharts(evaluations, evaluationCriteria, includeObservedCriteria = true) {
  const criteria = evaluationCriteria || [];
  const positive = criteria.filter(row => row.criterion_type === 'positive').length;
  const improvement = criteria.filter(row => row.criterion_type === 'improvement').length;
  const total = positive + improvement;
  const sectors = [
    ['Technique', 'technical_score'],
    ['Tactique', 'tactical_score'],
    ['Physique', 'physical_score'],
    ['Mental', 'mental_score']
  ].map(([label, key]) => {
    const values = (evaluations || []).map(row => Number(row[key])).filter(value => Number.isFinite(value) && value >= 0 && value <= 20);
    return { label, average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null, count: values.length };
  });
  const hasScores = sectors.some(row => row.average !== null);
  const scoreValues = (evaluations || []).flatMap(row => ['technical_score','tactical_score','physical_score','mental_score'].map(key => Number(row[key])).filter(value => Number.isFinite(value) && value >= 0 && value <= 20));
  const overallAverage = scoreValues.length ? scoreValues.reduce((sum,value)=>sum+value,0)/scoreValues.length : null;
  const overallPercent = overallAverage === null ? 0 : Math.max(0,Math.min(100,overallAverage/20*100));
  const scoreLabel = overallAverage === null ? '' : overallAverage >= 16 ? 'Excellent niveau' : overallAverage >= 14 ? 'Très bon niveau' : overallAverage >= 12 ? 'Bonne dynamique' : overallAverage >= 10 ? 'En progression' : 'À travailler avec ton coach';
  const positiveAngle = total ? positive / total * 360 : 0;
  return `<section class="panel dashboard-visuals player-dashboard-visuals">
    <div class="section-heading"><div><p class="eyebrow">LECTURE VISUELLE</p><h2>Mes performances</h2></div><span class="tag">Données enregistrées</span></div>
    <div class="dashboard-chart-grid">
      ${includeObservedCriteria ? `<article class="dashboard-chart-card">
        <div><p class="eyebrow">CRITÈRES OBSERVÉS</p><h3>Réussites & axes de travail</h3></div>
        ${total ? `<div class="donut-layout"><div class="donut-chart" role="img" aria-label="${positive} réussites et ${improvement} points à améliorer" style="background:conic-gradient(#66e0ad 0deg ${positiveAngle}deg,#ffb36e ${positiveAngle}deg 360deg)"><div><strong>${total}</strong><small>critères</small></div></div><div class="chart-legend"><span><i class="legend-dot positive"></i><b>${positive}</b> réussites</span><span><i class="legend-dot improvement"></i><b>${improvement}</b> à améliorer</span></div></div>` : '<p class="chart-empty">Les graphiques apparaîtront après les premiers critères renseignés dans les bilans.</p>'}
      </article>` : ''}
      <article class="dashboard-chart-card player-score-average-card">
        <div><p class="eyebrow">SCORE MOYEN</p><h3>Ta forme globale</h3></div>
        ${overallAverage !== null ? `<div class="player-score-average-layout"><div class="player-score-gauge" role="img" aria-label="Score moyen de ${overallAverage.toFixed(1).replace('.',',')} sur 20" style="--score-progress:${overallPercent}%"><div><strong>${overallAverage.toFixed(1).replace('.',',')}</strong><span>/ 20</span></div></div><div class="player-score-average-copy"><b>${scoreLabel}</b><span>Sur la base des notes disponibles dans tes bilans</span><small>${scoreValues.length} note(s) prises en compte</small></div></div>` : '<p class="chart-empty">Ton score moyen apparaîtra dès que tes coachs auront renseigné des notes dans tes bilans.</p>'}
      </article>
      <article class="dashboard-chart-card player-sector-average-card">
        <div><p class="eyebrow">TES 4 PILIERS</p><h3>Équilibre des secteurs</h3></div>
        ${hasScores ? `<div class="sector-bars">${sectors.map(row => `<div class="sector-bar-row"><div><span>${row.label}</span></div><div class="sector-track" role="img" aria-label="Progression ${row.label.toLowerCase()} : ${row.average === null ? 'non évalué' : Math.round(row.average / 20 * 100)+' %'}"><i style="width:${row.average === null ? 0 : row.average / 20 * 100}%"></i></div></div>`).join('')}</div>` : '<p class="chart-empty">Les barres se rempliront au fur et à mesure des bilans renseignés par ton coach.</p>'}
      </article>
    </div>
  </section>`;
}

function dashboard(isCoach) {
  const now = new Date();
  const today = toLocalISO(now);
  const dateDaysAgo = days => { const d = new Date(now); d.setDate(d.getDate() - days); return toLocalISO(d); };
  const playerById = new Map((state.players || []).map(player => [player.id, player]));
  const isCancelledPrivateSession = row => ['cancelled','annulée','annulee'].includes(String(row.status || '').trim().toLocaleLowerCase('fr'));
  const nextPrivate = (state.sessions || [])
    .filter(row => row.session_date >= today && !isCancelledPrivateSession(row))
    .map(row => ({ ...row, kind: 'private', sortTime: row.session_time || '08:00' }));
  // L’agenda du tableau de bord est réservé aux cours particuliers.
  // Les cours collectifs restent gérés dans le calendrier collectif et continuent
  // de bloquer les créneaux du planning.
  const nextEvents = nextPrivate
    .sort((a,b) => `${a.session_date} ${a.sortTime}`.localeCompare(`${b.session_date} ${b.sortTime}`))
    .slice(0,5);
  if (!isCoach) {
    const sessions = [...(state.sessions || [])].sort((a,b) => `${b.session_date || ''} ${b.session_time || ''}`.localeCompare(`${a.session_date || ''} ${a.session_time || ''}`));
    const upcoming = sessions.filter(row => row.session_date >= today && !isCancelledPrivateSession(row)).sort((a,b) => `${a.session_date} ${a.session_time || '08:00'}`.localeCompare(`${b.session_date} ${b.session_time || '08:00'}`))[0] || null;
    const acceptedRequest = [...(state.bookingRequests || [])].filter(row => row.status === 'accepted' && row.session_date >= today).sort((a,b) => `${a.session_date} ${a.start_time || '08:00'}`.localeCompare(`${b.session_date} ${b.start_time || '08:00'}`))[0] || null;
    const next = upcoming || acceptedRequest;
    const activeChallenge = (state.challenges || []).find(row => row.status === 'active') || null;
    const latestReport = [...(state.evaluations || [])].sort((a,b) => String(b.evaluated_at || b.created_at || '').localeCompare(String(a.evaluated_at || a.created_at || '')))[0] || null;
    const pendingCount = (state.bookingRequests || []).filter(row => row.status === 'pending').length;
    const trackedSessions = sessions.filter(row => !isCancelledPrivateSession(row));
    const activeChallengesCount = (state.challenges || []).filter(row => row.status === 'active').length;
    const firstName = String(state.profile?.first_name || '').trim();
    const lastName = String(state.profile?.last_name || '').trim();
    const playerGreeting = firstName ? `Bienvenue, ${escapeHtml(firstName)} !` : 'Bienvenue dans ton espace joueur !';
    const challengeCard = activeChallenge ? `<section class="panel player-goal-panel player-challenge-spotlight"><div class="player-challenge-topline"><span class="player-challenge-icon" aria-hidden="true">◎</span><span class="player-challenge-kicker">TON DÉFI DU MOMENT</span><span class="player-challenge-status">● EN COURS</span></div><h2>${escapeHtml(activeChallenge.criterion)}</h2><p>${escapeHtml(activeChallenge.objective || 'Un objectif personnalisé défini avec ton coach.')}</p>${activeChallenge.target_value !== null && activeChallenge.target_value !== undefined && Number(activeChallenge.target_value) > 0 ? `<div class="player-goal-progress player-challenge-progress"><div><strong>${escapeHtml(String(activeChallenge.current_value ?? 0))} <small>/ ${escapeHtml(String(activeChallenge.target_value))}</small></strong><span>PROGRESSION</span></div><div class="player-goal-track"><i style="width:${Math.max(0,Math.min(100,Number(activeChallenge.current_value || 0)/Number(activeChallenge.target_value)*100))}%"></i></div></div>` : ''}<small>✦ Un défi suivi avec ton coach · chaque validation compte.</small></section>` : `<section class="panel player-goal-panel player-challenge-spotlight player-challenge-empty"><div class="player-challenge-topline"><span class="player-challenge-icon" aria-hidden="true">◎</span><span class="player-challenge-kicker">TON PROCHAIN OBJECTIF</span><span class="player-challenge-status">À DÉFINIR</span></div><h2>Construire ta progression</h2><p>Ton coach pourra transformer un point de travail en défi concret, avec un objectif mesurable à atteindre.</p><button class="btn subtle" data-go="reports">Voir mon parcours</button></section>`;
    const latestComment = latestReport?.player_visible_comment ? `<section class="player-coach-message"><span class="eyebrow">LE MOT DE TON COACH</span><p>${escapeHtml(latestReport.player_visible_comment)}</p><small>Partagé à la suite de ton dernier bilan</small></section>` : '';
    const achievements = (state.achievements || []).slice(0,3);
    return `<section class="welcome-panel player-dashboard-hero"><div class="player-hero-orbit player-hero-orbit-one"></div><div class="player-hero-orbit player-hero-orbit-two"></div><div class="player-hero-topline"><span class="player-hero-kicker"><i>✦</i> COACH IN <b>· PLAYER SPACE</b></span><span class="player-hero-season"><i aria-hidden="true">●</i> SAISON 2026 / 2027</span></div><div class="player-hero-copy"><span class="player-hero-welcome-label">TON TENNIS COMMENCE ICI</span><h2>${playerGreeting}</h2><p>Entraîne-toi. Progresse. Dépasse-toi. Ton parcours tennis prend forme ici.</p></div><div class="player-hero-statsline"><span><b>01</b> RÉSERVE</span><i></i><span><b>02</b> PROGRESSE</span><i></i><span><b>03</b> PERFORME</span></div><div class="player-quick-actions"><button class="player-hero-action player-hero-booking" data-action="request-booking"><span class="player-action-icon" aria-hidden="true">＋</span><span class="player-action-copy"><small class="player-action-kicker">À TOI DE JOUER</small><strong>Demander un cours</strong><small>Choisis ton prochain entraînement</small></span><span class="player-action-arrow" aria-hidden="true">↗</span></button><button class="player-hero-action player-hero-progress" data-go="reports"><span class="player-action-icon" aria-hidden="true">↗</span><span class="player-action-copy"><small class="player-action-kicker">TON ÉVOLUTION</small><strong>Voir ma progression</strong><small>Explore tes bilans et tes réussites</small></span><span class="player-action-arrow" aria-hidden="true">↗</span></button></div><div class="player-hero-watermark" aria-hidden="true">CI<span>.</span></div><span class="player-hero-ball" aria-hidden="true"></span></section>
    <div class="stats-grid player-dashboard-stats">${statCard('Séances suivies', trackedSessions.length, 'blue', 'Dans ton carnet')}${statCard('Bilans', state.evaluations.length, 'purple', 'Partagés par tes coachs')}${statCard('Défis actifs', activeChallengesCount, 'green', 'Objectifs en cours')}${statCard('Demandes', pendingCount, 'orange', 'En attente de réponse')}</div>${playerUltimateCard()}
    ${challengeCard}${latestComment}
     ${dashboardCharts(state.evaluations, state.evaluationCriteria, false)}
    
    ${achievements.length ? `<section class="panel player-achievement-preview"><div class="section-heading"><div><p class="eyebrow">TES DERNIÈRES RÉUSSITES</p><h2>Les paliers franchis</h2></div><button class="btn subtle" data-go="reports">Tout voir</button></div><div class="achievement-grid">${achievements.map(item=>`<article class="achievement-card"><span class="achievement-symbol">✦</span><strong>${escapeHtml(item.criterion)}</strong><small>Débloquée le ${formatDate(item.unlocked_at,{day:'2-digit',month:'short',year:'numeric'})}</small></article>`).join('')}</div></section>` : ''}`;
  }
  const invitations = state.coachInvitations || [];
  const invitationPanel = invitations.length ? `<section class="panel"><div class="section-heading"><div><p class="eyebrow">COLLABORATION</p><h2>Invitations de partage</h2></div><span class="tag tag-orange">${invitations.length} en attente</span></div>${invitations.map(i=>`<article class="list-card"><div class="list-main"><strong>${escapeHtml(i.player_first_name)} ${escapeHtml(i.player_last_name)}</strong><span>Invité par ${escapeHtml(i.inviter_first_name)} ${escapeHtml(i.inviter_last_name)}</span></div><button class="btn primary" data-coach-invitation="${i.id}" data-accept="true">Accepter</button><button class="btn danger" data-coach-invitation="${i.id}" data-accept="false">Refuser</button></article>`).join('')}</section>` : '';
  const activePlayers = (state.players || []).filter(player => !player.archived_at);
  const pendingBookings = (state.bookingRequests || []).filter(row => row.status === 'pending');
  const activeChallenges = (state.challenges || []).filter(row => row.status === 'active');
  const playerActivity = activePlayers.map(player => {
    const reports = (state.evaluations || []).filter(row => row.player_id === player.id).sort((a,b) => String(b.evaluated_at || b.created_at || '').localeCompare(String(a.evaluated_at || a.created_at || '')));
    const sessions = (state.sessions || []).filter(row => row.player_id === player.id).sort((a,b) => String(b.session_date || '').localeCompare(String(a.session_date || '')));
    const lastReport = reports[0] || null;
    const lastSession = sessions[0] || null;
    const reportDate = lastReport ? String(lastReport.evaluated_at || lastReport.created_at || '').slice(0,10) : '';
    const sessionDate = lastSession?.session_date || '';
    const reasons = [];
    if (!lastReport) reasons.push('Premier bilan à réaliser');
    else if (reportDate && reportDate <= dateDaysAgo(30)) reasons.push('Bilan à actualiser');
    const challenge = activeChallenges.find(row => row.player_id === player.id);
    if (challenge) reasons.push('Défi en cours');
    const lastTouch = [reportDate,sessionDate].filter(Boolean).sort().at(-1) || '';
    if (!lastTouch) reasons.push('Aucune activité enregistrée');
    else if (lastTouch <= dateDaysAgo(45) && !reasons.includes('Bilan à actualiser')) reasons.push('Activité à relancer');
    return { player, lastReport, lastSession, reportDate, sessionDate, challenge, reasons, lastTouch };
  });
  const attention = playerActivity.filter(row => row.reasons.length).sort((a,b) => {
    const score = row => (row.reasons.includes('Premier bilan à réaliser') ? 3 : 0) + (row.reasons.includes('Bilan à actualiser') ? 2 : 0) + (row.reasons.includes('Activité à relancer') ? 1 : 0) + (row.challenge ? 1 : 0);
    return score(b)-score(a) || String(a.lastTouch).localeCompare(String(b.lastTouch));
  }).slice(0,6);
  const followUpCount = playerActivity.filter(row => row.reasons.some(reason => reason !== 'Défi en cours')).length;
  const upcomingCount = nextPrivate.length;
  const coachScheduleType = currentCoachScheduleType();
  const counterSlots = currentCoachCounterSlots();
  const attentionHtml = attention.length ? attention.map(row => `<article class="coach-attention-row player-color-linked" style="--player-accent:${playerAccent(row.player.id)}" data-player-id="${escapeHtml(row.player.id)}"><div class="coach-player-avatar">${escapeHtml((row.player.first_name || '?').slice(0,1))}${escapeHtml((row.player.last_name || '').slice(0,1))}</div><div class="coach-attention-main"><strong>${escapeHtml(row.player.first_name)} ${escapeHtml(row.player.last_name)}</strong><span>${row.reasons.map(escapeHtml).join(' · ')}</span><small>${row.lastReport ? 'Dernier bilan : '+formatDate(row.reportDate) : 'Aucun bilan enregistré'}${row.lastSession ? ' · Dernière séance : '+formatDate(row.sessionDate) : ''}</small></div><button class="btn subtle" data-player-sheet="${row.player.id}">Ouvrir</button></article>`).join('') : '<div class="coach-empty-state"><strong>Tout est à jour.</strong><span>Aucun joueur ne nécessite de suivi prioritaire selon les données disponibles.</span></div>';
  const dailyGroupSummary = buildDailyGroupCourseSummary({
    groupSessions:state.groupSessions||[],
    groupSeries:state.groupSeries||[],
    manualCancellations:state.groupCourseCancellations||[],
    now:today,
    coachId:state.user?.id||null,
    counterSlots,
    coachType:coachScheduleType,
    counterPreferences:state.coachSettings?.preferences||{},
    includeArchived:true
  });
  const dayLabels = ['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
  const seriesHtml = dailyGroupSummary.length ? dailyGroupSummary.map(day => {
    const pct = day.target ? Math.min(100,Math.round(day.completed/day.target*100)) : 0;
    const courses = day.courses.map(row => {
      const coursePct = row.target ? Math.min(100,Math.round(row.completed/row.target*100)) : 0;
      const courts = row.court_count ? row.court_count+' terrain'+(row.court_count>1?'s':'')+' utilisé'+(row.court_count>1?'s':'') : row.counterOnly ? '' : 'Terrains non renseignés';
      return `<article class="coach-daily-course"><div><strong>${row.audience==='adultes'?'Collectif adultes':'Collectif enfants'}</strong><span>${escapeHtml(row.start_time)}–${escapeHtml(row.end_time)}${courts ? ' · '+courts : ''}</span></div><b>${row.completed}<small> / ${row.target}</small></b><div class="coach-goal-track"><i style="width:${coursePct}%"></i></div><small>${row.remaining} restante(s) · ${row.planned} à venir · ${row.cancelled} annulée(s)</small></article>`;
    }).join('');
    return `<details class="coach-daily-counter coach-daily-counter-day-${day.weekday}"><summary><span class="coach-daily-day-name"><span class="coach-daily-day-icon" aria-hidden="true">${({1:"◷",2:"✦",3:"◈",4:"↗",5:"▦",6:"★"})[day.weekday]||"◷"}</span><span><strong>${dayLabels[day.weekday]}</strong><small>${day.courseCount} créneau(x) collectif(s)</small></span></span><span class="coach-daily-day-completed"><b>${day.completed}<small> / ${day.target}</small></b><small>effectués</small></span><em><strong>${day.remaining}</strong><small>restant(s)</small></em><span class="coach-daily-day-progress" aria-label="${pct}% de l’objectif atteint"><i style="width:${pct}%"></i></span></summary><div class="coach-daily-counter-content">${courses}</div></details>`;
  }).join('') : '<div class="coach-empty-state"><strong>Aucun cours collectif suivi.</strong><span>Ajoute les créneaux de la saison pour afficher les compteurs par jour.</span><button class="btn subtle" data-go="group-calendar">Configurer la saison</button></div>';
  const upcomingHtml = nextEvents.length ? nextEvents.map(row => {
    const player = playerById.get(row.player_id);
    const title = player ? `${player.first_name} ${player.last_name}` : 'Cours particulier';
    const time = row.sortTime || '08:00';
    const recommendation = recommendSessionExercises({ playerId: row.player_id, evaluations: state.evaluations, evaluationCriteria: state.evaluationCriteria, library: state.library, sessions: state.sessions, challenges: state.challenges, videoAnalyses: state.videoAnalyses, coachId: state.user?.id || null });
    const focus = recommendation?.priority?.criterion || recommendation?.activeChallenge?.criterion || '';
    const prepare = player ? `<button class="btn subtle" data-personalized-session="${escapeHtml(row.player_id)}" data-session-date="${escapeHtml(row.session_date)}" data-session-time="${escapeHtml(time)}" data-session-duration="${Number(row.duration_minutes || 90)}">✦ Préparer</button>` : '';
    return `<article class="coach-agenda-row player-color-linked" style="--player-accent:${playerAccent(row.player_id)}" data-player-id="${escapeHtml(row.player_id)}"><div class="coach-agenda-date"><strong>${new Date(row.session_date+'T12:00:00').toLocaleDateString('fr-FR',{day:'2-digit'})}</strong><span>${new Date(row.session_date+'T12:00:00').toLocaleDateString('fr-FR',{month:'short'})}</span></div><div class="coach-agenda-main"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(row.theme || 'Cours particulier')} · Individuel</span>${focus ? `<small class="muted">Piste de travail : ${escapeHtml(focus)}</small>` : ''}</div><time>${escapeHtml(formatTime(time))}</time>${prepare}</article>`;
  }).join('') : '<div class="coach-empty-state"><strong>Aucun cours particulier à venir.</strong><span>Les prochains cours particuliers apparaîtront ici après leur réservation.</span></div>';
  // Programme du jour : cours collectifs et cours particuliers réunis dans une seule chronologie.
  const dayEvents = [];
  const dayGroupMap = new Map();
  (state.groupSessions || []).filter(row => row.session_date === today && !['cancelled','canceled','annulé','annulee','annulée'].includes(String(row.status || '').toLowerCase())).forEach(row => {
    const start = String(row.start_time || '08:00').slice(0,5);
    const end = String(row.end_time || '09:00').slice(0,5);
    const audience = row.audience || 'adultes';
    const key = [start,end,audience,row.title || ''].join('|');
    const current = dayGroupMap.get(key) || { ...row, start_time:start, end_time:end, court_count:0, source_kind:'group' };
    current.court_count += Number(row.court_count || 1);
    dayGroupMap.set(key,current);
  });
  dayEvents.push(...dayGroupMap.values());
  const privateDaySessions = (state.sessions || []).filter(row => row.session_date === today && !isCancelledPrivateSession(row));
  privateDaySessions.forEach(row => {
    const start = String(row.session_time || row.start_time || '08:00').slice(0,5);
    const duration = Math.max(30,Number(row.duration_minutes || 60));
    const player = playerById.get(row.player_id);
    const endMinutes = Number(start.slice(0,2))*60+Number(start.slice(3,5))+duration;
    dayEvents.push({ ...row, source_kind:'private', start_time:start, end_time:String(Math.floor(endMinutes/60)).padStart(2,'0')+':'+String(endMinutes%60).padStart(2,'0'), player_name:player ? [player.first_name,player.last_name].filter(Boolean).join(' ') : 'Cours particulier', player_color:playerAccent(row.player_id) });
  });
  (state.bookingRequests || []).filter(row => row.session_date === today && ['pending','accepted','confirmed'].includes(String(row.status || '').toLowerCase())).forEach(row => {
    const start = String(row.start_time || '08:00').slice(0,5);
    const alreadyShown = privateDaySessions.some(session => session.player_id === row.player_id && String(session.session_time || session.start_time || '').slice(0,5) === start);
    if (alreadyShown) return;
    const duration = Math.max(30,Number(row.duration_minutes || 60));
    const endMinutes = Number(start.slice(0,2))*60+Number(start.slice(3,5))+duration;
    const player = playerById.get(row.player_id);
    dayEvents.push({ ...row, source_kind:'booking', start_time:start, end_time:String(Math.floor(endMinutes/60)).padStart(2,'0')+':'+String(endMinutes%60).padStart(2,'0'), player_name:player ? [player.first_name,player.last_name].filter(Boolean).join(' ') : 'Cours particulier', player_color:playerAccent(row.player_id) });
  });
  const dayClock = value => String(value || '00:00').slice(0,5).replace(':','h');
  dayEvents.sort((a,b) => String(a.start_time || '').localeCompare(String(b.start_time || '')) || String(a.end_time || '').localeCompare(String(b.end_time || '')));
  const dailyAgendaHtml = `<section class="panel coach-day-summary">
    <div class="section-heading"><div><p class="eyebrow">AUJOURD’HUI · ${escapeHtml(formatDate(today,{weekday:'long',day:'numeric',month:'long'}))}</p><h2>Programme de la journée</h2><p class="dashboard-section-note">Tous tes cours, créneau par créneau, dans l’ordre de la journée.</p></div><span class="tag">${dayEvents.length} créneau(x)</span></div>
    <div class="coach-day-timeline">${dayEvents.length ? dayEvents.map(row => {
      const isGroup = row.source_kind === 'group';
      const isBooking = row.source_kind === 'booking';
      const audience = row.audience === 'enfants' ? 'Enfants' : 'Adultes';
      const title = isGroup ? (row.title || 'Cours collectif ' + audience.toLowerCase()) : row.player_name || 'Cours particulier';
      const subtitle = isGroup ? 'Collectif ' + audience.toLowerCase() + (row.court_count ? ' · ' + row.court_count + ' terrain' + (row.court_count > 1 ? 's' : '') : '') : (row.theme || 'Cours particulier') + (isBooking && row.status === 'pending' ? ' · Demande en attente' : '');
      return `<article class="coach-day-event ${isGroup ? 'is-group' : 'is-private'}" style="${isGroup ? '--agenda-accent:#9b7af5' : '--agenda-accent:'+escapeHtml(row.player_color || '#22a879')}">
        <div class="coach-day-time"><strong>${escapeHtml(dayClock(row.start_time))}</strong><span>${escapeHtml(dayClock(row.end_time))}</span></div>
        <div class="coach-day-event-main"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(subtitle)}</span></div>
        <span class="coach-day-kind">${isGroup ? 'Collectif' : isBooking && row.status === 'pending' ? 'À valider' : 'Particulier'}</span>
      </article>`;
    }).join('') : '<div class="coach-empty-state"><strong>Aucun cours prévu aujourd’hui.</strong><span>Les cours collectifs et les cours particuliers apparaîtront ici dès qu’ils seront programmés.</span></div>'}</div>
  </section>`;
  const recentReports = [...(state.evaluations || [])].sort((a,b) => String(b.evaluated_at || b.created_at || '').localeCompare(String(a.evaluated_at || a.created_at || ''))).slice(0,4);
  const reportsHtml = recentReports.length ? recentReports.map(row => {
    const player = playerById.get(row.player_id);
    const values = ['technical_score','tactical_score','physical_score','mental_score'].map(key => row[key]).filter(value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))).map(Number);
    const average = values.length ? (values.reduce((sum,value)=>sum+value,0)/values.length).toFixed(1).replace('.',',')+'/20' : 'Notes non renseignées';
    const date = String(row.evaluated_at || row.created_at || '').slice(0,10);
    return `<article class="coach-report-row player-color-linked" style="--player-accent:${playerAccent(row.player_id)}" data-player-id="${escapeHtml(row.player_id)}"><div class="coach-report-mark">↗</div><div class="coach-report-main"><strong>${escapeHtml(player ? player.first_name+' '+player.last_name : 'Joueur')}</strong><span>${date ? formatDate(date) : 'Date non renseignée'} · ${average}</span></div><button class="btn subtle" data-player-sheet="${row.player_id}">Fiche</button></article>`;
  }).join('') : '<div class="coach-empty-state"><strong>Pas encore de bilan.</strong><span>Les évaluations récentes apparaîtront ici.</span><button class="btn subtle" data-go="reports">Voir les évaluations</button></div>';
  return `<div class="welcome-panel coach-dashboard-hero"><div><p class="eyebrow">ESPACE ENTRAÎNEUR · ${escapeHtml(state.profile.first_name || '')}</p><h2>Bonjour ${escapeHtml(state.profile.first_name || 'coach')}, prêt pour ta prochaine séance ?</h2><p>Retrouve tes priorités, ton effectif et ton activité au même endroit.</p><div class="coach-quick-actions"><button class="btn primary" data-action="generate-session">✦ Préparer une séance</button><button class="btn subtle" data-action="new-evaluation">＋ Nouveau bilan</button><button class="btn ghost" data-action="add-player">＋ Ajouter un joueur</button></div></div><div class="welcome-mark">CI<span>+</span></div></div>
  ${invitationPanel}
  <div class="stats-grid coach-dashboard-stats">${statCard('Joueurs actifs', activePlayers.length, 'blue', 'Dans ton effectif')}${statCard('Cours à venir', upcomingCount, 'green', 'Individuels et collectifs')}${statCard('Demandes à traiter', pendingBookings.length, 'orange', 'Réservations en attente')}</div>
  ${dailyAgendaHtml}
  <section class="panel coach-dashboard-panel"><div class="section-heading"><div><p class="eyebrow">OBJECTIFS DE SAISON</p><h2>Compteurs des cours collectifs</h2><p class="dashboard-section-note">Clique sur un jour pour voir les cours enfants et adultes, les séances effectuées et celles restantes.</p></div><button class="btn subtle" data-go="group-calendar">Voir la saison</button></div><div class="coach-goals-list">${seriesHtml}</div></section>

  <p class="tiny muted coach-dashboard-footnote">Les données de suivi, les bilans, les défis et les notes affichés ici correspondent uniquement à ton espace coach. Les objectifs collectifs sont calculés à partir des séries et séances réellement enregistrées.</p>`;
}


function intelligencePage() {
  const report = buildCoachIntelligence({ players: state.players || [], evaluations: state.evaluations || [], evaluationCriteria: state.evaluationCriteria || [], sessions: state.sessions || [], videoAnalyses: state.videoAnalyses || [], challenges: state.challenges || [], coachId: state.user?.id || null });
  const cards = report.insights.map(item => {
    const strengths = item.strengths.map(row => '<span class="tag tag-green">' + escapeHtml(row.criterion) + ' · ' + row.occurrences + '/3 jours</span>').join('');
    const difficulties = item.difficulties.map(row => '<span class="tag tag-orange">' + escapeHtml(row.criterion) + ' · ' + row.occurrences + '/3 jours</span>').join('');
    const confidence = item.criteriaConfidence === 'insufficient'
      ? '<div class="intelligence-block"><strong>Fiabilité des observations</strong><p class="tiny muted">Échantillon insuffisant : ' + item.reportCount + ' bilan(s) répartis sur ' + item.observationDayCount + ' journée(s). Trois journées distinctes sont nécessaires ; plusieurs bilans le même jour ne comptent qu’une fois.</p></div>'
      : '<div class="intelligence-block"><strong>Fiabilité des observations</strong><p class="tiny muted">Lecture sur les trois dernières journées d’observation distinctes. Une récurrence est affichée à partir de deux journées.</p></div>';
    const trends = item.trends.filter(row => row.current !== null).map(row => {
      const delta = row.delta === null ? 'Historique insuffisant' : (row.delta > 0 ? '+' : '') + row.delta.toFixed(1).replace('.', ',') + ' pts';
      const trendClass = row.delta === null ? '' : row.delta > 0 ? 'positive' : row.delta < 0 ? 'negative' : '';
      return '<span class="intelligence-trend ' + trendClass + '">' + escapeHtml(row.label) + ' <b>' + row.current.toFixed(1).replace('.', ',') + '/20</b><small>' + escapeHtml(delta) + '</small></span>';
    }).join('');
    const plan = item.fourWeekPlan.map(week => '<div class="intelligence-common-row"><strong>S'+week.week+' · '+escapeHtml(week.title)+'</strong><span>'+escapeHtml(week.objective)+'</span></div><p class="tiny muted">Validation : '+escapeHtml(week.success)+'</p>').join('');
    const stagnation = item.stagnation.length ? '<div class="intelligence-block"><strong>Stagnation à surveiller</strong><div class="intelligence-tags">'+item.stagnation.map(label=>'<span class="tag tag-orange">'+escapeHtml(label)+'</span>').join('')+'</div></div>' : '';
    const progress = item.fastestProgress ? '<div class="intelligence-block"><strong>Progression la plus rapide</strong><span class="tag tag-green">'+escapeHtml(item.fastestProgress.label)+' · +'+item.fastestProgress.delta.toFixed(1).replace('.',',')+' pts</span></div>' : '';
    return '<article class="intelligence-player-card"><div class="intelligence-player-head"><div><p class="eyebrow">' + escapeHtml(item.status) + '</p><h3>' + escapeHtml(item.playerName) + '</h3><p class="tiny muted">' + escapeHtml(item.statusReason) + '</p></div><button class="btn subtle" data-player-sheet="' + escapeHtml(item.playerId) + '">Fiche joueur</button></div><div class="intelligence-metrics"><span>' + item.reportCount + ' bilan(s)</span><span>' + item.observationDayCount + ' journée(s) distincte(s)</span><span>' + item.sessionCount + ' séance(s)</span><span>' + item.videoCount + ' vidéo(s)</span></div><div class="intelligence-block"><strong>Réussites confirmées</strong><div class="intelligence-tags">' + (strengths || '<span class="tiny muted">Pas encore de récurrence confirmée sur plusieurs bilans récents.</span>') + '</div></div><div class="intelligence-block"><strong>Points à travailler</strong><div class="intelligence-tags">' + (difficulties || '<span class="tiny muted">Aucune difficulté récurrente détectée dans les bilans récents.</span>') + '</div></div>'+confidence+stagnation+progress+'<div class="intelligence-block"><strong>Scores récents</strong><div class="intelligence-trends">' + (trends || '<span class="tiny muted">Pas de score exploitable pour le moment.</span>') + '</div></div><div class="intelligence-recommendation"><span class="eyebrow">PISTE POUR LE COACH</span><strong>' + escapeHtml(item.suggestedFocus) + '</strong>' + (item.activeChallenge ? '<small>Défi en cours : ' + escapeHtml(item.activeChallenge.objective || item.activeChallenge.criterion || 'Suivi actif') + '</small>' : '') + '</div>'+(plan?'<div class="intelligence-block"><strong>Programmation proposée · 4 semaines</strong>'+plan+'</div>':'<p class="tiny muted">La programmation sur 4 semaines sera disponible après trois journées d’observation et une priorité confirmée ou trois notes de secteur.</p>')+'</article>';
  }).join('');
  const common = report.recurringThemes.slice(0, 5).map(row => '<div class="intelligence-common-row"><strong>' + escapeHtml(row.criterion) + '</strong><span>' + row.playerCount + ' joueur(s)</span></div>').join('');
  return '<section class="panel intelligence-intro"><div><p class="eyebrow">ASSISTANT PÉDAGOGIQUE · VERSION 1</p><h2>Comprendre avant de conseiller.</h2><p>Coach In repère les tendances présentes dans tes bilans et tes séances. Les recommandations sont des pistes de travail à valider par toi, jamais des décisions automatiques.</p></div><div class="intelligence-intro-mark">CI<span>✦</span></div></section>' +
    '<div class="stats-grid intelligence-stats">' + statCard('Joueurs analysés', report.insights.length, 'blue', 'Effectif actif') + statCard('Premiers bilans à faire', report.playersWithoutReport, 'orange', 'Aucune évaluation') + statCard('Bilans à actualiser', report.reportsToRefresh, 'purple', 'Plus de 30 jours') + statCard('Priorités identifiées', report.playersWithPriority, 'green', 'Points récurrents') + '</div>' +
    '<section class="panel"><div class="section-heading"><div><p class="eyebrow">LECTURE COLLECTIVE</p><h2>Difficultés récurrentes de l’effectif</h2></div><span class="tag">Données observées</span></div>' + (common || '<p class="muted">Les tendances collectives apparaîtront lorsque plusieurs joueurs auront des critères récurrents dans leurs bilans récents.</p>') + '</section>' +
    '<section class="panel"><div class="section-heading"><div><p class="eyebrow">SUIVI INDIVIDUEL</p><h2>Analyse par joueur</h2></div><span class="tag">' + report.insights.length + ' profil(s)</span></div><div class="intelligence-player-grid">' + (cards || '<div class="empty-state"><h3>Aucun joueur actif</h3><p>Ajoute ou associe des joueurs pour commencer le suivi intelligent.</p></div>') + '</div></section>' +
    '<p class="tiny muted">Méthode : les critères sont confirmés après trois journées d’observation distinctes et s’ils apparaissent dans au moins deux d’entre elles. Une tendance de score n’est affichée que si trois notes sont disponibles dans chacune des deux périodes comparées. Aucune donnée manquante n’est estimée. Les données sont limitées à ton espace coach.</p>';
}
function playersPage() {
  const q = (state.filters.search || '').toLowerCase();
  const players = state.players || [];
  const filtered = players.filter(p =>
    `${p.first_name} ${p.last_name} ${p.email}`.toLowerCase().includes(q) &&
    (state.filters.playerType === 'all' ||
    (p.player_type || 'Loisir') === state.filters.playerType)
  );
  const competitionCount = players.filter(p => p.player_type === 'Compétition').length;
  const leisureCount = players.length - competitionCount;
  const initials = p => escapeHtml((p.first_name || '?').slice(0,1)) + escapeHtml((p.last_name || '').slice(0,1));
  const cards = filtered.map(p => {
    const color = p.player_color || playerAccent(p.id);
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    const sessions = (state.sessions || []).filter(row => row.player_id === p.id);
    const playerReports=(state.evaluations||[]).filter(row=>row.player_id===p.id).sort((a,b)=>String(b.evaluated_at||b.created_at||'').localeCompare(String(a.evaluated_at||a.created_at||'')));
    const achievements=(state.achievements||[]).filter(row=>row.player_id===p.id);
    const sharedCard=playerGameCardMarkup(p,playerReports,sessions,achievements,state.playerCardSettings?.[p.id]||{},{profileDetails:state.playerProfileDetailsById?.[p.id]||{},allowPhotoUpload:true});
    return `<article class="player-card player-roster-card" data-player-search="${escapeHtml(`${p.first_name || ''} ${p.last_name || ''} ${p.email || ''}`.toLocaleLowerCase('fr'))}" data-player-type="${escapeHtml(p.player_type || 'Loisir')}" data-player-card-edit="${p.id}" role="button" tabindex="0" aria-label="Ouvrir la fiche évolutive de ${escapeHtml(name)}" style="--player-accent:${color}">
      ${sharedCard}
      <div class="player-roster-actions"><button type="button" class="btn primary" data-player-sheet="${p.id}" aria-haspopup="dialog">Voir la fiche complète <span>↗</span></button><button class="btn subtle" data-add-evaluation="${p.id}">＋ Ajouter un bilan</button><button class="btn icon-btn" data-edit-player="${p.id}" aria-label="Modifier le joueur">⋯</button><button class="btn subtle" data-share-player="${p.id}">Partager</button></div>
    </article>`;
  }).join('');
  return `<section class="player-roster-page">
    <div class="player-roster-overview"><div><p class="eyebrow">TON EFFECTIF</p><h2>Chaque joueur, un parcours unique.</h2><p>Retrouve rapidement les profils, les séances et les suivis individuels de ton effectif.</p></div>
      <div class="player-roster-kpis"><div><strong>${players.length}</strong><span>Joueurs</span></div><div><strong>${competitionCount}</strong><span>Compétition</span></div><div><strong>${leisureCount}</strong><span>Loisir</span></div></div>
    </div>
    <section class="panel player-roster-panel"><div class="player-roster-toolbar"><label class="player-search-wrap"><span>⌕</span><input id="player-search" class="search-input" placeholder="Rechercher un joueur, un e-mail…" value="${escapeHtml(state.filters.search)}"></label>
      <select id="player-type-filter" class="select-input"><option value="all" ${state.filters.playerType === 'all' ? 'selected' : ''}>Tous les profils</option><option value="Loisir" ${state.filters.playerType === 'Loisir' ? 'selected' : ''}>Loisir</option><option value="Compétition" ${state.filters.playerType === 'Compétition' ? 'selected' : ''}>Compétition</option></select>
      <span class="player-result-count">${filtered.length} / ${players.length} joueurs</span>
    </div><div class="player-grid player-roster-grid">${cards || emptyState('Aucun joueur trouvé','Modifie ta recherche ou associe un compte joueur.')}</div></section>
  </section>`;
}

function playerCoachPlanningPage() {
  const coaches=(state.playerCoaches||[]).filter(coach=>coach?.id);
  const weatherPanel='<section class="panel weather-panel" id="weather-panel"><div class="weather-main"><div class="weather-illustration" id="weather-icon" aria-hidden="true">☀️</div><div class="weather-copy"><p class="eyebrow">MÉTÉO · LA PENNE-SUR-HUVEAUNE</p><h2 id="weather-title">Prévisions météo</h2><p id="weather-summary" class="muted">Chargement des prévisions…</p></div></div><div class="weather-vigilance" id="weather-vigilance"><div class="weather-vigilance-head"><span class="weather-alert-mark">!</span><div><strong>Vigilance pluie · 8 heures</strong><small id="weather-risk-label">Analyse des prochaines heures</small></div><b id="weather-risk-value">—%</b></div><div class="weather-risk-track"><i id="weather-risk-bar" style="width:0%"></i></div></div><p class="tiny muted">Source : Open-Meteo · Prévision indicative, à confirmer sur place.</p></section>';
  if(!coaches.length) return weatherPanel+'<section class="panel"><div class="empty-state"><div class="empty-icon">▦</div><h3>Aucun coach disponible</h3><p>Les plannings des coachs apparaîtront ici dès qu’ils seront publiés.</p></div></section>';
  const selected=coaches.find(coach=>coach.id===state.selectedPlayerCoachId)||coaches[0];
  state.selectedPlayerCoachId=selected.id;
  const weekOffset=Number(state.planningWeekOffset||0);
  const weekStart=new Date();weekStart.setHours(12,0,0,0);weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7)+weekOffset*7);
  const weekEnd=new Date(weekStart);weekEnd.setDate(weekStart.getDate()+6);
  const isoDate=date=>toLocalISO(date);
  const toMinutes=value=>{const [h,m]=String(value||'00:00').slice(0,5).split(':').map(Number);return h*60+(m||0);};
  const clock=value=>String(value||'00:00').slice(0,5).replace(':','h');
  const coachesButtons=coaches.map((coach,index)=>{
    const active=coach.id===selected.id;
    const coachFirstName=String(coach.first_name||'').trim().toLowerCase();
    const coachStyle=coachFirstName==='axel'?'axel':coachFirstName==='margaux'?'margaux':'default';
    return '<button type="button" class="player-coach-switch player-coach-switch-'+coachStyle+'" data-select-coach="'+escapeHtml(coach.id)+'" aria-pressed="'+active+'"><span class="player-coach-switch-avatar">'+(coach.avatar_signed_url?'<img src="'+escapeHtml(coach.avatar_signed_url)+'" alt="Photo du coach">':escapeHtml((coach.first_name||'C').slice(0,1)+(coach.last_name||'').slice(0,1)))+'</span><span><strong>'+escapeHtml((coach.first_name+' '+coach.last_name).trim()||('Coach '+String.fromCharCode(65+index)))+'</strong><small>Consulter le planning complet</small></span><span class="player-coach-switch-check">'+(active?'✓':'›')+'</span></button>';
  }).join('');
  const availability=(state.weeklyAvailability||[]).filter(row=>row.coach_id===selected.id&&row.active);
  const allOccupancy=[...(state.sharedCourtOccupancy||[]),...(state.playerOtherCoachOccupancy||[])];
  const occupancy=allOccupancy.filter(row=>row.coach_id===selected.id);
  const clubCourtCapacity=state.clubCourtCapacity||[];
  const supportsCourtCapacity=state.supportsCourtCapacity===true;
  const capacityBySlot=new Map(clubCourtCapacity.map(row=>[String(row.session_date)+'|'+String(row.slot_start||'').slice(0,5),row]));
  const dayNames=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
  const playerLabelsByEventId=new Map((state.playerScheduleLabels||[]).map(row=>[row.source_id,row]));
  const days=Array.from({length:7},(_,index)=>{
    const date=new Date(weekStart);date.setDate(weekStart.getDate()+index);
    const iso=isoDate(date),weekday=(date.getDay()+6)%7;
    const schoolBreak=ZONE_B_HOLIDAYS.find(period=>iso>=period.start&&iso<=period.end);
    const publicHoliday=isPublicHoliday(iso)&&iso.slice(5)!=='05-08';
    const childCollectiveDay=[3,6].includes(date.getDay());
    const publicHolidayBlocks=publicHoliday&&!childCollectiveDay;
    const hasHolidayStage=Boolean(schoolBreak&&GROUP_SEASON.holidayStage.weekdays.includes(date.getDay()));
    const disabled=date.getDay()===0||publicHolidayBlocks;
    const reason=date.getDay()===0?'Dimanche · aucune réservation possible':schoolBreak?('Vacances de '+schoolBreak.label):publicHoliday?(childCollectiveDay?'Jour férié · cours enfants maintenus':'Jour férié'):'';
    const rules=availability.filter(row=>Number(row.weekday)===weekday+1);
    const activeStatuses=['pending','accepted','confirmed'];
    const actualEvents=occupancy.filter(row=>row.session_date===iso&&row.source_kind!=='booking'&&!['rejected','cancelled','canceled','annulé','annulee'].includes(String(row.status||'').toLowerCase()));
    const actualGroupEvents=aggregateGroupSessions(actualEvents.filter(row=>row.source_kind==='group_session')).map(event=>({...event,duration:Math.max(30,toMinutes(event.end_time)-toMinutes(event.start_time))}));
    const actualPrivateEvents=actualEvents.filter(row=>row.source_kind!=='group_session');
    // Les réservations des autres joueurs sont visibles comme créneaux occupés, sans identité ni donnée privée.
    const dayBookingRows=occupancy.filter(row=>row.session_date===iso&&row.source_kind==='booking'&&activeStatuses.includes(String(row.status||'').toLowerCase()));
    const bookingEvents=dayBookingRows.map(row=>{
      const ownBooking=(state.bookingRequests||[]).find(item=>item.id===row.source_id);
      return {...row,...(ownBooking||{}),source_kind:'booking',start_time:row.start_time||ownBooking?.start_time||'08:00',
        duration:Number(ownBooking?.duration_minutes||Math.max(30,toMinutes(row.end_time)-toMinutes(row.start_time))),
        isOwnBooking:Boolean(ownBooking)};
    });
    const knownBookingIds=new Set(dayBookingRows.map(row=>row.source_id));
    (state.bookingRequests||[]).filter(row=>row.coach_id===selected.id&&row.session_date===iso&&activeStatuses.includes(String(row.status||'').toLowerCase())&&!knownBookingIds.has(row.id))
      .forEach(row=>bookingEvents.push({...row,source_kind:'booking',start_time:row.start_time||'08:00',duration:Number(row.duration_minutes||60),isOwnBooking:true}));
    const events=[...actualPrivateEvents.map(event=>({...event,duration:Math.max(30,toMinutes(event.end_time)-toMinutes(event.start_time))})),...actualGroupEvents,...bookingEvents];
    const groupEvents=events.filter(event=>event.source_kind==='group_session'&&!['cancelled','canceled','annulé','annulee'].includes(String(event.status||'').toLowerCase())).map(event=>({...event,start:toMinutes(event.start_time),end:toMinutes(event.start_time)+event.duration})).sort((a,b)=>a.start-b.start);
    const groupBlocks=groupEvents.reduce((blocks,event)=>{
      const last=blocks[blocks.length-1];
      if(last&&event.start<last.end){
        last.end=Math.max(last.end,event.end);
        last.titles.add(event.title||'Cours collectif');
        if(event.audience)last.audiences.add(event.audience);
        last.court_count=last.court_count==null||event.court_count==null?null:Number(last.court_count)+Number(event.court_count);
      } else blocks.push({...event,end:event.end,titles:new Set([event.title||'Cours collectif']),audiences:new Set(event.audience?[event.audience]:[])});
      return blocks;
    },[]);
    const slotCount=(date.getDay()===0||date.getDay()===6)?24:28;
    const slots=Array.from({length:slotCount},(_,slotIndex)=>{
      const slotStart=480+slotIndex*30,slotEnd=slotStart+30;
      const hour=Math.floor(slotStart/60),minute=slotStart%60;
      const time=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
      const inSlot=events.filter(event=>toMinutes(event.start_time)>=slotStart&&toMinutes(event.start_time)<slotEnd);
      const blockedByGroup=groupBlocks.find(event=>event.start<slotEnd&&event.end>slotStart);
      const holidayStageOverlap=hasHolidayStage&&isHolidayStageCourtBlocked(iso,time,60,1);
      const blockedStart=blockedByGroup?blockedByGroup.start:0;
      const blockedEnd=blockedByGroup?blockedByGroup.end:0;
      const occupiedStart=Boolean(blockedByGroup&&blockedStart>=slotStart&&blockedStart<slotEnd);
      const occupiedEnd=Boolean(blockedByGroup&&blockedEnd>slotStart&&blockedEnd<=slotEnd);
      const occupiedClass=blockedByGroup?(occupiedStart?'is-group-start':occupiedEnd?'is-group-end':'is-group-middle'):'';
      const groupFrameHeight=Math.max(30,Math.ceil((blockedEnd-blockedStart)/30)*30);
      const hasChildrenGroup=blockedByGroup?.audiences?.has('enfants');
      const hasAdultGroup=blockedByGroup?.audiences?.has('adultes');
      const groupAudienceLabel=hasChildrenGroup&&hasAdultGroup?'COURS COLLECTIFS ENFANTS + ADULTES':hasChildrenGroup?'COURS COLLECTIF ENFANTS':hasAdultGroup?'COURS COLLECTIF ADULTES':'COURS COLLECTIF';
      const groupLabel=blockedByGroup&&occupiedStart?'<div class="calendar-group-frame-label" style="--group-frame-height:'+groupFrameHeight+'px"><span class="calendar-lock" aria-hidden="true">🔒</span><span>'+groupAudienceLabel+'</span><small>'+clock(String(Math.floor(blockedStart/60)).padStart(2,'0')+':'+String(blockedStart%60))+'–'+clock(String(Math.floor(blockedEnd/60)).padStart(2,'0')+':'+String(blockedEnd%60))+'</small></div>':'';
      const privateEvents=events.filter(event=>event.source_kind!=='group_session'&&toMinutes(event.start_time)<slotEnd&&toMinutes(event.start_time)+event.duration>slotStart);
      const cards=privateEvents.filter(event=>toMinutes(event.start_time)>=slotStart).map(event=>{
        const status=String(event.status||'').toLowerCase();
        const cancelled=['cancelled','canceled','annulé','annulee','rejected'].includes(status);
        const pending=event.source_kind==='booking'&&status==='pending';
        const playerLabel=playerLabelsByEventId.get(event.source_id);
        const playerName=playerLabel?[playerLabel.first_name,playerLabel.last_name].filter(Boolean).join(' ').trim():'';
        const eventLabel=cancelled?'Demande refusée':playerName|| (event.source_kind==='booking'&&!event.isOwnBooking?(pending?'Occupé · en attente':'Créneau réservé'):pending?'En attente':event.source_kind==='booking'?'Réservé':'Cours particulier');
        const durationSlots=Math.max(1,Number(event.duration)/30);
        const eventEnd=toMinutes(event.start_time)+Number(event.duration||60);
        const endLabel=clock(String(Math.floor(eventEnd/60)).padStart(2,'0')+':'+String(eventEnd%60).padStart(2,'0'));
        const durationLabel=Math.floor(event.duration/60)+' h'+(event.duration%60?' '+event.duration%60+' min':'');
        const playerColor=playerLabel&&/^#[0-9a-f]{6}$/i.test(String(playerLabel.player_color||''))?playerLabel.player_color:'#2563eb';
        return '<div class="calendar-event player-event '+(playerLabel?'player-identified-event ':'')+(event.source_kind==='booking'?'booking-calendar-event booking-'+status+(event.isOwnBooking?' booking-own':' booking-other'):'')+(cancelled?' event-cancelled':'')+'" style="--event-slots:'+durationSlots+';--player-event-color:'+playerColor+'"><div class="calendar-event-main"><b>'+clock(event.start_time)+' – '+endLabel+'</b><strong>'+escapeHtml(eventLabel)+'</strong><small>'+durationLabel+'</small></div></div>';
      }).join('');
      const slotDateStart=new Date(date);slotDateStart.setHours(hour,minute,0,0);
      const slotDateEnd=new Date(date);slotDateEnd.setHours(Math.floor(slotEnd/60),slotEnd%60,0,0);
      const blocked=(state.playerUnavailability||[]).some(row=>row.coach_id===selected.id&&new Date(row.starts_at)<slotDateEnd&&new Date(row.ends_at)>slotDateStart);
      const rule=rules.find(row=>slotStart>=toMinutes(row.start_time)&&slotStart+60<=toMinutes(row.end_time));
      const leadTimeOk=slotDateStart.getTime()>=Date.now()+30*60*1000;
      const groupWindowBlocked=groupBlocks.some(event=>event.start<slotStart+60&&event.end>slotStart);
      const privateOccupied=events.some(event=>event.source_kind!=='group_session'&&toMinutes(event.start_time)<slotStart+60&&toMinutes(event.start_time)+event.duration>slotStart&&!['cancelled','canceled','annulé','annulee'].includes(String(event.status||'').toLowerCase()));
      const playerBookingConflict=(state.bookingRequests||[]).some(row=>{
        if(row.session_date!==iso||!activeStatuses.includes(String(row.status||'').toLowerCase()))return false;
        const start=toMinutes(row.start_time);
        return start===null||(start<slotStart+60&&start+Number(row.duration_minutes||60)>slotStart);
      });
      const playerSessionConflict=(state.sessions||[]).some(row=>{
        if(row.session_date!==iso||['cancelled','canceled','annulé','annulee','annulée','completed','done','terminé','termine'].includes(String(row.status||'').toLowerCase()))return false;
        const start=toMinutes(row.session_time||row.start_time);
        return start===null||(start<slotStart+60&&start+Number(row.duration_minutes||60)>slotStart);
      });
      const playerAppointmentConflict=playerBookingConflict||playerSessionConflict;
      const otherCoachRows=allOccupancy.filter(row=>row.coach_id!==selected.id&&row.session_date===iso&&!['cancelled','canceled','rejected','annulé','annulee'].includes(String(row.status||'').toLowerCase())&&toMinutes(row.start_time)<slotStart+60&&toMinutes(row.end_time)>slotStart);
      const otherCoachUnknownBlock=!supportsCourtCapacity&&otherCoachRows.some(row=>row.court_number==null);
      const otherCoachCourts=new Set(otherCoachRows.map(row=>Number(row.court_number)).filter(court=>court>=1&&court<=4));
      const otherCoachAllCourtsBlocked=otherCoachUnknownBlock||otherCoachCourts.size>=4;
      const supportsOtherCoachOccupancy=state.supportsOtherCoachOccupancy===true;
      const capacity=capacityBySlot.get(iso+'|'+time);
      const capacityKnown=Boolean(capacity)&&(capacity.capacity_known===true||String(capacity.capacity_known).toLowerCase()==='true');
      const capacityAvailable=supportsCourtCapacity
        ?Boolean(capacity)&&capacityKnown&&Number(capacity.available_courts)>0
        :supportsOtherCoachOccupancy&&!otherCoachAllCourtsBlocked;
      const allowedCourts=(rule?.court_number?[Number(rule.court_number)]:[1,2,3,4]).filter(court=>!isHolidayStageCourtBlocked(iso,time,60,court));
      const holidayStageCourtAvailable=!holidayStageOverlap||(!otherCoachUnknownBlock&&!otherCoachCourts.has(4));
      const available=Boolean(rule&&allowedCourts.length&&!disabled&&!blockedByGroup&&!groupWindowBlocked&&!privateOccupied&&!playerAppointmentConflict&&!otherCoachUnknownBlock&&!blocked&&leadTimeOk&&isPrivateLessonDateAllowed(iso,{allowSchoolHolidays:true})&&capacityAvailable&&holidayStageCourtAvailable);
      const freeCourtLabel=supportsCourtCapacity&&capacity&&capacityKnown?Number(capacity.available_courts)+' terrain(s) libre(s)':'';
      const addButton=available?'<button type="button" class="calendar-hour-slot" data-book-slot data-coach="'+escapeHtml(selected.id)+'" data-date="'+iso+'" data-time="'+time+'" data-court="'+escapeHtml(String(allowedCourts[0]))+'" data-courts="'+escapeHtml(allowedCourts.join(','))+'" data-max-duration="'+Math.max(0,toMinutes(rule.end_time)-slotStart)+'" aria-label="Demander un cours à '+clock(time)+'" title="Demander un cours particulier'+(freeCourtLabel?' · '+freeCourtLabel:'')+'"></button>':'';
      const stageLabel=holidayStageOverlap?'<div class="calendar-stage-block-label">STAGE ENFANTS · 09:30–16:30 · terrains 1 à 3</div>':'';
      const groupFrame=blockedByGroup?'<div class="calendar-group-frame '+occupiedClass+'">'+groupLabel+'</div>':stageLabel+cards+addButton;
      return '<div class="calendar-hour-row '+(available?'calendar-hour-row-player-available':'')+' '+(blockedByGroup?'calendar-hour-row-group-occupied':'')+'"><span class="calendar-hour-label">'+clock(time)+'</span><div class="calendar-hour-content">'+groupFrame+'</div></div>';
    }).join('');
    const dayCount=events.filter(event=>!['cancelled','canceled','annulé','annulee'].includes(String(event.status||'').toLowerCase())).length;
    return '<div class="calendar-day player-shared-calendar-day player-shared-calendar-day-'+index+' '+(disabled?'calendar-day-disabled ':'')+(iso===isoDate(new Date())?'calendar-day-today':'')+'" data-calendar-day="'+index+'"><div class="calendar-day-head"><strong>'+dayNames[index]+'</strong><span class="player-shared-date-number">'+date.getDate()+'</span><small class="player-shared-date-month">'+date.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')+'</small><small class="calendar-day-count">'+dayCount+' rendez-vous</small></div>'+(reason?'<p class="calendar-day-reason">'+escapeHtml(reason)+'</p>':'')+'<div class="calendar-hours">'+slots+'</div></div>';
  }).join('');
  const label=formatDate(weekStart,{day:'2-digit',month:'short'})+' – '+formatDate(weekEnd,{day:'2-digit',month:'short',year:'numeric'});
  const weekOccupancy=occupancy.filter(row=>row.session_date>=isoDate(weekStart)&&row.session_date<=isoDate(weekEnd)&&!['cancelled','canceled','annulé','annulee','rejected'].includes(String(row.status||'').toLowerCase()));
  const weekGroupOccupancy=aggregateGroupSessions(weekOccupancy.filter(row=>row.source_kind==='group_session'));
  const weekOccupancyCount=weekGroupOccupancy.length+weekOccupancy.filter(row=>row.source_kind!=='group_session').length;
  const weekAvailability=availability.length;
  const selectedDay=Number.isInteger(state.planningDayIndex)?state.planningDayIndex:Math.max(0,Math.min(6,(new Date().getDay()+6)%7));
  const dayTabs=dayNames.map((name,index)=>'<button type="button" class="planning-day-tab player-shared-day-tab player-shared-day-'+index+' '+(selectedDay===index?'active':'')+'" data-planning-day="'+index+'">'+name+'</button>').join('');
  return '<section class="panel weather-panel" id="weather-panel"><div class="weather-main"><div class="weather-illustration" id="weather-icon" aria-hidden="true">☀️</div><div class="weather-copy"><p class="eyebrow">MÉTÉO · LA PENNE-SUR-HUVEAUNE</p><h2 id="weather-title">Prévisions météo</h2><p id="weather-summary" class="muted">Chargement des prévisions…</p></div></div><div class="weather-vigilance" id="weather-vigilance"><div class="weather-vigilance-head"><span class="weather-alert-mark">!</span><div><strong>Vigilance pluie · 8 heures</strong><small id="weather-risk-label">Analyse des prochaines heures</small></div><b id="weather-risk-value">—%</b></div><div class="weather-risk-track"><i id="weather-risk-bar" style="width:0%"></i></div></div><p class="tiny muted">Source : Open-Meteo · Prévision indicative, à confirmer sur place.</p></section>'+
  '<section class="panel player-coach-planning-intro"><div><p class="eyebrow">TON ESPACE · PLANNINGS PARTAGÉS</p><h2>Choisis le coach dont tu veux consulter le planning.</h2></div><div class="player-coach-switch-list">'+coachesButtons+'</div></section>'+
  '<section class="panel player-shared-planning-panel"><div class="section-heading"><div><p class="eyebrow">PLANNING DU COACH</p><h2>'+escapeHtml((selected.first_name+' '+selected.last_name).trim()||('Coach '+String.fromCharCode(65+coaches.indexOf(selected))))+'</h2></div><div class="toolbar planning-week-controls"><button class="btn subtle planning-control-previous" data-week="-1" aria-label="Semaine précédente">← Semaine</button><button class="btn subtle planning-control-today" data-week="0">Aujourd’hui</button><button class="btn subtle planning-control-next" data-week="1" aria-label="Semaine suivante">Semaine →</button></div></div><div class="planning-week-summary"><article><strong>'+weekOccupancyCount+'</strong><span>Créneaux occupés</span></article><article><strong>'+weekAvailability+'</strong><span>Plages ouvertes</span></article><article><strong>'+weekGroupOccupancy.length+'</strong><span>Cours collectifs</span></article></div><div class="planning-legend"><span><i class="legend-private"></i>Cours particulier / réservation</span><span><i class="legend-adults"></i>Cours collectif</span><span><i class="legend-completed"></i>Disponible · demander un cours</span><span><i class="legend-private"></i>Indisponible / bloqué</span></div><div class="planning-day-tabs">'+dayTabs+'</div><div class="calendar-week" data-selected-day="'+selectedDay+'">'+days+'</div><p class="tiny muted">Horaires affichés : 08h–22h du lundi au vendredi, 08h–20h le samedi et le dimanche. <strong>Le dimanche, tu peux consulter le planning mais aucune réservation de cours particulier n’est autorisée.</strong> Les cours collectifs sont encadrés sur toute leur durée. Les noms des autres joueurs et les informations privées du coach ne sont pas affichés. Les créneaux libres ne sont cliquables que lorsque le coach les a ouverts à la réservation.</p></section>';
}
function planningPage() {
  if(state.profile?.role!=='coach') return playerCoachPlanningPage();
  const coachId=state.user?.id||state.profile?.id;
  const counterSlots=currentCoachCounterSlots() || [];
  const clock = value => formatTime(value).replace(':','h');
  const start = new Date(); start.setHours(12,0,0,0); start.setDate(start.getDate() - ((start.getDay()+6)%7) + (state.planningWeekOffset||0)*7);
  const days = Array.from({length:7},(_,i)=>{
    const d=new Date(start);d.setDate(start.getDate()+i);const iso=toLocalISO(d);
    const schoolBreak=ZONE_B_HOLIDAYS.find(period=>iso>=period.start&&iso<=period.end);
    const publicHoliday=isPublicHoliday(iso)&&iso.slice(5)!=='05-08';
    const childCollectiveDay=[3,6].includes(d.getDay());
    const publicHolidayBlocks=publicHoliday&&!childCollectiveDay;
    const hasHolidayStage=Boolean(schoolBreak&&GROUP_SEASON.holidayStage.weekdays.includes(d.getDay()));
    const disabled=d.getDay()===0?false:publicHolidayBlocks;
    const reason=d.getDay()===0?'Dimanche · planning coach uniquement':schoolBreak?('Vacances de '+schoolBreak.label):publicHoliday?(childCollectiveDay?'Jour férié · cours enfants maintenus':'Jour férié'):'';
    const events=[
      ...(state.sessions||[]).filter(s=>s.created_by===coachId&&s.session_date===iso&&!['annulée','annulee','cancelled'].includes(String(s.status||'').toLowerCase())).map(s=>({time:s.session_time||'08:00',kind:'session',id:s.id,playerId:s.player_id,title:playerName(s.player_id),detail:s.theme||'Cours particulier',duration:Number(s.duration_minutes||60),court:s.court_number})),
      ...(state.bookingRequests||[]).filter(b=>b.coach_id===coachId&&b.session_date===iso&&['pending','accepted','confirmed'].includes(String(b.status||'').toLowerCase())).map(b=>({time:b.start_time||'08:00',kind:'booking',id:b.id,playerId:b.player_id,title:playerName(b.player_id),detail:b.status==='pending'?'Demande à valider':'Cours particulier réservé',duration:Number(b.duration_minutes||60),court:b.court_number,status:b.status})),
      ...aggregateGroupSessions((state.groupSessions||[]).filter(s=>s.coach_id===coachId&&s.session_date===iso&&!['cancelled','canceled','annulé','annulee','annulée'].includes(String(s.status||'').trim().toLowerCase()))).map(s=>({time:s.start_time||'08:00',date:s.session_date,kind:'group',id:s.id,title:s.title,detail:s.status==='completed'?'Cours collectif · effectué':s.audience==='enfants'?'Cours collectif enfants':'Cours collectif adultes',duration:Math.max(0,timeToMinutes(s.end_time)-timeToMinutes(s.start_time)),courtsUsed:s.court_count,status:s.status,audience:s.audience,seriesIds:s.series_ids})),
      ...buildHolidayStageOccurrences({startDate:iso,endDate:iso}).map(stage=>({time:stage.start_time,date:iso,kind:'stage',id:stage.id,title:stage.title,detail:'Stage enfants · vacances scolaires',duration:420,courtsUsed:stage.courts.length,audience:'enfants',status:'scheduled'})),
      ...(state.coachUnavailability||[]).filter(row=>row.coach_id===coachId&&parisDateTimeParts(row.starts_at).date===iso).map(row=>({time:parisDateTimeParts(row.starts_at).time,kind:'blocked',id:row.id,title:'Créneau bloqué',detail:row.private_reason||'Indisponibilité personnelle',duration:Math.max(30,Math.round((new Date(row.ends_at)-new Date(row.starts_at))/60000))}))
    ];
    const dayAvailability=(state.weeklyAvailability||[]).filter(row=>row.coach_id===coachId&&row.active&&Number(row.weekday)===(d.getDay()||7));
    // Les plannings coach affichent 08:00–22:00 en semaine et 08:00–20:00 le week-end.
    // Le dimanche reste visible côté coach, mais n'est jamais réservable par un joueur.
    const coachDisplayPreferences=state.coachSettings?.preferences||{};
    const configuredStart=timeToMinutes(coachDisplayPreferences.planning_start||'08:00');
    const configuredEnd=timeToMinutes(coachDisplayPreferences.planning_end||'22:00');
    const gridStart=Math.min(configuredStart,...events.map(event=>timeToMinutes(event.time)));
    const gridEnd=Math.max(Math.min(configuredEnd,(d.getDay()===0||d.getDay()===6)?20*60:22*60),
      ...events.map(event=>timeToMinutes(event.time)+Math.max(30,Number(event.duration||60))));

    const slotCount=(gridEnd-gridStart)/30;
    const slots=Array.from({length:slotCount},(_,slotIndex)=>{
      const slotStart=gridStart+slotIndex*30,slotEnd=slotStart+30;
      const hour=Math.floor(slotStart/60),minute=slotStart%60;
      const time=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
      const inSlot=events.filter(event=>timeToMinutes(event.time)>=slotStart&&timeToMinutes(event.time)<slotEnd);
      const bookingInSlot=events.find(event=>event.kind==='booking'&&timeToMinutes(event.time)<slotEnd&&timeToMinutes(event.time)+Math.max(30,Number(event.duration||60))>slotStart);
      const cards=inSlot.map(event=>{
        const visualPreferences=state.coachSettings?.preferences||{};
        const accent=event.kind==='booking'
          ? (event.status==='pending'?(visualPreferences.color_pending||'#e5a23b'):(visualPreferences.color_confirmed||'#2f9e72'))
          : event.kind==='session'?playerAccent(event.playerId)
          : event.kind==='blocked'?(visualPreferences.color_blocked||'#65758b')
          : (event.status==='cancelled'?(visualPreferences.color_cancelled||'#9b5962'):'#a78bfa');
        const durationLabel=event.duration?(`${Math.floor(event.duration/60)} h${event.duration%60? ` ${event.duration%60}` : ''}`):'';
        return '<div class="calendar-event '+(event.kind==='session'||event.kind==='booking'?'player-event':event.kind==='blocked'?'calendar-event-blocked':'group-event')+(event.kind==='booking'?' booking-calendar-event booking-'+event.status:'')+(event.kind==='recurring-group'?' recurring-group-event':'')+(event.status==='cancelled'?' event-cancelled':event.status==='completed'?' event-completed':'')+'" data-calendar-event data-event-kind="'+event.kind+'" data-event-id="'+escapeHtml(event.id||'')+'" tabindex="0" role="button" aria-pressed="false" aria-label="Sélectionner '+escapeHtml(event.title)+' à '+clock(event.time)+'" style="--event-accent:'+accent+';--event-slots:'+Math.max(1,Number(event.duration||60)/30)+'"><div class="calendar-event-main"><b>'+clock(event.time)+'</b><strong>'+escapeHtml(event.title)+'</strong><small>'+escapeHtml(event.kind==='booking'?(event.status==='pending'?'Demande en attente':'Cours particulier') : event.detail)+(durationLabel?' · '+durationLabel:'')+'</small></div>'+(event.kind==='booking'&&event.status==='pending'?'<div class="calendar-event-actions"><button class="btn primary" data-booking="'+event.id+'" data-status="accepted">Accepter</button><button class="btn danger" data-booking="'+event.id+'" data-status="rejected">Refuser</button></div>':event.kind==='group'&&event.status==='scheduled'?'<div class="calendar-event-actions"><button class="btn subtle" data-edit-group="'+event.id+'">Modifier</button>'+(event.date<=toLocalISO(new Date())?'<button class="btn primary" data-complete-group="'+event.id+'">Effectué</button>':'')+'<button class="btn danger" data-cancel-group="'+event.id+'">Annuler</button></div>':event.kind==='group'&&event.status==='completed'?'<span class="tag tag-green">EFFECTUÉ</span>':event.kind==='group'&&event.status==='cancelled'?'<span class="tag">ANNULÉ</span>':'')+'</div>';
      }).join('');
      const groupEvents=events.filter(event=>(event.kind==='group'||event.kind==='stage'||event.kind==='recurring-group')&&event.status!=='cancelled').map(event=>({ ...event, start:timeToMinutes(event.time), end:timeToMinutes(event.time)+event.duration })).sort((a,b)=>a.start-b.start);
      const groupBlocks=groupEvents.reduce((blocks,event)=>{
        const last=blocks[blocks.length-1];
        if(last&&event.start<=last.end){last.end=Math.max(last.end,event.end);last.kinds.add(event.kind);}
        else blocks.push({ ...event, end:event.end, kinds:new Set([event.kind]) });
        return blocks;
      },[]);
      const blockedByGroup=groupBlocks.find(event=>event.start<slotEnd&&event.end>slotStart);
      const blockedStart=blockedByGroup?blockedByGroup.start:0;
      const blockedEnd=blockedByGroup?blockedByGroup.end:0;
      const occupiedStart=Boolean(blockedByGroup&&blockedStart>=slotStart&&blockedStart<slotEnd);
      const occupiedEnd=Boolean(blockedByGroup&&blockedEnd>slotStart&&blockedEnd<=slotEnd);
      const occupiedClass=blockedByGroup?(occupiedStart?'is-group-start':occupiedEnd?'is-group-end':'is-group-middle'):'';
      const groupFrameHeight=Math.max(30,Math.ceil((blockedEnd-blockedStart)/30)*30);
      const groupLabel=blockedByGroup&&occupiedStart?'<div class="calendar-group-frame-label" style="--group-frame-height:'+groupFrameHeight+'px"><span class="calendar-lock" aria-hidden="true">🔒</span><span>'+ (blockedByGroup.kinds.has('stage')?'STAGE ENFANTS':'COURS COLLECTIF')+'</span><small>'+clock(String(Math.floor(blockedStart/60)).padStart(2,'0')+':'+String(blockedStart%60).padStart(2,'0'))+'–'+clock(String(Math.floor(blockedEnd/60)).padStart(2,'0')+':'+String(blockedEnd%60))+'</small></div>':'';
      const groupFrame=blockedByGroup?'<div class="calendar-group-frame '+occupiedClass+'">'+groupLabel+'</div>':cards;
      const activeInSlot=inSlot.filter(event=>(event.kind!=='group'&&event.kind!=='stage')||event.status!=='cancelled');
      const groupWindowBlocked=groupBlocks.some(event=>event.start<slotStart+60&&event.end>slotStart);
      const privateOccupied=events.some(event=>(event.kind==='session'||event.kind==='booking'||event.kind==='blocked')&&timeToMinutes(event.time)<slotStart+60&&timeToMinutes(event.time)+Math.max(30,Number(event.duration||60))>slotStart);
      const insideCoachAvailability=dayAvailability.some(row=>slotStart>=timeToMinutes(row.start_time)&&slotStart+60<=timeToMinutes(row.end_time));
      const addButton=insideCoachAvailability&&!disabled&&!blockedByGroup&&!groupWindowBlocked&&!privateOccupied&&!activeInSlot.length&&(d.getDay()===0||isPrivateLessonDateAllowed(iso,{allowSchoolHolidays:true}))?'<button class="calendar-hour-slot" data-plan-slot data-slot-date="'+iso+'" data-slot-time="'+time+'" aria-label="Créer un cours particulier à '+clock(time)+'" title="Créer un cours particulier"></button>':'';
      const availabilityClass=insideCoachAvailability?'calendar-hour-row-available':'calendar-hour-row-unavailable';
      return '<div class="calendar-hour-row '+availabilityClass+' '+(blockedByGroup?'calendar-hour-row-group-occupied':'')+'"><span class="calendar-hour-label">'+clock(time)+'</span><div class="calendar-hour-content">'+groupFrame+addButton+'</div></div>';
    }).join('');
    const dayIndex=(i);
    const dayPrivate=events.filter(event=>event.kind==='session'||event.kind==='booking').length;
    const dayGroups=events.filter(event=>['group','recurring-group','stage'].includes(event.kind)&&event.status!=='cancelled').length;
    return '<div class="calendar-day '+(disabled?'calendar-day-disabled':'')+(iso===toLocalISO(new Date())?' calendar-day-today':'')+'" data-calendar-day="'+dayIndex+'"><div class="calendar-day-head"><strong>'+['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'][d.getDay()]+'</strong><span>'+d.getDate()+'</span><small>'+d.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')+'</small><small class="calendar-day-count">'+(dayPrivate+dayGroups)+' rendez-vous</small></div>'+(reason?'<p class="calendar-day-reason">'+escapeHtml(reason)+'</p>':'')+'<div class="calendar-hours">'+slots+'</div></div>';
  }).join('');
  const label = formatDate(start,{day:'2-digit',month:'short'})+' – '+formatDate(new Date(start.getTime()+6*86400000),{day:'2-digit',month:'short',year:'numeric'});
  const groupCount=(state.groupSessions||[]).filter(row=>row.coach_id===coachId&&row.session_date>=toLocalISO(start)&&row.session_date<=toLocalISO(new Date(start.getTime()+6*86400000))&&row.status!=='cancelled').length;
  const cancelledCount=(state.groupSessions||[]).filter(row=>row.coach_id===coachId&&row.session_date>=toLocalISO(start)&&row.session_date<=toLocalISO(new Date(start.getTime()+6*86400000))&&row.status==='cancelled').length;
  const selectedDay=Number.isInteger(state.planningDayIndex)?state.planningDayIndex:Math.max(0,Math.min(6,(new Date().getDay()+6)%7));
  const recapDate=new Date(start);recapDate.setDate(start.getDate()+selectedDay);
  const recapISO=toLocalISO(recapDate);
  const recapAvailability=(state.weeklyAvailability||[]).filter(row=>row.coach_id===coachId&&row.active&&Number(row.weekday)===(recapDate.getDay()||7)).sort((a,b)=>a.start_time.localeCompare(b.start_time));
  const quickStart=recapAvailability.map(row=>Math.ceil(timeToMinutes(row.start_time)/30)*30).find(value=>recapAvailability.some(row=>value>=timeToMinutes(row.start_time)&&value+60<=timeToMinutes(row.end_time)));
  const recapPrivate=(state.sessions||[]).filter(row=>(row.created_by===coachId||row.coach_id===coachId)&&row.session_date===recapISO&&!['annulée','annulee','cancelled'].includes(String(row.status||'').toLowerCase()));
  const recapGroups=(state.groupSessions||[]).filter(row=>row.coach_id===coachId&&row.session_date===recapISO);
  const recapGroupActive=recapGroups.filter(row=>!['cancelled','canceled','annulé','annulee','annulée'].includes(String(row.status||'').toLowerCase()));
  const recapCancelled=aggregateGroupSessions(recapGroups.filter(row=>['cancelled','canceled','annulé','annulee','annulée'].includes(String(row.status||'').toLowerCase()))).length;
  const recapStages=[];
  const recapBookings=(state.bookingRequests||[]).filter(row=>row.coach_id===coachId&&row.session_date===recapISO&&['pending','accepted','confirmed'].includes(String(row.status||'').toLowerCase())).map(row=>({time:row.start_time||'08:00',title:playerName(row.player_id),player_id:row.player_id,detail:row.status==='pending'?'Demande à valider':'Cours particulier réservé',duration:Number(row.duration_minutes||60),kind:'booking',id:row.id,status:row.status}));
  // Le récapitulatif reprend les vrais créneaux enregistrés, pas uniquement
  // les créneaux-types du compteur : un cours ajouté en cours de saison doit
  // apparaître à sa véritable heure et ne pas être décalé sur un ancien modèle.
  const recapGroupMap=new Map();
  recapGroupActive.forEach(row=>{
    const time=String(row.start_time||'08:00').slice(0,5);
    const end=String(row.end_time||'09:00').slice(0,5);
    const audience=row.audience||'adultes';
    const key=[time,end,audience].join('|');
    const current=recapGroupMap.get(key)||{time,title:'Cours collectif',detail:audience==='enfants'?'Enfants':'Adultes',duration:timeToMinutes(end)-timeToMinutes(time),kind:'group',id:row.id,status:'scheduled',audience,court_count:0};
    current.court_count+=Number(row.court_count||1);
    if(['completed','done','effectué','effectue'].includes(String(row.status||'').toLowerCase())) current.status='completed';
    recapGroupMap.set(key,current);
  });
  const recapGroupEntries=[...recapGroupMap.values()].map(row=>({...row,detail:row.detail+(row.status==='completed'?' · effectué':'' )}));
  const recapEntries=[...recapPrivate.map(row=>({time:row.session_time||'08:00',title:playerName(row.player_id),player_id:row.player_id,detail:row.theme||'Cours particulier',duration:Number(row.duration_minutes||60),kind:'session',id:row.id})),...recapBookings,...recapGroupEntries,...recapStages].sort((a,b)=>timeToMinutes(a.time)-timeToMinutes(b.time));
  const recapMinutes=recapEntries.reduce((sum,row)=>sum+row.duration,0);
  const recapDateLabel=formatDate(recapDate,{weekday:'long',day:'numeric',month:'long'});
  const recapTimeline=recapEntries.length?recapEntries.map(row=>{const end=timeToMinutes(row.time)+row.duration;const endLabel=String(Math.floor(end/60)).padStart(2,'0')+':'+String(end%60).padStart(2,'0');return '<button type="button" class="planning-recap-slot '+(row.kind==='session'||row.kind==='booking'?'is-private':row.kind==='stage'?'is-stage':'is-group')+(row.player_id?' player-color-linked':'')+'" '+(row.player_id?'style="--player-accent:'+escapeHtml(playerAccent(row.player_id))+'" data-player-id="'+escapeHtml(row.player_id)+'" ':'')+(row.id?'data-calendar-event data-event-kind="'+row.kind+'" data-event-id="'+escapeHtml(row.id)+'"':'')+'><span class="planning-recap-time">'+clock(row.time)+'–'+clock(endLabel)+'</span><span class="planning-recap-copy"><strong>'+escapeHtml(row.title)+'</strong><small>'+escapeHtml(row.detail)+' · '+Math.floor(row.duration/60)+' h'+(row.duration%60?' '+row.duration%60:'')+'</small></span><span class="planning-recap-check" aria-label="Créneau occupé">✓</span><span class="planning-recap-action">'+(row.kind==='session'?'Ouvrir':row.kind==='booking'?(row.status==='pending'?'À valider':'Réservé'):row.kind==='group'?'Gérer':'Prévu')+'</span></button>';}).join(''):'<p class="planning-recap-empty">Aucun créneau planifié pour cette journée.</p>';
  const dayTabs=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'].map((name,index)=>'<button type="button" role="checkbox" aria-checked="'+(selectedDay===index?'true':'false')+'" class="planning-day-tab '+(selectedDay===index?'active':'')+'" data-planning-day="'+index+'"><span class="planning-day-check" aria-hidden="true">'+(selectedDay===index?'✓':'')+'</span><span>'+name+'</span></button>').join('');
  return '<section class="panel planning-management-panel"><div class="section-heading"><div><p class="eyebrow">GESTION DE TON EMPLOI DU TEMPS</p><h2>Personnalise tes créneaux</h2><p class="tiny muted">Modifie tes horaires habituels ou bloque ponctuellement une période. Tes cours collectifs restent protégés.</p></div></div><div class="planning-management-actions"><button type="button" class="planning-action-card planning-action-primary" data-action="manage-availability"><span class="planning-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4.5" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M7.5 2.8v3.4M16.5 2.8v3.4M3.5 9h17M8 13h2m4 0h2m-8 4h2m4 0h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="18.2" cy="17.8" r="3.3" fill="currentColor" stroke="#142b36" stroke-width="1.2"/><path d="M18.2 16.2v3.2m-1.6-1.6h3.2" stroke="#142b36" stroke-width="1.4" stroke-linecap="round"/></svg></span><span class="planning-action-copy"><strong>Gérer mon planning</strong><small>Horaires habituels et récurrences</small></span><span class="planning-action-arrow" aria-hidden="true">↗</span></button><button type="button" class="planning-action-card planning-action-secondary" data-action="add-availability"><span class="planning-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4.5" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M7.5 2.8v3.4M16.5 2.8v3.4M3.5 9h17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="17.5" cy="17.5" r="4.2" fill="#b9f36a" stroke="#102b3c" stroke-width="1.2"/><path d="M17.5 15.4v4.2m-2.1-2.1h4.2" stroke="#102b3c" stroke-width="1.8" stroke-linecap="round"/></svg></span><span class="planning-action-copy"><strong>Ajouter une disponibilité</strong><small>Créer un créneau ponctuel</small></span><span class="planning-action-arrow" aria-hidden="true">↗</span></button></div></div></section><section class="panel weather-panel" id="weather-panel"><div class="weather-main"><div class="weather-illustration" id="weather-icon" aria-hidden="true">☀️</div><div class="weather-copy"><p class="eyebrow">MÉTÉO · LA PENNE-SUR-HUVEAUNE</p><h2 id="weather-title">Prévisions météo</h2><p id="weather-summary" class="muted">Chargement des prévisions…</p></div></div><div class="weather-vigilance" id="weather-vigilance"><div class="weather-vigilance-head"><span class="weather-alert-mark">!</span><div><strong>Vigilance pluie · 8 heures</strong><small id="weather-risk-label">Analyse des prochaines heures</small></div><b id="weather-risk-value">—%</b></div><div class="weather-risk-track"><i id="weather-risk-bar" style="width:0%"></i></div></div><p class="tiny muted">Source : Open-Meteo · Prévision indicative, à confirmer sur place.</p></section><section class="panel planning-week-panel"><div class="section-heading"><div><p class="eyebrow">PLANNING HEBDOMADAIRE · 8 H–22 H</p><h2 class="planning-week-title">'+label+'</h2></div><div class="toolbar planning-week-controls"><button class="btn subtle" data-week="-1" aria-label="Semaine précédente">← Semaine</button><button class="btn subtle" data-week="0">Aujourd’hui</button><button class="btn subtle" data-week="1" aria-label="Semaine suivante">Semaine →</button></div></div><div class="planning-week-summary"><button class="btn primary planning-add-button" data-plan-slot data-slot-date="'+recapISO+'" data-slot-time="'+(quickStart===undefined?'':String(Math.floor(quickStart/60)).padStart(2,'0')+':'+String(quickStart%60).padStart(2,'0'))+'" '+(quickStart===undefined?'disabled title="Aucune plage disponible ce jour"':'')+'>＋ Ajouter un cours</button></div><div class="planning-day-tabs coach-planning-day-tabs">'+dayTabs+'</div><section class="planning-day-recap"><div class="planning-day-recap-heading"><div><p class="eyebrow">RÉCAPITULATIF DE LA JOURNÉE</p><h3>'+recapDateLabel+'</h3></div><span class="planning-recap-duration">'+Math.floor(recapMinutes/60)+' h'+(recapMinutes%60?String(recapMinutes%60).padStart(2,'0'):'')+' planifiées</span></div><div class="planning-recap-timeline">'+recapTimeline+'</div></section><div class="planning-legend"><span><i class="legend-available"></i>Disponible</span><span><i class="legend-unavailable"></i>Indisponible</span><span><i class="legend-private"></i>Cours particulier</span><span><i class="legend-adults"></i>Cours collectif</span><span><i class="legend-kids"></i>Enfants / stages</span><span><i class="legend-cancelled"></i>Annulé</span><span><i class="legend-completed"></i>Effectué</span></div><div class="calendar-week" data-selected-day="'+selectedDay+'">'+days+'</div><p class="tiny muted">Les cours particuliers sont indisponibles pendant les vacances scolaires et les jours fériés (sauf le 8 mai). Les cours collectifs enfants du mercredi et du samedi sont maintenus les jours fériés hors vacances ; le premier samedi de chaque période de vacances Zone B est également ajouté de 9 h 30 à 14 h 30. Les cours collectifs adultes du soir sont intégrés et bloquent automatiquement les créneaux. Pendant les vacances Zone B, les stages enfants utilisent 3 terrains de 9h30 à 16h30. Chaque cours collectif est entouré d’un cadre continu violet avec cadenas, sur toute sa durée.</p></section>';
}
function groupCalendarPage() {
  const coachId = state.user?.id || state.profile?.id;
  const coachGroupSessions = (state.groupSessions || []).filter(row => !coachId || row.coach_id === coachId);
  const coachGroupSeries = (state.groupSeries || []).filter(row => !coachId || row.coach_id === coachId);
  const coachCancellations = (state.groupCourseCancellations || []).filter(row => !coachId || row.coach_id === coachId);
  const todayKey = new Date().toISOString().slice(0,10);
  const coachScheduleType = currentCoachScheduleType();
  const counterSlots = currentCoachCounterSlots();
  const dailySummary = buildDailyGroupCourseSummary({
    groupSessions:coachGroupSessions,
    groupSeries:coachGroupSeries,
    manualCancellations:coachCancellations,
    now:todayKey,
    coachId:null,
    counterSlots,
    coachType:coachScheduleType,
    counterPreferences:state.coachSettings?.preferences||{}
  });
  const totalTarget = dailySummary.reduce((sum,day)=>sum+day.target,0);
  const totalCompleted = dailySummary.reduce((sum,day)=>sum+day.completed,0);
  const totalRemaining = dailySummary.reduce((sum,day)=>sum+day.remaining,0);
  const totalPlanned = dailySummary.reduce((sum,day)=>sum+day.planned,0);
  const totalCancelled = dailySummary.reduce((sum,day)=>sum+day.cancelled,0);
  const formatShort = value => new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR',{day:'2-digit',month:'short'});
  const dayLabels = ['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
  const rainyKeys = new Set(coachCancellations.map(item => `${item.audience}:${item.session_date}`));
  const dailyCards = dailySummary.map(day => {
    const courseCards = day.courses.map(row => {
      const audienceLabel = row.audience === 'adultes' ? 'Cours collectif adultes' : 'Cours collectif enfants';
      const courtsLabel = row.court_count
        ? `${row.court_count} terrain${row.court_count>1?'s':''} utilisé${row.court_count>1?'s':''}`
        : 'Nombre de terrains non renseigné';
      const pct = row.target ? Math.min(100,Math.round(row.completed/row.target*100)) : 0;
      const rainDates = (row.eligibleDates || []).map(date => `<label class="group-rain-date ${rainyKeys.has(`${row.audience}:${date}`)?'is-rainy':''}">
        <span class="rain-date-badge"><b>${new Date(`${date}T12:00:00`).getDate()}</b><small>${new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR',{month:'short'}).replace('.','').toUpperCase()}</small></span>
        <span class="rain-date-copy"><strong>${new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})}</strong><small>${date < todayKey?'Passée · comptée par défaut':'À venir · comptée si maintenue'}</small></span>
        <span class="rain-toggle"><input type="checkbox" data-group-rain-day data-session-date="${date}" data-audience="${row.audience}" data-weekday="${row.weekday}" ${rainyKeys.has(`${row.audience}:${date}`)?'checked':''}><i>Pluie</i></span>
      </label>`).join('');
      const editAction = row.series_ids?.length ? `<button class="btn subtle" data-edit-series-group="${row.series_ids.join(',')}" data-court-count="${row.court_count||''}">Modifier le créneau</button>` : '';
      // Une série unique peut générer ses dates ; les séries parallèles par terrain sont déjà regroupées.
      const generateAction = row.series_ids?.length === 1 && row.court_count ? `<button class="btn subtle" data-generate-series-group="${row.series_ids[0]}">Générer les dates</button>` : '';
      const actions = editAction || generateAction ? `<div class="group-day-course-actions">${editAction}${generateAction}</div>` : '';
      return `<article class="group-day-course-card group-day-course-accent" style="--course-day-accent:var(--counter-accent);--course-day-soft:var(--counter-soft);--course-day-border:var(--counter-border)">
        <div class="group-day-course-heading"><div><span class="group-day-course-type">${audienceLabel}</span><strong>${escapeHtml(row.start_time)} – ${escapeHtml(row.end_time)}</strong></div><span class="group-day-courts">${courtsLabel}</span></div>
        <div class="group-day-course-progress"><div><strong>${row.completed} / ${row.target}</strong><span>${row.remaining} séance(s) restante(s)</span></div><i><b style="width:${pct}%"></b></i></div>
        <div class="group-day-course-meta"><span>${row.planned} à venir</span><span>${row.cancelled} annulée(s)</span><span>${row.toSchedule} à programmer</span></div>
        ${actions}
        <details class="group-rain-dates"><summary><span class="group-rain-summary-icon" aria-hidden="true">▦</span><span class="group-rain-summary-copy"><strong>Dates de la saison</strong><small>Consulter les ${(row.eligibleDates||[]).length} dates et gérer les jours de pluie</small></span><span class="group-rain-summary-count">${(row.eligibleDates||[]).length}</span><span class="group-rain-summary-chevron" aria-hidden="true">⌄</span></summary><div class="group-rain-date-list">${rainDates}</div></details>
      </article>`;
    }).join('');
    const pct = day.target ? Math.min(100,Math.round(day.completed/day.target*100)) : 0;
    return `<details class="coach-daily-counter coach-daily-counter-day-${day.weekday}">
      <summary><span class="coach-daily-day-name"><span class="coach-daily-day-icon" aria-hidden="true">${({0:"☀",1:"◷",2:"✦",3:"◈",4:"↗",5:"▦",6:"★"})[day.weekday]||"◷"}</span><span><strong>${dayLabels[day.weekday]}</strong><small>${day.courseCount} créneau(x) collectif(s)</small></span></span>
        <span class="coach-daily-day-completed"><b>${day.completed}<small> / ${day.target}</small></b><small>effectuées</small></span>
        <em><strong>${day.remaining}</strong><small>restante(s)</small></em>
        <span class="coach-daily-day-progress" aria-label="${pct}% de l’objectif atteint"><i style="width:${pct}%"></i></span>
      </summary>
      <div class="coach-daily-counter-content"><div class="group-day-total-track"><i style="width:${pct}%"></i></div>${courseCards}</div>
    </details>`;
  }).join('');
  const horizon = new Date(); horizon.setDate(horizon.getDate()+7);
  const horizonKey = horizon.toISOString().slice(0,10);
  const upcomingGroups = aggregateGroupSessions(coachGroupSessions)
    .filter(row=>row.session_date>=todayKey&&row.session_date<=horizonKey&&row.status!=='cancelled')
    .sort((a,b)=>(a.session_date+' '+a.start_time).localeCompare(b.session_date+' '+b.start_time));
  const upcomingMarkup=upcomingGroups.length?'<div class="group-upcoming-list">'+upcomingGroups.map(row=>'<article class="group-upcoming-item"><div class="group-upcoming-date"><strong>'+new Date(row.session_date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit'})+'</strong><small>'+formatShort(row.session_date)+'</small></div><div class="group-upcoming-main"><strong>'+escapeHtml(row.title||'Cours collectif')+'</strong><span>'+String(row.start_time||'').slice(0,5)+' – '+String(row.end_time||'').slice(0,5)+' · '+(row.court_count?row.court_count+' terrain'+(row.court_count>1?'s':'')+' utilisé'+(row.court_count>1?'s':''):'nombre de terrains non renseigné')+'</span></div><span class="tag '+(row.status==='completed'?'tag-green':'tag-blue')+'">'+(row.status==='completed'?'Effectué':'Prévu')+'</span></article>').join('')+'</div>':'<p class="muted">Aucun cours collectif prévu dans les 7 prochains jours.</p>';
  const weeks = getWeekProgram(groupProgram).map(week => `<details class="curriculum-week"><summary><span><b>Semaine ${week.week}</b> · ${escapeHtml(week.theme.replace(/^SEMAINE\s+\d+\s*:\s*/i,''))}</span><small>${formatShort(week.startDate)} – ${formatShort(week.endDate)}</small></summary><div class="curriculum-courts">${week.courts.map((content,index)=>`<div class="curriculum-court"><b>Terrain ${index+1}</b><p>${content?escapeHtml(content):'<span class="muted">Aucun exercice indiqué dans le fichier source.</span>'}</p></div>`).join('')}</div></details>`).join('');
  return `  <section class="panel group-daily-counter-panel"><div class="section-heading"><div><p class="eyebrow">SUIVI DE LA SAISON</p><h2>Compteurs jour par jour</h2><p class="tiny muted">Clique sur un jour pour afficher chaque cours collectif, son public, les terrains utilisés et le compteur annuel.</p></div><button class="btn primary" data-action="add-group-series">＋ Ajouter un créneau</button></div>
    <div class="group-daily-counter-totals"><article class="counter-total-completed"><span class="counter-total-icon" aria-hidden="true">✓</span><strong>${totalCompleted}</strong><span class="counter-total-label">séances effectuées</span><i class="counter-total-accent"></i></article><article class="counter-total-remaining"><span class="counter-total-icon" aria-hidden="true">◎</span><strong>${totalRemaining}</strong><span class="counter-total-label">séances restantes</span><i class="counter-total-accent"></i></article><article class="counter-total-upcoming"><span class="counter-total-icon" aria-hidden="true">◷</span><strong>${totalPlanned}</strong><span class="counter-total-label">à venir</span><i class="counter-total-accent"></i></article><article class="counter-total-cancelled"><span class="counter-total-icon" aria-hidden="true">×</span><strong>${totalCancelled}</strong><span class="counter-total-label">annulées</span><i class="counter-total-accent"></i></article></div>
    <div class="group-daily-counter-list">${dailyCards||emptyState('Aucun cours collectif enregistré','Ajoute un créneau annuel pour démarrer le suivi jour par jour.')}</div>
    <p class="tiny muted">Une séance est comptée une seule fois, même si plusieurs terrains sont utilisés. Les annulations enregistrées sont déduites. Les terrains manquants restent signalés comme non renseignés plutôt que d’être estimés.</p>
  </section>
  <details class="group-info-accordion">
    <summary><span class="group-accordion-icon">▤</span><span class="group-accordion-copy"><b>Programmation annuelle</b><small>Les 30 semaines et le détail des trois terrains</small></span><span class="group-accordion-count">30 semaines</span><span class="group-accordion-chevron">⌄</span></summary>
    <div class="group-accordion-content">
      <section class="panel"><div class="section-heading"><div><p class="eyebrow">PROGRAMME PÉDAGOGIQUE SOURCE</p><h2>Les 30 semaines d'entraînement</h2></div><span class="tag">Cours de l'année.xlsx</span></div><p class="tiny muted">Les consignes sont reprises du classeur d'origine. Les semaines MATCH sans exercice détaillé restent volontairement vides.</p><div class="curriculum-list">${weeks}</div></section>
    </div>
  </details>
`;
}


function playerSessionProgressChart() {
  const sectors = [
    { label:'Technique', key:'technical_score', color:'#43d4f2' },
    { label:'Physique', key:'physical_score', color:'#66e0ad' },
    { label:'Tactique', key:'tactical_score', color:'#a78bfa' },
    { label:'Mental', key:'mental_score', color:'#ffb36e' }
  ];
  const sessionsById = new Map((state.sessions||[]).map(row=>[row.id,row]));
  const reports = [...(state.evaluations||[])]
    .filter(report=>sectors.some(sector=>report[sector.key]!==null&&report[sector.key]!==undefined&&report[sector.key]!==''&&Number.isFinite(Number(report[sector.key]))&&Number(report[sector.key])>=0&&Number(report[sector.key])<=20))
    .sort((a,b)=>String(a.evaluated_at||a.created_at||'').localeCompare(String(b.evaluated_at||b.created_at||'')));
  if (!reports.length) return '<section class="panel player-session-progress-chart"><div class="section-heading"><div><p class="eyebrow">PROGRESSION LIÉE AUX SÉANCES</p><h3>Évolution de mes quatre indicateurs</h3><p class="tiny muted">Chaque couleur correspond à un indicateur.</p></div></div><p class="chart-empty">Les courbes apparaîtront dès que ton coach aura enregistré un premier bilan.</p></section>';
  const coachGroups = new Map();
  reports.forEach(report=>{
    const coachId=report.coach_id||report.created_by||report.coach_user_id||'coach-inconnu';
    if(!coachGroups.has(coachId))coachGroups.set(coachId,[]);
    coachGroups.get(coachId).push(report);
  });
  const coachName = id => {
    const coach=[...(state.playerCoaches||[]),...(state.playerCoachHistory||[])].find(row=>row.id===id);
    return coach?([coach.first_name,coach.last_name].filter(Boolean).join(' ')||coach.email||'Coach'):'Coach';
  };
  const charts=[...coachGroups.entries()].map(([coachId,rows])=>{
    const xFor=index=>rows.length===1?160:18+index*284/(rows.length-1);
    const yFor=value=>112-Math.max(0,Math.min(20,Number(value)))*5;
    const series=sectors.map(sector=>{
      const points=rows.map((report,index)=>{
        const value=report[sector.key];
        return value===null||value===undefined||value===''||!Number.isFinite(Number(value))?null:{x:xFor(index),y:yFor(value),report};
      }).filter(Boolean);
      const line=points.length>1?'<polyline points="'+points.map(point=>point.x+','+point.y).join(' ')+'" fill="none" stroke="'+sector.color+'" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>':'';
      const dots=points.map(point=>'<circle cx="'+point.x+'" cy="'+point.y+'" r="4" fill="'+sector.color+'" stroke="#f4f8ff" stroke-width="1.4"><title>'+sector.label+' · '+formatDate(point.report.evaluated_at||point.report.created_at)+' · '+escapeHtml(sessionsById.get(point.report.session_id)?.theme||'Bilan')+'</title></circle>').join('');
      return {sector,line,dots};
    });
    const grid='<line x1="14" y1="12" x2="306" y2="12"/><line x1="14" y1="62" x2="306" y2="62"/><line x1="14" y1="112" x2="306" y2="112"/>';
    const dates=rows.map(report=>'<span>'+formatDate(report.evaluated_at||report.created_at,{day:'2-digit',month:'short'})+'</span>').join('');
    const legend=series.map(item=>'<span class="player-four-sector-legend-item"><i style="background:'+item.sector.color+'"></i>'+item.sector.label+'</span>').join('');
    return '<section class="player-four-sector-coach"><div class="section-heading"><div><p class="eyebrow">SUIVI INDIVIDUEL</p><h4>'+escapeHtml(coachName(coachId))+'</h4></div><span class="tag">'+rows.length+' bilan'+(rows.length>1?'s':'')+'</span></div><div class="player-four-sector-legend">'+legend+'</div><svg class="player-session-progress-svg player-four-sector-svg" viewBox="0 0 320 130" role="img" aria-label="Évolution des quatre indicateurs">'+grid+series.map(item=>item.line+item.dots).join('')+'</svg><div class="player-session-progress-labels">'+dates+'</div><p class="tiny muted">Chaque point correspond à un bilan. Les indicateurs sans donnée ne sont pas représentés.</p></section>';
  }).join('');
  return '<section class="panel player-session-progress-chart"><div class="section-heading"><div><p class="eyebrow">PROGRESSION LIÉE AUX SÉANCES</p><h3>Évolution de mes quatre indicateurs</h3></div></div>'+charts+'<p class="tiny muted">Les suivis de chaque coach restent présentés séparément. Les bilans sont affichés dans l’ordre chronologique.</p></section>';
}


function playerSessionBilanMarkup(session) {
  const reports = (state.evaluations || []).filter(report => report.session_id === session.id)
    .sort((a,b)=>String(b.evaluated_at||b.created_at||'').localeCompare(String(a.evaluated_at||a.created_at||'')));
  if (!reports.length) return '<details class="player-session-bilan"><summary><span>Voir le bilan de cette séance</span><b>0 bilan</b><i>⌄</i></summary><div class="player-session-bilan-content"><div class="player-session-no-bilan">Aucun bilan n’a encore été associé à cette séance. Il apparaîtra ici dès que le coach l’aura enregistré.</div></div></details>';
  const reportCards = reports.map((report,index) => {
    
    const coach = [report.coach_first_name,report.coach_last_name].filter(Boolean).join(' ') || [...(state.playerCoaches||[]),...(state.playerCoachHistory||[])].find(row=>row.id===(report.coach_id||report.created_by))?.first_name || 'Coach';
    const criteria = (state.evaluationCriteria||[]).filter(row=>row.evaluation_id===report.id);
    const themes = [...new Map(criteria.map(row=>{
      const main=String(row.main_theme||'').trim();
      const sub=String(row.subtheme||'').trim();
      const label=[main,sub].filter(Boolean).join(' · ');
      return [label,label];
    }).filter(([key])=>key)).values()];
    const themeMarkup=themes.length
      ?'<div class="player-bilan-worked-theme"><b>Thème travaillé</b><span>'+themes.map(escapeHtml).join(' · ')+'</span></div>'
      :'<div class="player-bilan-worked-theme"><b>Thème travaillé</b><span>'+escapeHtml(session.theme||'Séance de tennis')+'</span></div>';
    const gestures=criteria.map(row=>'<span class="journal-tag '+(row.criterion_type==='positive'?'positive':'improvement')+'">'+(row.criterion_type==='positive'?'✓':'↗')+' '+escapeHtml(row.criterion)+'</span>').join('');
    const tags=gestures?'<div class="player-bilan-gestures"><b>Gestes et observations travaillés</b><div class="journal-criteria">'+gestures+'</div></div>':'<p class="tiny muted">Aucun geste précis n’a été sélectionné dans ce bilan.</p>';
    const scores = [['Technique',report.technical_score,'#43d4f2'],['Physique',report.physical_score,'#66e0ad'],['Tactique',report.tactical_score,'#a78bfa'],['Mental',report.mental_score,'#ffb36e']]
      .filter(([,value])=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value)))
      .map(([label,value,color])=>'<div class="player-bilan-indicator"><div class="player-bilan-indicator-head"><b>'+label+'</b></div><div class="player-bilan-indicator-track" role="img" aria-label="Progression '+label+'"><span style="width:'+Math.max(0,Math.min(100,Number(value)/20*100))+'%;--indicator-color:'+color+'"></span></div></div>').join('');
    return '<article class="player-session-bilan-card"><div class="player-session-bilan-meta"><strong>Bilan '+(reports.length>1?'#'+(index+1):'de la séance')+'</strong><span>Thème : '+escapeHtml(session.theme||'Séance de tennis')+'</span><span>'+formatDate(report.evaluated_at||report.created_at,{day:'2-digit',month:'long',year:'numeric'})+'</span><span>'+escapeHtml(coach)+'</span></div>'+themeMarkup+(report.player_visible_comment?'<div class="session-detail-block"><b>Commentaire du coach</b><p>'+escapeHtml(report.player_visible_comment)+'</p></div>':'')+(scores?'<div class="player-bilan-indicators">'+scores+'</div>':'')+''+tags+'</article>';
  }).join('');
  return '<details class="player-session-bilan"><summary><span>Voir le bilan de cette séance</span><b>'+reports.length+' bilan'+(reports.length>1?'s':'')+'</b><i>⌄</i></summary><div class="player-session-bilan-content">'+reportCards+'</div></details>';
}

function sessionsPage(isCoach) {
  const sessions = [...(state.sessions || [])].sort((a,b) => String(b.session_date || '').localeCompare(String(a.session_date || '')) || String(b.session_time || '').localeCompare(String(a.session_time || '')));
  const favorites = sessions.filter(row => (state.favoriteSessionIds || []).includes(row.id));
  const preparedSessions = sessions;
  const normalizePreparedTheme = value => String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
  const preparedCategories = [
    {label:'Coup droit', keys:['coupdroit'], icon:'🎾', accent:'#55dda7', soft:'rgba(85,221,167,.15)'},
    {label:'Revers', keys:['revers'], icon:'⚡', accent:'#55baff', soft:'rgba(85,186,255,.15)'},
    {label:'Volée', keys:['volee'], icon:'✦', accent:'#b58aff', soft:'rgba(181,138,255,.16)'},
    {label:'Service', keys:['service'], icon:'🚀', accent:'#ffb45e', soft:'rgba(255,180,94,.16)'},
    // Codes historiques enregistrés dans training_sessions avant la normalisation des thèmes.
    {label:'Déplacement', keys:['deplacement','jeudejambesdeplacements','jeudejambesdeplacement','jlj'], icon:'👟', accent:'#42d6e8', soft:'rgba(66,214,232,.15)'},
    {label:'Défense', keys:['defense','defe'], icon:'🛡️', accent:'#ff7d8f', soft:'rgba(255,125,143,.15)'},
    {label:'Mental', keys:['mental'], icon:'🧠', accent:'#f28bd1', soft:'rgba(242,139,209,.15)'}
  ];
  const preparedGroups = preparedCategories.map(category => ({
    ...category,
    rows: preparedSessions.filter(row => category.keys.includes(normalizePreparedTheme(row.theme)))
  }));
  const categorizedIds = new Set(preparedGroups.flatMap(group => group.rows.map(row => row.id)));
  const otherSessions = preparedSessions.filter(row => !categorizedIds.has(row.id));
  const preparedMarkup = preparedGroups.map((group,index) => { const pct=preparedSessions.length?Math.round(group.rows.length/preparedSessions.length*100):0; return `<details class="prepared-session-theme" style="--theme-accent:${group.accent};--theme-soft:${group.soft}" ${index===0?'open':''}><summary><span class="prepared-theme-icon" aria-hidden="true">${group.icon}</span><span class="prepared-theme-copy"><b>${group.label}</b><small>${group.rows.length} séance${group.rows.length>1?'s':''} · ouvrir la rubrique</small><i class="prepared-theme-track"><i style="width:${pct}%"></i></i></span><em>${group.rows.length}</em><i class="prepared-theme-chevron">⌄</i></summary><div class="sessions-list">${group.rows.map(row=>sessionCard(row,isCoach)).join('') || emptyState('Aucune séance dans cette rubrique','Les séances seront classées ici automatiquement selon leur thème.')}</div></details>`; }).join('') + `<details class="prepared-session-theme prepared-theme-other" style="--theme-accent:#f0cb69;--theme-soft:rgba(240,203,105,.15)"><summary><span class="prepared-theme-icon" aria-hidden="true">✧</span><span class="prepared-theme-copy"><b>Autres thèmes</b><small>${otherSessions.length} séance${otherSessions.length>1?'s':''} · autres contenus enregistrés</small><i class="prepared-theme-track"><i style="width:${preparedSessions.length?Math.round(otherSessions.length/preparedSessions.length*100):0}%"></i></i></span><em>${otherSessions.length}</em><i class="prepared-theme-chevron">⌄</i></summary><div class="sessions-list">${otherSessions.map(row=>sessionCard(row,isCoach)).join('') || emptyState('Aucune autre séance','Les séances ne correspondant pas aux six thèmes principaux apparaîtront ici.')}</div></details>`;
  const privateLibrary = (state.library || []).filter(item => item.category === 'particulier').sort((a,b)=>String(a.title||'').localeCompare(String(b.title||''),'fr'));
  const themes = [...new Set(sessions.map(row=>String(row.theme||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  const playerHistories = (state.players || []).map(player => ({player, rows:sessions.filter(row=>row.player_id===player.id)})).filter(item=>item.rows.length);
  const libraryCards = privateLibrary.map(item => {
    const parts=[['Objectif',item.objective],['Matériel',item.equipment],['Mise en place',item.setup],['Consignes',item.instructions],['Rotations',item.rotations],['Variantes',item.variations]].filter(([,v])=>String(v||'').trim());
    return `<article class="session-library-card"><div class="session-library-head"><div><strong>${escapeHtml(item.title||'Séance sans titre')}</strong><span>${escapeHtml(item.theme||'Sans thème')} · ${escapeHtml(item.level||'Tous niveaux')}${item.duration_minutes?' · '+Number(item.duration_minutes)+' min':''}</span></div><button class="btn subtle" data-edit-library="${escapeHtml(item.id)}">Modifier</button></div>${item.objective?`<p>${escapeHtml(item.objective)}</p>`:''}<details class="session-card-details"><summary>Consulter le contenu pédagogique <span>⌄</span></summary><div class="session-card-detail-content">${parts.map(([label,value])=>`<div class="session-detail-block"><b>${label}</b><p>${escapeHtml(value)}</p></div>`).join('')||'<p class="tiny muted">Aucun détail renseigné.</p>'}</div></details></article>`;
  }).join('');
  const stats = `<div class="session-overview-stats"><div class="session-stat-recorded"><span class="session-stat-icon" aria-hidden="true">▤</span><strong>${sessions.length}</strong><span>Séances enregistrées</span><i></i></div><div class="session-stat-favorites"><span class="session-stat-icon" aria-hidden="true">★</span><strong>${favorites.length}</strong><span>Favoris</span><i></i></div><div class="session-stat-players"><span class="session-stat-icon" aria-hidden="true">♙</span><strong>${playerHistories.length}</strong><span>Joueurs suivis</span><i></i></div><div class="session-stat-themes"><span class="session-stat-icon" aria-hidden="true">✦</span><strong>${themes.length}</strong><span>Thèmes travaillés</span><i></i></div></div>`;
  const playerEvaluations=[...(state.evaluations||[])].sort((a,b)=>String(b.evaluated_at||b.created_at||'').localeCompare(String(a.evaluated_at||a.created_at||'')));
  const linkedEvaluationIds=new Set(sessions.flatMap(session=>playerEvaluations.filter(report=>report.session_id===session.id).map(report=>report.id)));
  const standaloneEvaluations=playerEvaluations.filter(report=>!report.session_id||!sessions.some(session=>session.id===report.session_id));
  const playerSessionMarkup=sessions.length
    ?'<div class="sessions-list player-session-compact-list">'+sessions.map(row=>{
      const theme=String(row.theme||'Séance de tennis');
      const normalized=theme.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
      const themeIcon=normalized.includes('service')?'🚀':normalized.includes('revers')?'⚡':normalized.includes('volée')||normalized.includes('volee')?'✦':normalized.includes('défense')||normalized.includes('defe')?'🛡️':normalized.includes('déplacement')||normalized.includes('deplacement')?'👟':normalized.includes('mental')?'🧠':'🎾';
      const statusRaw=String(row.status||'Enregistrée');
      const statusKey=statusRaw.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
      const statusClass=statusKey.includes('annul')||statusKey.includes('cancel')?'is-cancelled':statusKey.includes('term')||statusKey.includes('done')?'is-completed':'is-scheduled';
      const statusLabel=statusClass==='is-cancelled'?'Annulée':statusClass==='is-completed'?'Terminée':'Programmée';
      return '<details class="player-session-accordion '+statusClass+'"><summary class="player-session-accordion-trigger"><span class="player-session-accordion-date"><b>'+formatDate(row.session_date,{day:'2-digit'})+'</b><small>'+formatDate(row.session_date,{month:'short'})+'</small><i>'+formatTime(row.session_time)+'</i></span><span class="player-session-accordion-icon" aria-hidden="true">'+themeIcon+'</span><span class="player-session-accordion-main"><strong>'+escapeHtml(theme)+'</strong><small><span class="player-session-status '+statusClass+'">'+statusLabel+'</span><span>'+(Number(row.duration_minutes)||60)+' min</span></small></span><span class="player-session-accordion-open"><b>Voir</b><i aria-hidden="true">⌄</i></span></summary><div class="player-session-accordion-content">'+sessionCard(row,false,{includeEvaluations:false})+playerSessionBilanMarkup(row)+'</div></details>';
    }).join('')+'</div>'
    :emptyState('Aucune séance enregistrée','Les séances ajoutées par tes coachs apparaîtront ici avec leur bilan lorsqu’il est associé.');
  const standaloneReportMarkup=standaloneEvaluations.length
    ?'<section class="player-session-reports"><div class="section-heading"><div><p class="eyebrow">BILANS COMPLÉMENTAIRES</p><h3>Bilans non rattachés à une séance</h3><p class="tiny muted">Ils restent visibles ici même si aucun lien direct avec une séance n’a été enregistré.</p></div><span class="tag">'+standaloneEvaluations.length+'</span></div><div class="sessions-list">'+standaloneEvaluations.map(report=>{
      
      const coach=[report.coach_first_name,report.coach_last_name].filter(Boolean).join(' ')||[...(state.playerCoaches||[]),...(state.playerCoachHistory||[])].find(row=>row.id===(report.coach_id||report.created_by))?.first_name||'Coach';
      const criteriaRows=(state.evaluationCriteria||[]).filter(row=>row.evaluation_id===report.id);
      const tags=criteriaRows.map(row=>'<span class="journal-tag '+(row.criterion_type==='positive'?'positive':'improvement')+'">'+(row.criterion_type==='positive'?'✓':'↗')+' '+escapeHtml(row.criterion)+'</span>').join('');
      return '<article class="session-card player-session-report-card"><div class="session-card-top"><div class="session-date-badge"><strong>'+formatDate(report.evaluated_at||report.created_at,{day:'2-digit',month:'short'})+'</strong><small>Bilan</small></div><div class="session-card-main"><strong class="session-player-name">Bilan de progression</strong><span class="session-theme">Coach : '+escapeHtml(coach)+'</span></div></div>'+(report.player_visible_comment?'<div class="session-detail-block"><b>Commentaire du coach</b><p>'+escapeHtml(report.player_visible_comment)+'</p></div>':'')+(tags?'<div class="journal-criteria">'+tags+'</div>':'')+'<div class="player-bilan-indicators">'+[['Technique',report.technical_score,'#43d4f2'],['Physique',report.physical_score,'#66e0ad'],['Tactique',report.tactical_score,'#a78bfa'],['Mental',report.mental_score,'#ffb36e']].filter(([,v])=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))).map(([label,value,color])=>'<div class="player-bilan-indicator"><div class="player-bilan-indicator-head"><b>'+label+'</b></div><div class="player-bilan-indicator-track" role="img" aria-label="Progression '+label+'"><span style="width:'+Math.max(0,Math.min(100,Number(value)/20*100))+'%;--indicator-color:'+color+'"></span></div></div>').join('')+'</div></article>';
    }).join('')+'</div></section>'
    :'';

  return `<section class="panel sessions-page-panel">
    <div class="section-heading session-page-heading"><div><p class="eyebrow">SUIVI DES SÉANCES</p><h2>${isCoach?'Toutes les séances':'Mes séances et bilans'}</h2></div>${isCoach?'<button class="btn primary session-compose-button" data-action="generate-session"><span aria-hidden="true">✦</span> Composer une séance <span class="session-compose-arrow" aria-hidden="true">→</span></button>':''}</div>
    ${isCoach?`<label class="session-search-wrap"><span>⌕</span><input id="session-search" type="search" placeholder="Rechercher un joueur, un thème…" autocomplete="off"><small>Recherche dans les noms et les contenus</small></label>`:''}
    ${isCoach?stats:''}
    ${!isCoach?`<section class="player-progression-top">${playerSessionProgressChart()}</section><section class="player-session-history-panel"><div class="section-heading"><div><p class="eyebrow">HISTORIQUE DES SÉANCES</p><h3>Mes séances</h3></div></div>${playerSessionMarkup}${standaloneReportMarkup}</section>`:''}:''}
    ${isCoach?`<section class="prepared-sessions-panel"><div class="prepared-sessions-heading"><div><p class="eyebrow">✦ BIBLIOTHÈQUE DU COACH</p><h3>Mes séances enregistrées</h3><p>Retrouve tes séances par famille de jeu. Chaque thème possède sa propre couleur pour naviguer plus vite.</p></div><span class="prepared-sessions-total"><strong>${preparedSessions.length}</strong><small>séances</small></span></div><div class="prepared-library-summary"><span>Progression de ta bibliothèque</span><div><i style="width:${preparedSessions.length?100:0}%"></i></div><b>${preparedGroups.filter(group=>group.rows.length>0).length+(otherSessions.length?1:0)} thèmes actifs</b></div><div class="prepared-session-themes">${preparedMarkup || emptyState('Aucune séance préparée','Compose une séance puis enregistre-la pour la retrouver ici.')}</div></section>`:''}
    <div class="session-library-sections">
      ${isCoach?`<details class="session-hub-section"><summary><span class="session-hub-icon">★</span><span><b>Mes favoris</b><small>Les séances que tu souhaites retrouver rapidement</small></span><em>${favorites.length}</em><i>⌄</i></summary><div class="session-hub-content"><div class="sessions-list">${favorites.map(row=>sessionCard(row,isCoach)).join('')||emptyState('Aucun favori pour le moment','Utilise ☆ Favoris sur une carte pour enregistrer une séance.')}</div></div></details>`:''}
      ${isCoach?`<details class="session-hub-section"><summary><span class="session-hub-icon">♙</span><span><b>Historique par joueur</b><small>Retrouver le parcours individuel de chaque joueur</small></span><em>${playerHistories.length}</em><i>⌄</i></summary><div class="session-hub-content">${playerHistories.map(({player,rows})=>`<details class="session-player-history player-color-linked" style="--player-accent:${playerAccent(player.id)}" data-player-id="${escapeHtml(player.id)}"><summary><span><b>${escapeHtml([player.first_name,player.last_name].filter(Boolean).join(' '))}</b><small>${rows.length} séance${rows.length>1?'s':''} · ${rows[0]?.theme?escapeHtml(rows[0].theme):'Historique'}</small></span><i>⌄</i></summary><div class="sessions-list">${rows.map(row=>sessionCard(row,isCoach)).join('')}</div><a class="session-player-profile-link" href="#" data-player-sheet="${escapeHtml(player.id)}">Ouvrir la fiche joueur ↗</a></details>`).join('')||emptyState('Aucun historique disponible','Les joueurs apparaîtront après leur première séance.')}</div></details>`:''}
    </div>
    ${isCoach?'<p class="tiny muted session-search-empty" id="session-search-empty" hidden>Aucune séance ne correspond à cette recherche.</p>':''}
  </section>`;
}

function radarChart(report){
  if(!report)return '<p class="tiny muted">Le radar apparaîtra après le premier bilan.</p>';
  const {axes,center,radius}=radarPoints(report,360);
  const angle=i=>-Math.PI/2+i*Math.PI/2;
  const colors=['#00d9ff','#b58aff','#42f59b','#ff963d'];
  const pointFor=(value,i)=>{const d=value===null||value===undefined||value===''?0:Math.max(0,Math.min(20,Number(value)))/20*radius;return {x:center+Math.cos(angle(i))*d,y:center+Math.sin(angle(i))*d};};
  const outer=axes.map((_,i)=>({x:center+Math.cos(angle(i))*radius,y:center+Math.sin(angle(i))*radius}));
  const sectors=axes.map((_,i)=>`<polygon class="radar-sector" fill="${colors[i]}" points="${center},${center} ${outer[i].x},${outer[i].y} ${outer[(i+1)%4].x},${outer[(i+1)%4].y}"/>`).join('');
  const rings=[.2,.4,.6,.8,1].map((f,level)=>{const pts=Array.from({length:4},(_,i)=>`${center+Math.cos(angle(i))*radius*f},${center+Math.sin(angle(i))*radius*f}`).join(' ');return `<polygon class="radar-grid radar-grid-${level+1}" points="${pts}"/>`;}).join('');
  const spokes=axes.map((_,i)=>`<line class="radar-spoke radar-spoke-domain" stroke="${colors[i]}" x1="${center}" y1="${center}" x2="${outer[i].x}" y2="${outer[i].y}"/>`).join('');
  const complete=axes.every(([,value])=>value!==null&&value!==undefined&&value!=='');
  const polygon=complete?axes.map(([,value],i)=>{const p=pointFor(value,i);return `${p.x},${p.y}`;}).join(' '):'';
  const segments=complete?axes.map(([,value],i)=>{const p1=pointFor(value,i),p2=pointFor(axes[(i+1)%4][1],(i+1)%4);return `<line class="radar-color-segment" stroke="${colors[i]}" x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"/>`;}).join(''):'';
  const points=axes.map(([,value],i)=>{if(value===null||value===undefined||value==='')return '';const p=pointFor(value,i);return `<circle class="radar-point radar-domain-point" fill="${colors[i]}" cx="${p.x}" cy="${p.y}" r="7"/>`;}).join('');
  const labels=axes.map(([label],i)=>{const p={x:center+Math.cos(angle(i))*(radius+27),y:center+Math.sin(angle(i))*(radius+27)};const anchor=i===1?'start':i===3?'end':'middle';return `<text class="radar-label radar-domain-label" fill="${colors[i]}" text-anchor="${anchor}" x="${p.x}" y="${p.y+5}">${label}</text>`;}).join('');
  const val=axes.map(([label,value],i)=>`<span class="radar-value-card radar-value-${i}" style="--radar-domain-color:${colors[i]}"><i></i><b>${label}</b><strong>${value===null||value===undefined||value===''?'—':`${value}<small>/20</small>`}</strong></span>`).join('');
  return `<div class="radar-wrap radar-premium radar-colorful"><svg viewBox="0 0 360 360" role="img" aria-label="Toile d'araignée colorée des quatre compétences"><defs><linearGradient id="reportRadarFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#00d9ff" stop-opacity=".62"/><stop offset="35%" stop-color="#b58aff" stop-opacity=".52"/><stop offset="70%" stop-color="#42f59b" stop-opacity=".50"/><stop offset="100%" stop-color="#ff963d" stop-opacity=".58"/></linearGradient></defs>${sectors}${rings}${spokes}${complete?`<polygon class="radar-area" fill="url(#reportRadarFill)" points="${polygon}"/>`:''}${segments}${points}${labels}<circle class="radar-center" cx="${center}" cy="${center}" r="5"/></svg><div class="radar-values">${val}</div></div>${complete?'':'<p class="tiny muted radar-note">La toile se complète au fur et à mesure des secteurs évalués.</p>'}`;
}

function reportsPage(isCoach) {
  if (!isCoach) return playerProgressPage();
  const cards = state.players.map(player => {
    const reports = state.evaluations.filter(row => row.player_id === player.id);
    const recentDays = selectRecentObservationDays(reports, 3);
    const reportIds = new Set(reports.map(row => row.id));
    const recentReportIds = new Set(recentDays.flatMap(day => day.rows.map(row => row.id)));
    const dateByEvaluation = new Map(recentDays.flatMap(day => day.rows.map(row => [row.id, day.date])));
    const criteria = state.evaluationCriteria.filter(row => reportIds.has(row.evaluation_id));
    const recentCriteria = criteria.filter(row => recentReportIds.has(row.evaluation_id))
      .map(row => ({ ...row, observation_date: dateByEvaluation.get(row.evaluation_id) }));
    const unlocked = state.achievements.filter(row => row.player_id === player.id).map(row => row.criterion);
    const active = state.challenges.find(row => row.player_id === player.id && row.status === 'active');
    const recommendation = active || recentDays.length < 3 ? null : recommendChallenge(recentCriteria, state.achievements.filter(row=>row.player_id===player.id).map(row=>row.criterion_id));
    const earned = countDistinctValidations(criteria).filter(row => unlocked.includes(row.criterion));
    return `<article class="progress-player-card player-color-linked" style="--player-accent:${playerAccent(player.id)}" data-player-id="${escapeHtml(player.id)}">
      <div class="progress-player-head"><div class="player-avatar">${escapeHtml((player.first_name||'?').slice(0,1))}${escapeHtml((player.last_name||'').slice(0,1))}</div><div class="list-main"><strong>${escapeHtml(player.first_name)} ${escapeHtml(player.last_name)}</strong><span>${reports.length} bilan(s) · ${state.sessions.filter(s=>s.player_id===player.id).length} séance(s)</span></div><span class="tag tag-purple">${unlocked.length} réussite(s)</span><span class="tag">${(state.videoCorrectionFollowups||[]).filter(f=>f.player_id===player.id&&f.status==='verified').length} correction(s) vérifiée(s)</span><button class="btn subtle" data-player-sheet="${player.id}">Ouvrir la fiche</button></div>
      ${active ? `<div class="challenge-strip"><b>Défi en cours</b><span>${escapeHtml(active.criterion)}</span><small>${escapeHtml(active.objective)}${active.target_value!==null?` · Objectif : ${escapeHtml(String(active.target_value))}`:''}</small></div>` : recommendation ? `<div class="challenge-strip suggested"><b>Priorité repérée</b><span>${escapeHtml(recommendation.criterion)}</span><small>Retrouvé ${recommendation.occurrences} fois dans les critères à améliorer.</small><button class="btn subtle" data-create-challenge="${player.id}" data-criterion="${escapeHtml(recommendation.criterion)}" data-criterion-id="${escapeHtml(recommendation.criterion_id||'')}">Créer un défi mesurable</button></div>` : `<p class="tiny muted">Aucun défi à proposer pour le moment. La suggestion apparaît après trois journées d’observation distinctes avec des bilans détaillés.</p>`}
      <div class="progress-mini-stats"><span><strong>${reports.length}</strong> bilans</span><span><strong>${unlocked.length}</strong> réussites débloquées</span><span><strong>${criteria.filter(c=>c.criterion_type==='improvement').length}</strong> points à travailler recensés</span></div>
      <div class="report-radar-grid">${[...reports].sort((a,b)=>String(b.evaluated_at||b.created_at).localeCompare(String(a.evaluated_at||a.created_at))).slice(0,2).map(report=>`<div class="report-radar-item"><small>${formatDate(report.evaluated_at||report.created_at,{day:'2-digit',month:'short',year:'numeric'})}</small>${radarChart(report)}</div>`).join('')||'<p class="tiny muted">Les radars apparaîtront après les premiers bilans notés.</p>'}</div>
    </article>`;
  }).join('');
  return `<section class="panel"><div class="section-heading"><div><p class="eyebrow">SUIVI INDIVIDUEL</p><h2>Progression de l’effectif</h2></div><button class="btn primary" data-action="new-evaluation">＋ Nouveau bilan</button></div><p class="tiny muted">Les priorités sont calculées à partir des critères « À améliorer » saisis dans les bilans. Un défi actif reste prioritaire jusqu’à sa clôture.</p><div class="progress-player-list">${cards || emptyState('Aucun joueur','Ajoute des joueurs à ton effectif pour suivre leur progression.')}</div></section>`;
}

function playerProgressPage() {
  const totalMinutes = state.sessions.reduce((sum, row) => sum + Number(row.duration_minutes || 0), 0);
  const criteria = state.evaluationCriteria || [];
  const positiveCount = criteria.filter(row => row.criterion_type === 'positive').length;
  const improvementCount = criteria.filter(row => row.criterion_type === 'improvement').length;
  const achievements = state.achievements;
  const coachName = id => {
    const coach = [...(state.playerCoaches||[]),...(state.playerCoachHistory||[])].find(row => row.id === id);
    return coach ? ([coach.first_name, coach.last_name].filter(Boolean).join(' ') || coach.email || 'Coach') : 'Coach';
  };
  const themeCounts = new Map();
  for (const row of criteria) themeCounts.set(row.main_theme || row.subtheme || 'Autres', (themeCounts.get(row.main_theme || row.subtheme || 'Autres') || 0) + 1);
  const themeRows = [...themeCounts.entries()].sort((a,b)=>b[1]-a[1]);
  const reports = [...state.evaluations].sort((a,b)=>String(a.evaluated_at||a.created_at).localeCompare(String(b.evaluated_at||b.created_at)));
  const sectorDefinitions = [
    { label: 'Technique', key: 'technical_score', color: '#43d4f2' },
    { label: 'Tactique', key: 'tactical_score', color: '#a78bfa' },
    { label: 'Physique', key: 'physical_score', color: '#66e0ad' },
    { label: 'Mental', key: 'mental_score', color: '#ffb36e' }
  ];
  const reportsByCoach = new Map();
  reports.forEach(report => {
    const coachId = report.coach_id || report.created_by || report.coach_user_id || 'coach-inconnu';
    if (!reportsByCoach.has(coachId)) reportsByCoach.set(coachId, []);
    reportsByCoach.get(coachId).push(report);
  });
  const sectorCards = [...reportsByCoach.entries()].map(([coachId, coachReports]) => {
    const cards = sectorDefinitions.map(sector => {
      const values = aggregateDailyScores(coachReports, sector.key);
      const first = values[0]?.value;
      const latest = values.at(-1)?.value;
      const delta = values.length > 1 ? latest - first : null;
      const points = values.map((point,index) => {
        const x = values.length === 1 ? 120 : 9 + index * 222 / (values.length - 1);
        const y = 65 - point.value * 2.8;
        return { x, y, point };
      });
      const line = points.length > 1 ? `<polyline points="${points.map(p=>`${p.x},${p.y}`).join(' ')}" fill="none" stroke="${sector.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : '';
      const dots = points.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="4" fill="${sector.color}" stroke="#eaf8ff" stroke-width="1.5"><title>${p.point.value.toFixed(1).replace('.',',')}/20 · ${formatDate(p.point.date)} · ${p.point.reportCount} bilan(s)</title></circle>`).join('');
      const deltaMarkup = delta === null ? '<span class="sector-delta neutral">Un seul bilan</span>' : `<span class="sector-delta ${delta>0?'up':delta<0?'down':'neutral'}">${delta>0?'↗':delta<0?'↘':'→'} ${delta>0?'+':''}${delta.toFixed(1).replace('.',',')} pts</span>`;
      return `<article class="sector-evolution-card">
        <div class="sector-evolution-top"><div><span class="sector-color-dot" style="--sector-color:${sector.color}"></span><strong>${sector.label}</strong></div>${deltaMarkup}</div>
        ${values.length ? `<svg viewBox="0 0 240 76" role="img" aria-label="Évolution ${sector.label.toLowerCase()} : ${values.length} bilan(s)"><line x1="8" y1="9" x2="232" y2="9" class="sector-evolution-grid"/><line x1="8" y1="37" x2="232" y2="37" class="sector-evolution-grid"/><line x1="8" y1="65" x2="232" y2="65" class="sector-evolution-grid"/>${line}${dots}</svg><div class="sector-evolution-values"><span>Départ <b>${first.toFixed(1).replace('.',',')}/20</b></span><span>Dernier <b>${latest.toFixed(1).replace('.',',')}/20</b></span></div><small>${values.length} journée(s) notée(s)</small>` : '<p class="sector-evolution-empty">Pas encore de note</p>'}
      </article>`;
    }).join('');
    return `<section class="coach-evolution-block"><div class="coach-evolution-heading"><div><p class="eyebrow">SUIVI INDIVIDUEL</p><h3>${escapeHtml(coachName(coachId))}</h3></div><span class="tag">${coachReports.length} bilan(s)</span></div><div class="sector-evolution-grid">${cards}</div></section>`;
  }).join('');
  const scoreChart = sectorCards ? `<div class="player-sector-evolution"><p class="evolution-intro">Chaque point représente la moyenne des bilans de la journée pour un secteur. Les courbes restent séparées par coach et les journées avec plusieurs bilans ne pèsent pas davantage.</p>${sectorCards}</div>` : '<p class="chart-empty">Les courbes apparaîtront dès que tes bilans contiendront des notes sur 20.</p>';
  const historyEvents = [
    ...reports.map(report=>({type:'evaluation',date:report.evaluated_at||report.created_at,report})),
    ...state.sessions.map(session=>({type:'session',date:session.session_date,session})),
    ...achievements.map(item=>({type:'achievement',date:item.unlocked_at,item})),
    ...state.challenges.filter(item=>item.status==='completed').map(item=>({type:'challenge',date:item.completed_at||item.updated_at||item.created_at,item})),
    ...(state.videoAnalyses||[]).filter(item=>item.player_id===state.user?.id&&item.shared_with_player===true).map(item=>({type:'video',date:item.analyzed_at||item.created_at,item}))
  ].filter(event=>event.date).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const historyMarkup = historyEvents.map(event=>{
    if(event.type==='evaluation'){ const report=event.report; const rows=criteria.filter(c=>c.evaluation_id===report.id); const themes=[...new Set(rows.map(c=>c.main_theme).filter(Boolean))]; const author=[report.coach_first_name,report.coach_last_name].filter(Boolean).join(' ')||coachName(report.created_by); return `<article class="journey-event journey-evaluation"><span class="journey-marker">↗</span><div class="journey-event-body"><div class="journal-date">${formatDate(event.date,{day:'2-digit',month:'long',year:'numeric'})} · ${escapeHtml(author)}</div><h3>Bilan de progression</h3><p>${themes.length?`Thèmes : ${themes.map(escapeHtml).join(' · ')}`:'Bilan enregistré'}</p>${radarChart(report)}<div class="journal-criteria">${rows.map(c=>`<span class="journal-tag ${c.criterion_type==='positive'?'positive':'improvement'}">${c.criterion_type==='positive'?'✓':'↗'} ${escapeHtml(c.criterion)}</span>`).join('')}</div></div></article>`; }
    if(event.type==='session'){ const row=event.session; const author=[row.coach_first_name,row.coach_last_name].filter(Boolean).join(' ')||'Coach'; return `<article class="journey-event journey-session"><span class="journey-marker">●</span><div class="journey-event-body"><div class="journal-date">${formatDate(row.session_date,{day:'2-digit',month:'long',year:'numeric'})} · ${formatTime(row.session_time)}</div><h3>${escapeHtml(row.theme||'Séance de tennis')}</h3><p>${escapeHtml(row.player_visible_summary||'Séance enregistrée')} · Coach : ${escapeHtml(author)}</p></div></article>`; }
    if(event.type==='video'){ const item=event.item; const result=item.analysis_result||{}; const coach=[...(state.playerCoaches||[]),...(state.playerCoachHistory||[])].find(row=>row.id===item.coach_id); const author=coach?([coach.first_name,coach.last_name].filter(Boolean).join(' ')||'Coach'):'Coach'; return `<article class="journey-event journey-video"><span class="journey-marker">▶</span><div class="journey-event-body"><div class="journal-date">${formatDate(event.date,{day:'2-digit',month:'long',year:'numeric'})} · ${escapeHtml(author)}</div><h3>${escapeHtml(item.title||'Analyse vidéo')}</h3><p>${escapeHtml(result.summary||'Analyse technique partagée')}</p><small>Analyse vidéo partagée</small></div></article>`; }
    const item=event.item; const isAchievement=event.type==='achievement'; return `<article class="journey-event ${isAchievement?'journey-achievement':'journey-challenge'}"><span class="journey-marker">${isAchievement?'✦':'★'}</span><div class="journey-event-body"><div class="journal-date">${formatDate(event.date,{day:'2-digit',month:'long',year:'numeric'})} · Coach : ${escapeHtml(coachName(item.coach_id))}</div><h3>${isAchievement?'Réussite débloquée':'Défi relevé'}</h3><p>${escapeHtml(item.criterion)}</p>${isAchievement?`<small>${Number(item.validation_count||3)} validations positives</small>`:`<small>${escapeHtml(item.objective||'Objectif atteint')}</small>`}</div></article>`;
  }).join('');
  return `<div class="stats-grid">${statCard('Séances',state.sessions.length,'blue','Tous tes coachs')}${statCard('Temps sur le court',`${Math.floor(totalMinutes/60)} h`,'purple',`${totalMinutes%60} min supplémentaires`)}${statCard('Critères positifs',positiveCount,'green','Repérés dans tes bilans')}${statCard('Réussites',achievements.length,'orange','Compétences débloquées')}</div>
  <section class="panel"><div class="section-heading"><div><p class="eyebrow">MES OBJECTIFS DU MOMENT</p><h2>Mes défis tennis</h2></div></div>${state.challenges.length?state.challenges.map(challenge=>`<div class="challenge-strip"><b>${escapeHtml(challenge.criterion)}</b><span>${escapeHtml(challenge.objective)}</span><small>${challenge.status==='completed'?'Défi validé':'En cours'} · Coach : ${escapeHtml(coachName(challenge.coach_id))} · ${challenge.current_value??'—'} / ${challenge.target_value??'—'} · ${challenge.consecutive_successes||0}/2 validations</small></div>`).join('') : emptyState('Pas de défi actif','Tes coachs pourront te proposer des objectifs individualisés.')}</section>
  <section class="panel"><div class="section-heading"><div><p class="eyebrow">COMPÉTENCES DÉBLOQUÉES</p><h2>Mes réussites</h2></div></div><div class="achievement-grid">${achievements.map(item=>`<div class="achievement-card"><span class="achievement-symbol">✦</span><strong>${escapeHtml(item.criterion)}</strong><small>Coach : ${escapeHtml(coachName(item.coach_id))}</small><small class="achievement-meta">Débloquée le ${formatDate(item.unlocked_at,{day:'2-digit',month:'long',year:'numeric'})} · ${Number(item.validation_count||3)} validations</small></div>`).join('')||emptyState('Les premières réussites arrivent bientôt','Un critère positif validé sur trois journées d’observation distinctes peut devenir une réussite pour le coach qui te suit.')}</div></section>
  <section class="panel"><div class="section-heading"><div><p class="eyebrow">MES THÈMES DE TRAVAIL</p><h2>Les thèmes abordés</h2></div></div>${themeRows.map(([name,count])=>`<div class="theme-progress-row"><span>${escapeHtml(name)}</span><div class="theme-progress-track"><i style="width:${Math.max(4,Math.round(count/Math.max(1,...themeRows.map(x=>x[1]))*100))}%"></i></div><b>${count}</b></div>`).join('')||'<p class="muted">Les thèmes apparaîtront après les premiers bilans détaillés.</p>'}<p class="tiny muted">${improvementCount} points à travailler recensés dans tes bilans.</p></section>
  <section class="panel"><div class="section-heading"><div><p class="eyebrow">ÉVOLUTION DANS LE TEMPS</p><h2>Ma progression par secteur</h2></div></div>${scoreChart}<div class="journey-timeline">${historyMarkup||emptyState('Ton parcours commence ici','Tes bilans, séances et réussites apparaîtront dans cette chronologie.')}</div></section>`;
}

export function libraryCard(item) {
  const isTemplate = item.is_program_template === true;
  const category = item.category === 'collectif' ? 'Collectif' : 'Particulier';
  const sections = [['Objectif',item.objective],['Matériel',item.equipment],['Mise en place',item.setup],['Consignes',item.instructions],['Rotations',item.rotations],['Variantes',item.variations]].filter(([,value])=>String(value||'').trim());
  return '<article class="library-item-card '+(isTemplate?'library-program-template':'')+'"><div class="library-item-main"><div class="library-item-title-row"><strong>'+escapeHtml(item.title||'Exercice sans titre')+'</strong><span class="library-category-pill '+(item.category==='collectif'?'is-group':'is-private')+'">'+category+'</span></div><div class="library-item-meta"><span>'+escapeHtml(item.theme||'Sans thème')+'</span>'+(item.subtheme?'<span>· '+escapeHtml(item.subtheme)+'</span>':'')+'<span>· '+escapeHtml(item.level||'Tous niveaux')+'</span>'+(item.duration_minutes?'<span>· '+Number(item.duration_minutes)+' min</span>':'')+(item.source_week?'<span>· Semaine '+Number(item.source_week)+'</span>':'')+'</div>'+(item.objective?'<p class="library-item-objective">'+escapeHtml(item.objective)+'</p>':'')+'</div>'+(sections.length?'<details class="library-item-details"><summary>Voir le contenu pédagogique <span>'+sections.length+' rubrique(s)</span></summary><div>'+sections.map(([label,value])=>'<section><b>'+label+'</b><p>'+escapeHtml(value)+'</p></section>').join('')+'</div></details>':'')+'<div class="library-item-actions">'+(isTemplate?'<button class="btn primary" data-add-program-item="'+item.id+'">＋ Ajouter à ma bibliothèque</button>':'<button class="btn subtle" data-edit-library="'+item.id+'">Modifier</button>'+(item.category==='particulier'?'<button class="btn primary" data-use-library="'+item.id+'">Préparer une séance</button>':''))+'</div></article>';
}
export function libraryItemsForCoach() {
  const privateThemes=[
    ['attaque','Séance type — Attaque'],
    ['construction','Séance type — Construction du point'],
    ['defense','Séance type — Défense'],
    ['footwork','Séance type — Déplacements et appuis'],
    ['mental','Séance type — Mental et routine'],
    ['return','Séance type — Retour de service'],
    ['service','Séance type — Service'],
    ['volley','Séance type — Volée']
  ];
  const privateTemplates=privateThemes.map(([key,title])=>{
    const generated=generateOriginalSession({theme:key,level:'Intermédiaire',difficulty:'progressive',duration:90});
    if(!generated.exercise_count)return null;
    return {
      id:'private-template-'+key,is_program_template:true,category:'particulier',title,
      theme:generated.theme,subtheme:'Programme collectif · semaine '+generated.source_week,level:'Tous niveaux',
      objective:generated.objective,
      equipment:'',
      setup:'',
      instructions:generated.exercise_1+'\\n\\n'+generated.exercise_2,
      rotations:'',
      variations:'',
      keywords:[key,generated.theme,'cours particulier','séance type'],
      source_week:generated.source_week,duration_minutes:90
    };
  }).filter(Boolean);
  const programItems=(groupProgram.weeks||[]).flatMap(week=>(week.courts||[]).map((instructions,index)=>{
    const text=String(instructions||'').trim(); if(!text)return null;
    const theme=String(week.theme||'').replace(/^SEMAINE\s+\d+\s*:\s*/i,'').trim();
    return {id:'program-'+week.week+'-'+(index+1),is_program_template:true,category:'collectif',title:'S'+String(week.week).padStart(2,'0')+' · Atelier '+(index+1)+' — '+theme,theme:theme||'Programme collectif',subtheme:'Atelier terrain '+(index+1),level:'Tous niveaux',objective:'',equipment:'',setup:'',instructions:text,rotations:'',variations:'',keywords:[theme,'programme annuel','collectif'].filter(Boolean),source_week:Number(week.week),duration_minutes:null};
  }).filter(Boolean));
  const savedKeys=new Set((state.library||[]).map(item=>String(item.source_week||'')+'|'+String(item.title||'')));
  const savedPrivateTitles=new Set((state.library||[]).filter(item=>item.category==='particulier').map(item=>String(item.title||'')));
  return [
    ...(state.library||[]),
    ...privateTemplates.filter(item=>!savedPrivateTitles.has(item.title)),
    ...programItems.filter(item=>!savedKeys.has(String(item.source_week)+'|'+String(item.title)))
  ];
}
function libraryPage() {
  const items=libraryItemsForCoach().sort((a,b)=>String(a.title).localeCompare(String(b.title),'fr'));
  const themes=[...new Set(items.map(x=>x.theme).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  const levels=[...new Set(items.map(x=>x.level).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  const cards=items.map((item,index)=>{const letter=(String(item.title||'#').trim()[0]||'#').toLocaleUpperCase('fr');const previous=index?String(items[index-1].title||'#').trim()[0].toLocaleUpperCase('fr'):'';return (letter!==previous?'<h3 class="library-letter-heading">'+escapeHtml(letter)+'</h3>':'')+libraryCard(item);}).join('');
  const customExercises=(state.customSessionExercises||[]).slice().sort((a,b)=>String(a.theme||'').localeCompare(String(b.theme||''),'fr')||String(a.title||'').localeCompare(String(b.title||''),'fr'));
  const customCards=customExercises.map(item=>'<article class="list-card"><div class="list-main"><strong>'+escapeHtml(item.title)+'</strong><span>'+escapeHtml(item.theme)+' · '+escapeHtml(item.level||'Tous niveaux')+'</span><small>'+escapeHtml(item.success_criteria||'')+'</small></div><button class="btn subtle" data-edit-coach-exercise="'+item.id+'">Modifier</button><button class="btn danger" data-delete-coach-exercise="'+item.id+'">Supprimer</button></article>').join('');
  const objectives=(state.sessionObjectives||[]).slice().sort((a,b)=>String(a.theme||'').localeCompare(String(b.theme||''),'fr')||Number(a.display_order||0)-Number(b.display_order||0));
  const objectiveCards=objectives.map(item=>'<article class="list-card"><div class="list-main"><strong>'+escapeHtml(item.label)+'</strong><span>'+escapeHtml(item.theme)+' · '+(item.criteria||[]).length+' critères associés</span><small>'+escapeHtml(item.success||'')+'</small></div><button class="btn subtle" data-edit-coach-objective="'+item.id+'">Modifier l’objectif</button></article>').join('');
  return '<section class="panel library-page"><div class="section-heading"><div><p class="eyebrow">RESSOURCES PÉDAGOGIQUES</p><h2>Bibliothèque de séances</h2><p class="tiny muted">Tes contenus personnels et les ateliers issus du programme collectif des 30 semaines.</p></div><button class="btn primary" data-action="new-library-item">＋ Ajouter un contenu</button></div><div class="toolbar library-toolbar"><input class="search-input" id="library-search" placeholder="Rechercher un exercice, un thème, un objectif…"><select class="select-input" id="library-category"><option value="all">Tous les formats</option><option value="collectif">Cours collectifs</option><option value="particulier">Cours particuliers</option></select><select class="select-input" id="library-theme"><option value="all">Tous les thèmes</option>'+themes.map(x=>'<option value="'+escapeHtml(x)+'">'+escapeHtml(x)+'</option>').join('')+'</select><select class="select-input" id="library-level"><option value="all">Tous les niveaux</option>'+levels.map(x=>'<option value="'+escapeHtml(x)+'">'+escapeHtml(x)+'</option>').join('')+'</select></div><div class="library-count-line"><span>'+items.length+' contenus disponibles</span><span>Classement alphabétique</span></div><div id="library-results" class="library-results">'+(cards||emptyState('Bibliothèque à construire','Ajoute tes contenus collectifs et particuliers pour les retrouver rapidement.'))+'</div></section><section class="panel"><div class="section-heading"><div><p class="eyebrow">OBJECTIFS PÉDAGOGIQUES · COURS PARTICULIERS</p><h2>Mon catalogue d’objectifs</h2><p class="tiny muted">Tes 41 objectifs sont enregistrés dans Supabase et personnalisables pour ton compte coach. Les critères restent reliés à la banque d’évaluation.</p></div></div><div class="list-stack">'+(objectiveCards||emptyState('Catalogue en cours de chargement','Les objectifs seront affichés ici.'))+'</div></section><section class="panel"><div class="section-heading"><div><p class="eyebrow">BANQUE TACTIQUE PERSONNELLE · COURS PARTICULIERS</p><h2>Mes exercices personnalisés</h2><p class="tiny muted">Tes exercices sont enregistrés dans ton espace coach, privés et réutilisables lors de la génération automatique des séances individuelles.</p></div><button class="btn primary" data-action="new-coach-exercise">＋ Ajouter un exercice tactique</button></div><div class="list-stack">'+(customCards||emptyState('Ta banque est prête à être enrichie','Ajoute tes situations de jeu, consignes tactiques et critères de réussite.'))+'</div></section>';
}
function bookingsPage(isCoach) {
  const orderedBookings=[...(state.bookingRequests||[])].sort((a,b)=>{
    const dateA=new Date((a.session_date||'1970-01-01')+'T'+(a.start_time||'00:00')).getTime();
    const dateB=new Date((b.session_date||'1970-01-01')+'T'+(b.start_time||'00:00')).getTime();
    return dateA-dateB;
  });
  if(isCoach) {
    const pending=orderedBookings.filter(row=>String(row.status||'').toLowerCase()==='pending');
    const confirmed=orderedBookings.filter(row=>['accepted','confirmed'].includes(String(row.status||'').toLowerCase()));
    const card=row=>'<article class="coach-booking-card is-confirmed player-color-linked" style="--player-accent:'+escapeHtml(playerAccent(row.player_id))+'" data-player-id="'+escapeHtml(row.player_id)+'"><div class="coach-booking-date"><strong>'+escapeHtml(playerName(row.player_id))+'</strong></div><div class="coach-booking-main"><div class="coach-booking-details"><span>'+formatDate(row.session_date,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+'</span><span>◷ '+formatTime(row.start_time)+'</span></div></div></article>';
    return '<section class="panel coach-bookings-panel"><div class="section-heading"><div><p class="eyebrow">ESPACE COACH</p><h2>Réservations</h2></div></div>'+
      (pending.length?'<section class="coach-booking-group pending"><div class="coach-booking-group-head"><div><h3>À valider</h3></div><span>'+pending.length+'</span></div><div class="coach-booking-list">'+pending.map(row=>'<article class="coach-booking-card is-pending player-color-linked" style="--player-accent:'+escapeHtml(playerAccent(row.player_id))+'" data-player-id="'+escapeHtml(row.player_id)+'"><div class="coach-booking-main"><strong>'+escapeHtml(playerName(row.player_id))+'</strong><div class="coach-booking-details"><span>'+formatDate(row.session_date,{weekday:'long',day:'numeric',month:'long'})+'</span><span>◷ '+formatTime(row.start_time)+'</span></div></div><div class="coach-booking-actions"><button class="btn primary" data-booking="'+row.id+'" data-status="accepted">Accepter</button><button class="btn danger" data-booking="'+row.id+'" data-status="rejected">Refuser</button></div></article>').join('')+'</div></section>':'')+
      '<section class="coach-booking-group confirmed"><div class="coach-booking-group-head"><div><h3>Réservations confirmées</h3></div><span>'+confirmed.length+'</span></div><div class="coach-booking-list">'+(confirmed.length?confirmed.map(card).join(''):'<p class="muted">Aucune réservation confirmée.</p>')+'</div></section></section>';
  }
  const confirmed=orderedBookings.filter(row=>['accepted','confirmed'].includes(String(row.status||'').toLowerCase()));
  const card=row=>{
    const coach=(state.playerCoaches||[]).find(item=>item.id===row.coach_id);
    const coachName=coach?[coach.first_name,coach.last_name].filter(Boolean).join(' '):'Coach';
    const duration=Number(row.duration_minutes||60);
    const durationLabel=duration%60?Math.floor(duration/60)+' h '+duration%60:Math.floor(duration/60)+' h';
    return '<article class="player-booking-card is-confirmed"><div class="player-booking-main"><div class="player-booking-title"><strong>'+escapeHtml(coachName)+'</strong><span class="player-booking-confirmed-label">Confirmé</span></div><div class="player-booking-meta"><span class="booking-date-pill">▦ '+formatDate(row.session_date,{weekday:'short',day:'numeric',month:'short',year:'numeric'})+'</span><span class="booking-time-pill">◷ '+formatTime(row.start_time)+'</span><span class="booking-duration-pill">'+durationLabel+'</span></div></div></article>';
  };
  return '<section class="panel player-bookings-panel"><div class="player-bookings-heading"><div><p class="eyebrow">TON AGENDA</p><h2>Mes réservations</h2><p class="player-bookings-intro">Retrouve ici tes prochains rendez-vous avec tes coachs.</p></div></div><button class="btn primary player-booking-cta" data-go="planning"><span aria-hidden="true">＋</span> Prendre un cours particulier <span aria-hidden="true">→</span></button><div class="player-booking-list">'+(confirmed.length?confirmed.map(card).join(''):emptyState('Aucun rendez-vous confirmé','Tes réservations validées par Axel ou Margaux apparaîtront ici.'))+'</div></section>';
}

function notificationsPage(isCoach) {
 const prefs=state.notificationPreferences||{};
 const settings=[['booking_requests','Demandes de réservation'],['booking_decisions','Réponses aux demandes'],['booking_changes','Annulations et changements'],['reminders_24h','Rappels avant les cours'],['messages','Nouveaux messages'],['progress','Défis et réussites'],['session_changes','Modifications de séances'],['club_news','Nouveautés du club']];
 const notifications=[...(state.notifications||[])].filter(n=>{
  const createdAt=new Date(n?.created_at||0).getTime();
  const type=String(n?.notification_type||n?.type||n?.category||'').toLowerCase();
  const isMessage=type.includes('message')||type.includes('chat')||type.includes('conversation');
  return Number.isFinite(createdAt)&&createdAt>0&&!isMessage&&Date.now()-createdAt<=7*24*60*60*1000;
 }).sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
 const bookingRows=isCoach?[...(state.bookingRequests||[])].sort((a,b)=>new Date(b.created_at||b.session_date||0)-new Date(a.created_at||a.session_date||0)):[];
 const pendingBookings=bookingRows.filter(b=>String(b.status||'').toLowerCase()==='pending');
 const acceptedBookings=bookingRows.filter(b=>['accepted','confirmed'].includes(String(b.status||'').toLowerCase()));
 const closedBookings=bookingRows.filter(b=>!['pending','accepted','confirmed'].includes(String(b.status||'').toLowerCase()));
 const bookingCard=b=>{
  const status=String(b.status||'').toLowerCase();
  const accepted=['accepted','confirmed'].includes(status);
  const label=status==='pending'?'À valider':accepted?'Validée':status==='rejected'?'Refusée':'Annulée';
  const date=formatDate(b.session_date,{weekday:'short',day:'numeric',month:'short'});
  return '<article class="notification-item booking-notification-item player-color-linked '+(status==='pending'?'is-unread':accepted?'is-read':'is-read')+' '+(status==='pending'?'is-booking-pending':accepted?'is-booking-confirmed':'is-booking-cancelled')+'" style="--player-accent:'+escapeHtml(playerAccent(b.player_id))+'" data-player-id="'+escapeHtml(b.player_id)+'"><span class="notification-item-icon">◷</span><div class="notification-item-content"><div class="notification-item-title"><strong>'+escapeHtml(playerName(b.player_id))+'</strong><span class="coach-booking-status '+(status==='pending'?'is-pending':accepted?'is-confirmed':status==='rejected'?'is-rejected':'is-cancelled')+'">'+label+'</span></div><p>'+date+' · '+formatTime(b.start_time)+' · '+Number(b.duration_minutes||60)+' min · Terrain '+escapeHtml(String(b.court_number||'—'))+'</p><small>Demande reçue le '+formatDate(b.created_at||b.session_date,{day:'2-digit',month:'short'})+'</small></div><div class="notification-item-actions">'+(status==='pending'?'<button class="btn primary" data-booking="'+b.id+'" data-status="accepted">Accepter</button><button class="btn danger" data-booking="'+b.id+'" data-status="rejected">Refuser</button>':'')+'</div></article>';
 };
 const bookingSection=isCoach?'<details class="notification-bookings"><summary class="notification-bookings-toggle"><span class="notification-bookings-toggle-copy"><strong>Réservations</strong><small>Demandes et décisions</small></span><span class="notification-bookings-toggle-meta"><span class="notification-total-pill"><strong>'+pendingBookings.length+'</strong><span>à traiter</span></span><span class="notification-bookings-count">'+bookingRows.length+' au total</span><span class="notification-bookings-chevron" aria-hidden="true">⌄</span></span></summary><div class="notification-booking-content"><div class="notification-booking-groups">'+(pendingBookings.length?'<div class="notification-booking-group"><h4>À valider</h4><div class="notification-inbox-list">'+pendingBookings.map(bookingCard).join('')+'</div></div>':'')+(acceptedBookings.length?'<details class="notification-booking-group notification-booking-collapsible"><summary><span><strong>Réservations validées</strong><small>Cours confirmés</small></span><b>'+acceptedBookings.length+'</b></summary><div class="notification-inbox-list">'+acceptedBookings.map(bookingCard).join('')+'</div></details>':'')+(closedBookings.length?'<details class="notification-trash"><summary><span class="notification-trash-label"><span class="notification-trash-icon">▣</span><span><strong>Refusées et annulées</strong><small>Historique des décisions</small></span></span><span class="notification-trash-count">'+closedBookings.length+'</span></summary><div class="notification-inbox-list">'+closedBookings.map(bookingCard).join('')+'</div></details>':'')+(!bookingRows.length?'<div class="notification-empty"><span>◷</span><strong>Aucune réservation</strong><small>Les demandes de tes joueurs apparaîtront ici.</small></div>':'')+'</div><p class="tiny muted">Les réservations et leurs statuts restent dans cet historique. Seules les alertes de notification expirent après 7 jours.</p></div></details>':'';

 const playerBookingRows=!isCoach?[...(state.bookingRequests||[])].sort((a,b)=>new Date(b.created_at||b.session_date||0)-new Date(a.created_at||a.session_date||0)):[];
 const playerBookingGroups={
  pending:playerBookingRows.filter(row=>String(row.status||'').toLowerCase()==='pending'),
  confirmed:playerBookingRows.filter(row=>['accepted','confirmed'].includes(String(row.status||'').toLowerCase())),
  closed:playerBookingRows.filter(row=>!['pending','accepted','confirmed'].includes(String(row.status||'').toLowerCase()))
 };
 const playerBookingCard=row=>{
  const status=String(row.status||'').toLowerCase();
  const coach=(state.playerCoaches||[]).find(item=>item.id===row.coach_id);
  const coachName=coach?[coach.first_name,coach.last_name].filter(Boolean).join(' '):'Ton coach';
  const label=status==='pending'?'En attente':(['accepted','confirmed'].includes(status)?'Confirmée':status==='rejected'?'Refusée':'Annulée');
  const cancel= status==='pending'||status==='accepted'||status==='confirmed'
   ?(canCancelBookingInParis(row.session_date,row.start_time)?'<button class="btn danger" data-cancel-booking="'+row.id+'">Annuler</button>':'<span class="tiny muted">Annulation fermée (&lt; 24 h)</span>'):'';
  const stateClass=status==='pending'?'is-unread':'is-read';
  const bookingClass=status==='pending'?'is-booking-pending':['accepted','confirmed'].includes(status)?'is-booking-confirmed':'is-booking-cancelled';
  const statusClass=status==='pending'?'is-pending':['accepted','confirmed'].includes(status)?'is-confirmed':status==='rejected'?'is-rejected':'is-cancelled';
  return '<article class="notification-item booking-notification-item player-color-linked '+stateClass+' '+bookingClass+'" style="--player-accent:'+escapeHtml(playerAccent(row.player_id))+'" data-player-id="'+escapeHtml(row.player_id)+'"><span class="notification-item-icon">◷</span><div class="notification-item-content"><div class="notification-item-title"><strong>'+escapeHtml(coachName)+'</strong><span class="coach-booking-status '+statusClass+'">'+label+'</span></div><p>'+formatDate(row.session_date,{weekday:'short',day:'numeric',month:'short'})+' · '+formatTime(row.start_time)+' · '+Number(row.duration_minutes||60)+' min · Terrain '+escapeHtml(String(row.court_number||'—'))+'</p><small>Demande envoyée le '+formatDate(row.created_at||row.session_date,{day:'2-digit',month:'short'})+'</small></div><div class="notification-item-actions">'+cancel+'</div></article>';
 };
 const playerBookingSection=!isCoach?'<details class="notification-bookings"><summary class="notification-bookings-toggle"><span class="notification-bookings-toggle-copy"><strong>Mes réservations</strong><small>Demandes, confirmations et historique</small></span><span class="notification-bookings-toggle-meta"><span class="notification-total-pill"><strong>'+playerBookingGroups.pending.length+'</strong><span>en attente</span></span><span class="notification-bookings-count">'+playerBookingRows.length+' au total</span><span class="notification-bookings-chevron" aria-hidden="true">⌄</span></span></summary><div class="notification-booking-content"><div class="notification-booking-groups">'+(playerBookingGroups.pending.length?'<div class="notification-booking-group"><h4>En attente de réponse</h4><div class="notification-inbox-list">'+playerBookingGroups.pending.map(playerBookingCard).join('')+'</div></div>':'')+(playerBookingGroups.confirmed.length?'<details class="notification-booking-group notification-booking-collapsible"><summary><span><strong>Cours confirmés</strong><small>Réservations validées par ton coach</small></span><b>'+playerBookingGroups.confirmed.length+'</b></summary><div class="notification-inbox-list">'+playerBookingGroups.confirmed.map(playerBookingCard).join('')+'</div></details>':'')+(playerBookingGroups.closed.length?'<details class="notification-trash"><summary><span class="notification-trash-label"><span class="notification-trash-icon">▣</span><span><strong>Refusées et annulées</strong><small>Historique des décisions</small></span></span><span class="notification-trash-count">'+playerBookingGroups.closed.length+'</span></summary><div class="notification-inbox-list">'+playerBookingGroups.closed.map(playerBookingCard).join('')+'</div></details>':'')+(!playerBookingRows.length?'<div class="notification-empty"><span>◷</span><strong>Aucune réservation</strong><small>Choisis un créneau dans le planning de tes coachs pour envoyer une demande.</small></div>':'')+'</div><p class="tiny muted">L’historique des réservations reste disponible ici. Les alertes de notification classiques sont conservées pendant 7 jours.</p><button type="button" class="btn primary" data-go="planning">Consulter les disponibilités des coachs</button></div></details>':'';
 // Les demandes de réservation restent dans leur panneau dédié. Les alertes expirent après 7 jours.
 const categoryFor=n=>{
  const type=String(n.notification_type||n.type||n.category||'').toLowerCase();
  if(type.includes('booking')||type.includes('reservation'))return {key:'booking',icon:'◷',label:'Réservation'};
  if(type.includes('club'))return {key:'club',icon:'♧',label:'Club'};
  if(type.includes('progress')||type.includes('challenge')||type.includes('achievement'))return {key:'progress',icon:'✦',label:'Progression'};
  if(type.includes('session'))return {key:'session',icon:'◎',label:'Séance'};
  return {key:'info',icon:'✧',label:'Information'};
 };
 const inboxMarkup=notifications.map(n=>{
  const unread=!n.read_at;
  const category=categoryFor(n);
  const allowedPaths=['reports','messages','sessions','bookings','planning','club','videos'];
  const fallbackPath=category.key==='booking'?(isCoach?'notifications':'bookings'):category.key==='club'?'club':category.key==='progress'||category.key==='session'?'sessions':'dashboard';
  const targetPath=allowedPaths.includes(n.target_path)?n.target_path:fallbackPath;
  const partnerId=isCoach?n.player_id:n.coach_id||'';
  const openAttrs=' data-open-notification="'+escapeHtml(n.id)+'" data-target-path="'+targetPath+'" data-partner-id="'+escapeHtml(partnerId)+'" tabindex="0" role="button" aria-label="Ouvrir la notification : '+escapeHtml(n.title||'Notification')+'"';
  return '<article class="notification-item player-mail-item player-notification-card notification-'+category.key+' '+(unread?'is-unread':'is-read')+'"'+openAttrs+'><span class="notification-item-icon notification-category-icon" aria-hidden="true">'+category.icon+'</span><div class="notification-item-content"><div class="notification-item-title"><strong>'+escapeHtml(n.title||category.label)+'</strong>'+(unread?'<span class="notification-new">Nouveau</span>':'')+'</div><p>'+escapeHtml(n.body||'')+'</p><div class="player-notification-footer"><span class="notification-category-label">'+category.label+'</span><small>'+formatDate(n.created_at,{day:'2-digit',month:'short'})+' · '+formatTime(n.created_at?.slice(11,16))+'</small><span class="notification-card-open">Voir <span aria-hidden="true">→</span></span></div></div>'+(unread?'<span class="notification-unread-dot" aria-label="Non lue"></span>':'')+'</article>';
 }).join('');
 return '<section class="panel notification-inbox player-notification-inbox"><div class="notification-inbox-list player-mail-list">'+(inboxMarkup||'<div class="notification-empty"><span>✧</span><strong>Aucune notification récente</strong><small>Les alertes restent visibles pendant 7 jours.</small></div>')+'</div></section>';
}


function adminDashboard() {
  const active = (state.adminCoaches || []).filter(c => !c.archived_at).length;
  const archived = (state.adminCoaches || []).length - active;
  return `<div class="welcome-panel"><div><p class="eyebrow">ESPACE ADMINISTRATEUR</p><h2>Pilotage de Coach In</h2><p>Vue d’ensemble des comptes coachs de la plateforme.</p></div><div class="welcome-mark">CI<span>+</span></div></div><div class="stats-grid">${statCard('Comptes coachs', (state.adminCoaches||[]).length, 'blue')}${statCard('Actifs', active, 'green')}${statCard('Archivés', archived, 'orange')}</div><section class="panel"><div class="section-heading"><div><p class="eyebrow">GESTION</p><h2>Comptes coachs</h2></div><button class="btn primary" data-go="coaches">Voir les comptes</button></div><p class="muted">Les comptes et les suivis pédagogiques restent cloisonnés par coach.</p></section>`;
}

function adminCoachesPage() {
  const rows = state.adminCoaches || [];
  return `<section class="panel"><div class="section-heading"><div><p class="eyebrow">ADMINISTRATION</p><h2>Comptes coachs</h2></div><button class="btn primary" data-action="invite-coach">＋ Inviter un coach</button></div><div class="list-stack">${rows.map(c=>`<article class="list-card"><div class="list-main"><strong>${escapeHtml((c.first_name+' '+c.last_name).trim() || 'Coach sans nom')}</strong><span>${escapeHtml(c.email || '')}</span><small>${c.archived_at ? 'Compte suspendu' : 'Compte actif'}</small></div>${c.is_admin?'<span class="tag tag-purple">Administrateur principal</span>':c.archived_at?`<button class="btn subtle" data-coach-state="restore" data-coach-id="${c.id}">Réactiver</button>`:`<button class="btn danger" data-coach-state="archive" data-coach-id="${c.id}">Suspendre</button>`}</article>`).join('') || emptyState('Aucun compte coach','Les comptes coachs apparaîtront ici après leur création.')}</div><p class="tiny muted">La suspension bloque la connexion du coach sans supprimer son historique pédagogique. La réactivation restaure son accès.</p></section>`;
}


function availabilityPage() {
 const season=getCoachSeason(new Date());
 const names=['','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
 const rows=[...(state.weeklyAvailability||[])].sort((a,b)=>a.weekday-b.weekday||a.start_time.localeCompare(b.start_time));
 const cards=rows.map(row=>'<article class="list-card availability-slot-card"><div class="list-date"><strong>'+names[row.weekday]+'</strong><small>'+(row.active?'Active':'Inactive')+'</small></div><div class="list-main"><strong>'+row.start_time.slice(0,5)+' – '+row.end_time.slice(0,5)+'</strong><span>'+(row.court_number?'Terrain '+row.court_number:'Tous les terrains')+'</span></div><div class="list-actions"><button type="button" class="btn subtle" data-edit-availability="'+row.id+'">Modifier</button><button type="button" class="btn danger" data-delete-availability="'+row.id+'">Supprimer</button></div></article>').join('');
 const blocks=[...(state.coachUnavailability||[])].filter(row=>row.coach_id===state.user?.id).sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at)));
 const blockCards=blocks.map(row=>{const start=parisDateTimeParts(row.starts_at),end=parisDateTimeParts(row.ends_at);return '<article class="list-card blocked-slot-card"><div class="list-date"><strong>'+formatDate(start.date,{day:'2-digit',month:'short'})+'</strong><small>Bloqué</small></div><div class="list-main"><strong>'+start.time+' – '+end.time+'</strong><span>'+escapeHtml(row.private_reason||'Indisponibilité personnelle')+'</span></div><button class="btn danger" data-delete-unavailability="'+row.id+'">Débloquer</button></article>';}).join('');
 return '<section class="panel availability-management-panel"><div class="season-reset-banner"><strong>Saison '+season.label+'</strong><span>Planning propre à cette saison. Les disponibilités et cours collectifs doivent être recréés à chaque rentrée ; aucune programmation précédente n’est reprise.</span></div><div class="section-heading availability-heading"><div><p class="eyebrow">PLAGES HEBDOMADAIRES</p><h2>Mes disponibilités hebdomadaires</h2></div><div class="toolbar planning-management-actions availability-management-actions"><button type="button" class="btn subtle" data-action="back-to-planning">← Retour au planning</button><button type="button" class="btn primary availability-add-button" data-action="add-availability" aria-haspopup="dialog">＋ Ajouter une plage</button></div></div><p class="muted availability-intro">Tes plages sont ouvertes de 08:00 à 22:00 du lundi au vendredi, et de 08:00 à 20:00 le samedi et le dimanche. Le dimanche est visible dans ton planning coach, mais aucune réservation joueur n’est autorisée. Les cours collectifs, cours particuliers déjà réservés et blocages ponctuels ferment automatiquement les périodes concernées.</p>'+(cards||emptyState('Planning vierge pour cette saison','Ajoute les jours et horaires pendant lesquels les joueurs pourront te demander un cours particulier.'))+'</section><section class="panel"><div class="section-heading"><div><p class="eyebrow">ORGANISATION DE TA JOURNÉE</p><h2>Bloquer un créneau ponctuel</h2></div><span class="tag">Motif privé</span></div><p class="muted">Bloque une réunion, une pause ou un empêchement. Les joueurs ne pourront pas réserver ces horaires et ne verront pas ton motif.</p><form id="unavailability-form" class="form-grid"><label>Date<input type="date" name="date" min="'+toLocalISO(new Date())+'" required></label><label>Motif privé<input name="private_reason" maxlength="120" placeholder="Réunion, pause, déplacement…"></label><label>Début<input type="time" name="start_time" step="1800" value="12:00" required></label><label>Fin<input type="time" name="end_time" step="1800" value="13:00" required></label><div class="dialog-actions span-2"><button class="btn primary" type="submit">Bloquer ce créneau</button></div></form><div class="list-stack">'+(blockCards||emptyState('Aucun créneau bloqué','Les blocages ponctuels apparaîtront ici.'))+'</div></section><section class="panel"><p class="eyebrow">RÈGLES DE RÉSERVATION</p><h2>Contrôles automatiques</h2><ul><li>Durées proposées : 1 h, 1 h 30 ou 2 h.</li><li>Le créneau doit être entièrement compris dans une disponibilité.</li><li>Les séances, cours collectifs, blocages et demandes en attente bloquent les conflits.</li><li>Le coach conserve la validation finale.</li></ul></section>';
}



function videoAnalysisPage(isCoach) {
  const rows=(state.videoAnalyses||[]).slice().sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
  const playerOptions=(state.players||[]).filter(player=>!player.archived_at).map(player=>'<option value="'+player.id+'">'+escapeHtml(player.first_name+' '+player.last_name)+'</option>').join('');
  const videoObjectives=state.sessionObjectives?.length?state.sessionObjectives:OBJECTIVES;
  const videoThemes=[...new Set(videoObjectives.map(goal=>goal.theme).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  const upload=isCoach?'<section class="panel video-upload-panel"><div class="section-heading"><div><p class="eyebrow">NOUVELLE ANALYSE</p><h2>Filmer ou importer une vidéo de tennis</h2><p class="tiny muted">Coach In analyse automatiquement la vidéo importée : suivi du corps et des articulations, estimation du geste, découpage des phases et mesures descriptives disponibles. Les données de balle et de vitesse ne sont affichées que si leur suivi et leur calibration sont fiables. Le traitement des images est local sur l’appareil ; la vidéo et les résultats restent dans l’espace privé Coach In.</p></div><span class="video-ai-mark">LOCAL</span></div>'+(playerOptions?'<form id="video-analysis-form" class="form-grid"><label class="span-2">Joueur<select name="player_id" required>'+playerOptions+'</select></label><label class="span-2">Titre de la séquence<input name="title" required maxlength="120" placeholder="Ex. Service côté avantage"></label><input type="hidden" name="stroke_type" value="auto"><input type="hidden" name="handedness" value="right"><input type="hidden" name="camera_view" value="unknown"><input type="hidden" name="video_theme" value="Analyse automatique"><input type="hidden" name="video_objective" value="Analyse complète du geste détecté automatiquement : suivi corporel, phases du mouvement, mesures biomécaniques 2D et éléments de jeu disponibles."><div class="span-2 video-auto-analysis-intro"><b>Analyse automatique intégrale</b><p class="tiny muted">Aucun geste ni critère technique à sélectionner. Coach In détecte le type de frappe, suit le corps image par image, découpe les phases observables et calcule les indicateurs disponibles. Les données de balle et de vitesse ne sont affichées que si leur suivi et leur calibration sont suffisamment fiables.</p><div class="video-auto-analysis-pills"><span>Détection du geste</span><span>Squelette dynamique</span><span>Phases du mouvement</span><span>Mesures 2D</span><span>Rapport pédagogique</span></div></div><div class="span-2 camera-capture-panel"><div class="camera-capture-head"><div><b>Filmer directement avec le téléphone</b><small>Caméra arrière · qualité maximale disponible · cadrage libre</small></div><span class="camera-status" id="camera-status">Caméra inactive</span></div><video id="video-camera-preview" class="camera-preview" playsinline muted autoplay></video><div class="camera-actions"><button class="btn subtle" type="button" data-camera-start>Ouvrir la caméra</button><button class="btn primary" type="button" data-camera-record disabled>● Enregistrer</button><button class="btn subtle" type="button" data-camera-close>Fermer la caméra</button></div><p class="tiny muted" id="camera-hint">Les cadrages proposés sont facultatifs. Tu peux aussi importer une vidéo existante.</p></div><label class="span-2 video-file-label">Importer une vidéo MP4, MOV ou WEBM<input type="file" name="video" accept="video/mp4,video/quicktime,video/webm" required><small>250 Mo maximum · 20 secondes maximum · vidéo originale conservée</small></label><div class="span-2 video-segment-window"><div><b>Isoler le geste à analyser</b><p class="tiny muted">La vidéo entière ne dépasse jamais 20 secondes. Tu peux sélectionner un passage de 1 à 20 secondes autour du geste. Pour une analyse précise, privilégie 5 à 12 secondes.</p></div><label>Début (secondes)<input type="number" name="analysis_start_seconds" min="0" step="0.1" value="0" required></label><label>Fin (secondes)<input type="number" name="analysis_end_seconds" min="1" step="0.1" value="12" required></label></div><label class="video-consent span-2"><input type="checkbox" name="consent" required><span>J’ai l’autorisation du joueur ou de son représentant légal. Je l’informe que la vidéo originale est stockée dans l’espace privé Coach In, que les articulations et les candidats de balle sont détectés sur mon appareil et que le bilan sauvegarde les coordonnées corporelles et un suivi corporel échantillonné à une cadence cible pouvant atteindre 50 images par seconde, automatiquement abaissée à 30 ou 20 si le temps de calcul est trop élevé (1 000 échantillons maximum) ; huit images fixes sont aussi conservées pour la galerie. Aucune vidéo ni image n’est envoyée à OpenAI ou à un autre fournisseur d’IA. Les bibliothèques, le moteur WASM et le modèle MediaPipe sont téléchargés depuis jsDelivr et Google.</span></label><div class="span-2 video-privacy-note">Les vidéos sont privées. Seul le coach associé y accède ; le joueur ne voit l’analyse que si tu actives le partage.</div><div class="dialog-actions span-2"><button class="btn primary" type="submit">Lancer l’analyse automatique</button></div></form>':'<div class="empty-state"><h3>Aucun joueur associé</h3><p>Associe un joueur à ton espace pour pouvoir analyser ses vidéos.</p></div>')+'</section>':'';
  const cards=rows.map(row=>{
    const result=row.analysis_result||{},phases=Array.isArray(result.phases)?result.phases:[],strengths=Array.isArray(result.strengths)?result.strengths:[],corrections=Array.isArray(result.corrections)?result.corrections:[],drills=Array.isArray(result.drills)?result.drills:[];const pose=result.pose_analysis||{},poseFrames=Array.isArray(pose.frames)?pose.frames:[],poseKeyframes=(()=>{const targeted=Array.isArray(result.local_analysis?.targeted_evidence?.targeted_keyframes)?result.local_analysis.targeted_evidence.targeted_keyframes:[];return targeted.filter(item=>item?.overlay_available!==false).map(item=>{const frame=poseFrames.filter(sample=>sample?.tracking_status==='tracked'&&typeof sample.overlay_data_url==='string'&&/^data:image\/jpeg;base64,/.test(sample.overlay_data_url)).reduce((best,sample)=>!best||Math.abs(Number(sample.timestamp)-Number(item.timestamp_seconds))<Math.abs(Number(best.timestamp)-Number(item.timestamp_seconds))?sample:best,null);return frame&&Math.abs(Number(frame.timestamp)-Number(item.timestamp_seconds))<=0.06?{...frame,targeted_evidence:item}:null;}).filter(Boolean);})(),poseFrame=selectBestAnnotatedPoseFrame(poseFrames)||poseFrames.reduce((best,item)=>!best||item.visibility>best.visibility?item:best,null),poseOverlay=typeof pose.overlay_data_url==='string'&&/^data:image\/jpeg;base64,/.test(pose.overlay_data_url)?pose.overlay_data_url:null;
    const player=(state.players||[]).find(x=>x.id===row.player_id);
    const targetedEvidence=result.local_analysis?.targeted_evidence||null,phaseSegmentation=result.local_analysis?.phase_segmentation||null;
    const gestureDetection=targetedEvidence?.gesture_detection||null;
    const gestureDetectionHtml=gestureDetection?'<div class="video-result-section"><b>Reconnaissance automatique du geste</b><p><strong>'+escapeHtml(gestureDetection.label||gestureDetection.gesture||'Geste non déterminé')+'</strong> · '+escapeHtml(String(Math.round((gestureDetection.confidence||0)*100)))+' % de confiance</p><p class="tiny muted">'+escapeHtml(gestureDetection.reason||gestureDetection.note||'Détection indicative à confirmer par le coach.')+'</p>'+(Array.isArray(gestureDetection.evidence)&&gestureDetection.evidence.length?'<small>Indices : '+gestureDetection.evidence.map(escapeHtml).join(' · ')+'</small>':'')+(Array.isArray(gestureDetection.candidates)&&gestureDetection.candidates.length?'<p class="tiny muted">Autres hypothèses : '+gestureDetection.candidates.slice(1).map(item=>escapeHtml(item.label)+' ('+Math.round(item.score*100)+' %)').join(' · ')+'</p>':'')+'</div>':'';
    const targetedEvidenceHtml=Array.isArray(targetedEvidence?.indicators)&&targetedEvidence.indicators.length?'<div class="video-result-section"><b>Repères techniques observés automatiquement</b><p class="tiny muted">Les mesures disponibles sont des repères 2D descriptifs issus de l’analyse automatique. Le coach conserve la validation pédagogique finale.</p><div class="video-coach-checklist">'+targetedEvidence.indicators.map(item=>'<article><strong>'+escapeHtml(item.indicator)+'</strong><p>'+escapeHtml(item.interpretation||((item.status==='measured_context_only')?'Repères 2D disponibles · interprétation du coach requise':'Observation visuelle du coach requise'))+'</p><p><b>'+(item.status==='measured_context_only'?'Mesure descriptive 2D :':'Non mesurable :')+'</b> '+escapeHtml(item.measurement_summary||'Aucune mesure automatique fiable disponible.')+'</p><p><b>Piste d’amélioration :</b> '+escapeHtml(item.improvement_focus||'Vérification visuelle par le coach requise.')+'</p>'+(Array.isArray(item.measurements)&&item.measurements.length?item.measurements.map(measurement=>'<small>'+escapeHtml(measurement.label||measurement.key)+' : '+escapeHtml(String(measurement.mean??measurement.total??'—'))+(measurement.key.includes('ratio')?' (ratio image)':'°')+' · '+escapeHtml(String(measurement.valid_samples||0))+' images</small>').join(''):'')+(Array.isArray(item.phase_evidence)&&item.phase_evidence.length?'<p class="tiny muted">'+item.phase_evidence.map(phase=>escapeHtml(phase.phase_label||phase.phase_id)+' : '+phase.measurements.map(measurement=>escapeHtml(measurement.label||measurement.key)+' '+escapeHtml(String(measurement.mean??measurement.total??'—'))+(measurement.key.includes('ratio')?' ratio image':'°')).join(' · ')).join(' / ')+'</p>':'')+'</article>').join('')+'</div></div>':'';
    const feedbackHistory=Array.isArray(result.coach_feedback_history)?result.coach_feedback_history.filter(item=>item?.coach_id===state.user?.id):[];const feedbackRecords=feedbackHistory.flatMap(event=>(event.entries||[]).filter(entry=>entry.status==='validated'&&entry.coach_note));const coachFeedbackHtml=feedbackHistory.length?'<div class="video-result-section video-coach-feedback-history"><b>Historique des validations du coach</b><p class="tiny muted">'+feedbackHistory.length+' retour(s) enregistré(s) · '+feedbackRecords.length+' critère(s) validé(s) avec commentaire, conservé(s) comme références pédagogiques privées. Aucun entraînement automatique du modèle.</p><details><summary>Consulter les retours conservés</summary>'+feedbackHistory.slice().reverse().map(event=>'<article><strong>'+escapeHtml(event.gesture_id||'Geste non précisé')+' · '+escapeHtml(new Date(event.created_at).toLocaleString('fr-FR'))+'</strong>'+event.entries.map(entry=>'<p><b>'+escapeHtml(entry.criterion)+'</b> · '+escapeHtml(entry.status)+'<br>'+escapeHtml(entry.coach_note||'Aucun commentaire ajouté.')+'</p>').join('')+'</article>').join('')+'</details></div>':'';
    const biomechanicalPlans=Array.isArray(targetedEvidence?.biomechanical_tool_plans)?targetedEvidence.biomechanical_tool_plans:[];
    const biomechanicalPlanHtml=biomechanicalPlans.length?'<div class="video-result-section video-biomechanical-plan"><b>Protocole biomécanique sélectionné automatiquement</b><p class="tiny muted">Les outils sont choisis selon le geste et le critère du coach. Un outil bloqué n’est pas simulé : il manque une preuve vidéo ou un capteur adapté.</p>'+biomechanicalPlans.map(plan=>{const toolLabels={freeze_frame:'Arrêt sur image',distance:'Distance joueur-balle',timeline:'Chronologie',arrows:'Flèches de direction',segment_orientation:'Orientation des segments',joint_angle:'Angle articulaire 2D',body_axis:'Axe du corps',center_path:'Trajectoire du centre du bassin',foot_contact_timeline:'Chronologie des appuis',racket_axis:'Axe de la raquette',trajectory:'Trajectoire de raquette',ball_path:'Trajectoire de balle',height_reference:'Repère de hauteur',coach_observation:'Observation du coach'};const statusLabels={ready_for_coach_review:'Protocole exploitable · validation coach requise',partial_capture:'Protocole partiel · certaines preuves manquent',insufficient_capture:'Capture insuffisante pour les outils demandés',coach_clarification_required:'Précision du critère nécessaire'};return '<article class="video-biomechanical-plan-card"><div class="video-biomechanical-plan-head"><strong>'+escapeHtml(plan.criterion||'Critère')+'</strong><span class="tag">'+escapeHtml(statusLabels[plan.status]||plan.status||'À vérifier')+'</span></div><p>'+escapeHtml(plan.reason||'')+'</p>'+(plan.stroke_specific_guidance?'<p class="tiny"><b>Repère spécifique au geste :</b> '+escapeHtml(plan.stroke_specific_guidance)+'</p>':'')+'<div class="video-biomechanical-tool-list">'+(Array.isArray(plan.annotations)?plan.annotations.map(item=>'<span class="video-biomechanical-tool '+(item.enabled?'is-enabled':'is-blocked')+'"><b>'+(item.enabled?'✓':'×')+'</b> '+escapeHtml(toolLabels[item.tool]||item.tool)+' · '+escapeHtml(item.reliability||'à vérifier')+'</span>').join(''):'')+'</div>'+(Array.isArray(plan.missing_evidence)&&plan.missing_evidence.length?'<small>Preuves manquantes : '+plan.missing_evidence.map(escapeHtml).join(' · ')+'</small>':'')+(Array.isArray(plan.cautions)&&plan.cautions.length?'<small>'+plan.cautions.map(escapeHtml).join(' ')+'</small>':'')+'</article>';}).join('')+'<p class="tiny muted">'+escapeHtml(targetedEvidence.tool_selection_policy||'Validation finale obligatoire par le coach.')+'</p></div>':'';
    const phaseSegmentationHtml=!targetedEvidence?.indicators?.length&&Array.isArray(phaseSegmentation?.phases)&&phaseSegmentation.phases.length?'<div class="video-result-section"><b>Phases présumées du mouvement</b><p class="tiny muted">Repérage temporel indicatif à partir du mouvement 2D combiné du poignet, du coude, du tronc et des appuis. Aucun contact raquette-balle n’est détecté.</p>'+phaseSegmentation.phases.map(phase=>'<article><strong>'+escapeHtml(phase.label||phase.id)+'</strong><p>'+escapeHtml(String(phase.start_seconds??'—'))+' s → '+escapeHtml(String(phase.end_seconds??'—'))+' s · confiance '+escapeHtml(phase.confidence||'faible')+'</p><small>'+escapeHtml(phase.basis||'')+'</small></article>').join('')+'</div>':'';
    const objectTracking={...(targetedEvidence?.object_tracking||{}),...(result.local_object_tracking||{})};
    const objectTrackingRelevant=Array.isArray(targetedEvidence?.indicators)&&targetedEvidence.indicators.some(item=>/balle|raquette|contact|lancer/i.test(item.indicator));const objectTrackingHtml=objectTrackingRelevant&&(objectTracking.ball||objectTracking.racket_head||objectTracking.racket_handle||objectTracking.racket_axis)?'<div class="video-result-section"><b>Suivi local balle / raquette</b><p class="tiny muted">Un détecteur local de classe générique « sports ball » peut proposer un objet sphérique ; il ne distingue pas spécifiquement une balle de tennis. Cette proposition n’est pas une identification et doit être vérifiée visuellement par le coach. La tête et le manche peuvent être suivis après deux points initiaux choisis par le coach, afin d’estimer un axe 2D. Les points doivent être contrôlés image par image ; une proximité 2D ne prouve jamais un contact.</p>'+['ball','racket_head','racket_handle','racket_axis'].filter(key=>objectTracking[key]).map(key=>{const item=objectTracking[key],label=key==='ball'?'Objet sphérique candidat':key==='racket_head'?'Tête de raquette':key==='racket_handle'?'Manche de raquette':'Axe 2D de la raquette',samples=(item.observations||[]).filter(point=>Number.isFinite(point.x)&&Number.isFinite(point.y)),checkpoints=[...new Map([samples[0],samples[Math.floor((samples.length-1)/2)],samples[samples.length-1]].filter(Boolean).map(point=>[point.timestamp_ms,point])).values()];return '<article><strong>'+label+'</strong><p>'+escapeHtml(String(item.tracked_frames||0))+' image(s) suivie(s) · '+escapeHtml(item.status||'état inconnu')+'</p>'+(key==='racket_axis'&&item.observations?.length?'<small>Orientation 2D moyenne : '+escapeHtml(String((item.observations.reduce((sum,point)=>sum+(point.angle_2d_deg||0),0)/item.observations.length).toFixed(1)))+'° · image uniquement</small>':'<small>'+(item.automatic_initialization?'Détection automatique locale · ':'Initialisation manuelle du coach · ')+escapeHtml(item.method||'suivi local')+'</small>')+(item.explanation?'<small>'+escapeHtml(item.explanation)+'</small>':'')+(item.limitations?.length?'<small>'+escapeHtml(item.limitations[0])+'</small>':'')+(checkpoints.length?'<div class="video-track-checkpoints">'+checkpoints.map(point=>'<button type="button" class="btn subtle" data-video-track-seek data-video-id="'+row.id+'" data-track-time="'+point.timestamp_ms+'">'+(point.timestamp_ms/1000).toFixed(2)+' s · '+Math.round((point.confidence||0)*100)+' %</button>').join('')+'</div>':'')+'</article>';}).join('')+(objectTracking.contact_candidate?'<article><strong>Proximité balle-raquette</strong><p>'+escapeHtml(objectTracking.contact_candidate.explanation||objectTracking.contact_candidate.status||'À vérifier')+'</p><small>Indice 2D uniquement · confirmation visuelle obligatoire.</small></article>':'')+'</div>':'';

    const resultHtml = '<div class="video-result"><div class="video-summary"><b>Synthèse pédagogique locale</b><p>'+escapeHtml(result.summary||'Aucune synthèse fournie.')+'</p><span class="tag">Confiance détection : '+escapeHtml(result.confidence||row.confidence||'non précisée')+'</span>' +(result.confidence_scope?'<p class="tiny muted">'+escapeHtml(result.confidence_scope)+'</p>':'')+'</div>'+gestureDetectionHtml+targetedEvidenceHtml+coachFeedbackHtml+biomechanicalPlanHtml+phaseSegmentationHtml+objectTrackingHtml+(Array.isArray(result.technical_readout)&&result.technical_readout.length?'<div class="video-result-section"><b>Mesures corporelles descriptives</b><p class="tiny muted">Valeurs mesurées sur les images visibles. Elles ne constituent pas une note technique et doivent être interprétées selon le plan de caméra.</p><div class="video-technical-readout">'+result.technical_readout.map(metric=>'<article><strong>'+escapeHtml(metric.label||metric.key)+'</strong><span>'+(metric.mean!==null&&metric.mean!==undefined?escapeHtml(String(metric.mean))+' '+escapeHtml(metric.unit||''):metric.total!==null&&metric.total!==undefined?escapeHtml(String(metric.total)):'—')+'</span><small>'+(metric.min!==null&&metric.min!==undefined?'Min '+escapeHtml(String(metric.min))+' · ':'')+(metric.max!==null&&metric.max!==undefined?'Max '+escapeHtml(String(metric.max))+' · ':'')+escapeHtml(String(metric.valid_samples||0))+' images exploitables</small></article>').join('')+'</div></div>':'')+(pose.available&&poseOverlay?'<div class="video-pose-panel"><div class="video-result-section"><b>Repères articulaires détectés sur le téléphone</b><p class="tiny muted">Squelette et articulations repérés automatiquement. Les angles sont des estimations 2D, pas des mesures biomécaniques certifiées.</p><div class="video-segment-gallery"><div class="video-segment-gallery-head"><b>Analyse segment par segment</b><small>Chaque image est horodatée et annotée avec les repères détectés.</small></div><div class="video-segment-grid">'+poseKeyframes.map((frame,index)=>{
  const image=typeof frame.overlay_data_url==='string'&&/^data:image\/jpeg;base64,/.test(frame.overlay_data_url)?frame.overlay_data_url:null,angles=frame.joint_angles||{},landmarks=Array.isArray(frame.landmarks)?frame.landmarks:[],previous=poseFrames.filter(sample=>sample.timestamp<frame.timestamp).at(-1),previousLandmarks=Array.isArray(previous?.landmarks)?previous.landmarks:[],jointNames={11:'Épaule gauche',12:'Épaule droite',13:'Coude gauche',14:'Coude droit',15:'Poignet gauche',16:'Poignet droit',23:'Hanche gauche',24:'Hanche droite',25:'Genou gauche',26:'Genou droit',27:'Cheville gauche',28:'Cheville droite'},angleKeys={11:'left_arm_torso',12:'right_arm_torso',13:'left_elbow',14:'right_elbow',25:'left_knee',26:'right_knee'},angleLabels={left_arm_torso:'Angle bras-tronc gauche',right_arm_torso:'Angle bras-tronc droit',left_elbow:'Angle du coude gauche',right_elbow:'Angle du coude droit',left_knee:'Angle du genou gauche',right_knee:'Angle du genou droit'},links=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
  const frameEvidence=frame.targeted_evidence||{},criterionText=(Array.isArray(frameEvidence.criterion_labels)?frameEvidence.criterion_labels:[]).join(' ').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,''),dominantSide=targetedEvidence?.handedness==='left'?'left':'right',relevantJointIndices=new Set();
  const addRelevant=(...indices)=>indices.forEach(index=>relevantJointIndices.add(index));
  if(/coude|bras|raquette|poignet|lancer|contact|balle/.test(criterionText))addRelevant(...(dominantSide==='left'?[11,13,15]:[12,14,16]),...(/angle bras.tronc|angle du bras/.test(criterionText)?(dominantSide==='left'?[23]:[24]):[]));
  if(/genou|jambe|flexion des jambes|extension des jambes/.test(criterionText))addRelevant(23,24,25,26,27,28);
  if(/appui|pied|ecartement/.test(criterionText))addRelevant(23,24,25,26,27,28,31,32);
  if(/tronc|posture|inclinaison|epaule|shoulder|bassin|pelvis/.test(criterionText))addRelevant(11,12,23,24);
  if(!relevantJointIndices.size)addRelevant(11,12,13,14,15,16,23,24,25,26,27,28,31,32);
  const lines=links.filter(([a,b])=>relevantJointIndices.has(a)&&relevantJointIndices.has(b)&&(landmarks[a]?.visibility??0)>=.45&&(landmarks[b]?.visibility??0)>=.45).map(([a,b])=>'<line x1="'+(landmarks[a].x*1000)+'" y1="'+(landmarks[a].y*1000)+'" x2="'+(landmarks[b].x*1000)+'" y2="'+(landmarks[b].y*1000)+'"/>').join('');
  const joints=landmarks.map((point,jointIndex)=>{
    if(!relevantJointIndices.has(jointIndex)||(point?.visibility??0)<.45)return '';
    const before=previousLandmarks[jointIndex],delta=before&&(before.visibility??0)>=.45?Math.hypot(point.x-before.x,point.y-before.y):null,requestedAngle=(/angle du coude|flexion du coude/.test(criterionText)&&[13,14].includes(jointIndex))||(/angle bras.tronc|angle du bras/.test(criterionText)&&[11,12].includes(jointIndex))||(/genou|jambe|flexion des jambes|extension des jambes/.test(criterionText)&&[25,26].includes(jointIndex)),angleKey=requestedAngle?angleKeys[jointIndex]:null,angle=angleKey?angles[angleKey]:null;
    return '<circle class="video-pose-joint" tabindex="0" role="button" aria-label="'+escapeHtml(jointNames[jointIndex]||('Articulation '+jointIndex))+'" data-analysis-id="'+row.id+'" data-pose-timestamp="'+frame.timestamp+'" data-pose-joint-index="'+jointIndex+'" data-pose-joint-label="'+escapeHtml(jointNames[jointIndex]||('Articulation '+jointIndex))+'" data-pose-angle-label="'+escapeHtml(angleKey?angleLabels[angleKey]:'Aucun angle associé')+'" data-pose-angle="'+(Number.isFinite(angle)?angle:'')+'" data-pose-delta="'+(Number.isFinite(delta)?delta.toFixed(4):'')+'" data-pose-x="'+point.x+'" data-pose-y="'+point.y+'" data-pose-visibility="'+(point.visibility??0)+'" cx="'+(point.x*1000)+'" cy="'+(point.y*1000)+'" r="13"/>';
  }).join('');
  const criterionMeasurements=frameEvidence.criterion_measurements&&typeof frameEvidence.criterion_measurements==='object'?frameEvidence.criterion_measurements:{},criterionObservations=Array.isArray(frameEvidence.criterion_observations)?frameEvidence.criterion_observations:[],criterionEvidenceHtml=criterionObservations.length?criterionObservations.map(item=>{const criterion=String(item.criterion||''),values=criterionMeasurements[criterion]||{},metrics=Object.entries(values).filter(([,value])=>Number.isFinite(Number(value)));return '<div class="video-keyframe-criterion"><b>'+escapeHtml(criterion)+'</b><p>'+escapeHtml(item.observation||'Observation du coach requise.')+'</p>'+(metrics.length?metrics.map(([key,value])=>'<span>'+escapeHtml(key.replace(/_/g,' '))+' : <strong>'+escapeHtml(String(Number(value).toFixed(2)))+'</strong> '+(key.includes('ratio')?'ratio image':/(angle|elbow|knee)/.test(key)?'°':'repère 2D')+'</span>').join(''):'<small>Non mesurable sur cette image-clé : aucune donnée ciblée suffisamment fiable. Vérification visuelle du coach requise.</small>')+'<small>'+escapeHtml(item.technical_note||'Validation du coach requise.')+'</small></div>';}).join(''):Object.entries(criterionMeasurements).map(([criterion,values])=>{const metrics=Object.entries(values||{}).filter(([,value])=>Number.isFinite(Number(value)));return '<div class="video-keyframe-criterion"><b>'+escapeHtml(criterion)+'</b>'+(metrics.length?metrics.map(([key,value])=>'<span>'+escapeHtml(key.replace(/_/g,' '))+' : <strong>'+escapeHtml(String(Number(value).toFixed(2)))+'</strong> '+(key.includes('ratio')?'ratio image':/(angle|elbow|knee)/.test(key)?'°':'repère 2D')+'</span>').join(''):'<small>Aucune mesure chiffrée exploitable sur cette image-clé. Observation du coach requise.</small>')+'</div>';}).join('');return '<article class="video-segment-card"><div class="video-segment-image">'+(image?'<img src="'+escapeHtml(image)+'" alt="Image-clé analysée à '+escapeHtml(String(frame.timestamp))+' secondes">':'<div class="video-segment-no-image">Repères non disponibles</div>')+'<svg class="video-pose-joint-map" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Squelette interactif">'+lines+joints+'</svg></div><div class="video-segment-details"><b>Image-clé '+(index+1)+' · '+escapeHtml(String(frame.timestamp))+' s</b><div class="video-keyframe-selected-criteria"><b>Observations et mesures des critères sélectionnés</b><small>'+ (frameEvidence.selection_basis==='requested_criterion_measurement'?'Mesure liée au critère sélectionné.':'Repère visuel proposé pour validation du coach ; aucune mesure ciblée disponible.') +'</small>'+(criterionEvidenceHtml||'<small>Aucune mesure ciblée n’a été enregistrée pour cette image-clé. Vérification visuelle du coach requise.</small>')+'</div><button type="button" class="btn subtle" data-pose-seek data-analysis-id="'+row.id+'" data-pose-timestamp="'+frame.timestamp+'">Ouvrir à '+frame.timestamp+' s</button></div></article>';;
}).join('')+'</div><div class="video-pose-inspector" data-video-pose-inspector data-analysis-id="'+row.id+'"><b>Laboratoire biomécanique interactif</b><p class="tiny muted">Sélectionne un point du squelette pour afficher l’articulation, l’angle disponible et son déplacement apparent depuis l’échantillon précédent.</p><div data-video-pose-inspector-result aria-live="polite">Aucune articulation sélectionnée.</div>'+(isCoach?'<div class="video-custom-angle-tools"><b>Angle personnalisé A–B–C</b><small data-custom-angle-status>Choisis trois articulations : A, sommet (B), C.</small><div data-custom-angle-result aria-live="polite">La mesure apparaîtra après la troisième sélection.</div><button type="button" class="btn subtle" data-custom-angle-reset>Réinitialiser les trois points</button><small>Mesure géométrique 2D dans l’image, pas un angle anatomique 3D.</small></div>':'<small class="tiny muted">Les angles personnalisés sont configurés par le coach.</small>')+(isCoach?'<button type="button" class="btn subtle" data-pose-measure data-analysis-id="'+row.id+'" disabled>Mesurer sur la vidéo</button>':'<small class="tiny muted">La mesure graphique est réservée au coach.</small>')+'</div><div class="video-annotation-legend"><span><i class="legend-joint"></i>Articulations</span><span><i class="legend-foot"></i>Orientation / placement des pieds</span><span><i class="legend-push"></i>Déplacement apparent / poussée estimée</span></div></div><div class="court-calibration-wrap"><img class="video-pose-overlay" src="'+escapeHtml(poseOverlay)+'" alt="Image de tennis annotée avec les articulations détectées"><canvas class="court-calibration-canvas" data-court-calibration data-analysis-id="'+row.id+'" data-initial-points="'+escapeHtml(JSON.stringify(pose.calibration?.points||[]))+'"></canvas></div><div class="court-calibration-tools"><b>Calibration par les lignes du court</b><p class="tiny muted">Caméra fixe recommandée. Clique dans l’ordre sur les 4 intersections des lignes de fond et des lignes de couloir de double : proche gauche, proche droite, fond droit, fond gauche.</p><button class="btn subtle" type="button" data-court-calibrate data-analysis-id="'+row.id+'">Calibrer le court et estimer l’écart des appuis</button><small data-court-calibration-status="'+row.id+'">'+(pose.calibration?.mean_foot_spacing_m?'Calibration enregistrée · écart moyen estimé : '+escapeHtml(String(pose.calibration.mean_foot_spacing_m))+' m':'4 points à sélectionner sur l’image')+'</small></div><div class="video-pose-metrics"><span><b>'+escapeHtml(String(pose.summary?.frames_detected||poseFrames.length))+'</b><small>images détectées</small></span><span><b>'+escapeHtml(String(Math.round((pose.summary?.mean_visibility||0)*100)))+' %</b><small>visibilité moyenne</small></span><span><b>'+escapeHtml(String(poseFrame?.timestamp??'—'))+' s</b><small>image repère</small></span></div>'+(Number.isFinite(pose.summary?.analysis_start_seconds)&&Number.isFinite(pose.summary?.analysis_end_seconds)?'<p class="tiny muted">Fenêtre analysée : '+escapeHtml(String(pose.summary.analysis_start_seconds))+' s → '+escapeHtml(String(pose.summary.analysis_end_seconds))+' s · cadence : '+escapeHtml(String(pose.summary.sample_rate_hz||'—'))+' images/s</p>':'')+(poseFrame?.joint_angles&&!targetedEvidence?.indicators?.length?'<p class="tiny muted">Angles estimés (genoux) : gauche '+escapeHtml(String(poseFrame.joint_angles.left_knee??'—'))+'° · droit '+escapeHtml(String(poseFrame.joint_angles.right_knee??'—'))+'°</p>':'')+(!targetedEvidence?.indicators?.length?'<p class="tiny muted">Écart des pieds : '+escapeHtml(String(Math.round((poseFrame?.foot_spacing_image_ratio||0)*100)))+' % de la largeur de l’image. '+escapeHtml(pose.summary?.measurements_note||'Pas de mesure en centimètres sans calibration du court.')+'</p>':'')+'</div></div>':'')+(phases.length&&!targetedEvidence?.indicators?.length?'<div class="video-result-section"><b>Repères temporels échantillonnés · pas une détection automatique des phases</b>'+phases.map(x=>'<article><strong>'+escapeHtml(x.phase||'Séquence')+' · '+escapeHtml(x.timestamp||'')+'</strong><p>'+escapeHtml(x.observation||'')+'</p></article>').join('')+'</div>':'')+(strengths.length?'<div class="video-result-section"><b>Qualité des repères détectés</b><ul>'+strengths.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul></div>':'')+(result.next_session_focus?'<div class="video-next-focus"><span>OBJECTIF DE LA PROCHAINE SÉANCE</span><strong>'+escapeHtml(result.next_session_focus)+'</strong></div>':'')+(corrections.length?'<div class="video-result-section"><b>Pistes pédagogiques à valider par le coach</b>'+corrections.map((x,index)=>'<article class="video-pedagogy-card"><div class="video-pedagogy-heading"><strong>'+escapeHtml(x.priority||'Priorité '+(index+1))+'</strong><span>À travailler</span></div><div class="video-pedagogy-field"><small>1 · Point à vérifier sur la vidéo</small><p>'+escapeHtml(x.observation||'Observation non précisée.')+'</p></div><div class="video-pedagogy-field"><small>2 · Consigne à donner au joueur</small><p class="video-correction">'+escapeHtml(x.correction||'À préciser par le coach.')+'</p></div>'+(x.exercise_name||x.exercise_setup?'<div class="video-pedagogy-field"><small>3 · Exercice correctif</small><strong>'+escapeHtml(x.exercise_name||'Exercice à définir')+'</strong><p>'+escapeHtml(x.exercise_setup||'')+'</p></div>':'')+(x.verification_goal?'<div class="video-pedagogy-field"><small>4 · À vérifier à la prochaine séance</small><p>'+escapeHtml(x.verification_goal)+'</p></div>':'')+(x.success_criteria?'<div class="video-pedagogy-check"><b>Critère de réussite</b><p>'+escapeHtml(x.success_criteria)+'</p></div>':'')+'</article>').join('')+'</div>':'')+(drills.length?'<div class="video-result-section"><b>Exercices suggérés</b>'+drills.map(x=>'<article><strong>'+escapeHtml(x.name||'Exercice')+'</strong><p>'+escapeHtml(x.objective||'')+'</p><small>'+escapeHtml(x.setup||'')+'</small></article>').join('')+'</div>':'')+'</div>';
    const curriculumHtml='';
    const savedAnnotations=normalizeVideoAnnotations(result.video_annotations);
    const annotationLayer='<svg class="video-annotation-layer" data-video-annotation-layer data-video-id="'+row.id+'" data-drawing="false" data-initial-annotations="'+escapeHtml(JSON.stringify(savedAnnotations))+'" data-pose-frames="'+escapeHtml(JSON.stringify(poseFrames))+'" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Annotations pédagogiques et repères articulaires synchronisés avec la vidéo" role="img">'+renderVideoAnnotationSvg(savedAnnotations,row.id)+'</svg>';
    const annotationTools=isCoach?'<div class="video-annotation-tools" data-video-annotation-tools><label>Outil<select data-video-annotation-tool><option value="arrow">Flèche</option><option value="line">Ligne</option><option value="circle">Cercle / zone</option><option value="freehand">Tracé libre</option></select></label><label>Couleur<select data-video-annotation-color><option value="#ff5a5f">Rouge</option><option value="#ffe66d">Jaune</option><option value="#36d399">Vert</option><option value="#4da3ff">Bleu</option><option value="#ffffff">Blanc</option></select></label><label>Durée d’affichage<select data-video-annotation-duration><option value="0.5">0,5 s</option><option value="1.5" selected>1,5 s</option><option value="3">3 s</option><option value="5">5 s</option></select></label><button type="button" class="btn subtle" data-video-annotation-toggle data-video-id="'+row.id+'" aria-pressed="false">＋ Annoter la vidéo</button><button type="button" class="btn subtle" data-video-annotation-move-toggle data-video-id="'+row.id+'" aria-pressed="false">↔ Déplacer un tracé</button><button type="button" class="btn subtle" data-video-annotation-point-toggle data-video-id="'+row.id+'" aria-pressed="false">⌖ Modifier les points</button><button type="button" class="btn subtle" data-video-annotation-undo data-video-id="'+row.id+'">Annuler le dernier tracé</button><button type="button" class="btn primary" data-video-annotation-save data-video-id="'+row.id+'">Enregistrer les annotations</button><div class="video-annotation-timeline"><div class="video-annotation-timeline-heading"><b>Timeline des tracés</b><small>Modifie les temps ou retire un tracé, puis enregistre.</small></div>'+(savedAnnotations.length?savedAnnotations.map((annotation,index)=>{const start=Number.isFinite(annotation.start_seconds)?annotation.start_seconds:0;const end=Number.isFinite(annotation.end_seconds)?annotation.end_seconds:Math.min(20,start+1.5);return '<div class="video-annotation-row" data-video-annotation-row><span class="video-annotation-row-label">#'+(index+1)+' · '+escapeHtml(annotation.tool)+'</span><div class="video-annotation-track" data-video-annotation-track data-video-id="'+row.id+'" data-annotation-id="'+escapeHtml(annotation.id)+'" role="group" aria-label="Déplacer le début ou la fin du tracé entre 0 et 20 secondes"><span class="video-annotation-track-fill" style="left:'+(start/20*100)+'%;width:'+((end-start)/20*100)+'%"></span><button type="button" class="video-annotation-handle video-annotation-handle-start" data-video-annotation-handle="start" style="left:'+(start/20*100)+'%" aria-label="Début à '+start+' secondes"></button><button type="button" class="video-annotation-handle video-annotation-handle-end" data-video-annotation-handle="end" style="left:'+(end/20*100)+'%" aria-label="Fin à '+end+' secondes"></button></div><label>Début (s)<input type="number" min="0" max="20" step="0.05" value="'+start+'" data-video-annotation-time="start" data-video-id="'+row.id+'" data-annotation-id="'+escapeHtml(annotation.id)+'"></label><label>Fin (s)<input type="number" min="0" max="20" step="0.05" value="'+end+'" data-video-annotation-time="end" data-video-id="'+row.id+'" data-annotation-id="'+escapeHtml(annotation.id)+'"></label><button type="button" class="btn subtle" data-video-annotation-delete data-video-id="'+row.id+'" data-annotation-id="'+escapeHtml(annotation.id)+'">Supprimer</button></div>';}).join(''):'<p class="tiny muted">Aucun tracé pour le moment.</p>')+'</div></div></div>':'';
    const keyframeTimes=poseKeyframes.map(frame=>Number(frame.timestamp)).filter(Number.isFinite).sort((a,b)=>a-b);
    const keyframeTimeline=keyframeTimes.length?'<div class="video-keyframe-panel"><div class="video-keyframe-heading"><b>Images-clés du geste</b><small>Repères synchronisés avec la vidéo originale</small></div><div class="video-keyframe-track">'+keyframeTimes.map((time,index)=>'<button type="button" class="video-keyframe-marker" data-video-keyframe-marker data-video-keyframe-seek="'+time+'" data-video-id="'+row.id+'" style="left:'+(Math.max(0,Math.min(1,time/Math.max(1,Number(pose.summary?.analysis_end_seconds)||20)))*100)+'%" aria-label="Aller à l’image-clé '+(index+1)+' à '+time.toFixed(2)+' secondes"><span>'+(index+1)+'</span></button>').join('')+'</div><div class="video-keyframe-actions">'+keyframeTimes.map((time,index)=>'<button type="button" class="btn subtle" data-video-keyframe-seek="'+time+'" data-video-id="'+row.id+'">'+(index+1)+' · '+time.toFixed(2)+' s</button>').join('')+'</div><small data-video-keyframe-status aria-live="polite">Les arrêts automatiques sont activés ; tu peux les désactiver avec le bouton ci-dessus.</small></div>':'';
    const analysisDashboard=(()=>{
      const sampleCount=poseFrames.filter(frame=>frame?.tracking_status==='tracked').length;
      const gestureLabel=gestureDetection?.label||gestureDetection?.gesture||'Geste non déterminé';
      const confidence=Number(gestureDetection?.confidence);
      const confidenceLabel=Number.isFinite(confidence)?Math.round(confidence*100)+' % · indice heuristique':'À confirmer';
      const phases=Array.isArray(phaseSegmentation?.phases)?phaseSegmentation.phases:[];
      const phaseNames=phases.map((phase,index)=>{
        const label=phase.label||phase.name||phase.phase_label||phase.phase_id||('Phase '+(index+1));
        const start=Number(phase.start_seconds??phase.start_time??phase.start);
        const end=Number(phase.end_seconds??phase.end_time??phase.end);
        const range=Number.isFinite(start)&&Number.isFinite(end)?' · '+start.toFixed(1)+'–'+end.toFixed(1)+' s':'';
        return '<span class="video-sequence-phase"><i></i><b>'+escapeHtml(String(label).replace(/[_-]+/g,' '))+'</b><small>'+range+'</small></span>';
      }).join('');
      const phaseNote=phaseSegmentation?.note||'Découpage cinématique indicatif ; les phases techniques et le contact balle-raquette ne sont pas certifiés.';
      return '<section class="video-analysis-dashboard" aria-label="Tableau de bord de l’analyse vidéo"><div class="video-dashboard-heading"><div><p class="eyebrow">LECTURE INTELLIGENTE</p><h4>Analyse de la séquence</h4></div><span class="video-dashboard-live"><i></i> Analyse locale</span></div><div class="video-dashboard-metrics"><article class="video-dashboard-metric"><small>SUIVI CORPOREL</small><strong>'+sampleCount+'</strong><span>échantillons de pose exploitables</span></article><article class="video-dashboard-metric"><small>GESTE RECONNU</small><strong class="video-dashboard-gesture">'+escapeHtml(gestureLabel)+'</strong><span>Indice : '+confidenceLabel+'</span></article><article class="video-dashboard-metric"><small>VITESSE DE BALLE</small><strong>—</strong><span>Non mesurée · calibration spatiale absente</span></article></div>'+(phaseNames?'<div class="video-dashboard-sequence"><div class="video-dashboard-section-title"><b>Séquence du mouvement</b><small>'+phases.length+' repère(s) temporel(s)</small></div><div class="video-sequence-track">'+phaseNames+'</div><p class="video-dashboard-empty">'+escapeHtml(phaseNote)+'</p></div>':'<div class="video-dashboard-sequence"><div class="video-dashboard-section-title"><b>Séquence du mouvement</b><small>Phases non disponibles</small></div><p class="video-dashboard-empty">'+escapeHtml(phaseNote)+'</p></div>')+'<p class="video-dashboard-footnote">Les indicateurs sont affichés uniquement lorsqu’ils reposent sur des données réellement disponibles. Les échantillons de pose ne représentent pas toutes les images de la vidéo ; les phases sont des repères cinématiques, pas un diagnostic technique.</p></section>';
    })();
    const video=row.video_url?'<div class="video-review-player"><div class="video-annotation-stage"><video class="video-analysis-player" data-video-player="'+row.id+'" data-pose-keyframes="'+escapeHtml(JSON.stringify(keyframeTimes))+'" data-next-keyframe-index="0" controls playsinline preload="metadata" src="'+escapeHtml(row.video_url)+'"></video>'+annotationLayer+'</div>'+keyframeTimeline+'<div class="video-review-controls"><button type="button" class="btn subtle" data-video-keyframe-pause data-video-id="'+row.id+'" aria-pressed="true">Ⅱ Arrêts automatiques activés</button><button type="button" class="btn subtle" data-video-step="-1" data-video-id="'+row.id+'">− 1 image</button><button type="button" class="btn subtle" data-video-step="1" data-video-id="'+row.id+'">+ 1 image</button><button type="button" class="btn subtle" data-video-rate="0.25" data-video-id="'+row.id+'">0,25×</button><button type="button" class="btn subtle" data-video-rate="0.5" data-video-id="'+row.id+'">0,5×</button><button type="button" class="btn subtle" data-video-rate="1" data-video-id="'+row.id+'">1×</button><button type="button" class="btn subtle" data-video-loop data-video-id="'+row.id+'">Boucle</button>'+(isCoach?'<button type="button" class="btn subtle" data-video-track-seed="ball" data-video-id="'+row.id+'">Pointer la balle</button><button type="button" class="btn subtle" data-video-track-seed="racket_head" data-video-id="'+row.id+'">Pointer la tête de raquette</button><button type="button" class="btn subtle" data-video-track-seed="racket_handle" data-video-id="'+row.id+'">Pointer le manche</button><small class="tiny muted" data-video-track-status>Suivi local facultatif : sélectionne un objet sur l’image en pause.</small>':'')+'</div><small class="tiny muted" data-video-frame-status>Pas image estimé à 1/30 s avant lecture. La cadence sera mesurée sur les images présentées pendant la lecture ; les vidéos à cadence variable et les limites du navigateur peuvent créer un écart.</small>'+'</div>':'<p class="tiny muted">Aperçu vidéo indisponible.</p>';
    const timestampNotesHtml='';
    const status=row.status==='completed'?'Analyse terminée':row.status==='processing'?'Analyse en cours…':row.status==='failed'?'Analyse à relancer':'Vidéo importée';
    const validation=row.status==='completed'&&isCoach?(result.coach_validation?.evaluation_id?'<div class="video-validation-done"><b>✓ Bilan validé et ajouté à la fiche joueur</b><small>Évaluation enregistrée · vidéo partagée avec le joueur</small></div>':'<form class="video-validation-form"><input type="hidden" name="analysis_id" value="'+row.id+'"><div class="video-validation-heading"><b>Valider le bilan et l’envoyer au joueur</b><small>Les notes sont celles du coach. La synthèse locale est proposée et reste modifiable.</small></div><div class="video-score-grid">'+[['technical_score','Technique'],['tactical_score','Tactique'],['physical_score','Physique'],['mental_score','Mental']].map(([key,label])=>'<label>'+label+' / 20<input type="number" name="'+key+'" min="0" max="20" step="0.5" placeholder="—"></label>').join('')+'</div><label>Synthèse visible sur la fiche joueur<textarea name="player_visible_comment" rows="5" required>'+escapeHtml([result.summary||'',result.strengths?.length?'Points forts : '+result.strengths.join(' ; '):'',result.corrections?.length?'Axes de travail : '+result.corrections.map(item=>item.correction||item.observation).filter(Boolean).join(' ; '):'',result.next_session_focus?'Prochain objectif : '+result.next_session_focus:''].filter(Boolean).join('\n\n'))+'</textarea></label><button class="btn primary" type="submit">Valider et envoyer à la fiche joueur</button></form>'):'';
    return '<article class="panel video-analysis-card"><div class="video-card-heading"><div><p class="eyebrow">'+escapeHtml(player?player.first_name+' '+player.last_name:'Joueur')+' · '+escapeHtml(row.stroke_type)+'</p><h3>'+escapeHtml(row.title)+'</h3><small>'+formatDate(row.created_at,{day:'2-digit',month:'short',year:'numeric'})+' · '+status+'</small></div><span class="tag '+(row.status==='completed'?'tag-green':'')+'">'+escapeHtml(status)+'</span></div>'+video+analysisDashboard+timestampNotesHtml+curriculumHtml+(isCoach&&row.video_path?'<div class="video-resume-panel"><p class="tiny muted">'+(row.status==='completed'?'La vidéo originale est conservée dans Coach In. Tu peux refaire une analyse complète sur ce même fichier, sans le téléverser à nouveau.':'La vidéo est conservée dans l’espace privé Coach In. Tu peux reprendre ou relancer le calcul local sans la sélectionner à nouveau.')+'</p><button class="btn primary" type="button" data-retry-video-analysis="'+row.id+'">'+(row.status==='completed'?'Refaire l’analyse sur cette vidéo':'Reprendre l’analyse locale')+'</button></div>':'')+resultHtml+validation+(row.analysis_error?'<p class="video-error">'+escapeHtml(row.analysis_error)+'</p>':'')+ (isCoach?(row.status==='completed'?'<button type="button" class="btn '+(row.shared_with_player?'subtle':'primary')+'" data-share-video="'+row.id+'" data-shared="'+(row.shared_with_player?'true':'false')+'">'+(row.shared_with_player?'Retirer le transfert':'Transférer au joueur')+'</button>':'<p class="tiny muted">Le transfert sera disponible une fois l’analyse terminée.</p>')+'<button type="button" class="btn subtle" data-delete-video="'+row.id+'">Supprimer la vidéo</button>':'')+'</article>';
  }).join('');
  return (upload||'')+'<section class="panel"><div class="section-heading"><div><p class="eyebrow">HISTORIQUE VIDÉO</p><h2>'+(isCoach?'Mes analyses':'Mes analyses vidéo')+'</h2></div><span class="tag">'+rows.length+' vidéo(s)</span></div>'+(cards||'<div class="empty-state"><h3>Aucune vidéo analysée</h3><p>'+(isCoach?'Importe une première séquence pour obtenir des observations techniques.':'Les analyses que ton coach partagera apparaîtront ici.')+'</p></div>')+'</section>';
}

function messagesPage(isCoach) {
 const partners=isCoach?(state.messagePartners||[]):(state.playerCoaches||[]);
 const primaryCoachKey=String(state.user?.user_metadata?.primary_coach||'').trim().toLowerCase();
 const primaryCoach=partners.find(p=>p.id===state.profile?.primary_coach_id)||partners.find(p=>String(p.first_name||'').trim().toLowerCase()===primaryCoachKey)||null;
 const partnerId=state.messagePartnerId&&partners.some(p=>p.id===state.messagePartnerId)?state.messagePartnerId:(isCoach?'':(primaryCoach?.id||''));
 const allMessages=state.messages||[];
 const messagesFor=partner=>(allMessages.filter(m=>isCoach?m.player_id===partner.id:m.coach_id===partner.id).sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||''))));
 const unreadFor=partner=>allMessages.filter(m=>(isCoach?m.player_id===partner.id:m.coach_id===partner.id)&&m.sender_id!==state.user.id&&!m.read_at).length;
 const displayName=partner=>[partner.first_name,partner.last_name].filter(Boolean).join(' ')||partner.email||'Contact';
 const renderBubbles=rows=>{
  let previousDay='';
  return rows.map(m=>{
   const mine=m.sender_id===state.user.id,mime=String(m.attachment_mime||''),url=escapeHtml(m.attachment_url||''),date=new Date(m.created_at);
   const dayKey=Number.isNaN(date.getTime())?'':date.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
   const dayDivider=dayKey&&dayKey!==previousDay?'<div class="message-day-divider"><span>'+escapeHtml(dayKey)+'</span></div>':'';
   previousDay=dayKey;
   const attachment=!m.attachment_url?'':mime.startsWith('image/')?'<a href="'+url+'" target="_blank" rel="noopener"><img class="message-image-preview" src="'+url+'" alt="'+escapeHtml(m.attachment_name||'Photo jointe')+'"></a>':mime.startsWith('video/')?'<video class="message-video-preview" controls preload="metadata" src="'+url+'"></video>':'<a class="message-attachment" href="'+url+'" target="_blank" rel="noopener" download="'+escapeHtml(m.attachment_name||'document')+'">↗ '+escapeHtml(m.attachment_name||'Pièce jointe')+'</a>';
   return dayDivider+'<article class="message-bubble '+(mine?'message-own':'message-other')+'"><p>'+escapeHtml(m.body||'')+'</p>'+attachment+'<small>'+date.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+' · '+date.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric'})+(mine&&m.read_at?' · Lu':'')+'</small></article>';
  }).join('');
 };
 if(!partners.length)return '<section class="panel"><p class="muted">'+(isCoach?'Associe un joueur à ton effectif pour démarrer une conversation.':'Aucun coach associé à ton compte pour le moment.')+'</p></section>';
 const partner=partners.find(p=>p.id===partnerId);
 if(isCoach&&!partner){
  // Priorité aux conversations avec un message entrant non lu, puis à celles qui attendent une réponse.
  // Les autres conversations restent dans la même liste, triées par date décroissante.
  const conversationPriority=person=>{
   const last=messagesFor(person).at(-1);
   if(unreadFor(person)>0)return 0;
   if(last&&last.sender_id!==state.user.id)return 1;
   return 2;
  };
  const ordered=[...partners].sort((left,right)=>conversationPriority(left)-conversationPriority(right)||String(messagesFor(right).at(-1)?.created_at||'').localeCompare(String(messagesFor(left).at(-1)?.created_at||'')));
  const bands=ordered.map(person=>{
   const rows=messagesFor(person),last=rows.at(-1),unread=unreadFor(person),awaitingReply=!!last&&last.sender_id!==state.user.id,color=/^#[0-9a-f]{6}$/i.test(person.player_color||'')?person.player_color:playerAccent(person.id);
   const preview=last?(last.body||(last.attachment_name?'📎 '+last.attachment_name:'Pièce jointe')):'Aucun message pour le moment · Démarrer une discussion';
   const when=last?new Date(last.created_at).toLocaleString('fr-FR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'';
   return '<button type="button" class="message-conversation-band" style="--player-message-color:'+escapeHtml(color)+'" data-message-open="'+escapeHtml(person.id)+'"><span class="message-conversation-avatar">'+escapeHtml((person.first_name||person.email||'?').slice(0,1).toUpperCase())+'</span><span class="message-conversation-copy"><strong>'+escapeHtml(displayName(person))+'</strong><span>'+escapeHtml(preview)+'</span></span><span class="message-conversation-meta">'+(when?'<small>'+escapeHtml(when)+'</small>':'')+(unread?'<b class="message-unread-count">'+unread+' non lu'+(unread>1?'s':'')+'</b>':'')+(awaitingReply?'<b class="message-pending-label">En attente</b>':'')+'<small>'+rows.length+' message(s)</small></span><span class="message-band-chevron">›</span></button>';
  }).join('');
  return '<section class="panel coach-messaging-panel"><div class="section-heading"><div><p class="eyebrow">MESSAGERIE PRIVÉE</p><h2>Discussions avec mes joueurs</h2></div><span class="tag">'+partners.length+' joueur(s)</span></div><div class="message-conversation-list">'+bands+'</div></section>';
 }
 if(!isCoach&&!partner){
  const options=partners.map(person=>'<option value="'+escapeHtml(person.id)+'">'+escapeHtml([person.first_name,person.last_name].filter(Boolean).join(' ')||'Coach')+'</option>').join('');
  return '<section class="panel message-full-page"><div class="message-full-header"><div><p class="eyebrow">PREMIÈRE CONVERSATION</p><h2>Choisis ton coach</h2><p class="muted">Le coach choisi sera ton interlocuteur principal dans Messages. Tu pourras ensuite ouvrir une conversation avec l’autre coach.</p></div></div><label class="message-partner-picker">Discuter avec <select id="message-partner" class="select-input"><option value="" selected>Choisir Axel ou Margaux</option>'+options+'</select></label></section>';
 }
 const rows=messagesFor(partner),color=/^#[0-9a-f]{6}$/i.test(partner?.player_color||'')?partner.player_color:playerAccent(partner?.id);
 const coachField=isCoach?'':'<input type="hidden" name="coach_id" value="'+partner.id+'">';
 const playerField=isCoach?'<input type="hidden" name="player_id" value="'+partner.id+'">':'';
 const compose='<form id="message-form" class="message-compose message-compose-full">'+coachField+playerField+'<textarea name="body" rows="2" placeholder="Écrire un message…"></textarea><div class="message-compose-bottom"><label class="message-plus-button" title="Ajouter une photo ou une vidéo">＋<input type="file" name="attachment" accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"></label><small class="tiny muted" data-message-file-name>Photo, vidéo ou document</small><button class="btn primary">Envoyer</button></div></form>';
 const header=isCoach?'<button type="button" class="btn subtle" data-message-close>← Toutes les discussions</button>':'<label class="message-partner-picker">Discuter avec <select id="message-partner" class="select-input">'+partners.map(person=>'<option value="'+escapeHtml(person.id)+'" '+(person.id===partnerId?'selected':'')+'>'+escapeHtml([person.first_name,person.last_name].filter(Boolean).join(' ')||'Coach')+(person.id===primaryCoach?.id?' · Coach principal':'')+'</option>').join('')+'</select></label>';
 return '<section class="panel message-full-page" style="--player-message-color:'+escapeHtml(color)+'"><header class="message-full-header">'+header+'<div class="message-full-person"><span class="message-conversation-avatar">'+escapeHtml((partner.first_name||partner.email||'?').slice(0,1).toUpperCase())+'</span><div><p class="eyebrow">ESPACE ÉCHANGE</p><h2>'+escapeHtml(displayName(partner))+'</h2></div></div></header><div class="message-thread message-thread-full">'+(renderBubbles(rows)||'<p class="muted message-empty-thread">Aucun message pour le moment. Envoie le premier message.</p>')+'</div>'+compose+'</section>';
}


function physicalTrainingPage(){
 const plan=state.physicalTrainingPlan;
 const templates=physicalTemplates();
 const saved=state.physicalPrograms||[];
 const criteria=PHYSICAL_CRITERIA;
 const prefs=state.profile?.role==='coach'?(state.coachSettings||{}):{};
 const physicalAge=['4-6','7-10','11-14','15-17','adult'].includes(prefs.physical_age_group)?prefs.physical_age_group:'11-14';
 const physicalLevel=['debutant','intermediaire','competition'].includes(prefs.physical_level)?prefs.physical_level:'intermediaire';
 const physicalEquipment=['basic','club','minimal'].includes(prefs.physical_equipment)?prefs.physical_equipment:'basic';
 const ageOptions=[['4-6','4–6 ans'],['7-10','7–10 ans'],['11-14','11–14 ans'],['15-17','15–17 ans'],['adult','Adultes']].map(([v,l])=>'<option value="'+v+'" '+(physicalAge===v?'selected':'')+'>'+l+'</option>').join('');
 const levelOptions=[['debutant','Débutant / loisir'],['intermediaire','Intermédiaire'],['competition','Compétition']].map(([v,l])=>'<option value="'+v+'" '+(physicalLevel===v?'selected':'')+'>'+l+'</option>').join('');
 const equipmentOptions=[['basic','Plots, balles, cerceaux'],['club','Matériel complet du club'],['minimal','Plots et balles uniquement']].map(([v,l])=>'<option value="'+v+'" '+(physicalEquipment===v?'selected':'')+'>'+l+'</option>').join('');
 const recommended=plan?recommendPhysicalCycles(plan.criteria):[];
 const criterionFamilies=[...new Set(criteria.map(c=>c.family))];
 const familyMarkup=criterionFamilies.map((family,index)=>{
  const familyCriteria=criteria.filter(c=>c.family===family);
  return '<details class="physical-family-group" '+(index===0?'open':'')+'><summary><span>'+escapeHtml(family)+'</span><small>'+familyCriteria.length+' critères</small><i>⌄</i></summary><div class="physical-family-options">'+familyCriteria.map(c=>'<label class="physical-criterion"><input type="checkbox" name="criteria" value="'+c.id+'" '+(['footwork','reaction','cod'].includes(c.id)?'checked':'')+'><span><b>'+escapeHtml(c.label)+'</b><small>'+escapeHtml(c.goal)+'</small></span></label>').join('')+'</div></details>';
 }).join('');
 const templateMarkup=templates.map(t=>'<details class="physical-template-card"><summary><span><b>'+escapeHtml(t.title)+'</b><small>'+escapeHtml(t.audience)+' · '+t.sessions.length+' séances</small></span><i>⌄</i></summary><div class="physical-template-sessions">'+t.sessions.map((x,i)=>'<button type="button" class="btn subtle" data-physical-template="'+t.id+'" data-physical-session="'+i+'"><b>S'+(i+1)+'</b><span>'+escapeHtml(x.title)+'</span><small>Ouvrir la séance →</small></button>').join('')+'</div></details>').join('');
 return '<section class="panel physical-hero physical-hero-simple"><div><p class="eyebrow">PRÉPARATION PHYSIQUE · TENNIS</p><h2>Construire une séance efficace</h2><p>Choisis tes priorités, adapte le groupe et obtiens une séance prête à utiliser sur le court.</p><div class="physical-hero-pills"><span>'+criteria.length+' qualités physiques</span><span>'+templates.length+' cycles guidés</span><span>4 séances par cycle</span></div></div><div class="physical-mark">60<small>MIN</small></div></section>'+
 '<section class="panel physical-builder physical-builder-simple"><div class="physical-step-heading"><span>1</span><div><p class="eyebrow">PERSONNALISER</p><h2>Que veux-tu développer ?</h2><p>Choisis une à trois qualités physiques pour garder une séance ciblée.</p></div></div><form id="physical-training-form" class="form-grid"><div class="span-2 physical-selection-wrap"><div class="physical-family-list">'+familyMarkup+'</div></div><div class="span-2 physical-step-heading physical-step-heading-small"><span>2</span><div><p class="eyebrow">ADAPTER LE CONTENU</p><h2>Ton groupe</h2></div></div><label>Nombre de joueurs<select name="groupSize">'+Array.from({length:7},(_,i)=>'<option value="'+(i+4)+'">'+(i+4)+' joueurs</option>').join('')+'</select></label><label>Âge<select name="ageGroup">'+ageOptions+'</select></label><label>Niveau<select name="level">'+levelOptions+'</select></label><label>Matériel<select name="equipment">'+equipmentOptions+'</select></label><div class="span-2 physical-builder-footer"><p>La séance comprend un échauffement, des ateliers progressifs et un transfert tennis.</p><button class="btn primary" type="submit">Générer ma séance <span>→</span></button></div></form></section>'+
 (plan?renderPhysicalPlan(plan):'')+
 (recommended.length?'<section class="panel physical-recommendations physical-section-compact"><div class="section-heading"><div><p class="eyebrow">SELON TES PRIORITÉS</p><h2>Cycles recommandés</h2></div><span class="tag">'+recommended.length+' cycles</span></div><div class="physical-template-grid">'+recommended.slice(0,4).map(t=>'<details class="physical-template-card"><summary><span><b>'+escapeHtml(t.title)+'</b><small>'+escapeHtml(t.audience)+' · '+t.matchCount+' critère(s) associés</small></span><i>⌄</i></summary><div class="physical-template-sessions">'+t.sessions.map((x,i)=>'<button type="button" class="btn subtle" data-physical-template="'+t.id+'" data-physical-session="'+i+'"><b>S'+(i+1)+'</b><span>'+escapeHtml(x.title)+'</span></button>').join('')+'</div></details>').join('')+'</div></section>':'')+
 '<details class="panel physical-library-accordion"><summary><span class="physical-accordion-icon">▤</span><span><b>Bibliothèque de cycles</b><small>'+templates.length+' programmes · 4 séances chacun</small></span><i>⌄</i></summary><div class="physical-accordion-content"><p class="tiny muted">Ouvre un programme pour afficher ses quatre séances.</p><div class="physical-template-grid">'+templateMarkup+'</div></div></details>'+
 '<details class="panel physical-library-accordion physical-saved-accordion"><summary><span class="physical-accordion-icon">☆</span><span><b>Mes séances enregistrées</b><small>'+saved.length+' séance(s) sauvegardée(s)</small></span><i>⌄</i></summary><div class="physical-accordion-content">'+(saved.length?saved.map(row=>'<article class="physical-saved-row"><div><b>'+escapeHtml(row.title)+'</b><p>'+escapeHtml((row.focus_criteria||[]).map(id=>criteria.find(c=>c.id===id)?.label||id).join(' · '))+'</p><small>'+escapeHtml(row.age_group||'')+' · '+row.group_size+' joueurs · '+new Date(row.created_at).toLocaleDateString('fr-FR')+'</small></div><div><button class="btn subtle" data-physical-open="'+row.id+'">Ouvrir</button><button class="btn danger" data-physical-delete="'+row.id+'">Supprimer</button></div></article>').join(''):'<p class="tiny muted">Les séances enregistrées apparaîtront ici.</p>')+'</div></details>'+
 '<details class="panel physical-library-accordion"><summary><span class="physical-accordion-icon">✓</span><span><b>Référentiel des qualités physiques</b><small>'+criteria.length+' critères de travail</small></span><i>⌄</i></summary><div class="physical-accordion-content"><div class="physical-criteria-reference">'+criteria.map(c=>'<div><b>'+escapeHtml(c.label)+'</b><small>'+escapeHtml(c.goal)+'</small></div>').join('')+'</div><p class="tiny muted">Les critères servent de base à la construction des séances spécifiques au tennis.</p></div></details>';
}
function renderPhysicalPlan(plan){
 const blocks=plan.blocks||[];
 const parts=[{time:'00–'+String(plan.warmup.minutes).padStart(2,'0'),title:'Échauffement dynamique',duration:plan.warmup.minutes,content:plan.warmup.content},...blocks.map((b,i)=>({time:'Atelier '+(i+1),title:b.title,duration:b.minutes,content:b.how,dose:b.dose,cue:b.cue,setup:b.setup,adaptation:b.adaptation,objective:b.objective,tennisTransfer:b.tennisTransfer,progression:b.progression,regression:b.regression,quality:b.quality})),{time:'Transfert',title:plan.game.title,duration:plan.game.minutes,content:plan.game.content},{time:'Fin',title:'Retour au calme',duration:plan.cooldown.minutes,content:plan.cooldown.content}];
 return '<section class="panel physical-plan"><div class="physical-plan-heading"><div><p class="eyebrow">TA SÉANCE · '+plan.duration+' MINUTES</p><h2>'+escapeHtml(plan.title)+'</h2><p>Déroulé pédagogique prêt à utiliser sur le court.</p></div><span class="physical-plan-total">'+plan.duration+'<small>MIN</small></span></div><div class="physical-plan-progress"><span style="width:100%"></span></div><p class="physical-plan-goal">'+escapeHtml(plan.goal||'')+'</p><div class="physical-plan-meta"><span><b>Public</b>'+escapeHtml(plan.ageLabel||plan.ageGroup)+'</span><span><b>Niveau</b>'+escapeHtml(plan.level)+'</span><span><b>Critères</b>'+escapeHtml((plan.criteriaLabels||[]).join(' · '))+'</span></div><div class="physical-plan-organisation"><strong>Organisation du groupe</strong><p>'+escapeHtml(plan.organization||'')+'</p><p>'+escapeHtml(plan.doseAdjust||'')+'</p></div><div class="physical-timeline">'+parts.map((part,i)=>'<article class="physical-phase '+(i===0?'warmup':i===parts.length-1?'cooldown':'')+'"><div class="physical-phase-time"><span>'+(i===0?'01':i===parts.length-1?String(parts.length).padStart(2,'0'):String(i+1).padStart(2,'0'))+'</span><small>'+escapeHtml(part.time)+' · '+part.duration+' min</small></div><div class="physical-phase-body"><div class="physical-phase-label">'+(i===0?'MISE EN ROUTE':i===parts.length-1?'RÉCUPÉRATION':i===parts.length-2?'TRANSFERT TENNIS':'ATELIER PHYSIQUE')+'</div><h3>'+escapeHtml(part.title)+'</h3>'+(part.objective?'<p><b>Objectif physique</b> · '+escapeHtml(part.objective)+'</p>':'')+(part.setup?'<p><b>Installation</b> · '+escapeHtml(part.setup)+'</p>':'')+'<p>'+escapeHtml(part.content)+'</p>'+(part.dose?'<div class="physical-phase-detail"><b>Volume / récupération</b><p>'+escapeHtml(part.dose)+'</p></div>':'')+(part.cue?'<div class="physical-phase-detail"><b>Consigne coach</b><p>'+escapeHtml(part.cue)+'</p></div>':'')+(part.adaptation?'<div class="physical-phase-detail"><b>Adaptation</b><p>'+escapeHtml(part.adaptation)+'</p></div>':'')+(part.tennisTransfer?'<div class="physical-phase-detail"><b>Transfert tennis</b><p>'+escapeHtml(part.tennisTransfer)+'</p></div>':'')+(part.progression?'<div class="physical-phase-detail"><b>Progression</b><p>'+escapeHtml(part.progression)+'</p></div>':'')+(part.regression?'<div class="physical-phase-detail"><b>Alléger / simplifier</b><p>'+escapeHtml(part.regression)+'</p></div>':'')+(part.quality?'<div class="physical-phase-detail"><b>Critère de réussite</b><p>'+escapeHtml(part.quality)+'</p></div>':'')+'</div></article>').join('')+'</div><div class="physical-safety-note"><strong>Repères d’encadrement</strong><p>Adapter les distances, la vitesse et le nombre de répétitions à l’âge, au niveau et à la fatigue. La qualité d’exécution prime sur la quantité. Arrêter ou modifier en cas de douleur ou de malaise.</p></div><div class="physical-plan-actions"><button type="button" class="btn primary" data-physical-save>Enregistrer dans ma bibliothèque</button><button type="button" class="btn subtle" data-physical-reset>Nouvelle séance</button></div></section>';
}
