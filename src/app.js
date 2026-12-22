import { $, $$, escapeHtml, toast, showDialog, closeDialog, formatDate } from './core/dom.js';
import { state, resetState } from './core/state.js';
import { supabase } from './core/supabase.js';
import { authService } from './services/auth.js';
import { dataService } from './services/data.js';
import { pageMeta, renderPage, libraryItemsForCoach, libraryCard } from './views/pages.js';
import { playerGameCardMarkup } from './views/player-experience.js';
import { bookingService } from './services/booking.js';
import { notificationService } from './services/notifications.js';
import { coachSettingsService } from './services/coach-settings.js';
import { pushService, getPushFunctionError } from './services/push.js';
import { calculateAgeCategory, toLocalISO } from './domain/tennis.js';
import { getCoachSeason } from './domain/seasons.js';
import { getAvailableBookingOptions } from './domain/booking-availability.js';
import { validateWeeklyAvailabilityChange, validateOneOffCoachBlock } from './domain/schedule-coherence.js';
import { PLAYER_COLORS } from './domain/player-colors.js';
import { FFT_RANKINGS } from './domain/fft-ranking.js';
import { normalizeVideoTimestampNotes, createVideoTimestampNote, formatVideoTimestamp } from './domain/video-notes.js';
import { normalizeVideoAnnotations, createVideoAnnotation, renderVideoAnnotationSvg, updateVideoAnnotationWindow, removeVideoAnnotation, moveVideoAnnotation, moveVideoAnnotationPoint } from './domain/video-annotations.js';
import { estimateFrameDuration } from './domain/video-frame-timing.js';
import { buildVideoLearningPlan } from './domain/video-pedagogy.js';
import { calculateCustomAngle2D, summarizeCustomAngleSeries } from './domain/video-custom-angles.js';

import { isTeachingDate, isWithinTeachingWindow, isPrivateLessonDateAllowed, GROUP_SEASON, COACH_B_GROUP_BLOCKS } from './domain/group-calendar.js';
import { groupCriteria, recommendChallenge, hasEvaluationContent, selectRecentObservationDays } from './domain/progression.js';
import { buildSeriesOccurrences, hasGroupCourtCapacity } from './domain/group-series.js';
import { buildPrivateSessionOccurrences } from './domain/private-session-series.js';
import { summarizeGroupSeriesUpdate } from './domain/group-series-update.js';
import { progressionService } from './services/progression.js';
import { recommendSessionExercises, buildMatchTransfer, buildSessionCoachingPlan } from './domain/session-recommendations.js';
import { generateOriginalSession } from './domain/session-generator.js';
import { OBJECTIVES, objectivesForTheme, findObjective } from './domain/session-curriculum.js';
import { buildPhysicalProgram, buildTemplateSession } from './domain/physical-training.js';
const coachObjectives=()=>state.sessionObjectives?.length?state.sessionObjectives:OBJECTIVES;
import { buildSessionProgression } from './domain/session-progression.js';
import { buildAdaptiveTrainingProgram } from './domain/intelligence.js';
import { getCoachScheduleType } from './domain/coach-schedule.js';
import { validateVideoDuration, validateVideoAnalysisWindow } from './domain/video-constraints.js';
import { getVideoIndicators, normalizeVideoIndicators } from './domain/video-indicators.js';
import { solveCourtHomography, calibratedFootDistances } from './domain/court-calibration.js';
const courtCalibrationSelections=new Map();
const videoAnnotationDrafts=new Map();

function currentCoachScheduleType() {
  return getCoachScheduleType(state.profile, state.user);
}

function createRequestUuid() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === 'function') cryptoApi.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}

const stableInviteMatch = window.location.pathname.match(/^\/invitation\/([0-9a-f-]{36})\/?$/i);
let coachInviteToken = new URLSearchParams(window.location.search).get('coach_invite');
let coachInviteError = '';
if (stableInviteMatch) {
  const { data, error } = await supabase.rpc('resolve_coach_referral_link', { p_link_id: stableInviteMatch[1] });
  if (error) coachInviteError = 'Impossible de vérifier ce lien de parrainage. Réessaie dans quelques instants.';
  else {
    coachInviteToken = typeof data === 'string' ? data : data?.token || null;
    if (!coachInviteToken) coachInviteError = 'Ce lien de parrainage est expiré, suspendu ou indisponible.';
  }
}
let signupMode = Boolean(coachInviteToken || stableInviteMatch);
if (signupMode) {
  $('#auth-title').textContent = 'Créer mon compte coach';
  $('#auth-submit').textContent = 'Créer mon compte coach';
  $('#auth-toggle').hidden = true;
  $('#signup-fields').classList.remove('hidden');
  $('#auth-note').textContent = 'Invitation Coach In : le code est renouvelé automatiquement tous les 14 jours. Chaque code ne peut être utilisé qu’une seule fois.';
}
if (stableInviteMatch && !coachInviteToken) {
  $('#auth-error').textContent = coachInviteError;
  $('#auth-error').classList.remove('hidden');
}
let weatherRequest = 0;
let messageChannel = null;
let scheduleChannel = null;
let workspaceChannel = null;
let workspaceRefreshTimer = null;
let workspaceRefreshFirstQueuedAt = 0;
let workspaceRefreshPromise = null;
let workspaceRefreshQueued = false;
let workspaceRetryCount = 0;
let lastWorkspaceRefreshAt = 0;
let scheduleRefreshPromise = null;
let scheduleRefreshTimer = null;
let scheduleRetryTimer = null;
let scheduleRetryCount = 0;
let notificationChannel = null;
let notificationRefreshPromise = null;
let messageRefreshPromise = null;
let notificationRetryCount = 0;
let messageRetryCount = 0;
let videoCameraStream = null;
let videoCameraRecorder = null;
let videoCameraChunks = [];
let videoCameraRecordingTimeout = null;
const coachNav = [ ['dashboard','Vue d’ensemble','⌂'], ['players','Joueurs','♙'], ['planning','Planning','▦'], ['group-calendar','Cours collectifs','◷'], ['sessions','Séances','◎'], ['physical','Prépa physique','↗'], ['videos','Analyse vidéo','▣'], ['notifications','Notifications','♧'], ['messages','Messages','✉'], ['club','Vie du club','♧'], ['settings','Paramètres','⚙'] ];
const adminNav = [ ['coaches','Gestion des coachs','♙'] ];
const playerNav = [ ['dashboard','Accueil','⌂'], ['planning','Planning des coachs','▦'], ['sessions','Séances','◎'], ['bookings','Mes réservations','◷'], ['notifications','Notifications','♢'], ['messages','Messages','✉'], ['videos','Vidéos','▣'], ['club','Mon club','♧'] ];

function showAuth(message='') {
  $('#auth-view').classList.remove('hidden'); $('#app-view').classList.add('hidden');
  if (message) { $('#auth-error').textContent=message; $('#auth-error').classList.remove('hidden'); }
}
function showApp() { $('#auth-view').classList.add('hidden'); $('#app-view').classList.remove('hidden'); }
function cropCoachProfilePhoto(file){
  return new Promise(async resolve=>{
    let image;try{image=await createImageBitmap(file);}catch{resolve(null);return;}
    const size=320,outputSize=800,base=Math.max(size/image.width,size/image.height);
    let zoom=1,offsetX=0,offsetY=0,drag=null;
    const overlay=document.createElement('div');
    overlay.className='coach-photo-crop-backdrop';
    overlay.innerHTML='<section class="coach-photo-crop" role="dialog" aria-modal="true" aria-labelledby="coach-photo-crop-title"><div class="coach-photo-crop-head"><div><p class="eyebrow">PHOTO DE PROFIL</p><h2 id="coach-photo-crop-title">Ajuster la photo</h2><p>Déplace la photo et règle le zoom pour choisir le cadrage de ta bulle.</p></div><button type="button" class="coach-photo-crop-close" aria-label="Annuler">×</button></div><div class="coach-photo-crop-stage"><canvas width="800" height="800" aria-label="Aperçu du cadrage carré"></canvas><span class="coach-photo-crop-ring"></span></div><label class="coach-photo-zoom">Zoom <input type="range" min="1" max="3" step=".01" value="1"></label><div class="coach-photo-crop-actions"><button type="button" class="btn ghost coach-photo-cancel">Annuler</button><button type="button" class="btn primary coach-photo-confirm">Utiliser cette photo</button></div></section>';
    document.body.append(overlay);
    const canvas=overlay.querySelector('canvas'),ctx=canvas.getContext('2d'),slider=overlay.querySelector('input');
    const draw=()=>{const scale=base*zoom,w=image.width*scale,h=image.height*scale,cx=(size-w)/2+offsetX,cy=(size-h)/2+offsetY;ctx.clearRect(0,0,outputSize,outputSize);ctx.save();ctx.scale(outputSize/size,outputSize/size);ctx.fillStyle='#111827';ctx.fillRect(0,0,size,size);ctx.drawImage(image,cx,cy,w,h);ctx.restore();};
    const clamp=()=>{const w=image.width*base*zoom,h=image.height*base*zoom;offsetX=Math.max(size-w,Math.min(0,offsetX));offsetY=Math.max(size-h,Math.min(0,offsetY));};
    const close=value=>{image.close?.();overlay.remove();resolve(value);};
    draw();slider.addEventListener('input',()=>{zoom=Number(slider.value);clamp();draw();});
    canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,ox:offsetX,oy:offsetY};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{if(!drag)return;const rect=canvas.getBoundingClientRect(),factor=size/rect.width;offsetX=drag.ox+(e.clientX-drag.x)*factor;offsetY=drag.oy+(e.clientY-drag.y)*factor;clamp();draw();});
    canvas.addEventListener('pointerup',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null);
    overlay.querySelectorAll('.coach-photo-crop-close,.coach-photo-cancel').forEach(button=>button.addEventListener('click',()=>close(null)));
    overlay.addEventListener('click',e=>{if(e.target===overlay)close(null);});
    overlay.querySelector('.coach-photo-confirm').addEventListener('click',()=>canvas.toBlob(blob=>close(blob),'image/webp',.9));
  });
}
function renderCoachAccountPhoto(){
  const host=$('.topbar-controls');
  if(!host||state.profile?.role!=='coach'){$('#coach-account-photo')?.remove();return;}
  let button=$('#coach-account-photo');
  if(!button){
    button=document.createElement('button');button.type='button';button.id='coach-account-photo';button.className='coach-account-photo-trigger';button.setAttribute('aria-label','Ajouter ou modifier ma photo de profil');
    button.innerHTML='<span class="coach-account-photo-image"></span><span class="coach-account-photo-edit">📷</span><input type="file" accept="image/jpeg,image/png,image/webp" hidden>';
    host.prepend(button);const input=button.querySelector('input');
    button.addEventListener('click',event=>{if(!event.target.closest('input'))input.click();});
    input.addEventListener('change',async event=>{
      const file=event.target.files?.[0];if(!file)return;
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880){toast('Photo JPG, PNG ou WEBP de 5 Mo maximum.','error');input.value='';return;}
      button.classList.add('is-uploading');
      try{
        const cropped=await cropCoachProfilePhoto(file);if(!cropped)return;
        const prepared=new File([cropped],'coach-profile-'+Date.now()+'.webp',{type:'image/webp'});
        const upload=await coachSettingsService.uploadProfilePhoto(prepared);
        const old=String(state.profile.avatar_url||'');
        const row=await coachSettingsService.updateProfile({firstName:state.profile.first_name,lastName:state.profile.last_name,avatarUrl:upload.storageValue});
        state.profile={...state.profile,...row,avatar_signed_url:upload.signedUrl};
        if(old.startsWith('storage:coach-profile-photos:')){const path=old.slice('storage:coach-profile-photos:'.length);if(path!==upload.path)coachSettingsService.removeProfilePhoto(path).catch(()=>{});}
        renderCoachAccountPhoto();toast('Photo de profil mise à jour.');
      }catch(error){toast(error.message||'Impossible d’enregistrer la photo.','error');}
      finally{button.classList.remove('is-uploading');input.value='';}
    });
  }
  const image=button.querySelector('.coach-account-photo-image');
  image.innerHTML=state.profile.avatar_signed_url?'<img src="'+escapeHtml(state.profile.avatar_signed_url)+'" alt="Photo du coach">':'<span>'+escapeHtml((state.profile.first_name||'C').slice(0,1).toUpperCase())+'</span>';
}


function showFirstConnectionPermissions() {
  if (!state.user?.id) return;
  const key = 'coach-in-permissions-v1-' + state.user.id;
  if (localStorage.getItem(key) === 'seen') return;
  const panel = document.createElement('div');
  panel.className = 'permissions-onboarding-backdrop';
  panel.innerHTML = `
    <section class="permissions-onboarding" role="dialog" aria-modal="true" aria-labelledby="permissions-title">
      <p class="eyebrow">BIENVENUE SUR COACH IN</p>
      <h2 id="permissions-title">Préparons ton expérience</h2>
      <p>Active les notifications pour recevoir les demandes de cours et les décisions de réservation, même lorsque Coach In est fermé.</p>
      <div class="permission-row"><span class="permission-icon">♧</span><div><strong>Notifications</strong><small>Alertes de réservation et informations importantes.</small></div><span class="permission-status">${'Notification' in window ? 'Disponible' : 'Non disponible'}</span></div>
      <div class="permission-row"><span class="permission-icon">📷</span><div><strong>Caméra</strong><small>Coach In demandera l’accès lorsque tu lanceras une prise de vue ou une vidéo.</small></div></div>
      <div class="permission-row"><span class="permission-icon">▧</span><div><strong>Photos et vidéos</strong><small>Tu pourras choisir tes médias depuis la galerie au moment de les joindre.</small></div></div>
      <p class="permissions-note">Tu peux continuer même si tu refuses. Sur iPhone, les notifications nécessitent d’ajouter Coach In à l’écran d’accueil avant de les activer.</p>
      <p class="permissions-feedback" data-permissions-feedback aria-live="polite"></p>
      <div class="permissions-actions"><button class="btn subtle" type="button" data-permissions-later>Plus tard</button><button class="btn primary" type="button" data-permissions-enable>Activer les notifications</button></div>
    </section>`;
  document.body.appendChild(panel);
  const close = () => { localStorage.setItem(key, 'seen'); panel.remove(); };
  panel.querySelector('[data-permissions-later]').addEventListener('click', close);
  panel.querySelector('[data-permissions-enable]').addEventListener('click', async event => {
    const button = event.currentTarget;
    const feedback = panel.querySelector('[data-permissions-feedback]');
    button.disabled = true;
    feedback.textContent = 'Activation en cours…';
    try {
      await pushService.enable(state.user.id);
      feedback.textContent = 'Notifications activées sur cet appareil.';
      localStorage.setItem(key, 'seen');
      window.setTimeout(() => panel.remove(), 900);
    } catch (error) {
      feedback.textContent = error.message || 'Activation impossible pour le moment. Tu pourras réessayer dans les réglages.';
      button.disabled = false;
      localStorage.setItem(key, 'seen');
      const later = panel.querySelector('[data-permissions-later]');
      later.textContent = 'Fermer';
    }
  });
}

let workspaceLoadPromise = null;
async function loadWorkspace() {
  if (workspaceLoadPromise) return workspaceLoadPromise;
  workspaceLoadPromise = (async () => {
    const user = await authService.getCurrentUser();
    if (!user) return showAuth();
    if(state.user?.id && state.user.id!==user.id) stopRealtimeChannels();
    state.user = user;
    state.profile = await dataService.loadProfile(user.id);
    // If this device already granted permission, silently restore its subscription
    // on every authenticated app start. No prompt or user action is required.
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      pushService.enable(user.id).catch(error => {
        console.warn('Coach In: synchronisation silencieuse du push impossible', error);
      });
    }
    const isAdmin = state.profile.is_admin === true || state.profile.role === 'admin';
    if (state.profile.role === 'coach') {
      await dataService.loadCoachWorkspace(user.id);
      try {
        await coachSettingsService.resolveProfilePhoto();
      } catch (photoError) {
        console.warn('Coach In: photo de profil privée indisponible', photoError);
        state.profile.avatar_signed_url = null;
      }
      try {
        state.coachSettings = await coachSettingsService.load();
      } catch (error) {
        if (!['PGRST205', '42P01'].includes(error.code)) throw error;
        state.coachSettings = { timezone: 'Europe/Paris', profile_details_available: false, profile_details_notice: 'Les coordonnées et la présentation professionnelle seront disponibles après la mise à niveau sécurisée de la base.' };
        console.warn('Coach In: table coach_settings absente ; paramètres par défaut affichés jusqu’à migration.', error);
      }
    }
    else if (!isAdmin) await dataService.loadPlayerWorkspace();
    if (isAdmin) await dataService.loadAdminWorkspace();
    if (!isAdmin) subscribeToWorkspaceData();
    if (state.profile.role==='player') subscribeToPlayerSchedule();
    showApp();
    if (state.profile.role === 'coach') await coachSettingsService.resolveProfilePhoto().catch(error => console.warn('Photo de profil coach indisponible', error));
    showFirstConnectionPermissions();
    const roleLabel = state.profile.role === 'coach' && isAdmin ? 'Coach · Administrateur' : state.profile.role === 'admin' ? 'Administrateur' : state.profile.role === 'coach' ? 'Coach' : 'Joueur';
    $('#account-label').textContent = `${state.profile.first_name || ''} ${state.profile.last_name || ''} · ${roleLabel}`;
    renderCoachAccountPhoto();
    const pushDestination = new URLSearchParams(window.location.search).get('open');
    render(['bookings','notifications','messages','planning'].includes(pushDestination) ? pushDestination : (state.profile.role === 'coach' ? (state.coachSettings?.home_page || 'dashboard') : 'dashboard'));
  })();
  try {
    return await workspaceLoadPromise;
  } finally {
    workspaceLoadPromise = null;
  }
}

function render(page) {
  if(page!=='videos') stopVideoCamera();
  const isCoach = state.profile?.role === 'coach';
  if(!isCoach&&page==='reports')page='sessions';
  if(isCoach&&page==='bookings')page='notifications';
  const isAdmin = state.profile?.is_admin === true || state.profile?.role === 'admin';
  const isPlayer = !isCoach && !isAdmin;
  const navItems = isCoach ? [...coachNav, ...(isAdmin ? adminNav : [])] : isAdmin ? [['coaches','Gestion des coachs','♙']] : playerNav;
  if (!navItems.some(item => item[0] === page) && !(isCoach && page === 'availability')) page = 'dashboard';
  state.currentPage = page;
  subscribeToNotifications();
  const cutoff=Date.now()-7*24*60*60*1000;
  const unreadNotifications=(state.notifications||[]).filter(item=>{
    const type=String(item.notification_type||item.type||item.category||'').toLowerCase();
    const isMessage=type.includes('message')||type.includes('chat')||type.includes('conversation');
    const createdAt=new Date(item.created_at||0).getTime();
    return !isMessage&&!item.read_at&&Number.isFinite(createdAt)&&createdAt>cutoff;
  }).length;
  const unreadMessages=(state.messages||[]).filter(item=>item.sender_id!==state.user?.id&&!item.read_at).length;
  $('#navigation').innerHTML = navItems.map(([key,label,icon]) => {
    const count=key==='notifications'?unreadNotifications:key==='messages'?unreadMessages:0;
    const labelText=key==='messages'?'messages non lus':'notifications non lues';
    return `<button type="button" class="nav-item ${key===(page==='availability'?'planning':page)?'active':''}" data-page="${key}" aria-current="${key===page?'page':'false'}"><span>${icon}</span>${label}${count?`<span class="nav-count" aria-label="${count} ${labelText}">${count>99?'99+':count}</span>`:''}</button>`;
  }).join('');
  const [kicker,title,description] = pageMeta[page];
  $('#page-kicker').textContent=kicker; $('#page-title').textContent=title; $('#page-description').textContent=description; $('#page-description').hidden=page==='messages';
  const showTopbarLogout = page==='dashboard' && (isPlayer || isCoach);
  $('#page-actions').innerHTML = page==='players' && isCoach ? '<button class="btn primary" data-action="add-player">＋ Ajouter un joueur</button>' : page==='dashboard' && isCoach ? '<button class="btn primary" data-action="invite-coach">＋ Parrainer un coach</button>' : '';
  const logoutMobile = $('#logout-mobile');
  logoutMobile.hidden = !showTopbarLogout;
  // Some legacy icon styles use display:...!important; enforce the dashboard-only rule inline.
  logoutMobile.style.setProperty('display', showTopbarLogout ? 'inline-grid' : 'none', 'important');
  logoutMobile.setAttribute('aria-hidden', showTopbarLogout ? 'false' : 'true');
  logoutMobile.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v8"/><path d="M7.1 5.9a8 8 0 1 0 9.8 0"/></svg>';
  $('#logout-mobile').classList.add('mobile-logout-icon');
  $('#logout-mobile').setAttribute('aria-label','Se déconnecter');
  $('#logout-mobile').setAttribute('title','Se déconnecter');
  $('#logout').hidden = true;
  try {
    $('#page-content').innerHTML=renderPage(page);
  } catch (error) {
    console.error('Coach In page render failed:', page, error);
    $('#page-content').innerHTML='<section class="panel"><h2>Impossible d’afficher cette page</h2><p class="muted">Une erreur de chargement est survenue. Réessaie ; si le problème persiste, contacte ton administrateur.</p></section>';
  }
  if(page==='videos') initializeCourtCalibrationCanvases();
  if(page==='planning') loadWeatherForecast();
  subscribeToMessages();
  if(page==='messages')markVisibleConversationRead();
}

$('#auth-toggle').addEventListener('click', () => {
  signupMode=!signupMode;
  const coachSignup=Boolean(coachInviteToken || stableInviteMatch);
  $('#auth-title').textContent=signupMode?(coachSignup?'Créer mon compte coach':'Créer mon compte joueur'):'Connexion';
  $('#auth-submit').textContent=signupMode?(coachSignup?'Créer mon compte coach':'Créer mon compte joueur'):'Se connecter';
  $('#auth-toggle').textContent=signupMode?'J’ai déjà un compte':'Créer un compte joueur';
  $('#signup-fields').classList.toggle('hidden',!signupMode);
  $('#player-coach-choice').classList.toggle('hidden',!signupMode||coachSignup);
  $('#auth-note').textContent=signupMode
    ?(coachSignup?'Invitation Coach In : le code est renouvelé automatiquement tous les 14 jours. Chaque code ne peut être utilisé qu’une seule fois.':'Choisis ton coach principal. Sa messagerie sera ouverte par défaut, et tu pourras aussi contacter l’autre coach.')
    :'L’inscription crée un compte joueur. Pour devenir coach, il faut un lien de parrainage personnel envoyé par un coach actif.';
  $('#auth-error').classList.add('hidden');
});

$('#auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button=$('#auth-submit'); button.disabled=true;
  try {
    if (signupMode) {
      if (coachInviteToken || stableInviteMatch) {
        if (!coachInviteToken) throw new Error(coachInviteError || 'Le lien de parrainage coach est invalide ou expiré.');
        const result=await authService.signUp({email:String(form.get('email')).trim().toLowerCase(),password:form.get('password'),firstName:form.get('first_name'),lastName:form.get('last_name'),inviteToken:coachInviteToken});
        if (!result.session) showAuth('Compte coach créé. Vérifie ta boîte mail pour confirmer ton adresse avant de te connecter.');
        else await loadWorkspace();
      } else {
        const primaryCoach=String(form.get('primary_coach')||'').trim().toLowerCase();
        if (!['axel','margaux'].includes(primaryCoach)) throw new Error('Choisis Axel ou Margaux comme coach principal pour continuer.');
        const result=await authService.signUp({email:String(form.get('email')).trim().toLowerCase(),password:form.get('password'),firstName:form.get('first_name'),lastName:form.get('last_name'),primaryCoach});
        if (!result.session) showAuth('Compte joueur créé. Vérifie ta boîte mail pour confirmer ton adresse avant de te connecter.');
        else await loadWorkspace();
      }
    } else {
      await authService.signIn(String(form.get('email')).trim().toLowerCase(),form.get('password'));
      await loadWorkspace();
    }
  } catch(error) { showAuth(error.message || 'Impossible de se connecter.'); }
  finally { button.disabled=false; }
});

async function logoutCurrentAccount(){try{stopRealtimeChannels();await authService.signOut();resetState();showAuth();}catch(e){toast(e.message,'error');}}
$('#logout').addEventListener('click',logoutCurrentAccount);
$('#logout-mobile')?.addEventListener('click',logoutCurrentAccount);
$('#navigation').addEventListener('click',event=>{
  const button=event.target.closest('button[data-page]');if(!button||!$('#navigation').contains(button))return;
  event.preventDefault();
  event.stopPropagation();
  const destination=button.dataset.page;
  if(destination==='notifications'){
    // Keep notification navigation local and deterministic on mobile Safari.
    if(state.currentPage!=='notifications')render('notifications');
    return;
  }
  if(destination==='messages'){
    // Affiche immédiatement la messagerie avec les données déjà chargées.
    // La synchronisation distante ne doit jamais empêcher l'ouverture de la rubrique.
    render('messages');
    refreshMessagesOnly().catch(error=>{
      console.warn('Coach In · actualisation de la messagerie',error);
      toast(error.message||'La messagerie est affichée, mais son actualisation est momentanément indisponible.','error');
    });
    return;
  }
  render(destination);
});

$('#page-actions').addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (button.dataset.action === 'add-player') addPlayerDialog();
  if (button.dataset.action === 'invite-coach') inviteCoachDialog();
});

$('#page-content').addEventListener('submit',async event=>{
 const videoForm=event.target.closest('#video-analysis-form');
 if(videoForm){event.preventDefault();event.stopPropagation();await submitVideoAnalysis(videoForm);return;}
 const form=event.target.closest('#unavailability-form');
 if(!form)return;
 event.preventDefault();
 const values=Object.fromEntries(new FormData(form).entries());
 try{
  const check=validateOneOffCoachBlock({coachId:state.user.id,date:values.date,start_time:values.start_time,end_time:values.end_time,bookingRequests:state.bookingRequests||[],trainingSessions:state.sessions||[],groupSessions:state.groupSessions||[],unavailability:state.coachUnavailability||[]});
  if(!check.valid)throw new Error(check.errors.join(' '));
  const startsAt=new Date(values.date+'T'+values.start_time+':00'),endsAt=new Date(values.date+'T'+values.end_time+':00');
  await dataService.createUnavailability({starts_at:startsAt.toISOString(),ends_at:endsAt.toISOString(),private_reason:String(values.private_reason||'').trim()});
  await refreshAndRender();toast('Créneau bloqué. Aucun joueur ne pourra le réserver.');
 }catch(error){toast(error.message||'Impossible de bloquer ce créneau.','error');}
});

$('#page-content').addEventListener('submit',event=>{
 if(event.target?.id!=='physical-training-form')return;
 event.preventDefault();
 const form=new FormData(event.target);
 state.physicalTrainingPlan=buildPhysicalProgram({criteria:form.getAll('criteria'),groupSize:form.get('groupSize'),ageGroup:form.get('ageGroup'),level:form.get('level'),equipment:form.get('equipment')});
 render('physical');
});
$('#page-content').addEventListener('click',async event=>{
 const template=event.target.closest('[data-physical-template]');
 if(template){state.physicalTrainingPlan=buildTemplateSession(template.dataset.physicalTemplate,Number(template.dataset.physicalSession),{groupSize:6,ageGroup:'11-14',level:'intermediaire'});render('physical');return;}
 if(event.target.closest('[data-physical-reset]')){state.physicalTrainingPlan=null;render('physical');return;}
 if(event.target.closest('[data-physical-save]')){
  const plan=state.physicalTrainingPlan;if(!plan)return;
  try{const saved=await dataService.createPhysicalProgram({title:plan.title,program_type:plan.program_type||'generated',focus_criteria:plan.criteria||[],group_size:plan.groupSize,age_group:plan.ageGroup,level:plan.level,equipment:plan.equipment||'basic',duration_minutes:60,content:plan});state.physicalPrograms=[saved,...(state.physicalPrograms||[])];toast('Séance enregistrée dans ta bibliothèque.');render('physical');}catch(error){toast(error.message||'Impossible d’enregistrer la séance.','error');}return;
 }
 const open=event.target.closest('[data-physical-open]');
 if(open){const row=(state.physicalPrograms||[]).find(x=>x.id===open.dataset.physicalOpen);if(row){state.physicalTrainingPlan=row.content;render('physical');}return;}
 const remove=event.target.closest('[data-physical-delete]');
 if(remove){if(!confirm('Supprimer définitivement cette séance de ta bibliothèque ?'))return;try{await dataService.deletePhysicalProgram(remove.dataset.physicalDelete);state.physicalPrograms=(state.physicalPrograms||[]).filter(x=>x.id!==remove.dataset.physicalDelete);toast('Séance supprimée.');render('physical');}catch(error){toast(error.message||'Suppression impossible.','error');}}
});
function updateAnnotationTrackFromPointer(event,track){
  const row=track.closest('[data-video-annotation-row]');
  const id=track.dataset.videoId,annotationId=track.dataset.annotationId;
  const layer=$('[data-video-annotation-layer="'+id+'"]');
  if(!row||!layer)return;
  const startField=row.querySelector('[data-video-annotation-time="start"]');
  const endField=row.querySelector('[data-video-annotation-time="end"]');
  const currentRows=videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
  const current=currentRows.find(item=>item.id===annotationId);if(!current)return;
  const rect=track.getBoundingClientRect();
  const raw=Math.max(0,Math.min(20,(event.clientX-rect.left)/Math.max(1,rect.width)*20));
  const value=Math.round(raw*20)/20;
  const handle=track._dragHandle;
  let start=Number(startField.value),end=Number(endField.value);
  if(handle==='start')start=Math.min(value,Math.max(0,end-.05));
  else end=Math.max(value,Math.min(20,start+.05));
  start=Number(start.toFixed(2));end=Number(end.toFixed(2));
  startField.value=String(start);endField.value=String(end);
  const updated=updateVideoAnnotationWindow(currentRows,annotationId,start,end);
  videoAnnotationDrafts.set(id,updated);
  const left=start/20*100,width=(end-start)/20*100;
  const fill=track.querySelector('.video-annotation-track-fill');
  const startHandle=track.querySelector('[data-video-annotation-handle="start"]');
  const endHandle=track.querySelector('[data-video-annotation-handle="end"]');
  if(fill){fill.style.left=left+'%';fill.style.width=width+'%';}
  if(startHandle){startHandle.style.left=left+'%';startHandle.setAttribute('aria-label','Début à '+start+' secondes');}
  if(endHandle){endHandle.style.left=end/20*100+'%';endHandle.setAttribute('aria-label','Fin à '+end+' secondes');}
  layer.innerHTML=renderVideoAnnotationSvg(updated,id,$('[data-video-player="'+id+'"]')?.currentTime);
}
$('#page-content').addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-video-annotation-handle]');
  if(!handle)return;
  const track=handle.closest('[data-video-annotation-track]');
  if(!track)return;
  track._dragHandle=handle.dataset.videoAnnotationHandle;
  handle.setPointerCapture?.(event.pointerId);
  updateAnnotationTrackFromPointer(event,track);
  event.preventDefault();
});
$('#page-content').addEventListener('pointermove',event=>{
  const track=event.target.closest('[data-video-annotation-track]');
  if(!track?._dragHandle)return;
  updateAnnotationTrackFromPointer(event,track);
  event.preventDefault();
});
const finishAnnotationTrackDrag=event=>{
  const track=event.target.closest('[data-video-annotation-track]');
  if(track?._dragHandle)delete track._dragHandle;
};
$('#page-content').addEventListener('pointerup',finishAnnotationTrackDrag);
$('#page-content').addEventListener('pointercancel',finishAnnotationTrackDrag);
$('#page-content').addEventListener('keydown',event=>{
  const handle=event.target.closest('[data-video-annotation-handle]');
  if(!handle||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  const track=handle.closest('[data-video-annotation-track]'),row=track?.closest('[data-video-annotation-row]');
  if(!track||!row)return;
  const field=row.querySelector('[data-video-annotation-time="'+handle.dataset.videoAnnotationHandle+'"]');
  field.value=String(Math.max(0,Math.min(20,Number(field.value)+(event.key==='ArrowRight'?.25:-.25))));
  const rows=videoAnnotationDrafts.get(track.dataset.videoId)||[];
  const item=rows.find(value=>value.id===track.dataset.annotationId);
  const start=Number(row.querySelector('[data-video-annotation-time="start"]').value),end=Number(row.querySelector('[data-video-annotation-time="end"]').value);
  if(item&&start<=end){const updated=updateVideoAnnotationWindow(rows,item.id,start,end);videoAnnotationDrafts.set(track.dataset.videoId,updated);updateAnnotationTrackFromPointer({clientX:track.getBoundingClientRect().left+(Number(field.value)/20)*track.getBoundingClientRect().width},Object.assign(track,{_dragHandle:handle.dataset.videoAnnotationHandle}));delete track._dragHandle;}
  event.preventDefault();
});
$('#page-content').addEventListener('change',event=>{
  const field=event.target.closest('[data-video-annotation-time]');
  if(!field)return;
  const id=field.dataset.videoId,annotationId=field.dataset.annotationId,layer=$('[data-video-annotation-layer="'+id+'"]');
  if(!layer)return;
  const rows=videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
  const current=rows.find(item=>item.id===annotationId);if(!current)return;
  const row=field.closest('[data-video-annotation-row]');
  const startField=row?.querySelector('[data-video-annotation-time="start"]');
  const endField=row?.querySelector('[data-video-annotation-time="end"]');
  const start=Number(startField?.value),end=Number(endField?.value);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<start||end>20){toast('Intervalle invalide : vérifie le début et la fin (0 à 20 s).','error');startField.value=String(current.start_seconds??0);endField.value=String(current.end_seconds??Math.min(20,(current.start_seconds??0)+1.5));return;}
  const updated=updateVideoAnnotationWindow(rows,annotationId,start,end);
  videoAnnotationDrafts.set(id,updated);
  layer.innerHTML=renderVideoAnnotationSvg(updated,id,$('[data-video-player="'+id+'"]')?.currentTime);
});
function syncVideoAnnotationTimeline(id,rows){
  const host=$('[data-video-annotation-layer="'+id+'"]')?.closest('.video-review-player')?.querySelector('.video-annotation-timeline');
  if(!host)return;
  host.innerHTML='<div class="video-annotation-timeline-heading"><b>Timeline des tracés</b><small>Modifie les temps ou retire un tracé, puis enregistre.</small></div>'+(rows.length?rows.map((item,index)=>{const start=Number.isFinite(item.start_seconds)?item.start_seconds:0;const end=Number.isFinite(item.end_seconds)?item.end_seconds:Math.min(20,start+1.5);return '<div class="video-annotation-row" data-video-annotation-row><span class="video-annotation-row-label">#'+(index+1)+' · '+escapeHtml(item.tool)+'</span><div class="video-annotation-track" data-video-annotation-track data-video-id="'+id+'" data-annotation-id="'+escapeHtml(item.id)+'" role="group" aria-label="Déplacer le début ou la fin du tracé entre 0 et 20 secondes"><span class="video-annotation-track-fill" style="left:'+(start/20*100)+'%;width:'+((end-start)/20*100)+'%"></span><button type="button" class="video-annotation-handle video-annotation-handle-start" data-video-annotation-handle="start" style="left:'+(start/20*100)+'%" aria-label="Début à '+start+' secondes"></button><button type="button" class="video-annotation-handle video-annotation-handle-end" data-video-annotation-handle="end" style="left:'+(end/20*100)+'%" aria-label="Fin à '+end+' secondes"></button></div><label>Début (s)<input type="number" min="0" max="20" step="0.05" value="'+start+'" data-video-annotation-time="start" data-video-id="'+id+'" data-annotation-id="'+escapeHtml(item.id)+'"></label><label>Fin (s)<input type="number" min="0" max="20" step="0.05" value="'+end+'" data-video-annotation-time="end" data-video-id="'+id+'" data-annotation-id="'+escapeHtml(item.id)+'"></label><button type="button" class="btn subtle" data-video-annotation-delete data-video-id="'+id+'" data-annotation-id="'+escapeHtml(item.id)+'">Supprimer</button></div>';}).join(''):'<p class="tiny muted">Aucun tracé pour le moment.</p>');
}
function videoAnnotationPoint(event,layer){
  const rect=layer.getBoundingClientRect();
  if(!rect.width||!rect.height)return null;
  return {x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))};
}
$('#page-content').addEventListener('pointerdown',event=>{
  const layer=event.target.closest('[data-video-annotation-layer]');
  if(!layer)return;
  const pointHandle=event.target.closest('[data-video-annotation-point-index]');
  if(layer.dataset.editingPoints==='true'&&pointHandle){
    const id=layer.dataset.videoId,annotationId=pointHandle.dataset.videoAnnotationId,index=Number(pointHandle.dataset.videoAnnotationPointIndex);
    const rows=videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
    const item=rows.find(value=>value.id===annotationId&&value.tool==='freehand');if(!item)return;
    layer._videoPointDraft={annotationId,index};layer.setPointerCapture?.(event.pointerId);event.preventDefault();return;
  }
  if(layer.dataset.moving==='true'){
    const shape=event.target.closest('[data-video-annotation-id]');if(!shape)return;
    const id=layer.dataset.videoId,annotationId=shape.dataset.videoAnnotationId,rows=videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
    const item=rows.find(value=>value.id===annotationId);if(!item)return;
    layer._videoMoveDraft={annotationId,start:videoAnnotationPoint(event,layer),original:item.points.map(point=>({...point}))};layer.setPointerCapture?.(event.pointerId);event.preventDefault();return;
  }
  if(layer.dataset.drawing!=='true')return;
  const id=layer.dataset.videoId,point=videoAnnotationPoint(event,layer);
  if(!point)return;
  const tools=layer.closest('.video-review-player')?.querySelector('.video-annotation-tools');
  const tool=tools?.querySelector('[data-video-annotation-tool]')?.value||'arrow';
  const color=tools?.querySelector('[data-video-annotation-color]')?.value||'#ff5a5f';
  const rows=videoAnnotationDrafts.has(id)?videoAnnotationDrafts.get(id):normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
  const video=layer.closest('.video-annotation-stage')?.querySelector('[data-video-player]');
  const start=Number(video?.currentTime);
  const durationValue=Number(tools?.querySelector('[data-video-annotation-duration]')?.value||1.5);
  const duration=Number.isFinite(durationValue)?Math.max(.25,Math.min(5,durationValue)):1.5;
  const draft=createVideoAnnotation({id:crypto.randomUUID(),tool,color,points:[point,{...point,x:Math.min(1,point.x+0.001),y:Math.min(1,point.y+0.001)}],...(Number.isFinite(start)?{start_seconds:Number(start.toFixed(3)),end_seconds:Number(Math.min(20,start+duration).toFixed(3))}:{})});
  if(!draft)return;
  videoAnnotationDrafts.set(id,rows);
  layer._videoAnnotationDraft=draft;
  layer.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});
$('#page-content').addEventListener('pointermove',event=>{
  const layer=event.target.closest('[data-video-annotation-layer]');
  if(layer?._videoPointDraft&&layer.dataset.editingPoints==='true'){
    const edit=layer._videoPointDraft,point=videoAnnotationPoint(event,layer);
    if(point){const id=layer.dataset.videoId,rows=videoAnnotationDrafts.get(id)||[],updated=moveVideoAnnotationPoint(rows,edit.annotationId,edit.index,point.x,point.y);videoAnnotationDrafts.set(id,updated);layer.innerHTML=renderVideoAnnotationSvg(updated,id,$('[data-video-player="'+id+'"]')?.currentTime);}
    event.preventDefault();return;
  }
  if(layer?._videoMoveDraft&&layer.dataset.moving==='true'){
    const move=layer._videoMoveDraft,point=videoAnnotationPoint(event,layer);
    if(point&&move.start){const dx=point.x-move.start.x,dy=point.y-move.start.y,id=layer.dataset.videoId,rows=videoAnnotationDrafts.get(id)||[];const updated=rows.map(item=>item.id===move.annotationId?{...item,points:move.original.map(original=>({x:Math.max(0,Math.min(1,original.x+dx)),y:Math.max(0,Math.min(1,original.y+dy))}))}:item);videoAnnotationDrafts.set(id,updated);layer.innerHTML=renderVideoAnnotationSvg(updated,id,$('[data-video-player="'+id+'"]')?.currentTime);}
    event.preventDefault();return;
  }
  const draft=layer?._videoAnnotationDraft;
  if(!layer||!draft||layer.dataset.drawing!=='true')return;
  const point=videoAnnotationPoint(event,layer);if(!point)return;
  if(draft.tool==='freehand'){if(draft.points.length<240)draft.points.push(point);}
  else draft.points[1]=point;
  const rows=videoAnnotationDrafts.get(layer.dataset.videoId)||[];
  const video=layer.closest('.video-annotation-stage')?.querySelector('[data-video-player]');
  layer.innerHTML=renderVideoAnnotationSvg([...rows,draft],layer.dataset.videoId,video?.currentTime);
  event.preventDefault();
});
const finishVideoAnnotation=event=>{
  const layer=event.target.closest('[data-video-annotation-layer]');
  if(layer?._videoPointDraft){delete layer._videoPointDraft;const id=layer.dataset.videoId,rows=videoAnnotationDrafts.get(id)||[];layer.innerHTML=renderVideoAnnotationSvg(rows,id,$('[data-video-player="'+id+'"]')?.currentTime);event.preventDefault();return;}
  if(layer?._videoMoveDraft){delete layer._videoMoveDraft;const id=layer.dataset.videoId,rows=videoAnnotationDrafts.get(id)||[];layer.innerHTML=renderVideoAnnotationSvg(rows,id,$('[data-video-player="'+id+'"]')?.currentTime);event.preventDefault();return;}
  const draft=layer?._videoAnnotationDraft;
  if(!layer||!draft)return;
  delete layer._videoAnnotationDraft;
  const id=layer.dataset.videoId,rows=videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
  const final=createVideoAnnotation(draft);
  if(final){rows.push(final);videoAnnotationDrafts.set(id,rows);}
  const video=layer.closest('.video-annotation-stage')?.querySelector('[data-video-player]');
  layer.innerHTML=renderVideoAnnotationSvg(rows,id,video?.currentTime);
  syncVideoAnnotationTimeline(id,rows);
  event.preventDefault();
};
$('#page-content').addEventListener('pointerup',finishVideoAnnotation);
$('#page-content').addEventListener('pointercancel',finishVideoAnnotation);

const trackedVideoFramePlayers=new WeakSet();
function trackPresentedVideoFrames(video){
  if(!video||trackedVideoFramePlayers.has(video)||typeof video.requestVideoFrameCallback!=='function')return;
  trackedVideoFramePlayers.add(video);
  const intervals=[];
  let previousMediaTime=null;
  const onFrame=(_now,metadata)=>{
    const mediaTime=Number(metadata?.mediaTime);
    if(Number.isFinite(mediaTime)&&previousMediaTime!==null){
      const interval=mediaTime-previousMediaTime;
      if(interval>0&&interval<=.15){
        intervals.push(interval);
        if(intervals.length>24)intervals.shift();
        if(intervals.length>=3){
          const frameDuration=estimateFrameDuration(intervals);
          video.dataset.frameDuration=String(frameDuration);
          const status=video.closest('.video-review-player')?.querySelector('[data-video-frame-status]');
          if(status)status.textContent='Cadence observée à environ '+(1/frameDuration).toFixed(2).replace('.',',')+' images/s pendant la lecture. Le pas utilise cette estimation ; les vidéos à cadence variable et les limites du navigateur peuvent créer un léger écart.';
        }
      }
    }
    if(Number.isFinite(mediaTime))previousMediaTime=mediaTime;
    // Synchronise the pose overlay with frames actually presented by the decoder,
    // rather than waiting for the lower-frequency HTMLMediaElement timeupdate event.
    const layer=video.closest('.video-annotation-stage')?.querySelector('[data-video-annotation-layer]');
    if(layer&&layer.dataset.drawing!=='true'&&video.dataset.poseTrackingEnabled==='true'&&Number.isFinite(mediaTime)){
      renderVideoPosePlaybackOverlayFrame(layer,video,mediaTime);
    }
    if(video.isConnected)video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
}
function renderVideoPosePlaybackOverlay(layer,video,mediaTime=Number(video.currentTime)){
  let frames=[];
  try{frames=JSON.parse(layer.dataset.poseFrames||'[]');}catch{return '';}
  if(!Array.isArray(frames)||!frames.length)return '';
  const time=Number(mediaTime);
  if(!Number.isFinite(time))return '';
  // Binary-search the two samples surrounding the presented video frame.
  let low=0,high=frames.length-1;
  while(low<high){const mid=(low+high)>>1;if(Number(frames[mid]?.timestamp||0)<time)low=mid+1;else high=mid;}
  const rightIndex=low,leftIndex=Math.max(0,rightIndex-1);
  const left=frames[leftIndex],right=frames[rightIndex];
  const firstTime=Number(frames[0]?.timestamp),lastTime=Number(frames[frames.length-1]?.timestamp);
  // Never extrapolate beyond the first/last analysed sample. Even a short edge
  // interval must remain blank rather than displaying a pose at an unobserved time.
  if(!Number.isFinite(firstTime)||!Number.isFinite(lastTime)||time<firstTime||time>lastTime)return '';
  // A missing/uncertain inference is a hard tracking boundary: never interpolate across it.
  if(left?.tracking_status!=='tracked'||right?.tracking_status!=='tracked'||!Array.isArray(left?.landmarks)||left.landmarks.length<33||!Array.isArray(right?.landmarks)||right.landmarks.length<33)return '';
  const leftTime=Number(left?.timestamp),rightTime=Number(right?.timestamp);
  // Never extrapolate or bridge a long detection gap: an absent pose is preferable
  // to a convincing-looking skeleton at a position the model did not observe.
  const nearestDelta=Math.min(Math.abs(time-leftTime),Math.abs(rightTime-time));
  if(!Number.isFinite(leftTime)||!Number.isFinite(rightTime)||nearestDelta>0.10||rightTime-leftTime>0.10)return '';
  const mix=rightIndex===leftIndex||rightTime<=leftTime?0:Math.max(0,Math.min(1,(time-leftTime)/(rightTime-leftTime)));
  const leftPoints=Array.isArray(left?.landmarks)?left.landmarks:[];
  const rightPoints=Array.isArray(right?.landmarks)?right.landmarks:[];
  const landmarks=leftPoints.map((point,index)=>{
    const next=rightPoints[index];
    const aVisibility=Number(point?.visibility??0),bVisibility=Number(next?.visibility??0);
    if(!next||!Number.isFinite(Number(point?.x))||!Number.isFinite(Number(point?.y))||!Number.isFinite(Number(next?.x))||!Number.isFinite(Number(next?.y))||aVisibility<0.45||bVisibility<0.45)return null;
    return {...point,x:Number(point.x)+(Number(next.x)-Number(point.x))*mix,y:Number(point.y)+(Number(next.y)-Number(point.y))*mix,visibility:Math.min(aVisibility,bVisibility)};
  });
  const links=[[0,1],[1,2],[2,3],[3,7],[0,4],[4,5],[5,6],[6,8],[9,10],[11,12],[11,13],[13,15],[15,17],[15,19],[15,21],[17,19],[12,14],[14,16],[16,18],[16,20],[16,22],[18,20],[11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[27,31],[29,31],[24,26],[26,28],[28,30],[28,32],[30,32]];
  const visible=(index)=>{const point=landmarks[index];return point&&Number.isFinite(Number(point.x))&&Number.isFinite(Number(point.y))&&Number(point.visibility??0)>=0.45;};
  const lines=links.filter(([a,b])=>visible(a)&&visible(b)).map(([a,b])=>'<line x1="'+(landmarks[a].x*1000)+'" y1="'+(landmarks[a].y*1000)+'" x2="'+(landmarks[b].x*1000)+'" y2="'+(landmarks[b].y*1000)+'" stroke="#62e6c1" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>').join('');
  const joints=Array.from({length:33},(_,index)=>index).filter(visible).map(index=>'<circle cx="'+(landmarks[index].x*1000)+'" cy="'+(landmarks[index].y*1000)+'" r="8" fill="#ffe66d" stroke="#071326" stroke-width="3" vector-effect="non-scaling-stroke"/>').join('');
  const leftAngles=left?.joint_angles||{},rightAngles=right?.joint_angles||{};
  const angles={};
  for(const key of new Set([...Object.keys(leftAngles),...Object.keys(rightAngles)])){
    const a=Number(leftAngles[key]),b=Number(rightAngles[key]);
    angles[key]=Number.isFinite(a)&&Number.isFinite(b)?a+(b-a)*mix:null;
  }
  const readings=[['left_elbow','Coude G'],['right_elbow','Coude D'],['left_knee','Genou G'],['right_knee','Genou D']].filter(([key])=>Number.isFinite(angles[key]));
  const angleText=readings.length?'<g class="video-centered-indicators"><rect x="245" y="24" width="510" height="'+(48+Math.ceil(readings.length/2)*42)+'" rx="22" fill="#071326" fill-opacity=".88" stroke="#c8f36a" stroke-opacity=".65" stroke-width="2"/><text x="500" y="58" text-anchor="middle" fill="#c8f36a" font-size="24" font-weight="800" letter-spacing="2">REPÈRES TECHNIQUES</text>'+readings.map(([key,label],i)=>'<text x="'+(i%2===0?365:635)+'" y="'+(96+Math.floor(i/2)*42)+'" text-anchor="middle" fill="#ffffff" font-size="28" font-weight="800">'+label+' · '+Math.round(angles[key])+'°</text>').join('')+'</g>':'';
  return '<g class="video-auto-pose-overlay" pointer-events="none">'+lines+joints+angleText+'</g>';
}
function isVideoAtPoseKeyframe(video,time=Number(video.currentTime)){
  let keyframes=[];
  try{keyframes=JSON.parse(video.dataset.poseKeyframes||'[]').map(Number).filter(Number.isFinite);}catch{return false;}
  return Number.isFinite(time)&&keyframes.some(timestamp=>Math.abs(timestamp-time)<=0.18);
}
function renderVideoPlaybackOverlay(layer,video){
  const annotations=videoAnnotationDrafts.get(layer.dataset.videoId)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));
  const showPose=video.dataset.poseTrackingEnabled==='true'&&((video.paused&&video.dataset.showPoseKeyframe==='true'&&isVideoAtPoseKeyframe(video))||!video.paused);
  layer.innerHTML=renderVideoAnnotationSvg(annotations,layer.dataset.videoId,video.currentTime)+(showPose?renderVideoPosePlaybackOverlay(layer,video):'');
}
function renderVideoPosePlaybackOverlayFrame(layer,video,mediaTime){
  const markup=renderVideoPosePlaybackOverlay(layer,video,mediaTime);
  const current=layer.querySelector('.video-auto-pose-overlay');
  if(current){if(markup)current.outerHTML=markup;else current.remove();}
  else if(markup)layer.insertAdjacentHTML('beforeend',markup);
}
$('#page-content').addEventListener('timeupdate',event=>{
  const video=event.target.closest?.('[data-video-player]');
  if(!video)return;
  const layer=video.closest('.video-annotation-stage')?.querySelector('[data-video-annotation-layer]');
  if(!layer||layer.dataset.drawing==='true')return;
  renderVideoPlaybackOverlay(layer,video);
  const review=video.closest('.video-review-player');
  const pauseToggle=review?.querySelector('[data-video-keyframe-pause]');
  if(pauseToggle?.getAttribute('aria-pressed')==='true'&&!video.paused){
    let keyframes=[];
    try{keyframes=JSON.parse(video.dataset.poseKeyframes||'[]').map(Number).filter(Number.isFinite).sort((a,b)=>a-b);}catch{}
    let next=Number(video.dataset.nextKeyframeIndex||0);
    if(next<keyframes.length&&video.currentTime>=keyframes[next]){
      const timestamp=keyframes[next];
      video.dataset.nextKeyframeIndex=String(next+1);
      video.dataset.autoKeyframePaused='true';
      video.pause();
      video.currentTime=timestamp;
      const marker=review.querySelector('[data-video-keyframe-marker="'+timestamp+'"]');
      review.querySelectorAll('[data-video-keyframe-marker]').forEach(node=>node.classList.toggle('is-current',node===marker));
      const status=review.querySelector('[data-video-keyframe-status]');
      if(status)status.textContent='Pause sur image-clé · '+timestamp.toFixed(2)+' s · reprise automatique dans 3 secondes';
      clearTimeout(video._autoKeyframeResumeTimer);
      video._autoKeyframeResumeTimer=setTimeout(()=>{
        if(!video.isConnected||video.dataset.autoKeyframePaused!=='true'||!video.paused||pauseToggle?.getAttribute('aria-pressed')!=='true')return;
        video.dataset.autoKeyframePaused='false';
        const resume=video.play();
        if(resume&&typeof resume.catch==='function')resume.catch(()=>{
          if(status)status.textContent='Image-clé conservée en pause · appuie sur Lecture pour reprendre.';
        });
      },3000);
    }
  }
},true);

$('#page-content').addEventListener('seeking',event=>{
  const video=event.target.closest?.('[data-video-player]');
  if(!video)return;
  video.dataset.showPoseKeyframe='false';
  const layer=video.closest('.video-annotation-stage')?.querySelector('[data-video-annotation-layer]');
  if(layer)renderVideoPlaybackOverlay(layer,video);
  try{
    const keyframes=JSON.parse(video.dataset.poseKeyframes||'[]').map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
    video.dataset.nextKeyframeIndex=String(keyframes.findIndex(time=>time>video.currentTime+.02)<0?keyframes.length:keyframes.findIndex(time=>time>video.currentTime+.02));
  }catch{video.dataset.nextKeyframeIndex='0';}
},true);

$('#page-content').addEventListener('seeked',event=>{
  const video=event.target.closest?.('[data-video-player]');
  if(!video)return;
  video.dataset.showPoseKeyframe=String(video.paused&&isVideoAtPoseKeyframe(video));
  const layer=video.closest('.video-annotation-stage')?.querySelector('[data-video-annotation-layer]');
  if(layer&&layer.dataset.drawing!=='true')renderVideoPlaybackOverlay(layer,video);
},true);

$('#page-content').addEventListener('play',event=>{
  const video=event.target.closest?.('[data-video-player]');
  if(video){
    video.dataset.autoKeyframePaused='false';
    clearTimeout(video._autoKeyframeResumeTimer);
    video.dataset.showPoseKeyframe='false';
    video.dataset.poseTrackingEnabled=String(Boolean(video.closest('.video-review-player')?.querySelector('[data-video-annotation-layer]')?.dataset.poseFrames));
    const layer=video.closest('.video-annotation-stage')?.querySelector('[data-video-annotation-layer]');
    if(layer)renderVideoPlaybackOverlay(layer,video);
    trackPresentedVideoFrames(video);
  }
},true);


$('#page-content').addEventListener('keydown',event=>{
  const joint=event.target.closest?.('[data-pose-joint-index]');
  if(joint&&(event.key==='Enter'||event.key===' ')){event.preventDefault();joint.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
});
$('#page-content').addEventListener('keydown', event=>{
  const rosterCard=event.target.closest('[data-player-card-edit]');
  if(rosterCard&&(event.key==='Enter'||event.key===' ')){event.preventDefault();playerCardDialog(rosterCard.dataset.playerCardEdit);return;}
  const ownCard=event.target.closest('[data-edit-own-player-card]');
  if(ownCard&&(event.key==='Enter'||event.key===' ')){event.preventDefault();playerCardProfileDialog();return;}
  const card=event.target.closest('[data-calendar-event]');
  if(card&&(event.key==='Enter'||event.key===' ')){event.preventDefault();card.click();}
});

$('#page-content').addEventListener('click',event=>{
  const angleReset=event.target.closest('[data-custom-angle-reset]');
  if(angleReset){
    const inspector=angleReset.closest('[data-video-pose-inspector]');
    if(inspector){
      inspector._customAngleJoints=[];
      inspector.querySelectorAll('.video-pose-joint.is-angle-selected').forEach(item=>item.classList.remove('is-angle-selected'));
      const status=inspector.querySelector('[data-custom-angle-status]'),result=inspector.querySelector('[data-custom-angle-result]');
      if(status)status.textContent='Choisis trois articulations : A, sommet (B), C.';
      if(result)result.textContent='La mesure apparaîtra après la troisième sélection.';
    }
    return;
  }
  const poseJoint=event.target.closest('[data-pose-joint-index]');
  const poseSeek=event.target.closest('[data-pose-seek]');
  if(poseJoint||poseSeek){
    const target=poseJoint||poseSeek,id=target.closest('[data-analysis-id]')?.dataset.analysisId||target.dataset.analysisId,timestamp=Number(target.closest('[data-video-segment-card]')?.dataset.timestamp||target.dataset.poseTimestamp||target.closest('.video-segment-card')?.querySelector('[data-pose-seek]')?.dataset.poseTimestamp||0),inspector=target.closest('.video-pose-panel')?.querySelector('[data-video-pose-inspector]'),output=inspector?.querySelector('[data-video-pose-inspector-result]'),measure=inspector?.querySelector('[data-pose-measure]'),player=$('[data-video-player="'+id+'"]');
    if(player&&Number.isFinite(timestamp)){player.pause();player.currentTime=timestamp;}
    if(poseJoint&&output){
      const label=poseJoint.dataset.poseJointLabel||'Articulation',angle=poseJoint.dataset.poseAngle,angleLabel=poseJoint.dataset.poseAngleLabel||'Angle',delta=poseJoint.dataset.poseDelta;
      output.innerHTML='<strong>'+escapeHtml(label)+'</strong><span>'+escapeHtml(angleLabel)+' : '+(angle!==''?escapeHtml(angle)+'°':'non calculé pour ce point')+'</span><small>'+(delta!==''?'Déplacement apparent depuis l’échantillon précédent : '+(Number(delta)*100).toFixed(2)+' % de la diagonale normalisée de l’image (distance 2D).':'Déplacement précédent indisponible.')+'</small>';
      const selected=inspector?._customAngleJoints||[];
      const jointIndex=Number(poseJoint.dataset.poseJointIndex);
      if(selected.length&&Math.abs(Number(selected[0].timestamp)-timestamp)>.02){
        const angleStatus=inspector?.querySelector('[data-custom-angle-status]');
        if(angleStatus)angleStatus.textContent='Garde les trois points sur la même image ('+selected[0].timestamp+' s), ou réinitialise la sélection.';
        return;
      }
      if(Number.isInteger(jointIndex)&&!selected.some(item=>item.index===jointIndex)){
        selected.push({index:jointIndex,label, x:Number(poseJoint.dataset.poseX),y:Number(poseJoint.dataset.poseY),visibility:Number(poseJoint.dataset.poseVisibility||1),timestamp});
        if(selected.length>3)selected.shift();
        if(inspector)inspector._customAngleJoints=selected;
      }
      inspector?.querySelectorAll('.video-pose-joint.is-angle-selected').forEach(item=>item.classList.remove('is-angle-selected'));
      selected.forEach(item=>inspector?.querySelectorAll('[data-pose-joint-index="'+item.index+'"]').forEach(node=>node.classList.add('is-angle-selected')));
      const angleStatus=inspector?.querySelector('[data-custom-angle-status]');
      if(angleStatus){
        angleStatus.textContent=selected.length===0?'Choisis trois articulations : A, sommet (B), C.':selected.length===1?'A : '+selected[0].label+' · sélectionne le sommet B.':selected.length===2?'A : '+selected[0].label+' · B : '+selected[1].label+' · sélectionne C.':'Angle A–B–C : '+selected.map(item=>item.label).join(' → ')+' · sélectionne une articulation pour recommencer.';
      }
      const result=inspector?.querySelector('[data-custom-angle-result]');
      if(result&&selected.length===3){
        const angleValue=calculateCustomAngle2D(selected[0],selected[1],selected[2]);
        const gallery=[...(inspector.closest('.video-pose-panel')?.querySelectorAll('.video-segment-card')||[])];
        const series=[];
        for(const card of gallery){
          const points=selected.map(item=>card.querySelector('[data-pose-joint-index="'+item.index+'"]'));
          if(points.some(point=>!point))continue;
          const frameAngle=calculateCustomAngle2D(...points.map(point=>({x:Number(point.dataset.poseX),y:Number(point.dataset.poseY),visibility:Number(point.dataset.poseVisibility||1)})));
          if(frameAngle!==null)series.push({timestamp:Number(card.querySelector('[data-pose-seek]')?.dataset.poseTimestamp||0),angle:frameAngle});
        }
        const summary=summarizeCustomAngleSeries(series);
        result.innerHTML=angleValue===null?'<span>Angle indisponible : articulation masquée ou géométrie non exploitable.</span>':'<strong>'+angleValue+'°</strong><span>Angle 2D projeté · '+series.length+' images-clés mesurées.</span>'+(summary?'<small>Sur la séquence : min '+summary.min+'° · max '+summary.max+'° · moyenne '+summary.mean+'° ('+summary.samples+' mesures).</small>'+ (series.length>1?'<svg class="video-custom-angle-chart" viewBox="0 0 320 92" role="img" aria-label="Évolution de l’angle sur les images-clés">'+(()=>{const low=summary.min,span=Math.max(1,summary.max-low),first=series[0].timestamp,last=series[series.length-1].timestamp,points=series.map(item=>({x:12+(last===first?0:(item.timestamp-first)/(last-first))*296,y:76-((item.angle-low)/span)*60}));return '<polyline points="'+points.map(point=>point.x.toFixed(1)+','+point.y.toFixed(1)).join(' ')+'" fill="none" stroke="#ffb66d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+points.map(point=>'<circle cx="'+point.x.toFixed(1)+'" cy="'+point.y.toFixed(1)+'" r="3" fill="#fff"/>').join('');})()+'</svg>':''):'');
      }
      inspector?.querySelectorAll('.video-pose-joint.is-selected').forEach(item=>item.classList.remove('is-selected'));poseJoint.classList.add('is-selected');
      if(measure){measure.disabled=!player;measure.dataset.poseTimestamp=String(timestamp);}
    }
    return;
  }
  const measureButton=event.target.closest('[data-pose-measure]');
  if(measureButton){
    const id=measureButton.dataset.analysisId,player=$('[data-video-player="'+id+'"]'),tools=player?.closest('.video-review-player')?.querySelector('.video-annotation-tools'),layer=player?.closest('.video-annotation-stage')?.querySelector('[data-video-annotation-layer]'),tool=tools?.querySelector('[data-video-annotation-tool]');
    if(player&&tools&&layer&&tool){player.pause();if(Number.isFinite(Number(measureButton.dataset.poseTimestamp)))player.currentTime=Number(measureButton.dataset.poseTimestamp);tool.value='line';layer.dataset.drawing='true';layer.dataset.moving='false';layer.dataset.editingPoints='false';layer.classList.add('is-drawing');layer.classList.remove('is-moving','is-editing-points');const draw=tools.querySelector('[data-video-annotation-toggle]');if(draw){draw.setAttribute('aria-pressed','true');draw.textContent='Terminer le dessin';}toast('Trace deux points sur la vidéo pour mesurer une distance en pixels.','info');}
    return;
  }
  const toggle=event.target.closest('[data-video-annotation-move-toggle],[data-video-annotation-point-toggle]');if(!toggle)return;
  const id=toggle.dataset.videoId,layer=$('[data-video-annotation-layer="'+id+'"]');if(!layer)return;
  const pointMode=toggle.hasAttribute('data-video-annotation-point-toggle');
  if(pointMode){
    const active=layer.dataset.editingPoints!=='true';layer.dataset.editingPoints=String(active);layer.dataset.moving='false';layer.dataset.drawing='false';layer.classList.toggle('is-editing-points',active);layer.classList.remove('is-moving');
    const move=layer.closest('.video-review-player')?.querySelector('[data-video-annotation-move-toggle]');if(move){move.setAttribute('aria-pressed','false');move.textContent='↔ Déplacer un tracé';}
    const draw=layer.closest('.video-review-player')?.querySelector('[data-video-annotation-toggle]');if(draw){draw.setAttribute('aria-pressed','false');draw.textContent='＋ Annoter la vidéo';}
    toggle.setAttribute('aria-pressed',String(active));toggle.textContent=active?'✓ Modification des points active':'⌖ Modifier les points';
    toast(active?'Sélectionne un point blanc d’un tracé libre et fais-le glisser.':'Modification des points désactivée.');return;
  }
  const active=layer.dataset.moving!=='true';layer.dataset.moving=String(active);layer.dataset.editingPoints='false';layer.dataset.drawing='false';layer.classList.toggle('is-moving',active);layer.classList.remove('is-editing-points');
  const point=layer.closest('.video-review-player')?.querySelector('[data-video-annotation-point-toggle]');if(point){point.setAttribute('aria-pressed','false');point.textContent='⌖ Modifier les points';}
  const draw=layer.closest('.video-review-player')?.querySelector('[data-video-annotation-toggle]');if(draw){draw.setAttribute('aria-pressed','false');draw.textContent='＋ Annoter la vidéo';}
  toggle.setAttribute('aria-pressed',String(active));toggle.textContent=active?'✓ Déplacement actif':'↔ Déplacer un tracé';toast(active?'Sélectionne un tracé puis fais-le glisser.':'Mode déplacement désactivé.');
});
$('#page-content').addEventListener('click', async event=>{
  const bookSlot=event.target.closest('[data-book-slot]');
  if(bookSlot){bookingDialog({coachId:bookSlot.dataset.coach,date:bookSlot.dataset.date,time:bookSlot.dataset.time,court:bookSlot.dataset.court,courts:String(bookSlot.dataset.courts||bookSlot.dataset.court||'1').split(',').map(Number),maxDuration:Number(bookSlot.dataset.maxDuration||120)});return;}
  const ownPlayerCard=event.target.closest('[data-edit-own-player-card]');
  if(ownPlayerCard&&!event.target.closest('button,a,label,input,select,textarea')){playerCardProfileDialog();return;}
  const rosterCard=event.target.closest('[data-player-card-edit]');
  if(rosterCard&&!event.target.closest('button,a,label,input,select,textarea,[data-player-sheet],[data-edit-player],[data-share-player]')){playerCardDialog(rosterCard.dataset.playerCardEdit);return;}
  const trackSeek=event.target.closest('[data-video-track-seek]');
  if(trackSeek){
    const video=$('[data-video-player="'+trackSeek.dataset.videoId+'"]');
    const timestamp=Number(trackSeek.dataset.trackTime)/1000;
    if(video&&Number.isFinite(timestamp)){video.pause();video.currentTime=timestamp;}
    return;
  }
  const trackSeedButton=event.target.closest('[data-video-track-seed]');
  if(trackSeedButton){
    const id=trackSeedButton.dataset.videoId,video=$('[data-video-player="'+id+'"]');
    if(!video)return;
    video.pause();video.dataset.objectSeedMode=trackSeedButton.dataset.videoTrackSeed||'';
    const status=video.closest('.video-review-player')?.querySelector('[data-video-track-status]');
    if(status)status.textContent='Mode de sélection actif : clique sur '+(video.dataset.objectSeedMode==='ball'?'le centre de la balle':video.dataset.objectSeedMode==='racket_handle'?'le manche de raquette':'la tête de raquette')+' dans l’image.';
    toast('Sélectionne le point de '+(video.dataset.objectSeedMode==='ball'?'la balle':video.dataset.objectSeedMode==='racket_handle'?'le manche de raquette':'la tête de raquette')+' sur l’image en pause. Pour l’axe de raquette, choisis tête et manche sur la même image.','info');
    return;
  }
  const seedStage=event.target.closest('.video-annotation-stage');
  const seedVideo=seedStage?.querySelector('[data-video-player]');
  if(seedVideo&&seedVideo.dataset.objectSeedMode){
    const rect=seedVideo.getBoundingClientRect();
    const x=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    const y=Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));
    const objectType=seedVideo.dataset.objectSeedMode;
    seedVideo.dataset.objectSeedMode='';
    const status=seedStage.closest('.video-review-player')?.querySelector('[data-video-track-status]');
    if(status)status.textContent='Calcul local du suivi '+(objectType==='ball'?'de la balle':objectType==='racket_handle'?'du manche de raquette':'de la tête de raquette')+'…';
    await trackVideoObjectFromCoachSeed(seedVideo.dataset.videoPlayer,objectType,x,y);
    return;
  }
  const keyframePause=event.target.closest('[data-video-keyframe-pause]');
  if(keyframePause){
    const video=$('[data-video-player="'+keyframePause.dataset.videoId+'"]');
    const active=keyframePause.getAttribute('aria-pressed')!=='true';
    keyframePause.setAttribute('aria-pressed',String(active));
    keyframePause.textContent=active?'Ⅱ Arrêt sur images-clés activé':'Ⅱ Arrêt sur images-clés';
    if(video){
      if(!active&&video.dataset.autoKeyframePaused==='true'){
        clearTimeout(video._autoKeyframeResumeTimer);
        video.dataset.autoKeyframePaused='false';
        const resume=video.play();
        if(resume&&typeof resume.catch==='function')resume.catch(()=>{});
      }
      const keyframes=JSON.parse(video.dataset.poseKeyframes||'[]').map(Number);
      const nextIndex=keyframes.findIndex(time=>time>video.currentTime+.02);
      video.dataset.nextKeyframeIndex=String(nextIndex<0?keyframes.length:nextIndex);
    }
    return;
  }
  const keyframeSeek=event.target.closest('[data-video-keyframe-seek]');
  if(keyframeSeek){
    const video=$('[data-video-player="'+keyframeSeek.dataset.videoId+'"]');
    const timestamp=Number(keyframeSeek.dataset.videoKeyframeSeek);
    if(video&&Number.isFinite(timestamp)){video.pause();video.currentTime=timestamp;}
    const review=keyframeSeek.closest('.video-review-player');
    review?.querySelectorAll('[data-video-keyframe-marker]').forEach(node=>node.classList.toggle('is-current',node===keyframeSeek));
    const status=review?.querySelector('[data-video-keyframe-status]');
    if(status)status.textContent='Image-clé sélectionnée · '+timestamp.toFixed(2)+' s';
    return;
  }
  const videoStep=event.target.closest('[data-video-step]');
  if(videoStep){
    const video=$('[data-video-player="'+videoStep.dataset.videoId+'"]');
    if(video){video.pause();const fallback=1/30,measured=Number(video.dataset.frameDuration),frameDuration=Number.isFinite(measured)&&measured>0?measured:fallback;video.currentTime=Math.max(0,Math.min(Number.isFinite(video.duration)?video.duration:Infinity,video.currentTime+Number(videoStep.dataset.videoStep)*frameDuration));}
    return;
  }
  const videoRate=event.target.closest('[data-video-rate]');
  if(videoRate){
    const video=$('[data-video-player="'+videoRate.dataset.videoId+'"]');
    if(video){video.playbackRate=Number(videoRate.dataset.videoRate);video.parentElement.querySelectorAll('[data-video-rate]').forEach(button=>button.setAttribute('aria-pressed',String(button===videoRate)));}
    return;
  }
  const videoLoop=event.target.closest('[data-video-loop]');
  if(videoLoop){
    const video=$('[data-video-player="'+videoLoop.dataset.videoId+'"]');
    if(video){video.loop=!video.loop;videoLoop.setAttribute('aria-pressed',String(video.loop));videoLoop.textContent=video.loop?'Boucle activée':'Boucle';}
    return;
  }
  const videoAnnotationToggle=event.target.closest('[data-video-annotation-toggle]');
  if(videoAnnotationToggle){
    const id=videoAnnotationToggle.dataset.videoId,layer=$('[data-video-annotation-layer="'+id+'"]');
    if(layer){const active=layer.dataset.drawing!=='true';layer.dataset.drawing=String(active);layer.dataset.moving='false';layer.dataset.editingPoints='false';layer.classList.toggle('is-drawing',active);layer.classList.remove('is-moving','is-editing-points');const move=layer.closest('.video-review-player')?.querySelector('[data-video-annotation-move-toggle]');if(move){move.setAttribute('aria-pressed','false');move.textContent='↔ Déplacer un tracé';}const point=layer.closest('.video-review-player')?.querySelector('[data-video-annotation-point-toggle]');if(point){point.setAttribute('aria-pressed','false');point.textContent='⌖ Modifier les points';}videoAnnotationToggle.setAttribute('aria-pressed',String(active));videoAnnotationToggle.textContent=active?'Terminer le dessin':'＋ Annoter la vidéo';}
    return;
  }
  const videoAnnotationUndo=event.target.closest('[data-video-annotation-undo]');
  if(videoAnnotationUndo){
    const id=videoAnnotationUndo.dataset.videoId,layer=$('[data-video-annotation-layer="'+id+'"]');
    if(layer){const rows=videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));rows.pop();videoAnnotationDrafts.set(id,rows);layer.innerHTML=renderVideoAnnotationSvg(rows,id);}
    return;
  }
  const videoAnnotationDelete=event.target.closest('[data-video-annotation-delete]');
  if(videoAnnotationDelete){
    const id=videoAnnotationDelete.dataset.videoId,annotationId=videoAnnotationDelete.dataset.annotationId,layer=$('[data-video-annotation-layer="'+id+'"]');
    if(layer){const rows=removeVideoAnnotation(videoAnnotationDrafts.get(id)||normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]')),annotationId);videoAnnotationDrafts.set(id,rows);layer.innerHTML=renderVideoAnnotationSvg(rows,id,$('[data-video-player="'+id+'"]')?.currentTime);syncVideoAnnotationTimeline(id,rows);}
    return;
  }
  const videoAnnotationSave=event.target.closest('[data-video-annotation-save]');
  if(videoAnnotationSave){await saveVideoAnnotations(videoAnnotationSave.dataset.videoId);return;}
  const videoNoteSeek=event.target.closest('[data-video-note-seek]');
  if(videoNoteSeek){
    const video=$('[data-video-player="'+videoNoteSeek.dataset.videoId+'"]');
    const timestamp=Number(videoNoteSeek.dataset.timestamp);
    if(video&&Number.isFinite(timestamp)){video.pause();video.currentTime=Math.max(0,Math.min(Number.isFinite(video.duration)?video.duration:timestamp,timestamp));}
    return;
  }
  const calibrationCanvas=event.target.closest('[data-court-calibration]');
  if(calibrationCanvas){addCourtCalibrationPoint(calibrationCanvas,event);return;}
  const calibrateButton=event.target.closest('[data-court-calibrate]');
  if(calibrateButton){await saveCourtCalibration(calibrateButton.dataset.analysisId);return;}
  if(event.target.closest('[data-camera-start]')){await startVideoCamera();return;}
  if(event.target.closest('[data-camera-record]')){if(videoCameraRecorder?.state==='recording')stopVideoRecording();else startVideoRecording();return;}
  if(event.target.closest('[data-camera-close]')){if(videoCameraRecorder?.state==='recording'){stopVideoRecording();return;}stopVideoCamera();const status=$('#camera-status');if(status)status.textContent='Caméra inactive';const start=$('[data-camera-start]');if(start)start.textContent='Ouvrir la caméra';return;}
  const deleteMatch=event.target.closest('[data-delete-match]');
  if(deleteMatch){
    if(!confirm('Supprimer ce match de ton journal personnel ?'))return;
    try{const {error}=await supabase.from('player_match_journal').delete().eq('id',deleteMatch.dataset.deleteMatch).eq('player_id',state.user.id);if(error)throw error;await refreshAndRender();toast('Match supprimé du journal.');}
    catch(error){toast(error.message||'Impossible de supprimer ce match.','error');}
    return;
  }
  const deleteClubEvent=event.target.closest('[data-delete-club-event]');
  if(deleteClubEvent){
    if(!confirm('Supprimer cet événement du club ?'))return;
    try{const {error}=await supabase.from('club_events').delete().eq('id',deleteClubEvent.dataset.deleteClubEvent).eq('created_by',state.user.id);if(error)throw error;await refreshAndRender();toast('Événement supprimé.');}
    catch(error){toast(error.message||'Impossible de supprimer cet événement.','error');}
    return;
  }

  const go=event.target.closest('[data-go]'); if(go){render(go.dataset.go);return;}
  const planSlot=event.target.closest('[data-plan-slot]'); if(planSlot)return sessionDialog(planSlot.dataset.slotDate,planSlot.dataset.slotTime);
  const share=event.target.closest('[data-share-player]'); if(share) return sharePlayerDialog(share.dataset.sharePlayer);
  const invitation=event.target.closest('[data-coach-invitation]'); if(invitation) return respondCoachInvitation(invitation.dataset.coachInvitation, invitation.dataset.accept==='true');
  const revokeShare=event.target.closest('[data-revoke-coach-share]'); if(revokeShare) return revokeCoachShare(revokeShare.dataset.revokeCoachShare,revokeShare.dataset.playerId);
  const favoriteSession=event.target.closest('[data-favorite-session]');
  if(favoriteSession){
    const sessionId=favoriteSession.dataset.favoriteSession;
    const isFavorite=(state.favoriteSessionIds||[]).includes(sessionId);
    favoriteSession.disabled=true;
    try{
      await dataService.setSessionFavorite(sessionId,!isFavorite,state.user.id);
      state.favoriteSessionIds=isFavorite?(state.favoriteSessionIds||[]).filter(id=>id!==sessionId):[...(state.favoriteSessionIds||[]),sessionId];
      render('sessions');toast(isFavorite?'Séance retirée des favoris.':'Séance ajoutée aux favoris.');
    }catch(error){favoriteSession.disabled=false;toast(error.message||'Impossible de modifier les favoris.','error');}
    return;
  }
  const duplicateSession=event.target.closest('[data-duplicate-session]');
  if(duplicateSession){
    const source=(state.sessions||[]).find(row=>row.id===duplicateSession.dataset.duplicateSession);
    if(!source){toast('Séance introuvable.','error');return;}
    sessionDialog(undefined,source.session_time||'17:00',{generated:true,player_id:source.player_id,duration_minutes:source.duration_minutes,theme:source.theme,exercise_1:source.exercise_1,exercise_2:source.exercise_2,return_to_match:source.return_to_match,player_visible_summary:source.player_visible_summary});
    return;
  }
  const action=event.target.closest('[data-action]')?.dataset.action;
  if(action==='generate-session') return sessionBuilderDialog();
  const reviewSession=event.target.closest('[data-review-session]'); if(reviewSession) return sessionReviewDialog(reviewSession.dataset.reviewSession);
  const retryVideo=event.target.closest('[data-retry-video-analysis]'); if(retryVideo)return retryVideoAnalysis(retryVideo.dataset.retryVideoAnalysis);
  const deleteVideo=event.target.closest('[data-delete-video]'); if(deleteVideo)return showDialog('<div class="dialog-head"><div><p class="eyebrow">CONFIDENTIALITÉ</p><h2>Supprimer cette vidéo ?</h2><p class="tiny muted">La vidéo originale et son analyse seront définitivement supprimées.</p></div><button class="btn icon-btn" data-close>✕</button></div><div class="dialog-actions"><button class="btn subtle" data-close>Annuler</button><button class="btn danger" data-confirm-delete-video="'+deleteVideo.dataset.deleteVideo+'">Supprimer définitivement</button></div>');
  const shareVideo=event.target.closest('[data-share-video]'); if(shareVideo) return toggleVideoShare(shareVideo.dataset.shareVideo,shareVideo.dataset.shared==='true');
  if(action==='new-session') return sessionDialog();
  if(action==='add-availability') return availabilityDialog();
  if(action==='manage-availability') return render('availability');
  if(action==='back-to-planning') return render('planning');
  if(action==='invite-coach') return inviteCoachDialog();
  if(action==='new-group-session') return groupSessionDialog();
  const editGroup=event.target.closest('[data-edit-group]'); if(editGroup) return groupSessionDialog(editGroup.dataset.editGroup);
  const editSeriesGroup=event.target.closest('[data-edit-series-group]');
  if(editSeriesGroup){const ids=editSeriesGroup.dataset.editSeriesGroup.split(',').filter(Boolean);return groupSeriesDialog(ids[0],ids,Number(editSeriesGroup.dataset.courtCount)||null);}
  const generateSeriesGroup=event.target.closest('[data-generate-series-group]');
  if(generateSeriesGroup){const ids=generateSeriesGroup.dataset.generateSeriesGroup.split(',').filter(Boolean);for(const id of ids)await generateGroupSeries(id);return;}
  const editSeries=event.target.closest('[data-edit-series]'); if(editSeries) return groupSeriesDialog(editSeries.dataset.editSeries);
  if(action==='add-group-series') return groupSeriesDialog();
  if(action==='request-booking') return render('planning');
  if(action==='new-evaluation') return evaluationDialog();
  if(action==='new-library-item') return libraryDialog();
  if(action==='new-coach-exercise') return coachExerciseDialog();
  const editCoachObjective=event.target.closest('[data-edit-coach-objective]'); if(editCoachObjective)return coachObjectiveDialog(editCoachObjective.dataset.editCoachObjective);
  const editCoachExercise=event.target.closest('[data-edit-coach-exercise]'); if(editCoachExercise)return coachExerciseDialog(editCoachExercise.dataset.editCoachExercise);
  const deleteCoachExercise=event.target.closest('[data-delete-coach-exercise]'); if(deleteCoachExercise){if(!confirm('Supprimer cet exercice de ta banque personnelle ?'))return;try{await dataService.deleteCoachSessionExercise(deleteCoachExercise.dataset.deleteCoachExercise);state.customSessionExercises=(state.customSessionExercises||[]).filter(row=>row.id!==deleteCoachExercise.dataset.deleteCoachExercise);render('sessions');toast('Exercice supprimé de ta banque.');}catch(error){toast(error.message||'Suppression impossible.','error');}return;}
  const editLibrary=event.target.closest('[data-edit-library]'); if(editLibrary) return libraryDialog(editLibrary.dataset.editLibrary);
  const addProgramItem=event.target.closest('[data-add-program-item]'); if(addProgramItem){const template=libraryItemsForCoach().find(item=>item.id===addProgramItem.dataset.addProgramItem);if(template)return libraryDialog('',template);}
  const useLibrary=event.target.closest('[data-use-library]'); if(useLibrary){const item=state.library.find(row=>row.id===useLibrary.dataset.useLibrary);if(item)return sessionDialog(undefined,undefined,item);}
  if(action==='add-player') return addPlayerDialog();
  const challenge=event.target.closest('[data-create-challenge]'); if(challenge) return challengeDialog(challenge.dataset.createChallenge, challenge.dataset.criterion, challenge.dataset.criterionId);
  const addEvaluation=event.target.closest('[data-add-evaluation]'); if(addEvaluation) return evaluationDialog(addEvaluation.dataset.addEvaluation);
  const sheet=event.target.closest('[data-player-sheet]');
  if(sheet){event.preventDefault();event.stopPropagation();const playerId=String(sheet.dataset.playerSheet||'').trim();if(!playerId){toast('Impossible d’identifier ce joueur.','error');return;}playerSheetDialog(playerId);return;}
  const edit=event.target.closest('[data-edit-player]'); if(edit) return editPlayerDialog(edit.dataset.editPlayer);
  const editCard=event.target.closest('[data-edit-player-card]'); if(editCard) return playerCardDialog(editCard.dataset.editPlayerCard);
  const booking=event.target.closest('[data-booking]'); if(booking) return updateBooking(booking.dataset.booking,booking.dataset.status);
  const cancel=event.target.closest('[data-cancel-booking]'); if(cancel) return cancelBooking(cancel.dataset.cancelBooking);
  const completeGroup=event.target.closest('[data-complete-group]'); if(completeGroup) return completeGroupSession(completeGroup.dataset.completeGroup);
  const cancelGroup=event.target.closest('[data-cancel-group]'); if(cancelGroup) return cancelGroupSession(cancelGroup.dataset.cancelGroup);
  const cancelSession=event.target.closest('[data-cancel-session]');
  if(cancelSession)return cancelPrivateSession(cancelSession.dataset.cancelSession);
  const removeUnavailability=event.target.closest('[data-delete-unavailability]'); if(removeUnavailability) return deleteUnavailability(removeUnavailability.dataset.deleteUnavailability);
  const calendarEvent=event.target.closest('[data-calendar-event]');
  if(calendarEvent){
    if(calendarEvent.dataset.eventKind==='session')return sessionDialog(undefined,undefined,null,calendarEvent.dataset.eventId);
    const wasSelected=calendarEvent.classList.contains('is-selected');
    $('#page-content').querySelectorAll('[data-calendar-event].is-selected').forEach(card=>{card.classList.remove('is-selected');card.setAttribute('aria-pressed','false');});
    if(!wasSelected){calendarEvent.classList.add('is-selected');calendarEvent.setAttribute('aria-pressed','true');}
    return;
  }
  const editAvailability=event.target.closest('[data-edit-availability]'); if(editAvailability) return availabilityDialog((state.weeklyAvailability||[]).find(row=>row.id===editAvailability.dataset.editAvailability));
  const removeAvailability=event.target.closest('[data-delete-availability]'); if(removeAvailability) return deleteAvailability(removeAvailability.dataset.deleteAvailability);
  const coachState=event.target.closest('[data-coach-state]'); if(coachState) return setCoachState(coachState.dataset.coachState,coachState.dataset.coachId);
  const generateSeries=event.target.closest('[data-generate-series]'); if(generateSeries) return generateGroupSeries(generateSeries.dataset.generateSeries);
  const deleteSeries=event.target.closest('[data-delete-series]'); if(deleteSeries) return deleteGroupSeries(deleteSeries.dataset.deleteSeries);
  const testPush=event.target.closest('[data-test-push]');
  if(testPush){testPush.disabled=true;try{const {data,error}=await supabase.functions.invoke('send-web-push',{body:{test:true}});if(error)throw new Error(await getPushFunctionError(error,'Échec de la notification test.'));if(data?.error)throw new Error(data.error);if(data?.status==='no_subscriptions')throw new Error('Active d’abord les notifications sur cet appareil.');if(data?.delivered===0)throw new Error('Aucune notification push n’a pu être envoyée.');toast('Notification test envoyée sur cet appareil.');}catch(error){toast(error.message||'Échec de la notification test.','error');}finally{testPush.disabled=false;}return;}
  const enablePush=event.target.closest('[data-enable-push]');
  if(enablePush){
    enablePush.disabled=true;
    try{await pushService.enable(state.user.id);toast('Notifications réactivées sur cet appareil.');}
    catch(error){toast(error.message||'Impossible d’activer les notifications.','error');}
    finally{enablePush.disabled=false;}
    return;
  }
  if(event.target.closest('[data-read-all-notifications]')){await markAllNotificationsRead();return;}
  const openNotification=event.target.closest('[data-open-notification]');
  if(openNotification&&!event.target.closest('[data-read-notification]')){
    try{
      if(state.profile.role==='coach')await notificationService.markCoachRead(openNotification.dataset.openNotification);else await notificationService.markPlayerRead(openNotification.dataset.openNotification);
      const path=['reports','messages','sessions','bookings','planning','club','videos'].includes(openNotification.dataset.targetPath)?openNotification.dataset.targetPath:'dashboard';
      if(path==='messages'&&openNotification.dataset.partnerId)state.messagePartnerId=openNotification.dataset.partnerId;
      await refreshAndRender();render(path);
    }catch(error){toast(error.message||'Impossible d’ouvrir cette notification.','error');}
    return;
  }
  const read=event.target.closest('[data-read-notification]'); if(read) return markNotificationRead(read.dataset.readNotification);
  const coachChoice=event.target.closest('[data-select-coach]'); if(coachChoice){state.selectedPlayerCoachId=coachChoice.dataset.selectCoach;render('planning');return;}
  const dayTab=event.target.closest('[data-planning-day]'); if(dayTab){state.planningDayIndex=Number(dayTab.dataset.planningDay);render(state.currentPage==='planning'?'planning':'bookings');return;}
  const week=event.target.closest('[data-week]'); if(week){state.planningWeekOffset=Number(week.dataset.week)===0?0:(state.planningWeekOffset||0)+Number(week.dataset.week);state.planningDayIndex=Math.max(0,Math.min(6,(new Date().getDay()+6)%7));render(state.currentPage==='planning'?'planning':'bookings');}
});
$('#dialog-content').addEventListener('click',async event=>{
  const editCard=event.target.closest('[data-edit-player-card]');if(editCard){event.preventDefault();return playerCardDialog(editCard.dataset.editPlayerCard);}
  const personalizedSession=event.target.closest('[data-personalized-session]');
  if(personalizedSession){const programStep=personalizedSession.dataset.programObjective?{objective:personalizedSession.dataset.programObjective,success:personalizedSession.dataset.programSuccess||'',focus:personalizedSession.dataset.programFocus||'',title:personalizedSession.dataset.programTitle,stage:personalizedSession.dataset.programStage,exerciseId:personalizedSession.dataset.programExercise||null}:null;sessionBuilderDialog(personalizedSession.dataset.personalizedSession,personalizedSession.dataset.sessionDate,personalizedSession.dataset.sessionTime,Number(personalizedSession.dataset.sessionDuration)||90,programStep);return;}
  const exerciseOption=event.target.closest('[data-exercise-one-option]');
  if(exerciseOption&&generatedSessionPlan){
    const index=Number(exerciseOption.dataset.exerciseOneOption);
    const option=generatedSessionPlan.exercise_1_options?.[index];
    if(option){
      generatedSessionPlan.exercise_1=[generatedSessionPlan.exercise_1_corrective,option.formatted,generatedSessionPlan.exercise_1_options.filter((item,itemIndex)=>itemIndex!==index).map(item=>item.formatted||('EXERCICE · '+item.title+'\\n'+item.content)).join('\\n\\n'),generatedSessionPlan.coaching_notes,generatedSessionPlan.difficulty_note].filter(Boolean).join('\\n\\n');
      $('#session-builder-preview')?.querySelectorAll('[data-exercise-one-option]').forEach(button=>{button.textContent=Number(button.dataset.exerciseOneOption)===index?'Option retenue':'Choisir cet exercice';button.classList.toggle('primary',Number(button.dataset.exerciseOneOption)===index);button.classList.toggle('subtle',Number(button.dataset.exerciseOneOption)!==index);});
      toast('Exercice 1 sélectionné.','success');
    }
    return;
  }
  if(event.target.closest('[data-use-generated-session]')){if(!generatedSessionPlan)return;const plan=generatedSessionPlan;closeDialog();sessionDialog(plan.session_date,plan.session_time,plan);return;}
  const cancelSession=event.target.closest('[data-cancel-session]');
  if(cancelSession){event.preventDefault();const button=cancelSession;button.disabled=true;await cancelPrivateSession(button.dataset.cancelSession);return;}
  const confirmCriteria=event.target.closest('[data-confirm-criteria]');
  if(confirmCriteria){
    const form=$('#evaluation-form');
    const count=form?.querySelectorAll('input[name=criterion]:checked').length||0;
    if(!count){toast('Sélectionne au moins un critère avant de valider.','error');return;}
    form.dataset.criteriaConfirmed='true';
    confirmCriteria.textContent='Critères validés ✓';
    confirmCriteria.classList.add('criteria-confirmed');
    const title=form.querySelector('[data-validation-title]');if(title)title.textContent='Sélection validée';
    const hint=form.querySelector('[data-validation-hint]');if(hint)hint.textContent=count+' critère(s) prêt(s) à être enregistrés.';
    return;
  }
  const send=event.target.closest('[data-send-evaluation]');
  if(send){
    send.disabled=true;
    try{
      const {error}=await supabase.rpc('notify_player_existing_evaluation',{p_evaluation_id:send.dataset.sendEvaluation});
      if(error)throw error;
      send.textContent='Bilan envoyé';
      toast('Notification envoyée au joueur.');
    }catch(error){
      send.disabled=false;
      toast(error.message||'Impossible d’envoyer le bilan.','error');
    }
    return;
  }
  const confirmVideoDelete=event.target.closest('[data-confirm-delete-video]');
  if(confirmVideoDelete){confirmVideoDelete.disabled=true;await deleteVideoAnalysis(confirmVideoDelete.dataset.confirmDeleteVideo);return;}
  if(event.target.closest('[data-close]'))closeDialog();
});

let pendingPlayerPortrait=null;
let portraitSegmenterPromise=null;
async function removePortraitBackground(file){
  const image=await createImageBitmap(file);
  const {FilesetResolver,ImageSegmenter}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
  if(!portraitSegmenterPromise)portraitSegmenterPromise=(async()=>{
    const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
    return ImageSegmenter.createFromOptions(vision,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite',delegate:'GPU'},runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:false});
  })();
  const segmenter=await portraitSegmenterPromise;
  const result=segmenter.segment(image);
  const mask=result.categoryMask;
  if(!mask)throw new Error('Le détourage n’a pas produit de masque.');
  const labels=mask.getAsUint8Array(),mw=mask.width,mh=mask.height;
  const maxDimension=1024;const scale=Math.min(1,maxDimension/Math.max(image.width,image.height));
  const outputWidth=Math.max(1,Math.round(image.width*scale)),outputHeight=Math.max(1,Math.round(image.height*scale));
  const source=document.createElement('canvas');source.width=outputWidth;source.height=outputHeight;
  const sourceCtx=source.getContext('2d',{willReadFrequently:true});sourceCtx.drawImage(image,0,0,outputWidth,outputHeight);
  const pixels=sourceCtx.getImageData(0,0,outputWidth,outputHeight);
  const maskCanvas=document.createElement('canvas');maskCanvas.width=mw;maskCanvas.height=mh;
  const maskCtx=maskCanvas.getContext('2d');const maskImage=maskCtx.createImageData(mw,mh);
  for(let i=0;i<labels.length;i++){const keep=labels[i]===0?0:255;const p=i*4;maskImage.data[p]=maskImage.data[p+1]=maskImage.data[p+2]=255;maskImage.data[p+3]=keep;}
  maskCtx.putImageData(maskImage,0,0);
  const alpha=document.createElement('canvas');alpha.width=outputWidth;alpha.height=outputHeight;
  const alphaCtx=alpha.getContext('2d');alphaCtx.imageSmoothingEnabled=true;alphaCtx.drawImage(maskCanvas,0,0,outputWidth,outputHeight);
  const alphaPixels=alphaCtx.getImageData(0,0,outputWidth,outputHeight).data;
  for(let i=0;i<pixels.data.length;i+=4)pixels.data[i+3]=Math.round(pixels.data[i+3]*alphaPixels[i+3]/255);
  sourceCtx.putImageData(pixels,0,0);
  const webpBlob=await new Promise(resolve=>source.toBlob(resolve,'image/webp',0.82));
  const blob=webpBlob?.type==='image/webp'?webpBlob:await new Promise((resolve,reject)=>source.toBlob(value=>value?resolve(value):reject(new Error('Export du portrait impossible.')),'image/png'));
  image.close?.();
  return {blob,contentType:blob.type||'image/png',extension:blob.type==='image/webp'?'webp':'png',url:URL.createObjectURL(blob)};
}
async function uploadPlayerPortrait(playerId,sourceBlob,uploadFromDialog){
  const player=state.players.find(row=>row.id===playerId);if(!player)throw new Error('Joueur introuvable dans ton effectif.');
  const image=await createImageBitmap(sourceBlob);
  const scale=Math.min(1,1024/Math.max(image.width,image.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  const context=canvas.getContext('2d');if(!context){image.close?.();throw new Error('Compression du portrait indisponible sur cet appareil.');}
  context.drawImage(image,0,0,canvas.width,canvas.height);image.close?.();
  const webp=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
  const blob=webp?.type==='image/webp'?webp:await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Export du portrait impossible.')),'image/png'));
  const contentType=blob.type||'image/png',extension=contentType==='image/webp'?'webp':'png';
  const path=playerId+'/'+crypto.randomUUID()+'.'+extension;
  const {error:uploadError}=await supabase.storage.from('player-card-photos').upload(path,blob,{contentType,upsert:false});
  if(uploadError)throw uploadError;
  const storageValue='storage:player-card-photos:'+path;
  const {data:updated,error:updateError}=await supabase.from('profiles').update({avatar_url:storageValue}).eq('id',playerId).eq('role','player').select().single();
  if(updateError){await supabase.storage.from('player-card-photos').remove([path]);throw updateError;}
  const {data:signed,error:signedError}=await supabase.storage.from('player-card-photos').createSignedUrl(path,3600);
  state.players=state.players.map(row=>row.id===playerId?{...updated,avatar_url:signedError?null:signed?.signedUrl||null,avatar_storage_path:path}:row);
  toast(signedError?'Photo enregistrée. Elle sera visible après actualisation.':'Portrait détouré et enregistré sur la carte.');
  if(uploadFromDialog)playerSheetDialog(playerId);else render('players');
}
function openPortraitCrop(playerId,url,uploadFromDialog){
  pendingPlayerPortrait={playerId,url,uploadFromDialog};
  showDialog('<div class="dialog-head"><div><p class="eyebrow">CARTE JOUEUR</p><h2>Recadrer le portrait</h2><p class="tiny muted">Déplace le cadrage et ajuste le zoom avant validation.</p></div><button class="btn icon-btn" data-close>✕</button></div><div class="portrait-crop-stage"><img id="portrait-crop-image" src="'+url+'" alt="Aperçu du portrait détouré"></div><div class="portrait-crop-controls"><label>Zoom <input type="range" min="1" max="2.8" step=".05" value="1" id="portrait-crop-zoom"></label><label>Horizontal <input type="range" min="0" max="100" value="50" id="portrait-crop-x"></label><label>Vertical <input type="range" min="0" max="100" value="35" id="portrait-crop-y"></label></div><div class="dialog-actions"><button type="button" class="btn subtle" data-close>Annuler</button><button type="button" class="btn primary" data-save-player-portrait>Valider le portrait</button></div>');
  const update=()=>{const img=$('#portrait-crop-image');if(!img)return;img.style.transform='scale('+($('#portrait-crop-zoom')?.value||1)+')';img.style.objectPosition=($('#portrait-crop-x')?.value||50)+'% '+($('#portrait-crop-y')?.value||35)+'%';};
  ['portrait-crop-zoom','portrait-crop-x','portrait-crop-y'].forEach(id=>$('#'+id)?.addEventListener('input',update));update();
}
document.addEventListener('change',async event=>{
  const photoInput=event.target.closest('[data-player-card-photo]');if(!photoInput)return;
  const file=photoInput.files?.[0];if(!file)return;
  const playerId=photoInput.dataset.playerCardPhoto,uploadFromDialog=!!photoInput.closest('#dialog-content');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){toast('Format photo non accepté. Utilise JPG, PNG ou WebP.','error');photoInput.value='';return;}
  if(file.size>8*1024*1024){toast('La photo doit faire 8 Mo maximum.','error');photoInput.value='';return;}
  photoInput.disabled=true;toast('Détourage en cours sur cet appareil…');
  try{const result=await removePortraitBackground(file);openPortraitCrop(playerId,result.url,uploadFromDialog);}
  catch(error){console.error('Coach In · détourage portrait',error);toast(error.message||'Le détourage a échoué. Réessaie avec une photo où le joueur est bien visible.','error');}
  finally{photoInput.disabled=false;photoInput.value='';}
});
$('#dialog-content').addEventListener('click',async event=>{
  const save=event.target.closest('[data-save-player-portrait]');if(!save||!pendingPlayerPortrait)return;
  save.disabled=true;
  try{
    const {playerId,url,uploadFromDialog}=pendingPlayerPortrait;
    const img=$('#portrait-crop-image');if(!img?.complete)throw new Error('L’aperçu du portrait n’est pas prêt.');
    const zoom=Number($('#portrait-crop-zoom')?.value||1),px=Number($('#portrait-crop-x')?.value||50)/100,py=Number($('#portrait-crop-y')?.value||35)/100;
    const ratio=4/5,iw=img.naturalWidth,ih=img.naturalHeight;
    let sw=iw/zoom,sh=sw/ratio;if(sh>ih){sh=ih/zoom;sw=sh*ratio;}
    const sx=Math.max(0,Math.min(iw-sw,px*(iw-sw))),sy=Math.max(0,Math.min(ih-sh,py*(ih-sh)));
    const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1200;
    canvas.getContext('2d').drawImage(img,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Export du portrait impossible.')),'image/png'));
    URL.revokeObjectURL(url);pendingPlayerPortrait=null;closeDialog();await uploadPlayerPortrait(playerId,blob,uploadFromDialog);
  }catch(error){toast(error.message||'Impossible d’enregistrer le portrait.','error');save.disabled=false;}
});

$('#dialog-content').addEventListener('change',event=>{
  if(event.target.form?.getAttribute('id')==='availability-form'&&event.target.name==='weekday'){
    const endInput=event.target.form.elements.end_time;
    const weekend=['6','7'].includes(String(event.target.value));
    const latest=weekend?'20:00':'22:00';
    endInput.max=latest;
    if(endInput.value>latest)endInput.value=latest;
  }
  if(event.target.form?.getAttribute('id')==='booking-form'&&['coach_id','date','time','court'].includes(event.target.name)){updateBookingDialogAvailability(event.target.form);}
  if(event.target.name==='player_id'&&event.target.form?.getAttribute('id')==='evaluation-form'){updateEvaluationSessionOptions(event.target.value);}
  if(event.target.matches('input[name=criterion]')){
    const row=event.target.closest('.criterion-measure-row');
    const measure=row?.querySelector('.criterion-measure');
    if(measure){measure.disabled=!event.target.checked;if(!event.target.checked)measure.value='';}
    const form=event.target.closest('#evaluation-form');
    if(form){form.dataset.criteriaConfirmed='false';const confirm=form.querySelector('[data-confirm-criteria]');if(confirm){confirm.textContent='Valider les critères ✓';confirm.classList.remove('criteria-confirmed');}const title=form.querySelector('[data-validation-title]');if(title)title.textContent='Sélection à confirmer';const hint=form.querySelector('[data-validation-hint]');if(hint)hint.textContent='Ta sélection a changé : valide-la à nouveau.';updateEvaluationSelectionUI();}
  }
  if(event.target.name==='player_id'&&event.target.form?.getAttribute('id')==='session-builder-form'){const form=event.target.form;if(activeProgramStep){activeProgramStep=null;const overrides=form.querySelector('.program-step-overrides');if(overrides)overrides.classList.add('hidden');if(form.elements.custom_objective){form.elements.custom_objective.value='';form.elements.custom_objective.required=false;}if(form.elements.custom_success_criteria){form.elements.custom_success_criteria.value='';form.elements.custom_success_criteria.required=false;}}generatedSessionRecommendation=recommendSessionExercises({playerId:event.target.value,evaluations:state.evaluations,evaluationCriteria:state.evaluationCriteria,library:state.library,sessions:state.sessions,challenges:state.challenges,videoAnalyses:state.videoAnalyses,coachId:state.user?.id||null});const goal=coachObjectives().find(item=>item.criteria.some(c=>normTheme(c)===normTheme(generatedSessionRecommendation?.priority?.criterion)))||coachObjectives().find(item=>normTheme(item.theme)===normTheme(generatedSessionRecommendation?.priority?.main_theme));if(goal){form.elements.theme.value=goal.theme;updateSessionObjectiveOptions();form.elements.objective_id.value=goal.id;updateSessionCriterionOptions((state.criteria||[]).find(row=>normTheme(row.criterion)===normTheme(generatedSessionRecommendation?.priority?.criterion))?.id||'');}else{updateSessionCriterionOptions();}const tip=form.querySelector('.session-builder-tip');if(tip)tip.innerHTML='<strong>'+(generatedSessionRecommendation?.priority?'✦ Priorité issue des bilans : '+escapeHtml(generatedSessionRecommendation.priority.criterion):'Analyse en attente : priorité non confirmée')+'</strong><p>'+(generatedSessionRecommendation?.reason||'Données insuffisantes pour confirmer une priorité.')+'</p><small>Tu peux modifier librement le thème, l’objectif et le critère : la séance suivra ton choix.</small>';}
  if(event.target.name==='theme'&&event.target.form?.getAttribute('id')==='session-builder-form'){updateSessionObjectiveOptions();updateSessionCriterionOptions();}
  
});
$('#page-content').addEventListener('change',async event=>{
  if(event.target.matches('[data-video-curriculum-objective], [data-video-curriculum-status]')){
    const choice=event.target.closest('[data-video-curriculum-choice]');
    if(choice){
      const objectiveId=choice.querySelector('[data-video-curriculum-objective]')?.value||'';
      const coachStatus=choice.querySelector('[data-video-curriculum-status]')?.value||'to_review';
      const target=choice.querySelector('[data-video-curriculum-result]');
      if(target){
        const plan=buildVideoLearningPlan({
          theme:choice.dataset.theme,
          criterion:choice.dataset.criterion,
          selectedObjectiveId:objectiveId,
          coachStatus
        });
        if(plan.status==='ready_for_coach_validation'){
          target.innerHTML='<p><b>Intention :</b> '+escapeHtml(plan.objective.intent)+'</p><p><b>Réussite attendue :</b> '+escapeHtml(plan.success_measure)+'</p><div class="video-curriculum-activities">'+plan.activities.map(activity=>'<section><small>'+escapeHtml(String(activity.minutes))+' min · '+(activity.kind==='corrective'?'Correction':activity.kind==='game'?'Transfert en jeu':'Exercice')+'</small><strong>'+escapeHtml(activity.name)+'</strong><p>'+escapeHtml(activity.procedure||activity.setup||'')+'</p>'+(activity.scoring?'<p><b>Mesure de réussite :</b> '+escapeHtml(activity.scoring)+'</p>':'')+'</section>').join('')+'</div><small>Proposition pédagogique : validation finale du coach requise.</small>';
        }else{
          target.innerHTML='<small>'+escapeHtml(plan.message||'Choisis une intention et vérifie le critère.')+'</small>';
        }
      }
    }
    return;
  }
  if(event.target.matches('#video-analysis-form [name="video"]')){
    const input=event.target,form=input.form,file=input.files?.[0];
    const hint=input.closest('.video-file-label')?.querySelector('small');
    if(!file)return;
    const mime=file.type.split(';')[0].trim();
    if(!['video/mp4','video/quicktime','video/webm'].includes(mime)){
      toast('Format accepté : MP4, MOV ou WEBM.','error');input.value='';if(hint)hint.textContent='250 Mo maximum · 20 secondes maximum';return;
    }
    if(file.size>262144000){
      toast('La vidéo dépasse la limite de 250 Mo.','error');input.value='';if(hint)hint.textContent='250 Mo maximum · 20 secondes maximum';return;
    }
    if(hint)hint.textContent=file.name+' · '+(file.size/1048576).toFixed(1)+' Mo · fichier sélectionné';
    if(form){
      const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
      const startInput=form.elements.analysis_start_seconds,endInput=form.elements.analysis_end_seconds;
      getVideoDuration(file).then(duration=>{
        if(endInput){endInput.max=String(duration);endInput.value=String(Math.min(12,duration));}
        if(startInput)startInput.max=String(Math.max(0,duration-1));
        const segmentHint=form.querySelector('.video-segment-window .tiny');
        if(segmentHint)segmentHint.textContent='Vidéo : '+duration.toFixed(1)+' s. Sélectionne une fenêtre de 1 à 20 secondes ; privilégie 5 à 12 secondes autour du geste.';
        if(submit)submit.disabled=false;
      }).catch(error=>{input.value='';if(submit)submit.disabled=false;if(hint)hint.textContent='250 Mo maximum · 20 secondes maximum';toast(error.message||'Durée vidéo illisible.','error');});
    }
    return;
  }
  if(event.target.matches('#video-analysis-form [name="stroke_type"]')){
    const form=event.target.form,host=form?.querySelector('[data-video-indicator-options]');
    if(host)host.innerHTML=getVideoIndicators(event.target.value).map(indicator=>'<label><input type="checkbox" name="video_indicators" value="'+escapeHtml(indicator)+'"><span>'+escapeHtml(indicator)+'</span></label>').join('');
    return;
  }
  if(event.target.matches('#video-analysis-form [name="video_theme"]')){
    const form=event.target.form, theme=event.target.value;
    const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
    const key=normalize(theme);
    const criterionSelect=form?.elements.video_criterion;
    const catalog=(state.criteria||[]).filter(row=>normalize(row.subtheme)===key||normalize(row.main_theme)===key);
    const unique=new Map(catalog.map(row=>[String(row.id),row]));
    const rows=[...unique.values()].sort((a,b)=>String(a.subtheme||'').localeCompare(String(b.subtheme||''),'fr')||String(a.criterion||'').localeCompare(String(b.criterion||''),'fr'));
    if(criterionSelect){
      const options=rows.map(row=>{
        const subtheme=String(row.subtheme||'').trim();
        const criterion=String(row.criterion||'').trim();
        const label=subtheme&&normalize(subtheme)!==key?subtheme+' · '+criterion:criterion;
        return '<option value="'+escapeHtml(String(row.id))+'">'+escapeHtml(label)+'</option>';
      }).join('');
      criterionSelect.disabled=!theme||!rows.length;
      criterionSelect.innerHTML='<option value="">'+(theme?(rows.length?'Choisir un geste observé…':'Aucun geste associé à cette thématique'):'Choisis d’abord une thématique')+'</option>'+options;
      const hint=form.querySelector('[data-video-criterion-hint]');
      if(hint)hint.textContent=rows.length+' geste(s) disponible(s), réunis dans une seule liste.';
    }
    const strokeByTheme={'coup droit':'forehand','revers':'backhand','service':'serve','retour':'return','retour de service':'return','volée':'volley','déplacements':'footwork'};
    const stroke=strokeByTheme[normalize(theme)]||'general';
    if(form?.elements.stroke_type){form.elements.stroke_type.value=stroke;const host=form.querySelector('[data-video-indicator-options]');if(host)host.innerHTML=getVideoIndicators(stroke).map(indicator=>'<label><input type="checkbox" name="video_indicators" value="'+escapeHtml(indicator)+'"><span>'+escapeHtml(indicator)+'</span></label>').join('');}
    return;
  }
  if(event.target.matches('#video-analysis-form [name="video_criterion"]')){
    const form=event.target.form,selected=(state.criteria||[]).find(row=>String(row.id)===String(event.target.value));
    if(!form||!selected)return;
    const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
    const description=normalize([selected.criterion,selected.subtheme,selected.main_theme].filter(Boolean).join(' '));
    const mappings=[['coup droit','forehand'],['revers','backhand'],['service','serve'],['volee','volley'],['retour','return'],['deplacement','footwork']];
    const match=mappings.find(([label])=>description.includes(label));
    const stroke=match?.[1]||form.elements.stroke_type?.value||'general';
    if(form.elements.stroke_type)form.elements.stroke_type.value=stroke;
    const host=form.querySelector('[data-video-indicator-options]');
    if(host)host.innerHTML=getVideoIndicators(stroke).map(indicator=>'<label><input type="checkbox" name="video_indicators" value="'+escapeHtml(indicator)+'"><span>'+escapeHtml(indicator)+'</span></label>').join('');
    return;
  }
  const input=event.target.closest('[data-group-rain-day]');
  if(!input)return;
  const rainy=input.checked;
  input.disabled=true;
  try{
    const saved=await dataService.setGroupCourseRainDay({
      coachId:state.user.id,
      sessionDate:input.dataset.sessionDate,
      audience:input.dataset.audience,
      weekday:Number(input.dataset.weekday),
      rainy
    });
    const rows=state.groupCourseCancellations||[];
    state.groupCourseCancellations=rainy
      ? [...rows.filter(row=>!(row.session_date===input.dataset.sessionDate&&row.audience===input.dataset.audience)),saved]
      : rows.filter(row=>!(row.session_date===input.dataset.sessionDate&&row.audience===input.dataset.audience));
    render('group-calendar');
    toast(rainy?'Jour de pluie exclu du compteur.':'Date réintégrée dans le compteur.');
  }catch(error){
    input.checked=!rainy;
    input.disabled=false;
    toast(error.message||'Impossible d’enregistrer ce jour de pluie.','error');
  }
});
document.addEventListener('submit',async event=>{
  const playerCardProfileForm=event.target.closest('#player-card-profile-form');
  if(playerCardProfileForm){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(playerCardProfileForm));
    const previous=state.playerProfileDetails||{};
    const payload={player_id:state.user.id,objective:previous.objective||'',motivation:previous.motivation||'',strengths:previous.strengths||'',focus:previous.focus||'',fft_ranking:String(previous.fft_ranking||state.profile?.fft_ranking||'').trim(),favorite_stroke:String(values.favorite_stroke||'').trim(),ambition:String(previous.ambition||'').trim(),updated_at:new Date().toISOString()};
    const submit=playerCardProfileForm.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
    try{
      const {data,error}=await supabase.from('player_profile_details').upsert(payload,{onConflict:'player_id'}).select().single();
      if(error)throw error;
      state.playerProfileDetails=data;
      if(state.profile)state.profile={...state.profile,fft_ranking:data.fft_ranking||''};
      render('dashboard');toast('Ta carte joueur est à jour.');
    }catch(error){toast(error.message||'Impossible d’enregistrer ta carte joueur.','error');if(submit)submit.disabled=false;}
    return;
  }
  const profileDetailsForm=event.target.closest('#player-profile-details-form');
  if(profileDetailsForm){
    event.preventDefault();
    const formData=new FormData(profileDetailsForm);
    const payload={player_id:state.user.id,objective:String(formData.get('objective')||'').trim(),motivation:String(formData.get('motivation')||'').trim(),strengths:String(formData.get('strengths')||'').trim(),focus:String(formData.get('focus')||'').trim(),updated_at:new Date().toISOString()};
    try{const {data,error}=await supabase.from('player_profile_details').upsert(payload,{onConflict:'player_id'}).select().single();if(error)throw error;state.playerProfileDetails=data;render('dashboard');toast('Ton profil tennis est à jour.');}
    catch(error){toast(error.message||'Impossible d’enregistrer ton profil.','error');}
    return;
  }
  const matchForm=event.target.closest('#player-match-form');
  if(matchForm){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(matchForm).entries());
    const payload={player_id:state.user.id,match_date:values.match_date,opponent_name:String(values.opponent_name||'').trim(),opponent_ranking:String(values.opponent_ranking||'').trim(),competition:String(values.competition||'').trim(),score:String(values.score||'').trim(),result:values.result,feelings:String(values.feelings||'').trim(),worked_well:String(values.worked_well||'').trim(),to_improve:String(values.to_improve||'').trim()};
    try{const {error}=await supabase.from('player_match_journal').insert(payload);if(error)throw error;await refreshAndRender();toast('Match ajouté à ton journal.');}
    catch(error){toast(error.message||'Impossible d’enregistrer le match.','error');}
    return;
  }
  const clubEventForm=event.target.closest('#club-event-form');
  if(clubEventForm){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(clubEventForm).entries());
    if(values.ends_at&&new Date(values.ends_at)<new Date(values.starts_at)){toast('La fin de l’événement doit être après son début.','error');return;}
    const payload={created_by:state.user.id,title:String(values.title||'').trim(),event_type:values.event_type,description:String(values.description||'').trim(),starts_at:new Date(values.starts_at).toISOString(),ends_at:values.ends_at?new Date(values.ends_at).toISOString():null,location:String(values.location||'').trim(),signup_url:String(values.signup_url||'').trim(),published:true};
    try{const {error}=await supabase.from('club_events').insert(payload);if(error)throw error;await refreshAndRender();toast('Événement publié dans la vie du club.');}
    catch(error){toast(error.message||'Impossible de publier cet événement.','error');}
    return;
  }

  const videoForm=event.target.closest('#video-analysis-form');
  if(videoForm){event.preventDefault();await submitVideoAnalysis(videoForm);return;}
  const reviewForm=event.target.closest('#video-review-form');
  if(reviewForm){event.preventDefault();await saveVideoReview(reviewForm);return;}
  const timestampNoteForm=event.target.closest('.video-timestamp-note-form');
  if(timestampNoteForm){event.preventDefault();await saveVideoTimestampNote(timestampNoteForm);return;}
  const checklistForm=event.target.closest('.video-checklist-form');
  if(checklistForm){event.preventDefault();await saveVideoChecklist(checklistForm);return;}
  const videoValidationForm=event.target.closest('.video-validation-form');
  if(videoValidationForm){event.preventDefault();await validateVideoAnalysis(videoValidationForm);return;}
  const followupForm=event.target.closest('.video-followup-form');
  if(followupForm){event.preventDefault();await saveVideoCorrectionFollowup(followupForm);return;}
  const coachObjectiveForm=event.target.closest('#coach-objective-form');
  if(coachObjectiveForm){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(coachObjectiveForm).entries());
    const criteria=String(values.criteria||'').split(/\n|;/).map(x=>x.trim()).filter(Boolean);
    const validCriteria=new Set((state.criteria||[]).map(row=>row.criterion).filter(Boolean));
    const unknown=criteria.filter(value=>validCriteria.size&&!validCriteria.has(value));
    if(unknown.length){toast('Critères absents de ta banque d’évaluation : '+unknown.join(', '),'error');return;}
    try{
      const saved=await dataService.updateCoachSessionObjective(values.id,{label:String(values.label||'').trim(),intent:String(values.intent||'').trim(),success:String(values.success||'').trim(),criteria});
      state.sessionObjectives=(state.sessionObjectives||[]).map(row=>row.id===values.id?{...saved,id:saved.objective_id,db_id:saved.id}:row);
      closeDialog();render('sessions');toast('Objectif pédagogique mis à jour.');
    }catch(error){toast(error.message||'Impossible de modifier cet objectif.','error');}
    return;
  }
  const coachExerciseForm=event.target.closest('#coach-exercise-form');
  if(coachExerciseForm){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(coachExerciseForm).entries());
    const objective=coachObjectives().find(goal=>goal.id===values.objective_id);
    const payload={objective_id:values.objective_id||null,theme:objective?.theme||values.theme,title:String(values.title||'').trim(),setup:String(values.setup||'').trim(),instructions:String(values.instructions||'').trim(),success_criteria:String(values.success_criteria||'').trim(),coaching_cue:String(values.coaching_cue||'').trim(),level:values.level||'Tous niveaux',active:true};
    try{
      const saved=values.id?await dataService.updateCoachSessionExercise(values.id,payload):await dataService.createCoachSessionExercise(payload);
      state.customSessionExercises=values.id?(state.customSessionExercises||[]).map(row=>row.id===values.id?saved:row):[...(state.customSessionExercises||[]),saved];
      closeDialog();render('sessions');toast(values.id?'Exercice mis à jour.':'Exercice ajouté à ta banque.');
    }catch(error){toast(error.message||'Impossible d’enregistrer cet exercice.','error');}
    return;
  }
  const form=event.target.closest('#notification-preferences-form'); if(!form)return;
  event.preventDefault();
  const preferences=Object.fromEntries(['booking_requests','booking_decisions','booking_changes','reminders_24h','messages','progress','session_changes','club_news'].map(key=>[key,form.elements[key].checked]));
  try{state.notificationPreferences=await notificationService.savePreferences(state.user.id,preferences);toast('Préférences de notifications enregistrées.');await refreshAndRender();render('notifications');}
  catch(error){toast(error.message||'Impossible d’enregistrer les préférences.','error');}
});
$('#page-content').addEventListener('submit',async event=>{
  const form=event.target;
  if(form?.getAttribute('id')!=='message-form')return;
  event.preventDefault();
  event.stopPropagation();
  if(form.dataset.sending==='true')return;
  const sendButton=form.querySelector('button[type="submit"],button:not([type])');
  const body=String(form.elements.body?.value||'').trim();
  const file=form.elements.attachment?.files?.[0]||null;
  if(!body&&!file){toast('Écris un message ou ajoute une pièce jointe.','error');return;}
  form.dataset.sending='true';
  if(sendButton){sendButton.disabled=true;sendButton.textContent='Envoi…';}
  try{
    const isCoach=state.profile.role==='coach';
    const coachId=isCoach?state.user.id:form.elements.coach_id?.value;
    const playerId=isCoach?form.elements.player_id?.value:state.user.id;
    if(!coachId||!playerId)throw new Error('La conversation est incomplète. Ferme-la puis rouvre-la.');
    await dataService.sendMessage({coachId,playerId,senderId:state.user.id,body,file});
    // La notification est créée par le trigger SQL avec le message, dans la même transaction.
    // Ne pas faire une seconde insertion côté client : RLS interdit au participant
    // d'écrire dans la boîte de notifications de l'autre utilisateur.
    form.elements.body.value='';
    if(form.elements.attachment)form.elements.attachment.value='';
    const fileLabel=form.querySelector('[data-message-file-name]');if(fileLabel)fileLabel.textContent='Photo, vidéo ou document';
    state.messages=await dataService.loadMessagesForCurrentUser();
    if(state.currentPage==='messages')render('messages');
    toast('Message envoyé.');
  }catch(error){
    console.error('Coach In · envoi du message',error);
    toast(error.message||'Impossible d’envoyer le message.','error');
  }finally{
    if(form.isConnected){form.dataset.sending='false';if(sendButton){sendButton.disabled=false;sendButton.textContent='Envoyer';}}
  }
});

$('#page-content').addEventListener('input',event=>{
  if(event.target.id==='session-search')filterSessionCards();
  if(event.target.id==='player-search'){state.filters.search=event.target.value;filterPlayerCards();}
  if(event.target.matches('#message-form input[name=attachment]')){const label=$('[data-message-file-name]');if(label)label.textContent=event.target.files?.[0]?.name||'Photo, vidéo ou document';}
  if(['library-search','library-category','library-theme','library-level'].includes(event.target.id))filterLibrary();
});
$('#page-content').addEventListener('click',event=>{
  const closeConversation=event.target.closest('[data-message-close]');
  if(closeConversation){event.preventDefault();event.stopPropagation();state.messagePartnerId='';render('messages');return;}
  const conversation=event.target.closest('[data-message-open]');
  if(conversation){event.preventDefault();event.stopPropagation();state.messagePartnerId=conversation.dataset.messageOpen;render('messages');return;}
});
$('#page-content').addEventListener('change',async event=>{
  if(event.target.id==='message-partner'){
    const coachId=event.target.value;
    try{await dataService.activateCoachConversation(coachId);state.messagePartnerId=coachId;render('messages');}
    catch(error){toast(error.message||'Impossible d’ouvrir cette conversation.','error');render('messages');}
  }
  if(event.target.id==='player-type-filter'){state.filters.playerType=event.target.value;filterPlayerCards();}
  if(['library-category','library-theme','library-level'].includes(event.target.id))filterLibrary();
});

function filterSessionCards(){
  const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const query=normalize($('#session-search')?.value||'');
  const cards=[...$('#page-content').querySelectorAll('[data-session-card]')];
  let visible=0;
  cards.forEach(card=>{
    const haystack=normalize(card.dataset.sessionSearch||card.textContent||'');
    const match=!query||haystack.includes(query);
    card.hidden=!match;
    if(match)visible++;
    if(query&&match){
      let parent=card.parentElement?.closest('details');
      while(parent&&$('#page-content').contains(parent)){
        if(parent.dataset.searchWasOpen===undefined)parent.dataset.searchWasOpen=parent.open?'true':'false';
        parent.open=true;
        parent=parent.parentElement?.closest('details');
      }
    }
  });
  if(!query){
    $('#page-content').querySelectorAll('details[data-search-was-open]').forEach(details=>{
      details.open=details.dataset.searchWasOpen==='true';
      delete details.dataset.searchWasOpen;
    });
  }
  const empty=$('#session-search-empty');if(empty)empty.hidden=visible>0||!query;
}
function filterPlayerCards(){
  const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const query=normalize(state.filters.search);
  const type=state.filters.playerType||'all';
  $('#page-content').querySelectorAll('[data-player-search]').forEach(card=>{
    const matchesText=normalize(card.dataset.playerSearch).includes(query);
    const matchesType=type==='all'||card.dataset.playerType===type;
    card.hidden=!(matchesText&&matchesType);
  });
}

async function startVideoCamera(){
  const form=$('#video-analysis-form'),panel=$('.camera-capture-panel'),preview=$('#video-camera-preview'),status=$('#camera-status'),record=$('[data-camera-record]');
  if(!form||!preview||!navigator.mediaDevices?.getUserMedia){toast('La caméra intégrée n’est pas disponible dans ce navigateur. Utilise l’import vidéo.','error');return;}
  if(!form.elements.player_id.value||!String(form.elements.title.value||'').trim()||!form.elements.video_theme.value){toast('Choisis le joueur, le titre et la thématique avant d’ouvrir la caméra.','error');return;}
  if(!form.elements.consent.checked){toast('Confirme l’autorisation du joueur avant de filmer.','error');return;}
  if(!window.MediaRecorder){toast('Enregistrement direct non pris en charge. Utilise l’import vidéo.','error');return;}
  try{
    stopVideoCamera();
    videoCameraStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:60}}});
    preview.srcObject=videoCameraStream;preview.classList.add('is-active');await preview.play();
    panel?.classList.add('is-fullscreen');document.body.classList.add('camera-fullscreen-open');
    const track=videoCameraStream.getVideoTracks()[0],settings=track.getSettings();
    if(status)status.textContent=(settings.width||'—')+' × '+(settings.height||'—')+' · caméra active';
    if(record){record.disabled=false;record.textContent='● Enregistrer';record.classList.remove('danger');record.classList.add('primary');}
    const start=$('[data-camera-start]');if(start)start.textContent='Caméra ouverte';
  }catch(error){stopVideoCamera();toast(error.message||'Accès caméra refusé ou indisponible.','error');}
}
function startVideoRecording(){
  if(!videoCameraStream||videoCameraRecorder?.state==='recording')return;
  if(!window.MediaRecorder){toast('Enregistrement direct non pris en charge. Utilise l’import vidéo.','error');return;}
  const types=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
  const mimeType=types.find(type=>MediaRecorder.isTypeSupported(type))||'';
  try{
    videoCameraChunks=[];
    videoCameraRecorder=new MediaRecorder(videoCameraStream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:8000000});
    videoCameraRecorder.ondataavailable=event=>{if(event.data?.size)videoCameraChunks.push(event.data);};
    videoCameraRecorder.onstop=()=>{
      if(videoCameraRecordingTimeout!==null){window.clearTimeout(videoCameraRecordingTimeout);videoCameraRecordingTimeout=null;}
      const recorder=videoCameraRecorder,type=recorder?.mimeType||mimeType||'video/webm';
      const ext=type.includes('mp4')?'mp4':'webm';
      const file=new File(videoCameraChunks,'coach-in-capture.'+ext,{type});
      const input=$('#video-analysis-form input[name=video]');
      if(input&&file.size){const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));}
      videoCameraChunks=[];
      if(videoCameraStream){videoCameraStream.getTracks().forEach(track=>track.stop());videoCameraStream=null;}
      const preview=$('#video-camera-preview');if(preview){preview.srcObject=null;preview.classList.remove('is-active');}
      $('.camera-capture-panel')?.classList.remove('is-fullscreen');document.body.classList.remove('camera-fullscreen-open');
      const status=$('#camera-status');if(status)status.textContent=file.size?'Vidéo prête · '+(file.size/1048576).toFixed(1)+' Mo · analyse automatique':'Aucun contenu vidéo enregistré';
      const hint=$('#camera-hint');if(hint)hint.textContent=file.size?'La vidéo est envoyée automatiquement à l’analyse IA.':'La capture est vide. Recommence l’enregistrement.';
      const record=$('[data-camera-record]');if(record){record.disabled=true;record.textContent='● Enregistrer';record.classList.remove('danger');record.classList.add('primary');}
      if(!file.size){toast('La vidéo enregistrée est vide. Recommence.','error');return;}
      const form=$('#video-analysis-form');if(form)void submitVideoAnalysis(form,{fromCamera:true});
    };
    videoCameraRecorder.start(1000);
    videoCameraRecordingTimeout=window.setTimeout(()=>{
      if(videoCameraRecorder?.state==='recording'){
        toast('Limite de 20 secondes atteinte. La vidéo va être arrêtée automatiquement.');
        stopVideoRecording();
      }
    },20000);
    const record=$('[data-camera-record]');if(record){record.disabled=false;record.textContent='■ Stop';record.classList.remove('primary');record.classList.add('danger');}
    const status=$('#camera-status');if(status)status.textContent='Enregistrement en cours…';
    const hint=$('#camera-hint');if(hint)hint.textContent='Appuie sur Stop avec le même bouton pour terminer et lancer automatiquement l’analyse IA.';
  }catch(error){toast(error.message||'Impossible de démarrer l’enregistrement.','error');}
}
function stopVideoRecording(){if(videoCameraRecorder?.state==='recording')videoCameraRecorder.stop();}
function stopVideoCamera(){
  if(videoCameraRecorder?.state==='recording'){stopVideoRecording();return;}
  if(videoCameraStream){videoCameraStream.getTracks().forEach(track=>track.stop());videoCameraStream=null;}
  const preview=$('#video-camera-preview');if(preview){preview.srcObject=null;preview.classList.remove('is-active');}
  $('.camera-capture-panel')?.classList.remove('is-fullscreen');document.body.classList.remove('camera-fullscreen-open');
  const record=$('[data-camera-record]');if(record){record.disabled=true;record.textContent='● Enregistrer';record.classList.remove('danger');record.classList.add('primary');}
}
function initializeCourtCalibrationCanvases(){
  $$('[data-court-calibration]').forEach(canvas=>{
    const image=canvas.previousElementSibling;
    if(!image)return;
    const draw=()=>{
      if(!image.naturalWidth||!image.naturalHeight)return;
      canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
      const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
      let points=courtCalibrationSelections.get(canvas.dataset.analysisId);
      if(!points){try{points=JSON.parse(canvas.dataset.initialPoints||'[]');}catch{points=[];}courtCalibrationSelections.set(canvas.dataset.analysisId,points);}
      points.forEach((point,index)=>{
        const x=point.x*canvas.width,y=point.y*canvas.height;
        ctx.beginPath();ctx.arc(x,y,Math.max(12,canvas.width/65),0,Math.PI*2);ctx.fillStyle='#ffcf58';ctx.fill();ctx.lineWidth=4;ctx.strokeStyle='#06121d';ctx.stroke();
        ctx.fillStyle='#06121d';ctx.font='bold '+Math.max(15,canvas.width/45)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(index+1),x,y);
        if(index){const previous=points[index-1];ctx.beginPath();ctx.moveTo(previous.x*canvas.width,previous.y*canvas.height);ctx.lineTo(x,y);ctx.lineWidth=Math.max(3,canvas.width/220);ctx.strokeStyle='#ffcf58';ctx.stroke();}
      });
    };
    if(image.complete)draw();else image.addEventListener('load',draw,{once:true});
    canvas._redrawCalibration=draw;
  });
}
function addCourtCalibrationPoint(canvas,event){
  const id=canvas.dataset.analysisId,rect=canvas.getBoundingClientRect();
  const points=courtCalibrationSelections.get(id)||[];
  if(points.length>=4){courtCalibrationSelections.set(id,[]);canvas._redrawCalibration?.();toast('Les quatre points ont été réinitialisés. Recommence dans l’ordre indiqué.');return;}
  points.push({x:Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))});
  courtCalibrationSelections.set(id,points);canvas._redrawCalibration?.();
  const status=$('[data-court-calibration-status="'+id+'"]');if(status)status.textContent=points.length+'/4 points sélectionnés';
}
async function saveCourtCalibration(analysisId){
  const row=(state.videoAnalyses||[]).find(item=>item.id===analysisId);
  const points=courtCalibrationSelections.get(analysisId)||[];
  if(!row||points.length!==4){toast('Sélectionne les quatre coins du court dans l’ordre indiqué.','error');return;}
  const pose=row.analysis_result?.pose_analysis;
  if(!pose?.available||!Array.isArray(pose.frames)||!pose.frames.length){toast('Les repères de pose sont indisponibles pour cette vidéo.','error');return;}
  try{
    const matrix=solveCourtHomography(points,10.97,23.77);
    const footDistances=calibratedFootDistances(pose.frames,matrix);
    const valid=footDistances.map(item=>item.distance_m).filter(value=>Number.isFinite(value));
    if(!valid.length)throw new Error('Les pieds ne sont pas assez visibles sur les images analysées pour estimer leur écart.');
    const mean=Number((valid.reduce((sum,value)=>sum+value,0)/valid.length).toFixed(2));
    const calibration={court_width_m:10.97,court_length_m:23.77,points,matrix,foot_distances:footDistances,mean_foot_spacing_m:mean,calibrated_at:new Date().toISOString(),method:'Homographie manuelle à partir des quatre intersections fond / couloir de double',caveat:'Estimation au sol à partir des repères de pieds 2D ; dépend de la caméra fixe, du bon placement des points et de la visibilité des chaussures.'};
    await patchVideoAnalysisResult(analysisId,current=>({
      ...current,
      pose_analysis:{...(current.pose_analysis||pose),calibration},
    }));
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
    toast('Court calibré. Écart moyen estimé entre les pieds : '+mean+' m.');
  }catch(error){toast(error.message||'Impossible de calibrer le court.','error');}
}
async function getVideoDuration(file){
  const objectUrl=URL.createObjectURL(file),video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.preload='metadata';
  const waitFor=(target,event)=>new Promise((resolve,reject)=>{
    const done=()=>{cleanup();resolve();};
    const fail=()=>{cleanup();reject(new Error('Impossible de décoder cette vidéo. Vérifie son format et son intégrité.'));};
    const cleanup=()=>{target.removeEventListener(event,done);target.removeEventListener('error',fail);};
    target.addEventListener(event,done,{once:true});target.addEventListener('error',fail,{once:true});
  });
  try{
    const metadataReady=waitFor(video,'loadedmetadata');video.src=objectUrl;await metadataReady;
    const duration=Number(video.duration),sourceWidth=Number(video.videoWidth),sourceHeight=Number(video.videoHeight);
    validateVideoDuration(duration);
    if(!sourceWidth||!sourceHeight)throw new Error('Les dimensions de la vidéo sont illisibles.');
    return duration;
  }finally{URL.revokeObjectURL(objectUrl);video.removeAttribute('src');video.load();}
}
async function runStoredVideoPoseAnalysis({analysisId,theme,objective,poseAnalysis,strokeType='general',handedness='right',cameraView='unknown',criterionId='',criterionLabel='',subtheme='',indicators=[]}){
  const [targetAnalysis,biomechanics,objectTracking,poseDomain,strikeDetection,ballProximity]=await Promise.all([
    import('./domain/video-target-analysis.js'),
    import('./domain/video-biomechanical-decision.js'),
    import('./domain/video-object-tracking.js'),
    import('./domain/video-pose.js'),
    import('./domain/video-strike-events.js'),
    import('./domain/video-ball-hand-proximity.js')
  ]);
  const {buildTargetedVideoEvidence,describeTargetedKeyframeCriterion}=targetAnalysis;
  const {buildBiomechanicalToolPlan}=biomechanics;
  const {proposeBallRacketHeadProximity}=objectTracking;
  const {selectTargetedPoseKeyframes,segmentTargetedKeyframesByTime,segmentTargetedKeyframesByKinematics}=poseDomain;
  const {detectStrikeCandidates}=strikeDetection;
  const {detectBallNearHandCandidates}=ballProximity;
  if(!poseAnalysis?.available||!Array.isArray(poseAnalysis.frames)||poseAnalysis.frames.length<3){
    throw new Error(poseAnalysis?.reason||'Détection corporelle insuffisante : vérifie que le joueur est entièrement visible et que la vidéo est lisible sur cet appareil.');
  }
  const normalizedIndicators=normalizeVideoIndicators(indicators);
  const targetedEvidence=buildTargetedVideoEvidence(poseAnalysis,{strokeType,handedness,indicators:normalizedIndicators});
  const poseFrames=Array.isArray(poseAnalysis.frames)?poseAnalysis.frames:[];
  const previousObjectTracking=(state.videoAnalyses||[]).find(row=>row.id===analysisId)?.analysis_result?.local_object_tracking||{};
  // Mouvement du bras = candidat uniquement : aucun contact balle-raquette n'est inféré.
  targetedEvidence.strike_event_detection=detectStrikeCandidates(poseFrames,{handedness});
  const ballTrack=poseAnalysis.object_detection?.ball;
  targetedEvidence.ball_hand_proximity=detectBallNearHandCandidates(poseFrames,ballTrack,{handedness});
  // Pour la proximité raquette, privilégie le suivi balle vérifié par le coach
  // lorsqu'il existe ; sinon utilise les détections automatiques locales.
  const seededBallTrack=previousObjectTracking.ball;
  const ballTrackForRacketProximity=Array.isArray(seededBallTrack?.observations)&&
    seededBallTrack.observations.some(item=>item?.status==='tracked')
    ?seededBallTrack:ballTrack;
  targetedEvidence.ball_racket_proximity=proposeBallRacketHeadProximity(
    ballTrackForRacketProximity,
    previousObjectTracking.racket_head,
    previousObjectTracking.racket_handle
  );
  const visibleLandmarks=poseFrames.filter(frame=>Array.isArray(frame.landmarks)&&frame.landmarks.length>=33);
  const visibilityFor=ids=>visibleLandmarks.length>0&&visibleLandmarks.filter(frame=>ids.every(id=>(frame.landmarks[id]?.visibility??0)>=0.45)).length>=Math.max(3,Math.ceil(visibleLandmarks.length*0.5));
  const captureEvidence={
    poseAvailable:visibleLandmarks.length>=3,
    shouldersVisible:visibilityFor([11,12]),
    hipsVisible:visibilityFor([23,24]),
    anklesVisible:visibilityFor([27,28]),
    feetVisible:visibilityFor([27,28,31,32]),
    requiredJointTripletVisible:visibleLandmarks.length>=3&&[...Array(visibleLandmarks.length)].filter((_,index)=>[11,13,15,23,25,27,24,26,28].every(id=>(visibleLandmarks[index].landmarks[id]?.visibility??0)>=0.45)).length>=3,
    // La balle peut être détectée localement ; la raquette exige un point initial coach.
    ballTracked:Math.max(Number(poseAnalysis.object_detection?.ball?.tracked_frames||0),Number(previousObjectTracking.ball?.tracked_frames||0))>1,
    racketTracked:Number(previousObjectTracking.racket_axis?.tracked_frames||0)>1,
    timestampsReliable:poseAnalysis.summary?.sample_rate_hz>=9,
    cameraView,
    fps:null,
    spatialCalibration:false
  };
  targetedEvidence.biomechanical_tool_plans=normalizedIndicators.map(indicator=>buildBiomechanicalToolPlan({
    strokeType,criterionLabel:indicator,capture:captureEvidence
  }));
  const selectedKeyframes=selectTargetedPoseKeyframes(poseFrames,normalizedIndicators,3,handedness);
  const gestureContext={coach_selected_gesture:strokeType,detected_gesture:poseAnalysis.gesture_detection?.gesture||null,detected_family:poseAnalysis.gesture_detection?.gesture_family||null,detection_status:poseAnalysis.gesture_detection?.status||'not_available',detection_confidence:poseAnalysis.gesture_detection?.confidence??null,coach_selection_is_authoritative:true};
  targetedEvidence.gesture_context=gestureContext;
  targetedEvidence.criterion_scope={requested_indicators:normalizedIndicators,measurement_scope:'strictly_requested_criteria_only',unrequested_body_parts_excluded:true};
  const measurementKeyMatches=(key,criterion,handedness='right')=>{
    const label=String(criterion||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const name=String(key||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(/rotation des epaules|orientation des epaules|rotation du bassin/.test(label))return false;
    if(/hauteur du coude/.test(label))return /elbow_height_relative_to_shoulder_ratio/.test(name);
    if(/position du coude|bras non dominant|bras libre/.test(label))return false;
    if(/angle bras.tronc|angle du bras/.test(label))return name===`${handedness==='left'?'left':'right'}_arm_torso`;
    if(/^(?:coude|angle du coude|flexion du coude)$/.test(label))return /elbow_interior_angle|elbow$/.test(name);
    if(/genou|jambe|knee/.test(label))return /knee|genou/.test(name);
    if(/tronc|posture|inclinaison/.test(label))return /trunk|tronc|lean/.test(name);
    if(/epaule|shoulder/.test(label))return false; // L'inclinaison 2D de la ligne des épaules ne mesure pas leur rotation technique.
    if(/^(?:bassin|pelvis)$/.test(label))return false; // Le déplacement du bassin est une mesure de trajectoire sur le clip, pas une mesure de cette image-clé.
    if(/appui|pied|foot|ecartement des appuis/.test(label))return /foot|pied|ankle|appui|stance_width|foot_spacing/.test(name);
    if(/replacement|deplacement|trajectoire du bassin/.test(label))return false; // Une trajectoire est une mesure de séquence, jamais une valeur instantanée d’image-clé.
    return false;
  };
  const filterMeasurements=(source,criterion,handedness='right')=>Object.fromEntries(Object.entries(source||{}).filter(([key,value])=>measurementKeyMatches(key,criterion,handedness)&&typeof value==='number'&&Number.isFinite(value)));
  targetedEvidence.targeted_keyframes=selectedKeyframes.map((frame,index)=>({
    frame_id:'targeted-'+(index+1),
    timestamp_seconds:frame.timestamp,
    gesture_type:strokeType,
    criterion_labels:normalizedIndicators,
    measurement_scope:'requested_criteria_only',
    selection_basis:normalizedIndicators.some(criterion=>Object.keys({...filterMeasurements(frame.joint_angles,criterion,handedness),...filterMeasurements(frame.frame_metrics,criterion,handedness)}).length>0)?'requested_criterion_measurement':'relevant_landmark_visibility_for_coach_review',
    visibility:frame.visibility,
    joint_angles_2d:Object.fromEntries(Object.entries(frame.joint_angles||{}).filter(([key,value])=>normalizedIndicators.some(criterion=>measurementKeyMatches(key,criterion,handedness))&&typeof value==='number'&&Number.isFinite(value))),
    frame_metrics_2d:Object.fromEntries(Object.entries(frame.frame_metrics||{}).filter(([key,value])=>normalizedIndicators.some(criterion=>measurementKeyMatches(key,criterion,handedness))&&typeof value==='number'&&Number.isFinite(value))),
    criterion_measurements:Object.fromEntries(normalizedIndicators.map(criterion=>[criterion,{...filterMeasurements(frame.joint_angles,criterion,handedness),...filterMeasurements(frame.frame_metrics,criterion,handedness)}]).filter(([,values])=>Object.keys(values).length>0)),
    criterion_observations:normalizedIndicators.map(criterion=>({
      criterion,
      ...describeTargetedKeyframeCriterion(criterion,{...filterMeasurements(frame.joint_angles,criterion,handedness),...filterMeasurements(frame.frame_metrics,criterion,handedness)},handedness)
    })),
    overlay_available:Boolean(frame.overlay_data_url),
    evidence_status:'2d_pose_annotation_for_coach_review',
    limitations:['Repères 2D issus de la pose estimée.','Aucune validation du contact balle-raquette.','Perspective et occultations peuvent modifier les angles apparents.']
  }));
  targetedEvidence.keyframe_selection={
    method:'criterion_specific_metrics_or_relevant_landmark_visibility',
    ranking_basis:'largest_within_clip_deviation_or_relevant_landmark_visibility',
    gesture_type:strokeType,
    detected_gesture:gestureContext.detected_gesture,
    detection_status:gestureContext.detection_status,
    requested_indicators:normalizedIndicators,
    selected_count:selectedKeyframes.length,
    maximum_count:3,
    temporal_coverage:'beginning_middle_end_when_evidence_exists',
    coach_validation_required:true,
    no_measurable_criterion_fallback:selectedKeyframes.length>0&&!selectedKeyframes.some(frame=>
      normalizedIndicators.some(criterion=>Object.keys({...filterMeasurements(frame.joint_angles,criterion,handedness),...filterMeasurements(frame.frame_metrics,criterion,handedness)}).length>0)
    )
  };
  targetedEvidence.object_tracking={...previousObjectTracking,...(poseAnalysis.object_detection?.ball?{ball:poseAnalysis.object_detection.ball}:{})};
  targetedEvidence.object_detection_note=poseAnalysis.object_detection?.error||poseAnalysis.object_detection?.ball?.explanation||null;
  targetedEvidence.temporal_phase_map=segmentTargetedKeyframesByKinematics(
    poseFrames,
    { handedness, startSeconds:poseAnalysis.summary?.analysis_start_seconds, endSeconds:poseAnalysis.summary?.analysis_end_seconds }
  );
  targetedEvidence.temporal_navigation_map=segmentTargetedKeyframesByTime(
    selectedKeyframes,
    poseAnalysis.summary?.analysis_start_seconds ?? selectedKeyframes[0]?.timestamp,
    poseAnalysis.summary?.analysis_end_seconds ?? selectedKeyframes[selectedKeyframes.length-1]?.timestamp
  );
  targetedEvidence.tool_selection_policy="Le détecteur local renvoie des objets de la classe générique « sports ball » : cela ne permet pas d’identifier spécifiquement une balle de tennis. Toute proposition doit être vérifiée visuellement par le coach. L’axe 2D de la raquette nécessite deux initialisations visuelles, sur la tête et le manche. Une proximité ne prouve jamais un contact ; les images manquantes ne sont pas interpolées.";
  targetedEvidence.capture_evidence=captureEvidence;
  const {data,error}=await supabase.functions.invoke('analyze-tennis-video',{body:{analysis_id:analysisId,theme,objective,pose_analysis:poseAnalysis,targeted_evidence:targetedEvidence,stroke_type:strokeType,handedness,camera_view:cameraView,criterion_id:criterionId,criterion_label:criterionLabel,subtheme,indicators:normalizeVideoIndicators(indicators)}});
  if(error||data?.error){
    const {data:latest}=await supabase.from('coach_video_analyses').select('status').eq('id',analysisId).maybeSingle();
    if(latest?.status!=='completed')throw new Error(data?.error||error?.message||'Le service d’analyse locale n’a pas répondu.');
  }
}

async function seekTrackingFrame(video, seconds){
  if(Math.abs(Number(video.currentTime||0)-seconds)<0.001)return;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{cleanup();reject(new Error('Le navigateur n’a pas pu lire une image de suivi.'));},5000);
    const done=()=>{cleanup();resolve();};
    const fail=()=>{cleanup();reject(new Error('Impossible de décoder une image de suivi.'));};
    const cleanup=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',fail);};
    video.addEventListener('seeked',done,{once:true});video.addEventListener('error',fail,{once:true});
    video.currentTime=seconds;
  });
}

async function trackVideoObjectFromCoachSeed(analysisId,objectType,x,y){
  const [{trackSeededVideoObjectBidirectional,proposeBallRacketContact,combineRacketPointTracks,proposeBallRacketHeadProximity},{buildBiomechanicalToolPlan}]=await Promise.all([
    import('./domain/video-object-tracking.js'),
    import('./domain/video-biomechanical-decision.js')
  ]);
  const analysis=(state.videoAnalyses||[]).find(row=>row.id===analysisId);
  const player=$('[data-video-player="'+analysisId+'"]');
  const status=player?.closest('.video-review-player')?.querySelector('[data-video-track-status]');
  if(!analysis||analysis.coach_id!==state.user.id||!analysis.video_path||!player){
    toast('Vidéo ou autorisation coach introuvable.','error');return;
  }
  if(status)status.textContent='Téléchargement privé de la vidéo pour le calcul local…';
  let objectUrl=null,sourceVideo=null;
  try{
    const {data:blob,error}=await supabase.storage.from('coach-in-videos').download(analysis.video_path);
    if(error||!blob)throw error||new Error('La vidéo privée est introuvable.');
    objectUrl=URL.createObjectURL(blob);
    sourceVideo=document.createElement('video');sourceVideo.muted=true;sourceVideo.playsInline=true;sourceVideo.preload='auto';
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{cleanup();reject(new Error('La vidéo n’a pas pu être préparée pour le suivi.'));},10000);
      const ready=()=>{cleanup();resolve();},failed=()=>{cleanup();reject(new Error('Le fichier vidéo ne peut pas être décodé sur cet appareil.'));};
      const cleanup=()=>{clearTimeout(timer);sourceVideo.removeEventListener('loadeddata',ready);sourceVideo.removeEventListener('error',failed);};
      sourceVideo.addEventListener('loadeddata',ready,{once:true});sourceVideo.addEventListener('error',failed,{once:true});
      sourceVideo.src=objectUrl;sourceVideo.load();
    });
    const duration=validateVideoDuration(Number(sourceVideo.duration));
    const selectedTime=Math.max(0,Math.min(Math.max(0,duration-0.001),Number(player.currentTime)||0));
    // Trade a small amount of spatial resolution for denser temporal sampling.
    // The frame-count cap bounds the raw pixel buffer on memory-constrained phones.
    const width=Math.min(320,sourceVideo.videoWidth||320);
    const height=Math.max(1,Math.round(width*(sourceVideo.videoHeight||180)/(sourceVideo.videoWidth||320)));
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
    if(!context)throw new Error('Le calcul d’image local est indisponible sur ce navigateur.');
    const start=0,end=duration;
    const count=Math.max(1,Math.min(300,Math.ceil((end-start)*15)+1));
    const frames=[];
    for(let index=0;index<count;index++){
      const seconds=count===1?start:Math.min(duration-0.001,start+(end-start)*index/(count-1));
      await seekTrackingFrame(sourceVideo,seconds);
      context.drawImage(sourceVideo,0,0,width,height);
      const pixels=context.getImageData(0,0,width,height);
      frames.push({timestamp_ms:Math.round(seconds*1000),width,height,data:pixels.data});
      if(status&&index%20===0)status.textContent='Préparation du suivi local… '+(index+1)+' / '+count+' images';
    }
    const seedFrameIndex=frames.reduce((best,frame,index)=>Math.abs(frame.timestamp_ms/1000-selectedTime)<Math.abs(frames[best].timestamp_ms/1000-selectedTime)?index:best,0);
    const result=trackSeededVideoObjectBidirectional(frames,{x,y},{objectType,seedFrameIndex});
    frames.length=0;
    if(result.status==='seed_not_observable')throw new Error(result.explanation||'Le point choisi ne peut pas être suivi. Choisis un point plus contrasté.');
    const seededTrack={...result,seed:{x:Number(x.toFixed(5)),y:Number(y.toFixed(5)),timestamp_ms:Math.round(selectedTime*1000)},updated_at:new Date().toISOString()};
    let next=null;
    await patchVideoAnalysisResult(analysisId,current=>{
      const localAnalysis=current.local_analysis||{},evidence=localAnalysis.targeted_evidence||{};
      const previous={...(evidence.object_tracking||{}),...(current.local_object_tracking||{})};
      next={...previous,[objectType]:seededTrack};
      const ball=next.ball?.observations||[],racket=next.racket_head?.observations||[];
      const asTrack=items=>items.filter(item=>Number.isFinite(item.x)&&Number.isFinite(item.y)).map(item=>({timestamp_ms:item.timestamp_ms,x:item.x,y:item.y,visibility:item.confidence??1}));
      if(ball.length&&racket.length)next.contact_candidate=proposeBallRacketContact(asTrack(ball),asTrack(racket));
      if(next.racket_head?.observations?.length&&next.racket_handle?.observations?.length){
        next.racket_axis=combineRacketPointTracks(next.racket_head,next.racket_handle);
      }
      const capture={...(evidence.capture_evidence||{}),ballTracked:Number(next.ball?.tracked_frames||0)>1,racketTracked:Number(next.racket_axis?.tracked_frames||0)>1};
      const requested=evidence.criterion_scope?.requested_indicators||current.local_request?.indicators||[];
      const plans=requested.map(indicator=>buildBiomechanicalToolPlan({strokeType:current.local_request?.stroke_type||current.stroke_type||'general',criterionLabel:indicator,capture}));
      // Recompute the displayed proximity evidence from the freshly saved coach tracks.
      // This remains a 2D proximity candidate; it never confirms physical contact.
      const ballRacketProximity=proposeBallRacketHeadProximity(next.ball,next.racket_head,next.racket_handle);
      return {...current,local_object_tracking:next,local_analysis:{...localAnalysis,targeted_evidence:{...evidence,object_tracking:next,ball_racket_proximity:ballRacketProximity,capture_evidence:capture,biomechanical_tool_plans:plans}}};
    });
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
    const refreshedPlayer=$('[data-video-player="'+analysisId+'"]');
    if(refreshedPlayer)refreshedPlayer.currentTime=selectedTime;
    const tracked=result.tracked_frames||0;
    toast((objectType==='ball'?'Balle':objectType==='racket_handle'?'Manche de raquette':'Tête de raquette')+' : '+tracked+' image(s) suivie(s) localement. Vérifie la trajectoire avant validation.');
  }catch(error){
    if(status)status.textContent=error.message||'Suivi local impossible.';
    toast(error.message||'Impossible de suivre cet objet.','error');
  }finally{
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    if(sourceVideo){sourceVideo.pause();sourceVideo.removeAttribute('src');sourceVideo.load();}
  }
}

const POSE_TARGET_CONNECTIONS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[27,31],[28,30],[28,32]];
function requestPoseTargetSelection({timestamp_seconds,frame_data_url,candidates}){
  if(!Array.isArray(candidates)||!candidates.length)return Promise.resolve(null);
  const dialog=$('#app-dialog');
  if(!dialog)return Promise.resolve(null);
  const cards=candidates.map((candidate,index)=>{
    const points=Array.isArray(candidate.landmarks)?candidate.landmarks:[];
    const lines=POSE_TARGET_CONNECTIONS.map(([a,b])=>{
      const p=points[a],q=points[b];
      if(!p||!q||Number(p.visibility??0)<.45||Number(q.visibility??0)<.45||![p.x,p.y,q.x,q.y].every(Number.isFinite))return '';
      return '<line x1="'+(p.x*100).toFixed(2)+'" y1="'+(p.y*100).toFixed(2)+'" x2="'+(q.x*100).toFixed(2)+'" y2="'+(q.y*100).toFixed(2)+'" stroke="#22d3ee" stroke-width="1.1" stroke-linecap="round"/>';
    }).join('');
    const dots=points.map(point=>point&&Number(point.visibility??0)>=.55&&Number.isFinite(point.x)&&Number.isFinite(point.y)?'<circle cx="'+(point.x*100).toFixed(2)+'" cy="'+(point.y*100).toFixed(2)+'" r="1.15" fill="#f8fafc" stroke="#0891b2" stroke-width=".6"/>':'').join('');
    return '<button type="button" class="pose-target-option" data-pose-target-index="'+candidate.index+'" style="position:relative;display:block;width:100%;padding:8px;border:1px solid var(--border);border-radius:14px;background:var(--surface);text-align:left;color:inherit"><span style="display:block;position:relative;overflow:hidden;border-radius:9px;aspect-ratio:16/9;background:#111827"><img src="'+frame_data_url+'" alt="Image de la vidéo au temps '+timestamp_seconds+' secondes" style="width:100%;height:100%;object-fit:contain;display:block"><svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%">'+lines+dots+'</svg></span><strong style="display:block;padding:8px 2px 2px">Joueur '+(index+1)+'</strong><small>Choisir cette personne</small></button>';
  }).join('');
  return new Promise(resolve=>{
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;dialog.removeEventListener('close',onClose);resolve(value);};
    const onClose=()=>finish(null);
    dialog.addEventListener('close',onClose,{once:true});
    showDialog('<section class="panel" style="max-width:760px"><div class="dialog-head"><div><p class="eyebrow">VERROUILLAGE DU JOUEUR</p><h2>Quel joueur doit être analysé ?</h2><p class="muted">Choisis la personne à suivre. Coach In conservera cette identité et masquera le squelette si le suivi devient incertain.</p></div><button type="button" class="btn icon-btn" data-pose-target-cancel aria-label="Annuler">✕</button></div><p class="tiny muted">Image de référence à '+timestamp_seconds.toFixed(2)+' s · '+candidates.length+' personnes détectées</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">'+cards+'</div><div class="dialog-actions"><button type="button" class="btn subtle" data-pose-target-cancel>Annuler l’analyse</button></div></section>');
    dialog.querySelectorAll('[data-pose-target-index]').forEach(button=>button.addEventListener('click',()=>{
      const index=Number(button.dataset.poseTargetIndex);
      if(!Number.isInteger(index))return;
      finish(index);closeDialog();
    }));
    dialog.querySelectorAll('[data-pose-target-cancel]').forEach(button=>button.addEventListener('click',()=>{finish(null);closeDialog();}));
  });
}

async function submitVideoAnalysis(form,{fromCamera=false}={}){
  const {analyzeVideoPose}=await import('./domain/video-pose.js');
  const {detectTennisGesture}=await import('./domain/video-gesture-recognition.js');
  const button=form.querySelector('button[type=submit]'),file=form.elements.video.files?.[0];
  const playerId=form.elements.player_id?.value||'';
  const title=String(form.elements.title?.value||'').normalize('NFC').replace(/\\s+/g,' ').trim().slice(0,120);
  const handedness=form.elements.handedness?.value||'right',cameraView=form.elements.camera_view?.value||'unknown';
  const theme='Analyse automatique';
  const objective=String(form.elements.video_objective?.value||'Analyse automatique complète du geste visible : suivi du corps, phases observables, mesures biomécaniques 2D et éléments de jeu détectables.');
  if(title.length<2){toast('Le titre doit contenir au moins 2 caractères.','error');return;}
  if(!file||!title||!playerId){toast('Renseigne le joueur, le titre et la vidéo.','error');return;}
  const videoMime=file.type.split(';')[0].trim();
  if(!['video/mp4','video/quicktime','video/webm'].includes(videoMime)){toast('Format accepté : MP4, MOV ou WEBM.','error');return;}
  if(file.size>262144000){toast('La vidéo dépasse la limite de 250 Mo.','error');return;}
  if(!form.elements.consent.checked){toast('Confirme que tu disposes de l’autorisation du joueur avant l’analyse.','error');return;}
  button.disabled=true;button.textContent='Préparation de la vidéo…';
  let analysisId=null,videoPath=null,uploaded=false,recordCreated=false;
  try{
    const duration=await getVideoDuration(file);
    const analysisStart=Number(form.elements.analysis_start_seconds?.value??0);
    const analysisEnd=Number(form.elements.analysis_end_seconds?.value??Math.min(12,duration));
    const validatedWindow=validateVideoAnalysisWindow(analysisStart,analysisEnd,duration);
    const safeAnalysisStart=validatedWindow.start,safeAnalysisEnd=validatedWindow.end;
    analysisId=crypto.randomUUID();
    const extension=file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')||'mp4';
    videoPath=state.user.id+'/'+playerId+'/'+analysisId+'/original.'+extension;
    const {error:uploadError}=await supabase.storage.from('coach-in-videos').upload(videoPath,file,{contentType:videoMime,upsert:false});
    if(uploadError)throw uploadError;
    uploaded=true;
    const {error:insertError}=await supabase.from('coach_video_analyses').insert({
      id:analysisId,coach_id:state.user.id,player_id:playerId,title,stroke_type:'general',
      video_path:videoPath,video_mime:videoMime,video_size_bytes:file.size,
      duration_seconds:Number(duration.toFixed(2)),status:'uploaded',
      analysis_result:{local_request:{theme,objective,stroke_type:'auto',handedness,camera_view:cameraView,criterion_id:'',criterion_label:'Analyse automatique complète',subtheme:'Analyse automatique',indicators:[],analysis_start_seconds:safeAnalysisStart,analysis_end_seconds:safeAnalysisEnd,analysis_mode:'automatic_video_first'}}
    });
    if(insertError)throw insertError;
    recordCreated=true;
    button.textContent='Suivi du joueur et analyse automatique…';
    const poseAnalysis=await analyzeVideoPose(file,{startSeconds:safeAnalysisStart,endSeconds:safeAnalysisEnd,indicators:[],handedness,enableObjectDetection:true,onTargetSelectionRequired:requestPoseTargetSelection});
    if(poseAnalysis.summary?.target_selection_required)throw new Error('Plusieurs joueurs sont visibles au début de la séquence. Pour éviter de suivre le mauvais joueur, recadre la vidéo pour isoler le joueur à analyser, puis relance.');
    if(poseAnalysis.available)poseAnalysis.gesture_detection=detectTennisGesture(poseAnalysis.frames,{handedness});
    const detected=poseAnalysis.gesture_detection||{};
    // A heuristic gesture is only a candidate. It must not silently select
    // service-specific measurements or change the analysis scope.
    const stroke='general';
    const indicators=poseAnalysis.available?getVideoIndicators(stroke):[];
    button.textContent='Construction du rapport biomécanique…';
    await runStoredVideoPoseAnalysis({analysisId,theme,objective,poseAnalysis,strokeType:stroke,handedness,cameraView,criterionId:'',criterionLabel:'Analyse automatique complète',subtheme:'Analyse automatique',indicators});
    toast('Analyse automatique terminée. Les mesures et hypothèses sont disponibles pour vérification.');
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
  }catch(error){
    const message=error.message||'Impossible de traiter cette vidéo.';
    if(analysisId&&uploaded&&recordCreated){
      await supabase.from('coach_video_analyses').update({status:'failed',analysis_error:message.slice(0,500),updated_at:new Date().toISOString()}).eq('id',analysisId).eq('coach_id',state.user.id);
      toast('Vidéo conservée dans Coach In. Tu peux relancer l’analyse : '+message,'error');
      try{await dataService.loadCoachWorkspace(state.user.id);render('videos');}catch(_){}
    }else{
      if(videoPath&&uploaded)await supabase.storage.from('coach-in-videos').remove([videoPath]);
      toast(message,'error');
    }
  }finally{if(button.isConnected){button.disabled=false;button.textContent='Lancer l’analyse automatique';}}
}
async function retryVideoAnalysis(analysisId){
  const {analyzeVideoPose}=await import('./domain/video-pose.js');
  const {detectTennisGesture}=await import('./domain/video-gesture-recognition.js');
  const row=(state.videoAnalyses||[]).find(item=>item.id===analysisId);
  const retryableStatus=['uploaded','failed','processing','completed'].includes(row?.status);
  if(!row||!row.video_path||!retryableStatus){toast('Cette vidéo ne peut pas être relancée. Vérifie que le fichier original est toujours conservé.','error');return;}
  const request=row.analysis_result?.local_request||{};
  const theme=String(request.theme||'').trim(),objective=String(request.objective||'').trim();
  if(!theme||!objective){toast('Les paramètres pédagogiques de cette ancienne analyse sont absents.','error');return;}
  try{
    const {data:blob,error:downloadError}=await supabase.storage.from('coach-in-videos').download(row.video_path);
    if(downloadError||!blob)throw downloadError||new Error('Vidéo stockée introuvable.');
    const file=new File([blob],row.video_path.split('/').pop()||'sequence.mp4',{type:row.video_mime||blob.type||'video/mp4'});
    await supabase.from('coach_video_analyses').update({status:'processing',analysis_error:null,updated_at:new Date().toISOString()}).eq('id',analysisId).eq('coach_id',state.user.id);
    render('videos');
    toast('Reprise de l’analyse locale sur cet appareil…');
    const handedness=request.handedness||'right';
    const poseAnalysis=await analyzeVideoPose(file,{startSeconds:request.analysis_start_seconds??0,endSeconds:request.analysis_end_seconds??null,indicators:request.indicators||[],handedness,enableObjectDetection:true,onTargetSelectionRequired:requestPoseTargetSelection});
    if(poseAnalysis.summary?.target_selection_required)throw new Error('Plusieurs joueurs sont visibles au début de la séquence. L’analyse est arrêtée pour ne pas verrouiller la mauvaise personne. Recadre la vidéo pour isoler le joueur à analyser, puis relance.');
    if(poseAnalysis.available)poseAnalysis.gesture_detection=detectTennisGesture(poseAnalysis.frames,{handedness});
    // Keep the analysis scope neutral until the coach explicitly confirms
    // a gesture; a heuristic candidate is evidence for review, not a decision.
    const strokeType='general';
    const indicators=Array.isArray(request.indicators)&&request.indicators.length?request.indicators:(poseAnalysis.available?getVideoIndicators(strokeType):[]);
    await runStoredVideoPoseAnalysis({analysisId,theme:theme||'Analyse automatique',objective:objective||'Analyse automatique complète du geste détecté.',poseAnalysis,strokeType,handedness,cameraView:request.camera_view||'unknown',criterionId:'',criterionLabel:'Analyse automatique complète',subtheme:'Analyse automatique',indicators});
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
    toast('Analyse terminée. Vérifie les observations avant de les transmettre au joueur.');
  }catch(error){
    await supabase.from('coach_video_analyses').update({status:'failed',analysis_error:(error.message||'Erreur de reprise').slice(0,500),updated_at:new Date().toISOString()}).eq('id',analysisId).eq('coach_id',state.user.id);
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
    toast(error.message||'Impossible de reprendre cette analyse.','error');
  }
}
async function toggleVideoShare(id,current){
  try{
    const analysis=(state.videoAnalyses||[]).find(row=>row.id===id);
    if(!analysis||analysis.coach_id!==state.user.id)throw new Error('Cette analyse ne fait pas partie de ton espace coach.');
    if(!current&&analysis.status!=='completed')throw new Error('Termine l’analyse avant de la transférer au joueur.');
    const {error}=await supabase.from('coach_video_analyses')
      .update({shared_with_player:!current,updated_at:new Date().toISOString()})
      .eq('id',id).eq('coach_id',state.user.id).eq('player_id',analysis.player_id);
    if(error)throw error;
    await dataService.loadCoachWorkspace(state.user.id);
    render('videos');
    toast(!current?'Analyse transférée dans la rubrique « Mes analyses vidéo » du joueur.':'Accès du joueur à cette analyse retiré.');
  }catch(error){toast(error.message||'Impossible de transférer cette analyse.','error');}
}
async function deleteVideoAnalysis(id){
  const row=(state.videoAnalyses||[]).find(item=>item.id===id);
  if(!row){toast('Cette vidéo est introuvable.','error');return;}
  try{
    if(row.video_path){
      const {error:storageError}=await supabase.storage.from('coach-in-videos').remove([row.video_path]);
      if(storageError)throw storageError;
    }
    const {error}=await supabase.from('coach_video_analyses').delete().eq('id',id).eq('coach_id',state.user.id);
    if(error)throw error;
    closeDialog();
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
    toast('Vidéo et analyse supprimées.');
  }catch(error){toast(error.message||'Impossible de supprimer cette vidéo.','error');}
}

async function patchVideoAnalysisResult(analysisId,patch,columns={}){
  for(let attempt=0;attempt<4;attempt++){
    const {data:latest,error:readError}=await supabase.from('coach_video_analyses').select('analysis_result,updated_at').eq('id',analysisId).eq('coach_id',state.user.id).single();
    if(readError)throw readError;
    const current=latest?.analysis_result||{};
    const next=typeof patch==='function'?patch(current):{...current,...patch};
    const previous=Date.parse(latest?.updated_at||'');
    const updatedAt=new Date(Math.max(Date.now(),Number.isFinite(previous)?previous+1:0)).toISOString();
    let query=supabase.from('coach_video_analyses').update({...columns,analysis_result:next,updated_at:updatedAt}).eq('id',analysisId).eq('coach_id',state.user.id);
    query=latest?.updated_at?query.eq('updated_at',latest.updated_at):query.is('updated_at',null);
    const {data,error:updateError}=await query.select('id').maybeSingle();
    if(updateError)throw updateError;
    if(data)return next;
  }
  throw new Error('Cette analyse vient d’être modifiée simultanément. Réessaie l’enregistrement pour conserver toutes les modifications.');
}

async function saveVideoChecklist(form){
  const {createCoachFeedbackSnapshot}=await import('./domain/video-coach-annotation.js');
  const id=form.elements.analysis_id.value;
  const row=(state.videoAnalyses||[]).find(item=>item.id===id);
  if(!row||row.coach_id!==state.user.id||!Array.isArray(row.analysis_result?.coach_checklist)){toast('Grille technique introuvable ou non autorisée.','error');return;}
  try{
    const reviewedAt=new Date().toISOString();
    await patchVideoAnalysisResult(id,current=>{
      const checklist=(Array.isArray(current.coach_checklist)?current.coach_checklist:[]).map((item,index)=>({...item,status:['to_review','validated','to_work','not_observable'].includes(form.elements['status_'+index]?.value)?form.elements['status_'+index].value:'to_review',coach_note:String(form.elements['note_'+index]?.value||'').trim().slice(0,500),reviewed_at:reviewedAt}));
      const history=createCoachFeedbackSnapshot({analysisId:id,coachId:state.user.id,gestureId:current.local_request?.stroke_type||current.local_analysis?.stroke_type||row.stroke_type,checklist,previous:current.coach_feedback_history,now:reviewedAt});
      return {...current,coach_checklist:checklist,coach_checklist_reviewed_at:reviewedAt,coach_feedback_history:history,coach_feedback_summary:{total_events:history.length,validated_criteria:history.reduce((sum,event)=>sum+event.entries.filter(entry=>entry.status==='validated').length,0),training_eligible:history.reduce((sum,event)=>sum+event.entries.filter(entry=>entry.status==='validated'&&Boolean(entry.coach_note)).length,0),policy:'coach_confirmed_only_no_automatic_model_training'}};
    });
    await dataService.loadCoachWorkspace(state.user.id);render('videos');toast('Retour du coach enregistré dans l’historique pédagogique privé.');
  }catch(error){toast(error.message||'Impossible d’enregistrer la grille technique.','error');}
}

async function saveVideoReview(form){
  const id=form.elements.analysis_id.value,review=String(form.elements.coach_review.value||'').trim();
  try{const {error}=await supabase.from('coach_video_analyses').update({coach_review:review,updated_at:new Date().toISOString()}).eq('id',id).eq('coach_id',state.user.id);if(error)throw error;await dataService.loadCoachWorkspace(state.user.id);render('videos');toast('Commentaire coach enregistré.');}
  catch(error){toast(error.message||'Impossible d’enregistrer le commentaire.','error');}
}

async function saveVideoAnnotations(analysisId){
  const analysis=(state.videoAnalyses||[]).find(row=>row.id===analysisId);
  const layer=$('[data-video-annotation-layer="'+analysisId+'"]');
  if(!analysis||analysis.coach_id!==state.user.id||!layer){toast('Cette analyse ne t’appartient pas.','error');return;}
  let initialAnnotations=[];
  try{initialAnnotations=normalizeVideoAnnotations(JSON.parse(layer.dataset.initialAnnotations||'[]'));}catch(_){}
  const annotations=normalizeVideoAnnotations(videoAnnotationDrafts.get(analysisId)||initialAnnotations);
  try{
    await patchVideoAnalysisResult(analysisId,current=>({...current,video_annotations:annotations}));
    await dataService.loadCoachWorkspace(state.user.id);videoAnnotationDrafts.delete(analysisId);render('videos');toast('Annotations enregistrées sur la vidéo.');
  }catch(error){toast(error.message||'Impossible d’enregistrer les annotations.','error');}
}

async function saveVideoTimestampNote(form){
  const analysisId=form.elements.analysis_id.value;
  const text=String(form.elements.note_text.value||'').trim();
  const phase=String(form.elements.phase?.value||'');
  const analysis=(state.videoAnalyses||[]).find(row=>row.id===analysisId);
  const video=$('[data-video-player="'+analysisId+'"]');
  if(!analysis||analysis.coach_id!==state.user.id){toast('Cette analyse ne t’appartient pas.','error');return;}
  if(!video||!Number.isFinite(video.currentTime)){toast('La position de lecture est indisponible.','error');return;}
  if(!text){toast('Écris un commentaire avant de l’ajouter.','error');return;}
  try{
    let note=null;
    await patchVideoAnalysisResult(analysisId,current=>{
      const notes=normalizeVideoTimestampNotes(current.timestamped_notes);
      note=createVideoTimestampNote(notes,video.currentTime,text,crypto.randomUUID(),new Date().toISOString(),phase);
      if(!note)throw new Error('Le commentaire ou son horodatage est invalide.');
      return {...current,timestamped_notes:[...notes,note].sort((a,b)=>a.timestamp-b.timestamp)};
    });
    await dataService.loadCoachWorkspace(state.user.id);render('videos');toast('Commentaire ajouté à '+formatVideoTimestamp(note.timestamp)+'.');
  }catch(error){toast(error.message||'Impossible d’enregistrer ce commentaire.','error');}
}

async function validateVideoAnalysis(form){
  const analysisId=form.elements.analysis_id.value;
  const analysis=(state.videoAnalyses||[]).find(row=>row.id===analysisId);
  if(!analysis||analysis.status!=='completed'){toast('Cette analyse n’est pas disponible pour validation.','error');return;}
  if(analysis.analysis_result?.coach_validation?.evaluation_id){toast('Ce bilan a déjà été envoyé au joueur.','error');return;}
  const button=form.querySelector('button[type="submit"]');
  const scores={technical_score:null,tactical_score:null,physical_score:null,mental_score:null};
  for(const key of Object.keys(scores)){
    const raw=String(form.elements[key]?.value??'').trim();
    if(raw!==''){const value=Number(raw);if(!Number.isFinite(value)||value<0||value>20){toast('Les notes doivent être comprises entre 0 et 20.','error');return;}scores[key]=value;}
  }
  if(Object.values(scores).every(value=>value===null)){toast('Renseigne au moins une note sur 20 avant de valider le bilan.','error');return;}
  const comment=String(form.elements.player_visible_comment.value||'').trim();
  if(!comment){toast('Ajoute une synthèse pour la fiche joueur.','error');return;}
  if(button){button.disabled=true;button.textContent='Enregistrement du bilan…';}
  try{
    const evaluation=await progressionService.saveEvaluation({playerId:analysis.player_id,coachId:state.user.id,scores,selectedCriteria:[],playerVisibleComment:comment,notifyPlayer:false});
    await patchVideoAnalysisResult(analysisId,current=>({
      ...current,
      coach_validation:{evaluation_id:evaluation.id,validated_at:new Date().toISOString(),scores,player_visible_comment:comment},
    }),{coach_review:comment,shared_with_player:true});
    const {error:notificationError}=await supabase.rpc('notify_player_existing_evaluation',{p_evaluation_id:evaluation.id});
    await dataService.loadCoachWorkspace(state.user.id);
    render('videos');
    if(notificationError)toast('Bilan enregistré et vidéo ajoutée à la fiche joueur, mais la notification n’a pas pu être envoyée.','error');
    else toast('Bilan validé : évaluation enregistrée et vidéo ajoutée à la fiche joueur.');
  }catch(error){
    if(button){button.disabled=false;button.textContent='Valider et envoyer à la fiche joueur';}
    toast(error.message||'Impossible de valider ce bilan.','error');
  }
}

async function saveVideoCorrectionFollowup(form){
  const analysisId=form.elements.analysis_id.value;
  const correctionIndex=Number(form.elements.correction_index.value);
  const analysis=(state.videoAnalyses||[]).find(row=>row.id===analysisId);
  const correction=analysis?.analysis_result?.corrections?.[correctionIndex];
  if(!analysis||!correction||!Number.isInteger(correctionIndex)){toast('Cette fiche de correction est introuvable.','error');return;}
  const evaluationId=form.elements.evaluation_id.value||null;
  const evaluation=evaluationId?(state.evaluations||[]).find(row=>row.id===evaluationId):null;
  if(evaluationId&&!evaluation){toast('Le bilan sélectionné est introuvable.','error');return;}
  const status=form.elements.status.value;
  const payload={
    coach_id:state.user.id,player_id:analysis.player_id,analysis_id:analysisId,correction_index:correctionIndex,
    evaluation_id:evaluationId,session_id:evaluation?.session_id||null,status,
    coach_observation:String(form.elements.coach_observation.value||'').trim(),
    correction_data:correction,checked_at:['verified','not_achieved'].includes(status)?new Date().toISOString():null,updated_at:new Date().toISOString()
  };
  try{
    const {error}=await supabase.from('coach_video_correction_followups').upsert(payload,{onConflict:'analysis_id,correction_index'});
    if(error)throw error;
    await dataService.loadCoachWorkspace(state.user.id);render('videos');
    toast('Correction reliée au suivi pédagogique.');
  }catch(error){toast(error.message||'Impossible d’enregistrer le suivi de cette correction.','error');}
}

function libraryDialog(itemId='', seedItem=null){
  const item=state.library.find(row=>row.id===itemId)||seedItem||{};
  const editing=Boolean(itemId);
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">BIBLIOTHÈQUE</p><h2>${editing?'Modifier une séance':'Ajouter une séance'}</h2></div><button class="btn icon-btn" data-close>✕</button></div>
  <form id="library-form" class="form-grid">
    <input type="hidden" name="id" value="${escapeHtml(editing ? item.id||'' : '')}">
    <label>Format<select name="category"><option value="particulier" ${item.category==='particulier'?'selected':''}>Cours particulier</option><option value="collectif" ${item.category==='collectif'?'selected':''}>Cours collectif</option></select></label>
    <label>Niveau<input name="level" value="${escapeHtml(item.level||'Tous niveaux')}" placeholder="Tous niveaux, débutant, confirmé…"></label>
    <label class="span-2">Titre<input name="title" required value="${escapeHtml(item.title||'')}"></label>
    <label>Thème<input name="theme" required value="${escapeHtml(item.theme||'')}"></label>
    <label>Sous-thème<input name="subtheme" value="${escapeHtml(item.subtheme||'')}"></label>
    <label class="span-2">Mots-clés (séparés par des virgules)<input name="keywords" value="${escapeHtml((item.keywords||[]).join(', '))}"></label>
    <label class="span-2">Objectif<textarea name="objective" rows="2">${escapeHtml(item.objective||'')}</textarea></label>
    <label class="span-2">Matériel<textarea name="equipment" rows="2">${escapeHtml(item.equipment||'')}</textarea></label>
    <label class="span-2">Mise en place<textarea name="setup" rows="2">${escapeHtml(item.setup||'')}</textarea></label>
    <label class="span-2">Consignes<textarea name="instructions" rows="3">${escapeHtml(item.instructions||'')}</textarea></label>
    <label class="span-2">Rotations<textarea name="rotations" rows="2">${escapeHtml(item.rotations||'')}</textarea></label>
    <label class="span-2">Variantes<textarea name="variations" rows="2">${escapeHtml(item.variations||'')}</textarea></label>
    <label>Durée (minutes)<input type="number" name="duration_minutes" min="1" value="${item.duration_minutes||''}"></label>
    <label>Terrain (optionnel)<select name="court_number"><option value="">Non défini</option>${[1,2,3,4].map(n=>`<option value="${n}" ${Number(item.court_number)===n?'selected':''}>Terrain ${n}</option>`).join('')}</select></label>
    <label>Semaine source<input type="number" name="source_week" min="1" max="52" value="${item.source_week||''}"></label>
    <label class="span-2">Illustration (URL https)<input type="url" name="illustration_url" value="${escapeHtml(item.illustration_url||'')}" placeholder="https://…"></label>
    <div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">${editing?'Enregistrer les modifications':'Ajouter à la bibliothèque'}</button></div>
  </form>`);
}


function coachObjectiveDialog(id=''){
 const item=coachObjectives().find(row=>row.id===id);
 if(!item){toast('Objectif introuvable.','error');return;}
 showDialog('<div class="dialog-head"><div><p class="eyebrow">CATALOGUE PÉDAGOGIQUE · COURS PARTICULIERS</p><h2>Modifier l’objectif</h2><p class="tiny muted">'+escapeHtml(item.theme)+' · '+escapeHtml(item.objective_id)+'</p></div><button class="btn icon-btn" data-close>✕</button></div><form id="coach-objective-form" class="form-grid"><input type="hidden" name="id" value="'+escapeHtml(item.id)+'"><label class="span-2">Intitulé<input name="label" required maxlength="180" value="'+escapeHtml(item.label)+'"></label><label class="span-2">Intention pédagogique<textarea name="intent" rows="3" required>'+escapeHtml(item.intent)+'</textarea></label><label class="span-2">Critère de réussite mesurable<textarea name="success" rows="2" required>'+escapeHtml(item.success)+'</textarea></label><label class="span-2">Critères d’évaluation associés (un par ligne)<textarea name="criteria" rows="5" required>'+escapeHtml((item.criteria||[]).join('\n'))+'</textarea><small>Conserve les intitulés exacts de ta banque d’évaluation pour garder le lien avec les bilans.</small></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">Enregistrer l’objectif</button></div></form>');
}

function coachExerciseDialog(id=''){
 const item=(state.customSessionExercises||[]).find(row=>row.id===id)||{};
 const editing=Boolean(id);
 const themes=[...new Set(coachObjectives().map(goal=>goal.theme))];
 showDialog('<div class="dialog-head"><div><p class="eyebrow">BANQUE TACTIQUE PERSONNELLE</p><h2>'+(editing?'Modifier un exercice':'Ajouter un exercice')+'</h2><p class="tiny muted">Cet exercice sera privé à ton compte coach et proposé pour les cours particuliers.</p></div><button class="btn icon-btn" data-close>✕</button></div><form id="coach-exercise-form" class="form-grid"><input type="hidden" name="id" value="'+escapeHtml(item.id||'')+'"><label>Thème<select name="theme" required>'+themes.map(theme=>'<option value="'+escapeHtml(theme)+'" '+(item.theme===theme?'selected':'')+'>'+escapeHtml(theme)+'</option>').join('')+'</select></label><label>Niveau<select name="level">'+['Tous niveaux','Débutant','Intermédiaire','Confirmé','Compétition'].map(level=>'<option '+((item.level||'Tous niveaux')===level?'selected':'')+'>'+level+'</option>').join('')+'</select></label><label class="span-2">Objectif associé<select name="objective_id"><option value="">Tous les objectifs du thème</option>'+coachObjectives().map(goal=>'<option value="'+goal.id+'" '+(item.objective_id===goal.id?'selected':'')+'>'+escapeHtml(goal.theme+' · '+goal.label)+'</option>').join('')+'</select></label><label class="span-2">Nom de l’exercice<input name="title" required maxlength="140" value="'+escapeHtml(item.title||'')+'" placeholder="Ex. Défense haute puis reprise de terrain"></label><label class="span-2">Mise en place<textarea name="setup" rows="2" required>'+escapeHtml(item.setup||'')+'</textarea></label><label class="span-2">Déroulement et consignes tactiques<textarea name="instructions" rows="4" required>'+escapeHtml(item.instructions||'')+'</textarea></label><label class="span-2">Critère de réussite mesurable<textarea name="success_criteria" rows="2" required>'+escapeHtml(item.success_criteria||'')+'</textarea></label><label class="span-2">Point de vigilance coach<textarea name="coaching_cue" rows="2">'+escapeHtml(item.coaching_cue||'')+'</textarea></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">'+(editing?'Enregistrer les modifications':'Ajouter à ma banque')+'</button></div></form>');
}

let generatedSessionPlan = null;
let generatedSessionRecommendation = null;
let activeProgramStep = null;

function updateSessionBuilderExerciseOptions(){
  const form=$('#session-builder-form');if(!form)return;
  const theme=form.elements.theme.value,level=form.elements.level.value;
  const filtered=(state.library||[]).filter(item=>item.category==='particulier'&&(!theme||item.theme===theme)&&(level==='Tous niveaux'||item.level==='Tous niveaux'||item.level===level)).sort((x,y)=>String(x.title||'').localeCompare(String(y.title||''),'fr'));
  const first=form.elements.exercise_one,second=form.elements.exercise_two;
  const oldFirst=first.value,oldSecond=second.value;
  const optionMarkup=filtered.map(item=>'<option value="'+escapeHtml(item.id)+'">'+escapeHtml(item.title||'Exercice')+' · '+escapeHtml(item.theme||'Sans thème')+' · '+escapeHtml(item.level||'Tous niveaux')+'</option>').join('');
  first.innerHTML=optionMarkup||'<option value="">Aucun exercice pour ces filtres</option>';
  second.innerHTML='<option value="">Aucun · séance centrée sur un exercice</option>'+optionMarkup;
  if(filtered.some(item=>String(item.id)===oldFirst))first.value=oldFirst;
  else if(filtered.length)first.value=String(filtered[0].id);
  if(filtered.some(item=>String(item.id)===oldSecond)&&oldSecond!==first.value)second.value=oldSecond;
  else if(filtered.length>1)second.value=String(filtered.find(item=>String(item.id)!==first.value)?.id||'');
}


function updateSessionObjectiveOptions(){
 const form=$('#session-builder-form');if(!form)return;
 const select=form.elements.objective_id;if(!select)return;
 const current=select.value,goals=coachObjectives().filter(item=>item.theme===form.elements.theme.value);
 select.innerHTML='<option value="">Choisir un objectif…</option>'+goals.map(x=>'<option value="'+x.id+'">'+escapeHtml(x.label)+'</option>').join('');
 if(goals.some(x=>x.id===current))select.value=current;
}

function updateSessionCriterionOptions(selectedId=''){
 const form=$('#session-builder-form');if(!form)return;
 const container=$('#session-criterion-options');if(!container)return;
 const theme=form.elements.theme.value;
 const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
 const rows=(state.criteria||[]).filter(row=>normalize(row.main_theme)===normalize(theme));
 const groups=new Map();
 rows.forEach(row=>{const key=String(row.subtheme||row.main_theme||'Autres');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);});
 const markup=[...groups.entries()].map(([group,items])=>'<div class="session-criterion-group"><strong>'+escapeHtml(group)+'</strong><div class="session-criterion-list">'+items.map(row=>'<label class="session-criterion-option"><input type="radio" name="work_criterion_id" value="'+escapeHtml(String(row.id))+'" '+(String(row.id)===String(selectedId)?'checked':'')+'><span>'+escapeHtml(row.criterion)+'</span></label>').join('')+'</div></div>').join('');
 container.innerHTML=rows.length?'<p class="tiny muted">Clique sur le critère exact à travailler. Les exercices seront construits à partir de ce choix.</p>'+markup:'<p class="tiny muted">Aucun critère enregistré pour cette thématique. La séance sera construite à partir du thème et de l’objectif pédagogique.</p>';
}

function sessionBuilderDialog(playerId=null, sessionDate=toLocalISO(new Date()), sessionTime='17:00', sessionDuration=90, programStep=null){
 if(!state.players.length){toast('Ajoute au moins un joueur à ton effectif avant de préparer une séance.','error');return;}
 const items=(state.library||[]).filter(x=>x.category==='particulier').sort((a,b)=>String(a.title||'').localeCompare(String(b.title||''),'fr'));
 const options=items.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.title||'Exercice')+' · '+escapeHtml(x.theme||'Sans thème')+'</option>').join('');
 const today=sessionDate||toLocalISO(new Date());generatedSessionPlan=null;const programExercise=programStep?.exerciseId?(state.library||[]).find(row=>String(row.id)===String(programStep.exerciseId))||null:null;activeProgramStep=programStep?{...programStep,exercise:programExercise}:null;
 generatedSessionRecommendation=playerId?recommendSessionExercises({playerId,evaluations:state.evaluations,evaluationCriteria:state.evaluationCriteria,library:state.library,sessions:state.sessions,challenges:state.challenges,videoAnalyses:state.videoAnalyses,coachId:state.user?.id||null}):null;
 const player=playerId?state.players.find(x=>x.id===playerId)||null:null,priority=generatedSessionRecommendation?.priority;
 showDialog('<div class="dialog-head"><div><p class="eyebrow">COACH IN · CRÉATION DE SÉANCE</p><h2>Composer une séance</h2><p class="muted">Sélectionne le thème et le niveau de difficulté : la séance est générée automatiquement.</p></div><button class="btn icon-btn" data-close>✕</button></div><form id="session-builder-form" class="form-grid">'+
 '<label class="span-2 session-player-picker"><span>Joueur à entraîner</span><select name="player_id" required><option value="">Choisir un joueur de ton effectif…</option>'+state.players.map(p=>'<option value="'+p.id+'" '+(p.id===player?.id?'selected':'')+'>'+escapeHtml(p.first_name)+' '+escapeHtml(p.last_name)+'</option>').join('')+'</select><small>La séance et les recommandations seront adaptées au joueur sélectionné.</small></label>'+
 '<label>Date<input name="session_date" type="date" required value="'+today+'"></label><label>Heure<input name="session_time" type="time" required value="'+(sessionTime||'17:00')+'"></label>'+
 '<fieldset class="duration-choice span-2"><legend>Durée du cours</legend><div class="duration-choice-options"><label><input type="radio" name="duration_minutes" value="60" '+(Number(sessionDuration||60)===60?'checked':'')+'><span>1 heure</span></label><label><input type="radio" name="duration_minutes" value="90" '+(Number(sessionDuration)===90?'checked':'')+'><span>1 h 30</span></label><label><input type="radio" name="duration_minutes" value="120" '+(Number(sessionDuration)===120?'checked':'')+'><span>2 heures</span></label></div></fieldset>'+
 '<label>Niveau<select name="level"><option>Débutant</option><option selected>Intermédiaire</option><option>Confirmé</option><option>Compétition</option></select></label>'+
 '<label class="span-2">Thématique de la séance<select name="theme" required>'+[...new Set(coachObjectives().map(item=>item.theme))].map(v=>'<option value="'+escapeHtml(v)+'" '+(priority&&normTheme(v)===normTheme(priority.main_theme)?'selected':'')+'>'+escapeHtml(v)+'</option>').join('')+'</select></label>'+ '<label class="span-2">Objectif pédagogique précis<select name="objective_id" id="session-objective-select"><option value="">Choisir un objectif…</option>'+coachObjectives().filter(x=>x.theme===(priority?.main_theme||'Coup droit')).map(x=>'<option value="'+x.id+'">'+escapeHtml(x.label)+'</option>').join('')+'</select><small>Les objectifs sont reliés aux critères de ta banque d’évaluation.</small></label>'+ '<div class="span-2 session-criterion-picker"><strong>Critère précis à travailler</strong><div id="session-criterion-options"></div></div>'+(programStep?'<div class="span-2 program-step-overrides"><label>Objectif de cette étape du cycle<textarea name="custom_objective" rows="2" required>'+escapeHtml(programStep.objective||'')+'</textarea></label><label>Validation attendue<textarea name="custom_success_criteria" rows="2" required>'+escapeHtml(programStep.success||'')+'</textarea></label></div>':'')+
 
 '<label class="span-2">Niveau de difficulté<select name="difficulty"><option value="very_easy">Très facile</option><option value="easy">Facile</option><option value="medium" selected>Moyen</option><option value="hard">Difficile</option><option value="very_hard">Très difficile</option></select></label>'+
 
 '<div class="span-2 session-builder-tip"><strong>'+(priority?'✦ Priorité issue des bilans : '+escapeHtml(priority.criterion):'Analyse en attente : priorité non confirmée')+'</strong><p>'+(priority?'Cette proposition s’appuie sur les critères d’amélioration retrouvés sur plusieurs journées d’évaluation.':'Coach In ne force pas de priorité sans observations suffisantes. Tu peux choisir un axe à partir du dernier bilan.')+'</p><small>Tu gardes la main : tu peux modifier le thème, l’objectif et le critère avant de générer la séance. La séance suivra le critère effectivement sélectionné.</small></div>'+
 '<div id="session-builder-preview" class="span-2"></div><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button type="submit" class="btn primary" data-generate-session>Générer la séance</button></div></form>');
 const form=$('#session-builder-form');if(form){updateSessionObjectiveOptions();updateSessionCriterionOptions((state.criteria||[]).find(row=>normTheme(row.criterion)===normTheme(priority?.criterion))?.id||'');if(priority&&!programStep?.objective&&!programStep?.exerciseId){const recommended=coachObjectives().find(goal=>goal.criteria.some(item=>normTheme(item)===normTheme(priority.criterion)))||coachObjectives().find(goal=>normTheme(goal.theme)===normTheme(priority.main_theme));if(recommended){form.elements.theme.value=recommended.theme;updateSessionObjectiveOptions();form.elements.objective_id.value=recommended.id;updateSessionCriterionOptions((state.criteria||[]).find(row=>normTheme(row.criterion)===normTheme(priority?.criterion))?.id||'');}}form.elements.level.value=player?.player_type==='Compétition'?'Compétition':'Intermédiaire';if(programStep){const focusKey=normTheme(programStep.focus);const stepGoal=coachObjectives().find(goal=>normTheme(goal.label)===focusKey||(goal.criteria||[]).some(item=>normTheme(item)===focusKey))||coachObjectives().find(goal=>normTheme(programStep.focus).includes(normTheme(goal.theme))&&normTheme(goal.theme).length>3);if(stepGoal){form.elements.theme.value=stepGoal.theme;updateSessionObjectiveOptions();form.elements.objective_id.value=stepGoal.id;updateSessionCriterionOptions((state.criteria||[]).find(row=>normTheme(row.criterion)===focusKey)?.id||'');}activeProgramStep.initialTheme=form.elements.theme.value;}const tip=form.querySelector('.session-builder-tip');if(tip&&programStep)tip.innerHTML='<strong>'+escapeHtml(programStep.title||'Séance du cycle')+' · '+escapeHtml(programStep.stage||'')+'</strong><p>Objectif du cycle préchargé : '+escapeHtml(programStep.objective||'')+'</p><small>Validation attendue : '+escapeHtml(programStep.success||'à définir')+'. Tu peux ajuster ces deux champs avant de générer.</small>';}
}
function normTheme(v){return String(v||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');}
function updateSessionBuilderMode(){const form=$('#session-builder-form');if(!form)return;const libraryMode=form.elements.creation_mode.value==='library',fields=$('#session-library-fields');if(fields)fields.classList.toggle('hidden',!libraryMode);const tip=form.querySelector('.session-builder-tip');if(tip)tip.innerHTML=libraryMode?'<strong>Bibliothèque du coach</strong><p>Les exercices enregistrés restent sélectionnables.</p>':'<strong>Création originale guidée</strong><p>Les situations sont inventées à partir du bilan, de tes objectifs pédagogiques et des thèmes du programme collectif.</p>';}
function applySessionRecommendationToBuilder(playerId){
  generatedSessionRecommendation=recommendSessionExercises({playerId,evaluations:state.evaluations,evaluationCriteria:state.evaluationCriteria,library:state.library,sessions:state.sessions,challenges:state.challenges,videoAnalyses:state.videoAnalyses,coachId:state.user?.id||null});
  const form=$('#session-builder-form');
  if(!form)return;
  if(generatedSessionRecommendation?.exerciseOne){
    const suggestedTheme=generatedSessionRecommendation.exerciseOne.theme||'';
    if(suggestedTheme&&[...form.elements.theme.options].some(option=>option.value===suggestedTheme))form.elements.theme.value=suggestedTheme;
    updateSessionBuilderExerciseOptions();
    form.elements.exercise_one.value=String(generatedSessionRecommendation.exerciseOne.id);
    if(generatedSessionRecommendation.exerciseTwo)form.elements.exercise_two.value=String(generatedSessionRecommendation.exerciseTwo.id);
  }
  const tip=form.querySelector('.session-builder-tip');
  if(tip){
    const title=generatedSessionRecommendation?.priority?'Priorité détectée : '+generatedSessionRecommendation.priority.criterion:'Préparation guidée';
    const detail=generatedSessionRecommendation?.reason||'Aucune priorité récurrente n’a été identifiée. Tu peux choisir librement les exercices.';
    tip.innerHTML='<strong>'+escapeHtml(title)+'</strong><p>'+escapeHtml(detail)+'</p>';
  }
  const preview=$('#session-builder-preview');
  if(preview)preview.innerHTML='';
}

function sessionBuilderExerciseText(item){
  return [
    item.objective?'Objectif : '+item.objective:'',
    item.equipment?'Matériel : '+item.equipment:'',
    item.setup?'Mise en place : '+item.setup:'',
    item.instructions?'Consignes : '+item.instructions:'',
    item.rotations?'Rotations : '+item.rotations:'',
    item.variations?'Variantes : '+item.variations:''
  ].filter(Boolean).join('\n\n')||'Contenu à compléter depuis la bibliothèque.';
}

function renderStructuredExerciseContent(raw){
 const source=String(raw||'').replace(/\\\\n/g,'\n').replace(/\\n/g,'\n').replace(/\\r/g,'').trim();
 const labels=['Mise en place','Consignes','Déroulement','Critère ciblé','Réussite','Matériel','Rotation','Variante','Évolution','Repère coach'];
 const pattern=new RegExp('(?:^|\\n)\\s*('+labels.join('|')+')\\s*:\\s*','gi');
 const matches=[...source.matchAll(pattern)];
 if(!matches.length)return '<p>'+escapeHtml(source)+'</p>';
 const intro=source.slice(0,matches[0].index).trim();
 const sections=matches.map((match,index)=>({label:match[1],text:source.slice(match.index+match[0].length,index+1<matches.length?matches[index+1].index:source.length).trim()})).filter(item=>item.text);
 return (intro?'<p class="session-builder-exercise-intro">'+escapeHtml(intro)+'</p>':'')+'<div class="session-builder-instructions">'+sections.map(item=>'<div class="session-builder-instruction"><strong>'+escapeHtml(item.label)+'</strong><p>'+escapeHtml(item.text)+'</p></div>').join('')+'</div>';
}
function generateSessionPlan(){
 const form=$('#session-builder-form');if(!form)return;const values=Object.fromEntries(new FormData(form));
 const duration=Number(values.duration_minutes),player=state.players.find(p=>p.id===values.player_id)||{},selectedObjective=coachObjectives().find(item=>String(item.id)===String(values.objective_id))||findObjective(values.objective_id),selectedCriterion=(state.criteria||[]).find(row=>String(row.id)===String(values.work_criterion_id))||null;
 let exerciseOne='',exerciseTwo='',theme=values.theme||'Construction du point',visibleSummary='',coachingPlan=null,phases=[];
 const recent=state.sessions.filter(x=>x.player_id===values.player_id).sort((a,b)=>String(b.session_date||'').localeCompare(String(a.session_date||'')));
 const age=player.date_of_birth?Math.floor((Date.now()-new Date(player.date_of_birth).getTime())/31557600000):player.age||null;
 const priorAdjustment=buildSessionProgression(recent,values.player_id,selectedObjective?.label||values.theme,state.evaluations,state.evaluationCriteria);const selectedPriority=selectedCriterion?{criterion:selectedCriterion.criterion,criterion_id:selectedCriterion.id,main_theme:selectedCriterion.main_theme,subtheme:selectedCriterion.subtheme,source:generatedSessionRecommendation?.priority&&normTheme(generatedSessionRecommendation.priority.criterion)===normTheme(selectedCriterion.criterion)?'bilan':'choix_coach'}:generatedSessionRecommendation?.priority||null;const generated=generateOriginalSession({theme:activeProgramStep&&values.theme===activeProgramStep.initialTheme?activeProgramStep.focus:(selectedObjective?.theme||selectedCriterion?.main_theme||values.theme||generatedSessionRecommendation?.priority?.main_theme||'Construction du point'),selectedObjective,selectedCriterion,difficulty:values.difficulty||'medium',priorAdjustment,playerName:[player.first_name,player.last_name].filter(Boolean).join(' ')||'le joueur',level:values.level||'Intermédiaire',age,playerType:player.player_type||'Loisir',duration,priority:selectedPriority,challenge:generatedSessionRecommendation?.activeChallenge||null,recentSessions:recent,customExercises:[...(state.customSessionExercises||[]),...(activeProgramStep?.exercise?[{objective_id:selectedObjective?.id||'',theme:selectedObjective?.theme||values.theme,title:activeProgramStep.exercise.title,setup:activeProgramStep.exercise.setup||'',instructions:activeProgramStep.exercise.instructions||'',success_criteria:activeProgramStep.exercise.success_criteria||activeProgramStep.exercise.objective||'',coaching_cue:activeProgramStep.exercise.coaching_cue||''}]:[])],customObjective:values.custom_objective||activeProgramStep?.objective||'',customSuccessCriteria:values.custom_success_criteria||activeProgramStep?.success||''});
 exerciseOne=generated.exercise_1+'\n\nNOTES COACH\n'+generated.coaching_notes+'\n\nNIVEAU DE DIFFICULTÉ · '+generated.difficulty+'\n'+generated.difficulty_rule;exerciseTwo=generated.exercise_2;theme=String(values.theme||'').trim();visibleSummary=generated.player_visible_summary;coachingPlan={objective:generated.objective,success:generated.success_criteria};phases=generated.phases;
 generatedSessionPlan={generated:true,player_id:values.player_id,session_date:values.session_date,session_time:values.session_time,duration_minutes:duration,theme,exercise_1:exerciseOne,exercise_2:exerciseTwo,exercise_1_options:generated.exercise_1_options||[],exercise_1_corrective:generated.exercise_1_corrective||'',exercise_1_phase2:generated.exercise_1_phase2||'',coaching_notes:generated.coaching_notes||'',difficulty_note:'NIVEAU DE DIFFICULTÉ · '+generated.difficulty+'\n'+generated.difficulty_rule,level:values.level,player_visible_summary:visibleSummary,generation_mode:'original',progression:buildSessionProgression(state.sessions.filter(x=>x.player_id===values.player_id),values.player_id,values.theme,state.evaluations,state.evaluationCriteria)};
 const preview=$('#session-builder-preview');if(preview)preview.innerHTML='<section class="session-builder-preview"><div class="session-builder-preview-head"><div><p class="eyebrow">SÉANCE GÉNÉRÉE · '+'CRÉATION GUIDÉE'+'</p><h3>'+escapeHtml(theme)+' · '+duration+' min</h3></div><span class="tag">'+escapeHtml(values.level)+'</span></div>'+
 (selectedPriority?'<div class="session-builder-focus"><strong>'+(selectedPriority.source==='choix_coach'?'Critère choisi':'Priorité issue des bilans')+'</strong><span>'+escapeHtml(selectedPriority.criterion)+'</span></div>':'')+(generatedSessionPlan.progression?.hasHistory?'<div class="session-builder-focus"><strong>'+escapeHtml(generatedSessionPlan.progression.label)+'</strong><span>'+escapeHtml(generatedSessionPlan.progression.guidance)+'</span></div>':'<div class="session-builder-focus"><strong>Premier repère</strong><span>La première séance évaluée servira de référence pour ajuster la suivante.</span></div>')+'<div class="session-builder-phase"><strong>Objectif pédagogique</strong><p>'+escapeHtml(coachingPlan?.objective||visibleSummary)+'</p><small>'+escapeHtml(coachingPlan?.success||'Réussite à observer en jeu')+'</small></div>'+
 (selectedCriterion?'<div class="session-builder-phase"><strong>Critère ciblé</strong><p>'+escapeHtml(selectedCriterion.main_theme+' · '+selectedCriterion.subtheme+' · '+selectedCriterion.criterion)+'</p></div>':'')+(selectedObjective?.criteria?.length?'<div class="session-builder-phase"><strong>Critères reliés au bilan</strong><p>'+selectedObjective.criteria.map(escapeHtml).join(' · ')+'</p></div>':'')+(phases.length?phases.map((p,i)=>'<div class="session-builder-phase '+(p.kind==='corrective'?'corrective':'')+'"><strong>0'+(i+1)+' · '+escapeHtml(p.name)+'</strong><small>'+p.minutes+' min</small>'+(p.content?'<div class="session-builder-exercise-content">'+renderStructuredExerciseContent(p.content)+'</div>':'')+(p.kind==='corrective'&&p.coach_cue?'<small>Repère : '+escapeHtml(p.coach_cue)+'</small>':'')+'</div>').join(''):'<div class="session-builder-phase"><strong>Exercices sélectionnés</strong><p>Contenus issus de ta bibliothèque.</p></div>')+(generatedSessionPlan.exercise_1_options.length?'<div class="session-builder-phase session-exercise-choice"><strong>Choisis l’exercice à placer en premier</strong><p>Les situations proposées travaillent le même critère. Toutes les étapes restent dans la séance ; tu peux choisir par quoi commencer.</p>'+generatedSessionPlan.exercise_1_options.map((option,index)=>'<article class="session-builder-exercise-option"><strong>Option '+(index+1)+' · '+escapeHtml(option.title)+'</strong><p>'+escapeHtml(option.content)+'</p><button type="button" class="btn '+(index===0?'primary':'subtle')+'" data-exercise-one-option="'+index+'">'+(index===0?'Option retenue':'Choisir cet exercice')+'</button></article>').join('')+'</div>':'')+'<div class="session-builder-actions"><button type="button" class="btn primary" data-use-generated-session>Utiliser cette séance →</button></div></section>';
}
function sessionReviewDialog(sessionId){
  const session=state.sessions.find(row=>row.id===sessionId);
  if(!session||state.profile?.role!=='coach')return;
  const review=session.progress_review||{};
  const player=state.players.find(row=>row.id===session.player_id);
  const targetMatch=String(session.exercise_2||'').match(/(?:Critère de réussite|RÉUSSITE)\\s*[·:]\\s*([^\\n]+)/i);
  const successTarget=targetMatch?.[1]||'Objectif à préciser avec le coach';
  showDialog('<div class="dialog-head"><div><p class="eyebrow">BOUCLE DE PROGRESSION</p><h2>Bilan de séance</h2><p class="muted">'+escapeHtml(player?[player.first_name,player.last_name].filter(Boolean).join(' '):'Joueur')+' · '+escapeHtml(session.theme||'Séance')+'</p></div><button class="btn icon-btn" data-close>✕</button></div>'+
    '<form id="session-review-form" class="form-grid"><input type="hidden" name="session_id" value="'+escapeHtml(session.id)+'">'+
    '<div class="span-2 session-builder-tip"><strong>Objectif travaillé</strong><p>'+escapeHtml(session.theme||'Objectif à préciser')+'</p><strong>Critère de réussite prévu</strong><p>'+escapeHtml(successTarget)+'</p><small>Compare les tentatives réelles au critère prévu. Le compte rendu de cette séance sera partagé dans la rubrique Séances du joueur. Les notes privées du coach restent privées.</small></div>'+
    '<label>Réussites<input name="successes" type="number" min="0" max="50" required value="'+(review.successes??'')+'" placeholder="Ex. 7"></label>'+
    '<label>Tentatives<input name="attempts" type="number" min="1" max="50" required value="'+(review.attempts??10)+'"></label>'+
    '<label class="span-2">Ma perception de la séance<select name="coach_rating" required>'+Array.from({length:10},(_,i)=>i+1).map(n=>'<option value="'+n+'" '+(Number(review.coach_rating||6)===n?'selected':'')+'>'+n+'/10</option>').join('')+'</select></label>'+
    '<label class="span-2">Ce que tu as observé<textarea name="observation" rows="3" placeholder="Ex. contact plus tôt, mais équilibre encore instable…">'+escapeHtml(review.observation||'')+'</textarea></label>'+
    '<label class="span-2">Ajustement à prévoir<textarea name="next_adjustment" rows="2" placeholder="Ex. réduire la vitesse et élargir la cible avant de remettre de la pression…">'+escapeHtml(review.next_adjustment||'')+'</textarea></label>'+
    '<div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">Enregistrer le bilan</button></div></form>');
}
async function cancelPrivateSession(sessionId){
  try{await dataService.updateSession(sessionId,{status:'Annulée'},state.user.id);closeDialog();await refreshAndRender();toast('Cours particulier annulé.');}
  catch(error){toast(error.message||'Impossible d’annuler ce cours.','error');}
}

function sessionDialog(date=toLocalISO(new Date()), time='17:00', libraryItem=null, sessionId=''){
  if(!state.players.length){toast('Associe d’abord un compte joueur à ton effectif.','error');return;}
  const existing=sessionId?state.sessions.find(row=>row.id===sessionId):null;
  if(sessionId&&!existing){toast('Cette séance est introuvable.','error');return;}
  const editing=Boolean(existing);
  const duration=Number(existing?.duration_minutes||60);
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">TERRAIN</p><h2>${editing?'Modifier la séance':'Planifier une séance'}</h2></div><button class="btn icon-btn" data-close>✕</button></div><form id="session-form" class="form-grid"><input type="hidden" name="id" value="${escapeHtml(existing?.id||'')}"><label class="span-2">Joueur<select name="player_id" required>${state.players.map(p=>`<option value="${p.id}" ${existing?.player_id===p.id?'selected':''}>${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)}</option>`).join('')}</select></label><label>Date<input name="session_date" type="date" required value="${existing?.session_date||date}"></label><label>Heure<input name="session_time" type="time" required value="${existing?.session_time||time}"></label>${!editing?'<fieldset class="span-2"><legend>Répétition du cours</legend><label><input type="checkbox" name="repeat_session" value="yes"> Répéter ce cours sur l’année</label><div class="form-grid" data-repeat-options hidden><label>Fréquence<select name="repeat_frequency"><option value="weekly">Chaque semaine</option><option value="biweekly">Une semaine sur deux</option></select></label><label>Jusqu’au<input type="date" name="repeat_until" value="'+GROUP_SEASON.end+'" min="'+date+'" max="'+GROUP_SEASON.end+'"></label><p class="muted span-2">Les vacances scolaires, jours fériés non autorisés et créneaux occupés seront automatiquement exclus.</p></div></fieldset>':''}<fieldset class="duration-choice span-2"><legend>Durée du cours</legend><div class="duration-choice-options"><label><input type="radio" name="duration_minutes" value="60" ${duration===60?'checked':''}><span>1 heure</span></label><label><input type="radio" name="duration_minutes" value="90" ${duration===90?'checked':''}><span>1 h 30</span></label><label><input type="radio" name="duration_minutes" value="120" ${duration===120?'checked':''}><span>2 heures</span></label></div></fieldset><input type="hidden" name="court_number" value="${existing?.court_number||1}"><input type="hidden" name="theme" value="${escapeHtml(existing?.theme||'')}"><input type="hidden" name="exercise_1" value="${escapeHtml(existing?.exercise_1||'')}"><input type="hidden" name="exercise_2" value="${escapeHtml(existing?.exercise_2||'')}"><input type="hidden" name="return_to_match" value="${escapeHtml(existing?.return_to_match||'')}"><input type="hidden" name="player_visible_summary" value="${escapeHtml(existing?.player_visible_summary||'')}"><input type="hidden" name="coach_private_notes" value="${escapeHtml(existing?.coach_private_notes||'')}"><div class="dialog-actions span-2">${editing?'<button type="button" class="btn danger" data-cancel-session="'+existing.id+'">Annuler ce cours</button>':''}<button type="button" class="btn subtle" data-close>Fermer</button><button class="btn primary">${editing?'Enregistrer les modifications':'Enregistrer la séance'}</button></div></form>`);
  if(libraryItem) applyLibraryItemToSessionForm(libraryItem);
  const repeatForm=$('#session-form');
  repeatForm?.elements.repeat_session?.addEventListener('change',event=>{const panel=repeatForm.querySelector('[data-repeat-options]');if(panel)panel.hidden=!event.target.checked;});
}
function applyLibraryItemToSessionForm(item){
  const form=$('#session-form'); if(!form||!item)return;
  if(item.generated){
    if(form.elements.player_id&&item.player_id)form.elements.player_id.value=item.player_id;
    if(form.elements.duration_minutes&&[60,90,120].includes(Number(item.duration_minutes)))form.elements.duration_minutes.value=String(item.duration_minutes);
    if(form.elements.theme)form.elements.theme.value=item.theme||'';
    if(form.elements.exercise_1)form.elements.exercise_1.value=item.exercise_1||'';
    if(form.elements.exercise_2)form.elements.exercise_2.value=item.exercise_2||'';
    if(form.elements.return_to_match)form.elements.return_to_match.value=item.return_to_match||'';
    if(form.elements.player_visible_summary)form.elements.player_visible_summary.value=item.player_visible_summary||'';
    return;
  }
  if(form.elements.theme)form.elements.theme.value=item.theme||item.title||'';
  if(form.elements.exercise_1)form.elements.exercise_1.value=[item.objective,item.setup,item.instructions,item.equipment?'Matériel : '+item.equipment:''].filter(Boolean).join('\n\n');
  if(form.elements.exercise_2)form.elements.exercise_2.value=[item.rotations,item.variations].filter(Boolean).join('\n\n');
  if(form.elements.duration_minutes&&[60,90,120].includes(Number(item.duration_minutes)))form.elements.duration_minutes.value=String(item.duration_minutes);
}
function updateEvaluationSessionOptions(playerId, selectedSessionId = '') {
  const form=$('#evaluation-form');if(!form?.elements.session_id)return;
  const rows=(state.sessions||[]).filter(row=>row.player_id===playerId).sort((a,b)=>String(b.session_date||'').localeCompare(String(a.session_date||'')));
  form.elements.session_id.innerHTML='<option value="">Aucune séance associée</option>'+rows.map(row=>'<option value="'+escapeHtml(row.id)+'" '+(row.id===selectedSessionId?'selected':'')+'>'+escapeHtml(formatDate(row.session_date,{day:'2-digit',month:'short',year:'numeric'}))+' · '+escapeHtml(row.theme||'Séance')+' · '+Number(row.duration_minutes||60)+' min</option>').join('');
}
function updateEvaluationSelectionUI(){
  const form=$('#evaluation-form');if(!form)return;
  const checked=[...form.querySelectorAll('input[name=criterion]:checked')];
  const total=form.querySelector('[data-selection-total]');if(total)total.textContent=checked.length+' critère'+(checked.length>1?'s':'');
  form.querySelectorAll('[data-theme-index]').forEach(theme=>{
    const count=theme.querySelectorAll('input[name=criterion]:checked').length;
    const label=theme.querySelector('[data-theme-count]');if(label)label.textContent=count+' sélectionné'+(count>1?'s':'');
    theme.classList.toggle('has-selection',count>0);
  });
}

function evaluationDialog(playerId=null){
  if(!state.players.length){toast('Aucun joueur dans ton effectif.','error');return;}
  const groups=groupCriteria(state.criteria||[]);
  const criteriaMarkup=groups.length?groups.map((group,index)=>`<details class="criterion-theme coach-theme evaluation-theme" data-theme-index="${index}">
    <summary><span class="theme-summary-main"><span class="theme-summary-dot">✦</span><span>${escapeHtml(group.theme)}</span></span><span class="theme-summary-meta"><small data-theme-count="${index}">0 sélectionné</small><span class="theme-chevron">⌄</span></span></summary>
    <div class="criterion-theme-content">${group.subthemes.map((sub,subIndex)=>`<details class="criterion-subtheme-card" ${subIndex===0?'open':''}><summary><span>${escapeHtml(sub.subtheme||group.theme)}</span><span class="subtheme-summary-meta"><small>Voir les observations</small><b>⌄</b></span></summary><div class="criterion-subtheme-body"><div class="criterion-columns"><div class="criterion-column-positive"><p class="criterion-positive-title"><span>✓</span> Réussites</p>${sub.positive.map(item=>`<label class="criterion-option positive"><input type="checkbox" name="criterion" value="${item.id}" data-criterion-id="${item.id}"><span>${escapeHtml(item.criterion)}</span></label>`).join('')||'<small class="muted">Aucun critère enregistré.</small>'}</div><div class="criterion-column-improvement"><p class="criterion-improvement-title"><span>↗</span> À améliorer</p>${sub.improvement.map(item=>`<div class="criterion-measure-row"><label class="criterion-option improvement"><input type="checkbox" name="criterion" value="${item.id}" data-criterion-id="${item.id}"><span>${escapeHtml(item.criterion)}</span></label><input class="criterion-measure" type="number" step="0.1" name="measure_${item.id}" aria-label="Mesure pour ${escapeHtml(item.criterion)}" placeholder="Mesure" disabled></div>`).join('')||'<small class="muted">Aucun critère enregistré.</small>'}</div></div></div></details>`).join('')}</div></details>`).join(''):'<div class="empty-state"><h3>Catalogue de critères non importé</h3><p>Le formulaire est prêt. Aucun critère n’a été inventé pour compléter les listes manquantes.</p></div>';
  const selectedPlayer=state.players.find(player=>player.id===playerId)||state.players[0];
  if(!selectedPlayer){toast('Joueur introuvable dans ton effectif.','error');return;}
  const playerSessions=(state.sessions||[]).filter(row=>row.player_id===selectedPlayer.id&&row.created_by===state.user.id).sort((a,b)=>String(b.session_date||'').localeCompare(String(a.session_date||''))||String(b.session_time||'').localeCompare(String(a.session_time||'')));
  const defaultSession=playerSessions[0]||null;
  const sessionOptions='<option value="">Bilan général (sans séance précise)</option>'+playerSessions.map(row=>'<option value="'+escapeHtml(row.id)+'" '+(defaultSession?.id===row.id?'selected':'')+'>'+escapeHtml(formatDate(row.session_date,{day:'2-digit',month:'short',year:'numeric'}))+' · '+escapeHtml(row.theme||'Séance')+' · '+Number(row.duration_minutes||60)+' min</option>').join('');
  showDialog(`<div class="dialog-head evaluation-dialog-head"><div><p class="eyebrow">COACH IN · SUIVI INDIVIDUEL</p><h2>Créer un bilan</h2><p class="muted">Bilan de progression de ${escapeHtml(selectedPlayer.first_name)} ${escapeHtml(selectedPlayer.last_name)}.</p></div><button class="btn icon-btn" data-close>✕</button></div>
  <form id="evaluation-form" class="form-grid evaluation-form evaluation-redesign">
    <input type="hidden" name="player_id" value="${escapeHtml(selectedPlayer.id)}">
    <div class="evaluation-intro-card span-2"><div class="evaluation-intro-icon">✦</div><div><strong>Le parcours de progression</strong><p>Relève les observations sur le terrain, puis attribue une note à chaque secteur.</p></div></div>
    <label class="span-2">Séance concernée<select name="session_id">${sessionOptions}</select><small class="form-hint">La dernière séance de ce joueur est sélectionnée automatiquement. Tu peux en choisir une autre.</small></label>
    <label class="span-2">Commentaire visible par le joueur<textarea name="player_visible_comment" rows="3" placeholder="Explique les progrès observés et le prochain axe de travail…"></textarea></label>
    <div class="evaluation-stepper span-2"><span class="step-current"><b>01</b> Observations</span><i></i><span><b>02</b> Évaluation</span><i></i><span><b>03</b> Enregistrer</span></div>
    <section class="evaluation-player-section span-2"><div class="evaluation-block-heading"><span class="evaluation-block-number">01</span><div><p class="form-section-title">Joueur évalué</p><strong>${escapeHtml(selectedPlayer.first_name)} ${escapeHtml(selectedPlayer.last_name)}</strong><small>Le bilan sera automatiquement enregistré sur sa fiche.</small></div></div></section>
    <section class="evaluation-criteria-section span-2"><div class="evaluation-block-heading"><span class="evaluation-block-number">02</span><div><p class="form-section-title">Observations du terrain</p><small>Repère les réussites et les points à faire progresser.</small></div><span class="selection-total" data-selection-total>0 critère</span></div>${criteriaMarkup}
      <div class="criteria-validation"><div><strong data-validation-title>Sélection à confirmer</strong><small data-validation-hint>Plusieurs réussites et axes de progression peuvent être sélectionnés.</small></div><button type="button" class="btn subtle" data-confirm-criteria>Confirmer les observations ✓</button></div>
    </section>
    <section class="evaluation-scores-section span-2"><div class="evaluation-block-heading"><span class="evaluation-block-number">03</span><div><p class="form-section-title">Évaluation par secteur</p><small>Attribue une note de 0 à 20 selon ton observation.</small></div></div><div class="score-grid evaluation-score-grid">${[['technical_score','Technique','01','score-technique'],['tactical_score','Tactique','02','score-tactique'],['physical_score','Physique','03','score-physique'],['mental_score','Mental','04','score-mental']].map(([key,label,num,cls])=>`<label class="evaluation-score-card ${cls}"><span class="evaluation-score-top"><b>${label}</b><i>${num}</i></span><span class="evaluation-score-input"><input type="number" name="${key}" min="0" max="20" step="0.5" placeholder="—"><small>/ 20</small></span><span class="evaluation-score-scale">Note du coach</span></label>`).join('')}</div><p class="evaluation-score-note">La moyenne générale est calculée uniquement à partir des secteurs renseignés.</p></section>
    <div class="dialog-actions span-2 evaluation-dialog-actions"><button type="button" class="btn subtle" data-close>Annuler</button><button type="submit" class="btn primary">Enregistrer le bilan <span>↗</span></button></div>
  </form>`);
  const form=$('#evaluation-form');
  form.dataset.returnToPlayerSheet=selectedPlayer.id;
  updateEvaluationSelectionUI();
}

function initializePlayerProfileTabs(){
  const dialog=$('#dialog-content');
  if(!dialog?.querySelector('.player-game-card'))return;
  const sections=[...dialog.querySelectorAll('.sheet-section')];
  const groups=[
    {id:'profile',label:'Profil',match:['IDENTITÉ SPORTIVE','PROJET DU JOUEUR','COLLABORATION MULTI-COACHS']},
    {id:'performance',label:'Bilan',match:['BILAN DE PERFORMANCE','ANALYSE COUP PAR COUP','POINTS D’APPUI','AXES DE PROGRESSION','OBJECTIF PERSONNALISÉ','JOURNAL SPORTIF','VUE D’ENSEMBLE']},
    {id:'objectives',label:'Objectifs',match:['COACH IN INTELLIGENCE','PROGRAMMATION INTELLIGENTE','PROGRAMME','CYCLE ADAPTATIF']},
    {id:'success',label:'Réussites',match:['BADGES DE PROGRESSION']},
    {id:'history',label:'Historique',match:['CHRONOLOGIE COMPLÈTE','TRAVAIL SUR LE COURT','ESPACE CONFIDENTIEL']}
  ];
  sections.forEach(section=>{
    const label=(section.querySelector('.eyebrow')?.textContent||'').trim().toLocaleUpperCase('fr');
    let group=groups.find(item=>item.match.some(match=>label.includes(match)));
    if(!group&&/BILAN|PERFORMANCE|OBSERVATION|ANALYSE COUP|POINTS D’APPUI|AXES DE PROGRESSION|JOURNAL SPORTIF/.test(label))group=groups[1];
    if(!group&&/OBJECTIF|PROGRAMMATION|INTELLIGENCE|CYCLE|PROJET/.test(label))group=groups[2];
    if(!group&&/BADGE|RÉUSSITE|FORCES/.test(label))group=groups[3];
    if(!group&&/HISTORIQUE|CHRONOLOGIE|TRAVAIL SUR LE COURT|CONFIDENTIEL/.test(label))group=groups[4];
    if(!group&&/IDENTITÉ|COLLABORATION|INFORMATIONS|PROFIL/.test(label))group=groups[0];
    section.dataset.profileSection=group?.id||'profile';
  });
  const nav='<nav class="player-profile-tabs" aria-label="Rubriques de la fiche joueur">'+groups.map((group,index)=>'<button type="button" class="player-profile-tab '+(index===0?'is-active':'')+'" data-profile-tab="'+group.id+'">'+group.label+'</button>').join('')+'</nav>';
  dialog.querySelector('.profile-hero-stats')?.insertAdjacentHTML('afterend',nav);
  const activate=id=>{
    dialog.querySelectorAll('[data-profile-section]').forEach(section=>{section.hidden=section.dataset.profileSection!==id;});
    dialog.querySelectorAll('[data-profile-tab]').forEach(button=>{const active=button.dataset.profileTab===id;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));});
    // La carte évolutive reste intacte : la navigation ne modifie que les sections du dossier.
  };
  activate('profile');
  dialog.querySelectorAll('[data-profile-tab]').forEach(button=>button.addEventListener('click',()=>activate(button.dataset.profileTab)));
}
const PLAYER_AVATAR_PRESETS=[["style:navy","Bleu marine"],["style:emerald","Vert profond"],["style:slate","Gris ardoise"],["style:burgundy","Bordeaux"],["style:teal","Bleu pétrole"],["style:graphite","Graphite"],["style:indigo","Indigo"],["style:bronze","Bronze"]];
function playerAvatarMarkup(profile,className){
  const value=String(profile?.avatar_url||'');
  if(value.startsWith('https://'))return '<div class="'+className+' player-avatar-photo"><img src="'+escapeHtml(value)+'" alt="Avatar du joueur"></div>';
  const style=PLAYER_AVATAR_PRESETS.some(row=>row[0]===value)?value.replace('style:',''):'navy';
  const initials=escapeHtml((profile?.first_name||'?').slice(0,1)+(profile?.last_name||'').slice(0,1));
  return '<div class="'+className+' player-avatar-monogram avatar-'+style+'" aria-label="Initiales du joueur">'+initials+'</div>';
}
function playerGameAvatarMarkup(profile){
  const photo=String(profile?.avatar_url||'');
  if(photo.startsWith('https://'))return '<div class="game-card-avatar player-avatar-photo"><img src="'+escapeHtml(photo)+'" alt="Avatar du joueur"></div>';
  return '<div class="game-card-avatar game-avatar-illustration" role="img" aria-label="Avatar illustré de joueur de tennis"><svg viewBox="0 0 96 96" aria-hidden="true"><defs><linearGradient id="gameAvatarJersey" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#62d8f2"/><stop offset="1" stop-color="#2456a8"/></linearGradient><linearGradient id="gameAvatarSkin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f5c9a6"/><stop offset="1" stop-color="#b87556"/></linearGradient></defs><circle cx="48" cy="48" r="47" fill="#14243a"/><circle cx="48" cy="48" r="39" fill="#203d5b"/><g transform="rotate(18 75 52)" fill="none" stroke="#d8eaff" stroke-width="3"><ellipse cx="77" cy="36" rx="8" ry="13"/><path d="M77 49v19m-4-19 8-13m-8 0 8 13"/></g><path d="M13 96c2-20 14-31 35-31s33 11 35 31" fill="url(#gameAvatarJersey)"/><path d="M39 61h18v14H39z" fill="url(#gameAvatarSkin)"/><path d="M29 39c0-17 8-26 20-26s20 9 20 26v11c0 13-9 23-20 23S29 63 29 50z" fill="url(#gameAvatarSkin)"/><path d="M28 43c-3-20 7-32 22-32 14 0 22 10 20 28-5-2-9-7-11-12-8 8-18 12-31 12z" fill="#18202e"/><path d="M29 35c11 5 27 4 40-3l2 8c-15 7-30 8-43 2z" fill="#f4d34e"/><path d="M40 49h3m10 0h3" stroke="#563d35" stroke-width="2.5" stroke-linecap="round"/><path d="M44 59c3 2 6 2 9 0" fill="none" stroke="#8e4d42" stroke-width="2" stroke-linecap="round"/><path d="M30 78l18 11 18-11 8 18H22z" fill="#f3f7fb" opacity=".92"/><path d="M40 67l8 9 8-9" fill="none" stroke="#f3f7fb" stroke-width="2"/></svg></div>';
}
function playerMindmapMarkup(player,goals,average,reportCount,challenge,achievements){
  const node=(kind,icon,title,value,sub)=>'<article class="mindmap-node mindmap-'+kind+'"><span class="mindmap-node-icon">'+icon+'</span><div><small>'+title+'</small><strong>'+escapeHtml(value||'À compléter')+'</strong><span>'+escapeHtml(sub||'')+'</span></div></article>';
  return '<section class="player-mindmap-card"><div class="mindmap-heading"><div><p class="eyebrow">CARTE MENTALE DU JOUEUR</p><h3>Son univers tennis</h3><p>Une vue visuelle de son identité et de son parcours</p></div><span class="mindmap-mark">COACH IN · PLAYER MAP</span></div><div class="player-mindmap"><div class="mindmap-center"><span class="mindmap-center-mark" aria-hidden="true">CI</span><strong>'+escapeHtml([player.first_name,player.last_name].filter(Boolean).join(' '))+'</strong><span>'+escapeHtml(player.fft_ranking||'Classement à renseigner')+'</span><small>'+escapeHtml(player.player_type||'Loisir')+' · '+escapeHtml(player.age_category||'Catégorie à renseigner')+'</small></div><div class="mindmap-branches">'+
  node('identity','♙','PROFIL',player.birth_date?formatDate(player.birth_date):'Âge non renseigné',player.email||'Coordonnées à compléter')+
  node('goal','◎','OBJECTIF',goals.objective,goals.focus?'Axe : '+goals.focus:'Projet personnel')+
  node('performance','◈','PERFORMANCE',average===null?'En attente de bilan':average.toFixed(1).replace('.',',')+'/20',reportCount+' bilan(s) enregistré(s)')+
  node('progress','↗','PROGRESSION',challenge?.criterion||'Pas de défi actif',challenge?.objective||'Prochain défi à définir')+
  node('success','✦','RÉUSSITES',achievements.length+' badge(s)',achievements[0]?.criterion||'Les acquis apparaîtront ici')+
  '</div></div></section>';
}
function playerSheetDialog(playerId){
  try { return renderPlayerSheetDialog(playerId); }
  catch(error) {
    console.error('Coach In · chargement de la fiche joueur', error);
    toast(error?.message || 'La fiche joueur n’a pas pu être chargée. Réessaie après actualisation.', 'error');
  }
}

function renderPlayerSheetDialog(playerId){
  const player=state.players.find(p=>p.id===playerId);if(!player)return;
  const coachId=state.user?.id;
  const reports=state.evaluations.filter(r=>r.player_id===playerId&&(!coachId||r.created_by===coachId)).sort((a,b)=>String(b.evaluated_at||b.created_at).localeCompare(String(a.evaluated_at||a.created_at)));
  const reportIds=new Set(reports.map(r=>r.id));
  const sessions=state.sessions.filter(x=>x.player_id===playerId&&(!coachId||x.created_by===coachId)).sort((a,b)=>String(b.session_date).localeCompare(String(a.session_date)));
  const criteria=state.evaluationCriteria.filter(x=>reportIds.has(x.evaluation_id));
  const achievements=state.achievements.filter(x=>x.player_id===playerId&&(!coachId||x.coach_id===coachId)).sort((a,b)=>String(b.unlocked_at).localeCompare(String(a.unlocked_at)));
  const challenge=state.challenges.find(x=>x.player_id===playerId&&x.status==='active'&&(!coachId||x.coach_id===coachId));
  const shares=(state.coachPlayerShares||[]).filter(row=>row.player_id===playerId&&['pending','accepted'].includes(row.status));
  const sharesMarkup=shares.length?shares.map(row=>'<article class="list-card"><div class="list-main"><strong>'+escapeHtml(row.invited_coach_email||'Coach invité')+'</strong><span>'+(row.status==='accepted'?'Accès partagé · suivi indépendant':'Invitation en attente')+'</span></div><button class="btn danger" data-revoke-coach-share="'+row.id+'" data-player-id="'+playerId+'">'+(row.status==='accepted'?'Retirer l’accès':'Annuler l’invitation')+'</button></article>').join(''):'<p class="muted">Aucun autre coach n’a accès à cette fiche pour le moment.</p>';
  const playerGoals=state.playerProfileDetailsById?.[playerId]||{};
  const birthDate=player.birth_date?new Date(player.birth_date+'T12:00:00'):null;
  const today=new Date();let playerAge='Non renseigné';
  if(birthDate&&!Number.isNaN(birthDate.getTime())){playerAge=today.getFullYear()-birthDate.getFullYear();if(today.getMonth()<birthDate.getMonth()||(today.getMonth()===birthDate.getMonth()&&today.getDate()<birthDate.getDate()))playerAge--;playerAge+=' ans';}
  const totalMinutes=sessions.reduce((sum,row)=>sum+Number(row.duration_minutes||0),0);
  const positive=criteria.filter(x=>x.criterion_type==='positive').length;
  const improvement=criteria.filter(x=>x.criterion_type==='improvement').length;
  const totalCriteria=positive+improvement;
  const positiveAngle=totalCriteria?positive/totalCriteria*360:0;
  const scoreAxes=[['Technique','technical_score','#43d4f2'],['Tactique','tactical_score','#a78bfa'],['Physique','physical_score','#66e0ad'],['Mental','mental_score','#ffb36e']];
  const scoreValue=(report,key)=>report[key]===null||report[key]===undefined||report[key]===''?null:Number(report[key]);
  const observationDayCount=new Set(reports.map(report=>String(report.evaluated_at||report.created_at||'').slice(0,10)).filter(value=>/^\d{4}-\d{2}-\d{2}$/.test(value))).size;
  const scoreStats=scoreAxes.map(axis=>{
    const byDay=new Map();
    reports.forEach(report=>{
      const day=String(report.evaluated_at||report.created_at||'').slice(0,10),value=scoreValue(report,axis[1]);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(value)||value<0||value>20)return;
      if(!byDay.has(day))byDay.set(day,[]);
      byDay.get(day).push(value);
    });
    const daily=[...byDay.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,values])=>({date,value:values.reduce((sum,x)=>sum+x,0)/values.length}));
    const latest=daily.length?daily[daily.length-1].value:null;
    const average=daily.length?daily.reduce((sum,x)=>sum+x.value,0)/daily.length:null;
    const delta=daily.length>=6
      ? Number((daily.slice(-3).reduce((sum,x)=>sum+x.value,0)/3-daily.slice(-6,-3).reduce((sum,x)=>sum+x.value,0)/3).toFixed(1))
      : null;
    return {label:axis[0],key:axis[1],color:axis[2],latest,delta,average,count:daily.length};
  });
  const latestDay=reports[0]?String(reports[0].evaluated_at||reports[0].created_at||'').slice(0,10):'';
  const latest=reports[0];
  const latestValues=latest?scoreAxes.map(axis=>[axis[0],scoreValue(latest,axis[1])]):[];
  const validValues=latestValues.filter(x=>Number.isFinite(x[1])&&x[1]>=0&&x[1]<=20);
  let radar='<p class="chart-empty">Le radar affiche la moyenne des notes du dernier jour d’observation. Les tendances demandent six journées notées.</p>';
  if(validValues.length){
    const center=180,radius=118,angle=i=>-Math.PI/2+i*Math.PI/2;
    const xy=(value,index)=>{const d=Math.max(0,Math.min(20,value))/20*radius;return {x:center+Math.cos(angle(index))*d,y:center+Math.sin(angle(index))*d};};
    const outer=scoreAxes.map((axis,i)=>({x:center+Math.cos(angle(i))*radius,y:center+Math.sin(angle(i))*radius}));
    const sectors=scoreAxes.map((axis,i)=>'<polygon class="radar-sector" fill="'+axis[2]+'" points="'+center+','+center+' '+outer[i].x+','+outer[i].y+' '+outer[(i+1)%4].x+','+outer[(i+1)%4].y+'"/>').join('');
    const rings=[.2,.4,.6,.8,1].map((f,level)=>{const pts=Array.from({length:4},(_,i)=>{const d=radius*f;return (center+Math.cos(angle(i))*d)+','+(center+Math.sin(angle(i))*d);}).join(' ');return '<polygon class="radar-grid radar-grid-'+(level+1)+'" points="'+pts+'"/>';}).join('');
    const spokes=scoreAxes.map((axis,i)=>'<line class="radar-spoke radar-spoke-domain" stroke="'+axis[2]+'" x1="'+center+'" y1="'+center+'" x2="'+outer[i].x+'" y2="'+outer[i].y+'"/>').join('');
    const labels=scoreAxes.map((axis,i)=>{const p={x:center+Math.cos(angle(i))*151,y:center+Math.sin(angle(i))*151};const anchor=i===1?'start':i===3?'end':'middle';return '<text class="radar-label radar-domain-label" fill="'+axis[2]+'" text-anchor="'+anchor+'" x="'+p.x+'" y="'+(p.y+5)+'">'+axis[0]+'</text>';}).join('');
    const complete=validValues.length===4;
    const polygon=complete?latestValues.map((x,i)=>{const p=xy(x[1],i);return p.x+','+p.y;}).join(' '):'';
    const segments=complete?latestValues.map((x,i)=>{const p1=xy(x[1],i),p2=xy(latestValues[(i+1)%4][1],(i+1)%4);return '<line class="radar-color-segment" stroke="'+scoreAxes[i][2]+'" x1="'+p1.x+'" y1="'+p1.y+'" x2="'+p2.x+'" y2="'+p2.y+'"/>';}).join(''):'';
    const points=latestValues.map((x,i)=>{if(!Number.isFinite(x[1])||x[1]<0||x[1]>20)return '';const p=xy(x[1],i);return '<circle class="radar-point radar-domain-point" fill="'+scoreAxes[i][2]+'" cx="'+p.x+'" cy="'+p.y+'" r="7"/>';}).join('');
    radar='<div class="radar-wrap player-sheet-radar radar-premium"><p class="tiny muted">Dernier bilan enregistré · les bilans du même jour ne sont pas cumulés</p><svg viewBox="0 0 360 360" role="img" aria-label="Toile de compétences colorée sur 20"><defs><linearGradient id="playerRadarFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#43d4f2" stop-opacity=".48"/><stop offset="35%" stop-color="#a78bfa" stop-opacity=".36"/><stop offset="70%" stop-color="#66e0ad" stop-opacity=".34"/><stop offset="100%" stop-color="#ffb36e" stop-opacity=".42"/></linearGradient></defs>'+sectors+rings+spokes+(complete?'<polygon class="radar-area" fill="url(#playerRadarFill)" points="'+polygon+'"/>':'')+segments+points+labels+'<circle class="radar-center" cx="'+center+'" cy="'+center+'" r="5"/></svg></div>';
  }
  const averageLatest=validValues.length?validValues.reduce((sum,x)=>sum+x[1],0)/validValues.length:null;

  const ratedReports=reports.map(report=>{
    const values=scoreAxes.map(axis=>scoreValue(report,axis[1])).filter(value=>Number.isFinite(value)&&value>=0&&value<=20);
    return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
  }).filter(value=>value!==null);
  const cardSettings=state.playerCardSettings?.[playerId]||{};
  const progressionCardMarkup=playerGameCardMarkup(player,reports,sessions,achievements,cardSettings,{allowPhotoUpload:true,profileDetails:playerGoals})+'<div class="dialog-actions player-card-editor-action"><button type="button" class="btn subtle" data-edit-player-card="'+playerId+'">Modifier la carte évolutive</button></div>';
  showDialog(progressionCardMarkup+'<p class="game-card-loading">Chargement du dossier joueur…</p>');

  const reportDayById=new Map(reports.map(report=>[report.id,String(report.evaluated_at||report.created_at||'').slice(0,10)]));
  const criterionFrequency=type=>{
    const map=new Map();
    criteria.filter(row=>row.criterion_type===type).forEach(row=>{
      const key=row.criterion_id||row.criterion,day=reportDayById.get(row.evaluation_id);
      if(!key||!day)return;
      if(!map.has(key))map.set(key,{criterion:row.criterion,days:new Set()});
      map.get(key).days.add(day);
    });
    return [...map.values()].map(item=>({criterion:item.criterion,count:item.days.size})).sort((a,b)=>b.count-a.count||a.criterion.localeCompare(b.criterion,'fr'));
  };
  const strengths=observationDayCount>=3?criterionFrequency('positive').filter(item=>item.count>=2).slice(0,4):[];
  const priorities=observationDayCount>=3?criterionFrequency('improvement').filter(item=>item.count>=2).slice(0,4):[];
  const criterionList=(items,kind)=>items.length?'<div class="profile-criterion-list">'+items.map(item=>'<div class="profile-criterion-item '+kind+'"><span>'+(kind==='strength'?'✓':'↗')+'</span><div><strong>'+escapeHtml(item.criterion)+'</strong><small>Présent sur '+item.count+' journée(s)</small></div></div>').join('')+'</div>':'<p class="muted">Les tendances apparaîtront avec les prochains bilans détaillés.</p>';
  const themeCounts=new Map();
  criteria.forEach(row=>{const key=row.main_theme||'Autres';themeCounts.set(key,(themeCounts.get(key)||0)+1);});
  const themeSummary=[...themeCounts].sort((a,b)=>b[1]-a[1]).map(([theme,count])=>'<div class="theme-progress-row"><span>'+escapeHtml(theme)+'</span><div class="theme-progress-track"><i style="width:'+Math.min(100,count/Math.max(1,...themeCounts.values())*100)+'%"></i></div><b>'+count+'</b></div>').join('');
  const normalizeShot=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const shotDomains=[
    {id:'forehand',label:'Coup droit',match:['coup droit','cd ','cd-','cd_']},
    {id:'backhand',label:'Revers',match:['revers','rv ','rv-','rv_']},
    {id:'service',label:'Service',match:['service','premiere balle','deuxieme balle','lancer']},
    {id:'return',label:'Retour',match:['retour','retour de service']},
    {id:'volley',label:'Volée',match:['volee','volée']},
    {id:'movement',label:'Déplacements & physique',match:['physique','deplacement','rapidite','coordination','explosivite','vitesse']}
  ];
  const shotStatsMarkup='<section class="sheet-section shot-by-shot-section"><div class="section-heading"><div><p class="eyebrow">ANALYSE COUP PAR COUP</p><h3>Statistiques par domaine de jeu</h3><p class="tiny muted">Comptage des critères réellement cochés dans les bilans, sans note inventée.</p></div><span class="tag">'+criteria.length+' observations</span></div><div class="shot-domain-grid">'+shotDomains.map(domain=>{
    const rows=criteria.filter(row=>{const text=normalizeShot([row.main_theme,row.subtheme,row.criterion].join(' '));return domain.match.some(term=>text.includes(normalizeShot(term)));});
    const distinct=new Map();
    rows.forEach(row=>{const key=String(row.criterion_id||row.criterion||'');if(!key)return;if(!distinct.has(key))distinct.set(key,{label:row.criterion||domain.label,positive:new Set(),improvement:new Set()});const day=reportDayById.get(row.evaluation_id)||row.evaluation_id;const bucket=row.criterion_type==='positive'?'positive':row.criterion_type==='improvement'?'improvement':null;if(bucket)distinct.get(key)[bucket].add(day);});
    const items=[...distinct.values()].sort((a,b)=>(b.positive.size+b.improvement.size)-(a.positive.size+a.improvement.size)||a.label.localeCompare(b.label,'fr'));
    const positives=rows.filter(row=>row.criterion_type==='positive').length,improvements=rows.filter(row=>row.criterion_type==='improvement').length;
    return '<article class="shot-domain-card shot-'+domain.id+'"><div class="shot-domain-head"><span>'+domain.label+'</span><strong>'+items.length+'</strong></div><div class="shot-domain-totals"><span class="shot-positive">✓ '+positives+' réussites</span><span class="shot-improvement">↗ '+improvements+' axes de travail</span></div>'+(items.length?'<div class="shot-criterion-list">'+items.map(item=>'<div class="shot-criterion-row"><span>'+escapeHtml(item.label)+'</span><small><b class="shot-positive">'+item.positive.size+' ✓</b><b class="shot-improvement">'+item.improvement.size+' ↗</b></small></div>').join('')+'</div>':'<p class="tiny muted">Aucun critère évalué dans ce domaine.</p>')+'</article>';
  }).join('')+'</div></section>';
  const nextObjectiveMarkup=challenge
    ?'<div class="next-objective-card"><span class="eyebrow">OBJECTIF ACTIF · À FAIRE PROGRESSER</span><h4>'+escapeHtml(challenge.criterion)+'</h4><p>'+escapeHtml(challenge.objective||'Objectif défini avec le coach')+'</p><div class="next-objective-progress"><span>Progression renseignée</span><strong>'+escapeHtml(String(challenge.current_value??'—'))+' / '+escapeHtml(String(challenge.target_value??'—'))+'</strong></div><small>'+(challenge.consecutive_successes||0)+'/2 validations consécutives</small></div>'
    :portraitPriority
      ?'<div class="next-objective-card is-suggested"><span class="eyebrow">PROCHAINE PRIORITÉ SUGGÉRÉE</span><h4>'+escapeHtml(portraitPriority.criterion)+'</h4><p>Ce critère revient dans les bilans récents. Définis avec le joueur une cible mesurable pour en faire son prochain défi.</p><button class="btn primary" data-create-challenge="'+playerId+'" data-criterion="'+escapeHtml(portraitPriority.criterion)+'" data-criterion-id="'+escapeHtml(portraitPriority.criterion_id||'')+'">Créer le prochain objectif</button></div>'
      :'<div class="next-objective-card is-empty"><h4>Prochain objectif à définir</h4><p>Après plusieurs bilans détaillés, Coach In pourra faire ressortir un axe récurrent. Tu pourras ensuite le transformer en défi mesurable.</p></div>';
  const coachName=state.profile?[state.profile.first_name,state.profile.last_name].filter(Boolean).join(' '):'Ton espace coach';
  const sectorCards=scoreStats.map(item=>'<article class="profile-sector-card" style="--sector-color:'+item.color+'"><div class="profile-sector-heading"><span>'+item.label+'</span>'+(item.delta===null?'<small>—</small>':'<small class="'+(item.delta>=0?'positive':'improvement')+'">'+(item.delta>0?'+':'')+item.delta.toFixed(1).replace('.',',')+' pts</small>')+'</div><strong>'+(item.latest===null?'—':item.latest.toFixed(1).replace('.',',')+'/20')+'</strong><div class="profile-sector-track"><i style="width:'+(item.latest===null?0:item.latest/20*100)+'%"></i></div><small>'+(item.count?'Moyenne '+item.average.toFixed(1).replace('.',',')+'/20 · '+item.count+' journée(s)':'Pas encore noté')+'</small></article>').join('');
  const historyReports=reports.map(report=>{
    const rows=criteria.filter(c=>c.evaluation_id===report.id);
    const author=[report.coach_first_name,report.coach_last_name].filter(Boolean).join(' ')||coachName;
    const scores=scoreAxes.map(axis=>({label:axis[0],value:scoreValue(report,axis[1])})).filter(x=>Number.isFinite(x.value)&&x.value>=0&&x.value<=20);
    const average=scores.length?scores.reduce((sum,x)=>sum+x.value,0)/scores.length:null;
    return '<article class="journal-card profile-history-card"><div class="profile-history-top"><div><div class="journal-date">'+formatDate(report.evaluated_at||report.created_at,{day:'2-digit',month:'long',year:'numeric'})+' · '+escapeHtml(author)+'</div><strong>Bilan de progression</strong></div><span class="tag">'+(average===null?'Non noté':average.toFixed(1).replace('.',',')+'/20')+'</span></div><div class="radar-mini">'+scores.map(x=>'<span>'+x.label+' : '+x.value+'/20</span>').join(' · ')+'</div><div class="profile-history-counts"><span class="positive">'+rows.filter(x=>x.criterion_type==='positive').length+' réussites</span><span class="improvement">'+rows.filter(x=>x.criterion_type==='improvement').length+' axes de travail</span></div><div class="journal-criteria">'+rows.slice(0,8).map(row=>'<span class="journal-tag '+(row.criterion_type==='positive'?'positive':'improvement')+'">'+(row.criterion_type==='positive'?'✓':'↗')+' '+escapeHtml(row.criterion)+'</span>').join('')+(rows.length>8?'<small class="muted">+ '+(rows.length-8)+' autre(s) critère(s)</small>':'')+'</div>'+(report.player_visible_comment?'<p class="profile-visible-comment">'+escapeHtml(report.player_visible_comment)+'</p>':'')+'<button class="btn subtle" data-send-evaluation="'+report.id+'">Envoyer le bilan au joueur</button></article>';
  }).join('');
  const historySessions=sessions.map(session=>'<article class="list-card profile-session-card"><div class="list-date"><strong>'+formatDate(session.session_date,{day:'2-digit',month:'short'})+'</strong><small>'+(session.duration_minutes||60)+' min</small></div><div class="list-main"><strong>'+escapeHtml(session.theme||'Séance de tennis')+'</strong><span>'+escapeHtml(session.player_visible_summary||'Séance enregistrée')+'</span><small>'+escapeHtml(session.exercise_1||'')+(session.exercise_2?' · '+escapeHtml(session.exercise_2):'')+(session.return_to_match?' · Retour match : '+escapeHtml(session.return_to_match):'')+'</small></div></article>').join('');
  const videoRows=(state.videoAnalyses||[]).filter(row=>row.player_id===playerId&&row.coach_id===coachId);
  const followups=(state.videoCorrectionFollowups||[]).filter(row=>row.player_id===playerId&&row.coach_id===coachId);
  const activeChallenges=(state.challenges||[]).filter(row=>row.player_id===playerId&&row.coach_id===coachId);
  const portraitRecommendation=recommendSessionExercises({
    playerId,
    evaluations:reports,
    evaluationCriteria:criteria,
    library:state.library||[],
    sessions,
    challenges:activeChallenges,
    videoAnalyses:videoRows,
    coachId
  });
  const recentVideo=[...videoRows].sort((a,b)=>String(b.analyzed_at||b.created_at||'').localeCompare(String(a.analyzed_at||a.created_at||'')))[0]||null;
  const portraitPriority=portraitRecommendation?.priority||null;
  const portraitStrengths=strengths.slice(0,2);
  const portraitTrend=scoreStats.filter(item=>item.delta!==null).sort((a,b)=>b.delta-a.delta);
  const portraitExercises=[portraitRecommendation?.exerciseOne,portraitRecommendation?.exerciseTwo].filter(Boolean);
  const adaptiveProgram=buildAdaptiveTrainingProgram({
    player,
    evaluations:reports,
    evaluationCriteria:criteria,
    sessions,
    videoAnalyses:videoRows,
    challenges:activeChallenges,
    library:state.library||[],
    coachId
  });
  const adaptiveProgramMarkup='<section class="sheet-section adaptive-training-program"><div class="section-heading"><div><p class="eyebrow">PROGRAMMATION INTELLIGENTE</p><h3>Cycle personnalisé · 10 séances</h3></div><span class="tag">'+(adaptiveProgram.ready?'Programme prêt':'À compléter')+'</span></div><p class="tiny muted">Un parcours de 10 séances, de la stabilisation au transfert en match. Chaque étape s’adapte aux observations du joueur.</p>'+(adaptiveProgram.ready?'<div class="profile-program-focus"><small>Fil conducteur du cycle</small><strong>'+escapeHtml(adaptiveProgram.focus)+'</strong><small>'+adaptiveProgram.completedSessionCount+' séance(s) enregistrée(s) dans son historique · cycle proposé indépendamment du calendrier</small></div><div class="profile-program-weeks">'+adaptiveProgram.sessions.map((item,index)=>'<article class="profile-program-week"><div class="profile-program-week-heading"><span class="profile-program-number">'+String(item.number).padStart(2,'0')+'</span><div><small>SÉANCE '+item.number+' · '+escapeHtml(item.stage)+'</small><h4>'+escapeHtml(item.title)+'</h4></div></div><p>'+escapeHtml(item.objective)+'</p><div class="profile-program-detail"><small>Consigne coach</small><span>'+escapeHtml(item.coachAction)+'</span></div><div class="profile-program-detail"><small>Validation</small><span>'+escapeHtml(item.success)+'</span></div>'+(item.exercise?'<div class="profile-program-exercise"><span>Exercice conseillé</span><strong>'+escapeHtml(item.exercise.title)+'</strong><small>'+escapeHtml(item.exercise.recommendationReason||'Correspond au critère de progression.')+'</small><button class="btn subtle" data-use-library="'+item.exercise.id+'">Utiliser cet exercice</button></div>':'<p class="tiny muted">'+escapeHtml(item.exerciseRecommendation||'Une situation originale sera générée à partir de cette étape.')+'</p>')+'<button class="btn primary" data-personalized-session="'+playerId+'" data-program-objective="'+escapeHtml(item.objective)+'" data-program-success="'+escapeHtml(item.success)+'" data-program-focus="'+escapeHtml(item.focus)+'" data-program-title="'+escapeHtml(item.title)+'" data-program-stage="'+escapeHtml(item.stage)+'" data-program-exercise="'+escapeHtml(item.exercise?.id||'')+'">Préparer cette séance</button></article>').join('')+'</div>'+(adaptiveProgram.activeChallenge?'<p class="tiny muted">Défi intégré au cycle : '+escapeHtml(adaptiveProgram.activeChallenge.objective||adaptiveProgram.activeChallenge.criterion)+'</p>':''):'<div class="empty-state"><strong>Encore un peu d’observation avant de programmer.</strong><p>'+escapeHtml(adaptiveProgram.reason)+'</p><small>Trois journées d’observation distinctes permettront de comparer les observations et de construire un cycle fiable.</small></div>')+'</section>';
  const portraitMarkup='<section class="sheet-section player-learning-twin"><div class="section-heading"><div><p class="eyebrow">COACH IN · JUMEAU PÉDAGOGIQUE</p><h3>Le portrait vivant du joueur</h3></div><span class="tag">Mis à jour automatiquement</span></div><p class="tiny muted">Une synthèse construite à partir des données déjà enregistrées dans ton espace coach.</p><div class="profile-info-grid"><div><small>Priorité actuelle</small><strong>'+escapeHtml(portraitPriority?.criterion||portraitRecommendation?.priority?.criterion||'À définir avec les prochains bilans')+'</strong></div><div><small>Point d’appui</small><strong>'+escapeHtml(portraitStrengths[0]?.criterion||'À observer')+'</strong></div><div><small>Défi en cours</small><strong>'+escapeHtml(challenge?.criterion||'Aucun défi actif')+'</strong></div><div><small>Dernière analyse vidéo</small><strong>'+escapeHtml(recentVideo?.title||'Aucune analyse disponible')+'</strong></div></div><div class="profile-criterion-list">'+(portraitStrengths.length?portraitStrengths.map(item=>'<div class="profile-criterion-item strength"><span>✓</span><div><strong>'+escapeHtml(item.criterion)+'</strong><small>Point fort confirmé sur '+item.count+' journée(s)</small></div></div>').join(''):'<p class="muted">Les points forts récurrents apparaîtront avec les prochains bilans.</p>')+(portraitPriority?'<div class="profile-criterion-item improvement"><span>↗</span><div><strong>'+escapeHtml(portraitPriority.criterion)+'</strong><small>Axe récurrent sur au moins deux journées d’observation</small></div></div>':'')+'</div><div class="profile-info-grid">'+(portraitTrend.length?portraitTrend.slice(0,2).map(item=>'<div><small>Évolution · '+escapeHtml(item.label)+'</small><strong class="'+(item.delta>=0?'positive':'improvement')+'">'+(item.delta>0?'+':'')+item.delta.toFixed(1).replace('.',',')+' pts</strong></div>').join(''):'<div class="span-2"><small>Tendance</small><strong>Six journées notées sont nécessaires : trois pour la période récente et trois pour la période précédente.</strong></div>')+'</div>'+(recentVideo?'<p class="tiny muted"><b>Dernier retour vidéo :</b> '+escapeHtml(recentVideo.analysis_result?.summary||'Analyse enregistrée, sans résumé disponible.')+'</p>':'')+'<div class="sheet-section"><p class="eyebrow">PROCHAINE ÉTAPE CONSEILLÉE</p>'+(portraitExercises.length?'<div class="list-stack">'+portraitExercises.map((item,index)=>'<article class="list-card"><div class="list-main"><strong>'+escapeHtml(item.title||'Exercice conseillé')+'</strong><span>'+(index===0?'Priorité recommandée':'Variante complémentaire')+(item.theme?' · '+escapeHtml(item.theme):'')+'</span></div><button class="btn subtle" data-use-library="'+item.id+'">Utiliser</button></article>').join('')+'</div>':'<p class="muted">'+escapeHtml(portraitRecommendation?.reason||'Ajoute des critères dans les bilans et des exercices dans ta bibliothèque pour obtenir des recommandations ciblées.')+'</p>')+'</div></section>';
  const journeyEvents=[
    ...sessions.map(row=>({kind:'session',date:row.session_date,row})),
    ...reports.map(row=>({kind:'evaluation',date:row.evaluated_at||row.created_at,row})),
    ...achievements.map(row=>({kind:'achievement',date:row.unlocked_at,row})),
    ...state.challenges.filter(row=>row.player_id===playerId&&row.coach_id===coachId&&row.status==='completed').map(row=>({kind:'challenge',date:row.completed_at||row.updated_at||row.created_at,row})),
    ...videoRows.map(row=>({kind:'video',date:row.analyzed_at||row.created_at,row})),
    ...followups.map(row=>({kind:'correction',date:row.checked_at||row.updated_at||row.created_at,row}))
  ].filter(event=>event.date).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const journeyMarkup=journeyEvents.map(event=>{
    const row=event.row;
    const date=formatDate(event.date,{day:'2-digit',month:'long',year:'numeric'});
    if(event.kind==='session')return '<article class="journey-event journey-session"><span class="journey-marker">●</span><div class="journey-event-body"><div class="journal-date">'+date+' · Séance</div><h3>'+escapeHtml(row.theme||'Séance de tennis')+'</h3><p>'+escapeHtml(row.player_visible_summary||'Séance enregistrée')+'</p></div></article>';
    if(event.kind==='evaluation'){
      const rows=criteria.filter(item=>item.evaluation_id===row.id);
      const values=scoreAxes.map(axis=>scoreValue(row,axis[1])).filter(value=>Number.isFinite(value)&&value>=0&&value<=20);
      const average=values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
      return '<article class="journey-event journey-evaluation"><span class="journey-marker">↗</span><div class="journey-event-body"><div class="journal-date">'+date+' · Bilan</div><h3>Évaluation de progression'+(average===null?'':' · '+average.toFixed(1).replace('.',',')+'/20')+'</h3>'+(row.player_visible_comment?'<p>'+escapeHtml(row.player_visible_comment)+'</p>':'')+'<div class="journal-criteria">'+rows.map(item=>'<span class="journal-tag '+(item.criterion_type==='positive'?'positive':'improvement')+'">'+(item.criterion_type==='positive'?'✓':'↗')+' '+escapeHtml(item.criterion)+'</span>').join('')+'</div></div></article>';
    }
    if(event.kind==='achievement')return '<article class="journey-event journey-achievement"><span class="journey-marker">✦</span><div class="journey-event-body"><div class="journal-date">'+date+'</div><h3>Réussite débloquée</h3><p>'+escapeHtml(row.criterion)+'</p><small>'+Number(row.validation_count||3)+' validations positives</small></div></article>';
    if(event.kind==='challenge')return '<article class="journey-event journey-challenge"><span class="journey-marker">★</span><div class="journey-event-body"><div class="journal-date">'+date+'</div><h3>Défi relevé</h3><p>'+escapeHtml(row.criterion)+'</p><small>'+escapeHtml(row.objective||'Objectif atteint')+'</small></div></article>';
    if(event.kind==='video'){
      const result=row.analysis_result||{};
      return '<article class="journey-event journey-video"><span class="journey-marker">▶</span><div class="journey-event-body"><div class="journal-date">'+date+' · Analyse vidéo'+(row.stroke_type?' · '+escapeHtml(row.stroke_type):'')+'</div><h3>'+escapeHtml(row.title||'Analyse technique')+'</h3><p>'+escapeHtml(result.summary||'Analyse enregistrée')+'</p><small>'+(row.shared_with_player?'Partagée avec le joueur':'Visible uniquement par le coach')+'</small></div></article>';
    }
    const correction=row.correction_data||{};
    const statusLabels={pending:'À travailler',in_progress:'En cours',verified:'Correction vérifiée',not_achieved:'À reprendre'};
    return '<article class="journey-event journey-correction"><span class="journey-marker">✓</span><div class="journey-event-body"><div class="journal-date">'+date+' · Suivi vidéo</div><h3>'+escapeHtml(correction.exercise_name||correction.coach_instruction||'Correction technique')+'</h3><p>'+escapeHtml(row.coach_observation||correction.observation||'Point de correction suivi sur le terrain')+'</p><small>'+statusLabels[row.status]+'</small></div></article>';
  }).join('');
  const privateNotes=sessions.filter(s=>s.coach_private_notes?.trim()).map(s=>'<article class="journal-card"><div class="journal-date">'+formatDate(s.session_date,{day:'2-digit',month:'long',year:'numeric'})+' · '+escapeHtml(s.theme||'Séance de tennis')+'</div><p>'+escapeHtml(s.coach_private_notes)+'</p></article>').join('');
  showDialog(progressionCardMarkup+playerMindmapMarkup(player,playerGoals,averageLatest,reports.length,challenge,achievements)+'<section class="profile-hero-stats"><div><span>ÂGE</span><strong>'+playerAge+'</strong></div><div><span>SÉANCES</span><strong>'+sessions.length+'</strong></div><div><span>BILANS</span><strong>'+reports.length+'</strong></div><div><span>TEMPS DE JEU</span><strong>'+Math.floor(totalMinutes/60)+' h '+(totalMinutes%60)+' min</strong></div></section>'+
  '<section class="sheet-section session-intelligence-cta"><div><p class="eyebrow">COACH IN INTELLIGENCE</p><h3>Préparer la prochaine séance</h3><p class="tiny muted">Construire une séance à partir des derniers bilans et des exercices de ta bibliothèque.</p></div><button class="btn primary" data-personalized-session="'+playerId+'">✦ Générer une séance personnalisée</button></section>'+adaptiveProgramMarkup+'<section class="sheet-section player-personal-info"><div class="section-heading"><div><p class="eyebrow">IDENTITÉ SPORTIVE</p><h3>Informations du joueur</h3></div></div><div class="profile-info-grid"><div><small>Naissance</small><strong>'+(player.birth_date?formatDate(player.birth_date):'Non renseignée')+'</strong></div><div><small>Classement FFT</small><strong>'+escapeHtml(playerGoals.fft_ranking||player.fft_ranking||'Non renseigné')+'</strong></div><div><small>Catégorie d’âge</small><strong>'+escapeHtml(player.age_category||'Non renseignée')+'</strong></div><div><small>Profil</small><strong>'+escapeHtml(player.player_type||'Loisir')+'</strong></div><div class="span-2"><small>E-mail</small><strong>'+escapeHtml(player.email||'Non renseigné')+'</strong></div></div></section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">PROJET DU JOUEUR</p><h3>Ses objectifs et motivations</h3></div></div><div class="profile-info-grid"><div class="span-2"><small>Objectif principal</small><strong>'+escapeHtml(playerGoals.objective||'Non renseigné')+'</strong></div><div><small>Motivation</small><strong>'+escapeHtml(playerGoals.motivation||'Non renseignée')+'</strong></div><div><small>Points forts identifiés par le joueur</small><strong>'+escapeHtml(playerGoals.strengths||'Non renseignés')+'</strong></div><div class="span-2"><small>Prochain axe de travail</small><strong>'+escapeHtml(playerGoals.focus||'Non renseigné')+'</strong></div></div></section>'+'<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">COLLABORATION MULTI-COACHS</p><h3>Accès partagés</h3></div><span class="tag">'+shares.length+'</span></div><p class="tiny muted">Chaque coach invité possède son propre planning, ses bilans, ses défis et ses notes confidentielles.</p><div class="list-stack">'+sharesMarkup+'</div></section>'+
  '<section class="sheet-section performance-report-section"><div class="performance-report-heading"><div><p class="eyebrow">BILAN DE PERFORMANCE · '+(latest?formatDate(latest.evaluated_at||latest.created_at,{day:'2-digit',month:'long',year:'numeric'}):'EN ATTENTE')+'</p><h3>Dernier bilan</h3><p class="tiny muted">Une lecture visuelle des quatre dimensions de son jeu.</p></div><span class="performance-report-pill">'+reports.length+' bilan(s)</span></div><div class="performance-report-hero"><div class="performance-average-ring" style="--score-progress:'+((averageLatest??0)/20*100)+'%"><div><strong>'+(averageLatest===null?'—':averageLatest.toFixed(1).replace('.',','))+'</strong><small>/ 20</small></div></div><div class="performance-report-hero-copy"><span>MOYENNE DU DERNIER BILAN</span><strong>'+(averageLatest===null?'Notes à renseigner':averageLatest>=15?'Très bon niveau observé':averageLatest>=12?'Des bases solides':averageLatest>=10?'Progression en construction':'Axes de travail prioritaires')+'</strong><p>'+(latest?.player_visible_comment?escapeHtml(latest.player_visible_comment):'Les observations et les notes des prochains bilans enrichiront cette synthèse.')+'</p></div></div><div class="performance-report-grid"><article class="performance-radar-panel"><div class="performance-panel-heading"><span>01</span><div><b>Radar des compétences</b><small>Équilibre des secteurs · dernier bilan</small></div></div>'+radar+'</article><article class="performance-sectors-panel"><div class="performance-panel-heading"><span>02</span><div><b>Notes par secteur</b><small>Résultats sur 20</small></div></div><div class="profile-sector-list">'+sectorCards+'</div></article></div><div class="performance-observation-panel"><div class="performance-panel-heading"><span>03</span><div><b>Répartition des observations</b><small>Critères relevés dans les bilans</small></div></div><div class="criterion-donut-row">'+(totalCriteria?'<div class="donut-chart" role="img" aria-label="'+positive+' réussites et '+improvement+' points à améliorer" style="background:conic-gradient(#66e0ad 0deg '+positiveAngle+'deg,#ffb36e '+positiveAngle+'deg 360deg)"><div><strong>'+totalCriteria+'</strong><small>observations</small></div></div><div class="chart-legend"><span><i class="legend-dot positive"></i><b>'+positive+'</b> réussites</span><span><i class="legend-dot improvement"></i><b>'+improvement+'</b> axes de travail</span></div>':'<p class="chart-empty">Les critères apparaîtront après les premiers bilans détaillés.</p>')+'</div></div></section>'+
  shotStatsMarkup+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">POINTS D’APPUI</p><h3>Forces récurrentes</h3></div></div>'+criterionList(strengths,'strength')+'</section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">AXES DE PROGRESSION</p><h3>Points à travailler</h3></div></div>'+criterionList(priorities,'improvement')+'</section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">OBJECTIF PERSONNALISÉ</p><h3>Prochain objectif</h3></div></div>'+nextObjectiveMarkup+'</section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">BADGES DE PROGRESSION</p><h3>Réussites débloquées</h3></div><span class="tag">'+achievements.length+'</span></div><div class="achievement-grid">'+(achievements.map(a=>'<div class="achievement-card"><span class="achievement-symbol">✦</span><strong>'+escapeHtml(a.criterion)+'</strong><small>Débloquée le '+formatDate(a.unlocked_at,{day:'2-digit',month:'short',year:'numeric'})+'</small></div>').join('')||'<p class="muted">Aucune réussite débloquée pour le moment.</p>')+'</div></section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">VUE D’ENSEMBLE</p><h3>Thèmes travaillés</h3></div></div>'+(themeSummary||'<p class="muted">Aucun critère détaillé enregistré.</p>')+'</section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">CHRONOLOGIE COMPLÈTE</p><h3>Parcours du joueur</h3></div><span class="tag">'+journeyEvents.length+' événement(s)</span></div><p class="tiny muted">Séances, bilans, réussites, défis et suivis vidéo réunis dans l’ordre chronologique.</p><div class="journey-timeline profile-journey-timeline">'+(journeyMarkup||'<p class="muted">Le parcours apparaîtra au fil des séances et des bilans.</p>')+'</div></section>'+  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">JOURNAL SPORTIF</p><h3>Historique des bilans</h3></div><span class="tag">'+reports.length+'</span></div>'+(historyReports||'<p class="muted">Aucun bilan enregistré.</p>')+'</section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">TRAVAIL SUR LE COURT</p><h3>Historique des séances</h3></div><span class="tag">'+sessions.length+'</span></div>'+(historySessions||'<p class="muted">Aucune séance.</p>')+'</section>'+
  '<section class="sheet-section"><div class="section-heading"><div><p class="eyebrow">ESPACE CONFIDENTIEL</p><h3>Notes privées du coach</h3></div><span class="tag">Privé</span></div>'+(privateNotes||'<p class="muted">Aucune note privée enregistrée.</p>')+'</section>');
  const dialogContent=$('#dialog-content');
  if(dialogContent&&!dialogContent.querySelector('[data-player-sheet-back]')){
    const back=document.createElement('button');
    back.type='button';back.className='btn subtle player-sheet-back';back.dataset.playerSheetBack='true';back.textContent='← Retour aux joueurs';
    back.addEventListener('click',()=>closeDialog());
    dialogContent.prepend(back);
  }
  initializePlayerProfileTabs();
}

function challengeDialog(playerId, criterion, criterionId){
  const player=state.players.find(row=>row.id===playerId); if(!player)return;
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">DÉFI PERSONNALISÉ</p><h2>${escapeHtml(player.first_name)} ${escapeHtml(player.last_name)}</h2></div><button class="btn icon-btn" data-close>✕</button></div><form id="challenge-form" class="form-grid"><input type="hidden" name="player_id" value="${playerId}"><input type="hidden" name="criterion" value="${escapeHtml(criterion)}"><input type="hidden" name="criterion_id" value="${escapeHtml(criterionId||'')}"><label class="span-2">Critère prioritaire<input value="${escapeHtml(criterion)}" disabled></label><label class="span-2">Objectif concret et mesurable<textarea name="objective" rows="3" required placeholder="Ex. Réussir 8 retours sur 10 dans la zone ciblée"></textarea></label><label>Opérateur<select name="comparison_operator"><option value="gte">Atteindre ou dépasser</option><option value="lte">Être inférieur ou égal</option><option value="eq">Atteindre exactement</option></select></label><label>Valeur cible numérique<input type="number" name="target_value" step="0.1" required placeholder="Ex. 8"></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">Créer le défi</button></div></form>`);
}
async function inviteCoachDialog(){
 showDialog(`<div class="dialog-head"><div><p class="eyebrow">PARRAINAGE COACH</p><h2>Ton lien Coach In</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="muted">Cette adresse reste toujours la même. Son code d’invitation est renouvelé automatiquement tous les 14 jours. Chaque code ne peut servir qu’une seule fois.</p><p class="muted">Préparation de ton lien sécurisé…</p>`);
 try{
  const {data,error}=await supabase.rpc('create_coach_referral_invite');
  if(error)throw error;
  const linkId=typeof data==='string'?data:data?.link_id;
  if(!linkId)throw new Error('Le lien de parrainage n’a pas pu être généré.');
  const url=new URL('/invitation/'+encodeURIComponent(linkId),window.location.origin);
  $('#dialog-content').innerHTML=`<div class="dialog-head"><div><p class="eyebrow">PARRAINAGE COACH</p><h2>Ton lien permanent est prêt</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="muted">Partage toujours cette même adresse. Coach In renouvelle le code en arrière-plan tous les 14 jours, sans changer ton lien.</p><label class="stack">Lien personnel<input id="coach-referral-link" type="text" readonly value="${escapeHtml(url.toString())}"></label><div class="dialog-actions"><button type="button" class="btn subtle" data-close>Fermer</button><button type="button" class="btn primary" id="copy-coach-referral-link">Copier le lien</button></div>`;
  $('#copy-coach-referral-link').addEventListener('click',async()=>{const field=$('#coach-referral-link');try{await navigator.clipboard.writeText(field.value);toast('Lien permanent copié.');}catch(_){field.select();document.execCommand('copy');toast('Lien sélectionné : copie-le.');}});
 }catch(error){$('#dialog-content').innerHTML=`<div class="dialog-head"><div><p class="eyebrow">PARRAINAGE COACH</p><h2>Impossible de créer le lien</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="feedback">${escapeHtml(error.message||'Erreur lors de la création du lien.')}</p><div class="dialog-actions"><button class="btn subtle" data-close>Fermer</button></div>`;}
}
async function setCoachState(action,id){try{const {error}=await supabase.functions.invoke('manage-coaches',{body:{action,coach_id:id}});if(error)throw error;toast(action==='archive'?'Compte coach suspendu.':'Compte coach réactivé.');await refreshAndRender();}catch(e){toast(e.message||'Action impossible.','error');}}

function availabilityDialog(row=null){
  const editing=Boolean(row?.id);
  const options=[['1','Lundi'],['2','Mardi'],['3','Mercredi'],['4','Jeudi'],['5','Vendredi'],['6','Samedi'],['7','Dimanche · planning uniquement']].map(([value,label])=>'<option value="'+value+'" '+(Number(row?.weekday)===Number(value)?'selected':'')+'>'+label+'</option>').join('');
  const courts=['<option value="" '+(!row?.court_number?'selected':'')+'>Tous les terrains</option>',...[1,2,3,4].map(n=>'<option value="'+n+'" '+(Number(row?.court_number)===n?'selected':'')+'>Terrain '+n+'</option>')].join('');
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">DISPONIBILITÉS</p><h2>${editing?'Modifier ma disponibilité':'Ajouter une plage réservable'}</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="muted">Les créneaux du lundi au samedi peuvent être réservés par les joueurs. Le dimanche sert uniquement à organiser ton planning coach : aucune demande joueur n’est possible. Les cours collectifs gardent toujours la priorité.</p><form id="availability-form" class="form-grid"><input type="hidden" name="availability_id" value="${editing?escapeHtml(row.id):''}"><label>Jour<select name="weekday" required><option value="" ${editing?'':'selected'} disabled>Choisir un jour</option>${options}</select></label><label>Terrain<select name="court_number">${courts}</select></label><label>Début<input type="time" name="start_time" min="08:00" max="21:30" step="1800" required value="${editing?String(row.start_time).slice(0,5):'08:00'}"></label><label>Fin<input type="time" name="end_time" min="08:30" max="${editing&&[6,7].includes(Number(row.weekday))?'20:00':'22:00'}" step="1800" required value="${editing?String(row.end_time).slice(0,5):'16:00'}"></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary" type="submit">${editing?'Enregistrer les modifications':'Publier la disponibilité'}</button></div></form>`);
}
async function deleteAvailability(id){try{const check=validateWeeklyAvailabilityChange({coachId:state.user.id,editingId:id,existingAvailability:state.weeklyAvailability||[],bookingRequests:state.bookingRequests||[]});if(!check.valid)throw new Error(check.errors.join(' '));await dataService.deleteAvailability(id,state.user.id);toast('Disponibilité supprimée.');await refreshAndRender();}catch(e){toast(e.message||'Suppression impossible.','error');}}
async function deleteUnavailability(id){try{await dataService.deleteUnavailability(id,state.user.id);toast('Créneau débloqué.');await refreshAndRender();}catch(e){toast(e.message||'Impossible de débloquer ce créneau.','error');}}

function playerCardDialog(playerId,saveSuccess=false){
  const player=state.players.find(row=>row.id===playerId);if(!player)return;
  const details=state.playerProfileDetailsById?.[playerId]||{};
  const reports=(state.evaluations||[]).filter(row=>row.player_id===playerId);
  const playerSessions=(state.sessions||[]).filter(row=>row.player_id===playerId);
  const playerAchievements=(state.achievements||[]).filter(row=>row.player_id===playerId);
  const card=playerGameCardMarkup(player,reports,playerSessions,playerAchievements,state.playerCardSettings?.[playerId]||{},{allowPhotoUpload:true,profileDetails:details});
  const rankingOptions='<option value="">Choisir un classement</option>'+FFT_RANKINGS.map(item=>'<option value="'+escapeHtml(item.value)+'" '+((player.fft_ranking||details.fft_ranking||'')===item.value?'selected':'')+'>'+escapeHtml(item.label)+'</option>').join('');
  const strokes=['','Coup droit','Revers','Service','Volée de coup droit','Volée de revers','Smash'];
  const strokeOptions=strokes.map(value=>'<option value="'+escapeHtml(value)+'" '+((details.favorite_stroke||'')===value?'selected':'')+'>'+(value?escapeHtml(value):'Choisir un coup favori')+'</option>').join('');
  const ageCategories=['8 ans et moins','9 ans','10 ans','11 ans','12 ans','13/14 ans','15/16 ans','17/18 ans','Seniors','+35 ans','+40 ans','+45 ans','+50 ans','+55 ans','+60 ans','+65 ans','+70 ans','+75 ans','+80 ans','+85 ans'];
  const ageOptions=['',...ageCategories].map(value=>'<option value="'+escapeHtml(value)+'" '+((player.age_category||'')===value?'selected':'')+'>'+(value?escapeHtml(value):'Choisir une catégorie')+'</option>').join('');
  showDialog(card+'<section class="panel player-card-editor"><div class="dialog-head"><div><p class="eyebrow">FICHE JOUEUR · CARTE ÉVOLUTIVE</p><h2>Fiche du joueur</h2><p class="tiny muted">Toutes les informations de cette fiche mettent à jour la carte du joueur.</p></div><button class="btn icon-btn" data-close>✕</button></div><form id="coach-player-card-form" class="form-grid"><input type="hidden" name="player_id" value="'+escapeHtml(playerId)+'"><input type="hidden" name="player_color" value="'+escapeHtml(player.player_color||'')+'"><label>Prénom<input name="first_name" required maxlength="80" value="'+escapeHtml(player.first_name||'')+'" placeholder="Prénom"></label><label>Nom<input name="last_name" required maxlength="80" value="'+escapeHtml(player.last_name||'')+'" placeholder="Nom"></label><label>Date de naissance<input type="date" name="birth_date" value="'+escapeHtml(player.birth_date||'')+'"></label><label>Catégorie<select name="age_category">'+ageOptions+'</select></label><label>Classement FFT<select name="fft_ranking">'+rankingOptions+'</select></label><label>Coup favori<select name="favorite_stroke">'+strokeOptions+'</select></label><label class="span-2">Profil du joueur<select name="player_type"><option value="Loisir" '+((player.player_type||'Loisir')==='Loisir'?'selected':'')+'>Loisir</option><option value="Compétition" '+(player.player_type==='Compétition'?'selected':'')+'>Compétition</option></select></label><label class="span-2">Ambition du joueur<input name="ambition" maxlength="160" value="'+escapeHtml(details.ambition||'')+'" placeholder="Ex. : progresser en compétition…"></label><p data-card-save-feedback aria-live="polite" '+(saveSuccess?'class="feedback feedback-success span-2" role="status">✓ Enregistrement valide : la fiche du joueur a bien été sauvegardée.':'class="feedback span-2" hidden>')+'</p><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button type="submit" class="btn primary">Enregistrer la fiche</button></div></form></section><section class="panel player-card-rules"><div class="dialog-head"><div><p class="eyebrow">ÉVOLUTION AUTOMATIQUE</p><h2>Les paliers de progression</h2></div></div><div class="player-card-tier-rules"><div><b>Bronze</b><span>NC à 30/2</span></div><div><b>Argent</b><span>30/1 à 15/4</span></div><div><b>Or</b><span>15/3 à 15/1</span></div><div><b>Platine</b><span>15 et mieux</span></div></div><p class="muted tiny">Le classement FFT détermine automatiquement le palier et l’apparence. Les bilans et suivis individuels d’Axel et Margaux restent indépendants.</p></section>');
  const editorForm=$('#coach-player-card-form');
  editorForm?.addEventListener('submit',async event=>{
    event.preventDefault();
    event.stopPropagation();
    if(editorForm.dataset.saving==='true')return;
    if(state.profile?.role!=='coach'){
      const message='Seul un coach associé à ce joueur peut modifier sa carte.';
      const feedback=editorForm.querySelector('[data-card-save-feedback]');
      if(feedback)feedback.textContent=message;
      toast(message,'error');
      return;
    }
    const values=Object.fromEntries(new FormData(editorForm).entries());
    const targetPlayerId=String(values.player_id||'');
    if(targetPlayerId!==playerId||!state.players.some(row=>row.id===targetPlayerId)){
      const message='Joueur introuvable dans ton effectif. Actualise la page puis réessaie.';
      const feedback=editorForm.querySelector('[data-card-save-feedback]');
      if(feedback)feedback.textContent=message;
      toast(message,'error');
      return;
    }
    const submit=editorForm.querySelector('button[type="submit"]');
    const feedback=editorForm.querySelector('[data-card-save-feedback]');
    editorForm.dataset.saving='true';
    if(submit){submit.disabled=true;submit.textContent='Enregistrement…';}
    if(feedback)feedback.textContent='Enregistrement de la carte en cours…';
    try{
      const profileChanges={
        first_name:String(values.first_name||'').trim(),
        last_name:String(values.last_name||'').trim(),
        birth_date:String(values.birth_date||'').trim()||null,
        age_category:String(values.age_category||'').trim()||null,
        player_type:String(values.player_type||'Loisir').trim(),
        player_color:String(values.player_color||'').trim()
      };
      if(!profileChanges.first_name||!profileChanges.last_name)throw new Error('Renseigne le prénom et le nom du joueur.');
      if(!profileChanges.player_color)throw new Error('La couleur de la carte est manquante. Actualise la page puis réessaie.');
      const savedProfile=await dataService.updatePlayer(targetPlayerId,{...profileChanges,fft_ranking:String(values.fft_ranking||'').trim()});
      const {data,error}=await supabase.rpc('update_linked_player_card_details',{
        p_player_id:targetPlayerId,
        p_fft_ranking:String(values.fft_ranking||'').trim(),
        p_favorite_stroke:String(values.favorite_stroke||'').trim(),
        p_ambition:String(values.ambition||'').trim()
      });
      if(error)throw error;
      const updated=Array.isArray(data)?data[0]:data;
      if(!updated||updated.player_id!==targetPlayerId)throw new Error('La base de données n’a pas confirmé la mise à jour de cette carte.');
      const [profileResult,detailsResult]=await Promise.all([
        supabase.from('profiles').select('id,first_name,last_name,birth_date,age_category,player_type,player_color,fft_ranking').eq('id',targetPlayerId).eq('role','player').single(),
        supabase.from('player_profile_details').select('*').eq('player_id',targetPlayerId).single()
      ]);
      if(profileResult.error)throw profileResult.error;
      if(detailsResult.error)throw detailsResult.error;
      const persistedRanking=String(profileResult.data?.fft_ranking||'').trim();
      const requestedRanking=String(values.fft_ranking||'').trim();
      if(persistedRanking!==requestedRanking||String(detailsResult.data?.fft_ranking||'').trim()!==requestedRanking)throw new Error('Le classement sélectionné n’a pas été confirmé par les deux fiches du joueur. Actualise puis réessaie.');
      state.playerProfileDetailsById={...(state.playerProfileDetailsById||{}),[targetPlayerId]:detailsResult.data};
      state.players=state.players.map(row=>row.id===targetPlayerId?{...row,...savedProfile,...profileResult.data}:row);
      toast('Fiche joueur enregistrée. La carte a été actualisée.');
      render('players');
      playerCardDialog(targetPlayerId,true);
    }catch(error){
      console.error('Coach In · sauvegarde carte joueur',error);
      const message=error?.message||error?.details||'Impossible d’enregistrer la carte joueur. Réessaie.';
      if(feedback)feedback.textContent='Échec de l’enregistrement : '+message;
      toast(message,'error');
      editorForm.dataset.saving='false';
      if(submit){submit.disabled=false;submit.textContent='Réessayer l’enregistrement';}
    }
  });
}
function groupSeriesDialog(seriesId='',seriesIds=[],totalCourtCount=null){
  const ids=[...new Set((seriesIds.length?seriesIds:[seriesId]).filter(Boolean))];
  const series=state.groupSeries.find(x=>x.id===ids[0])||{};
  const editing=ids.length>0;
  const grouped=ids.length>1;
  const selectedCourtCount=grouped?Number(totalCourtCount)||null:(series.court_count==null?(editing?'':1):Number(series.court_count));
  const displayTitle=String(series.title||'').replace(/\s*[·–-]\s*Terrain\s*\d+\s*$/i,'').trim();
  const courtField=grouped
    ? `<label>Terrains utilisés<input value="${selectedCourtCount?selectedCourtCount+' terrains':'Non renseignés'} · ${ids.length} lignes regroupées" disabled></label><input type="hidden" name="court_count" value="${series.court_count??''}">`
    : `<label>Nombre de terrains utilisés<select name="court_count" required><option value="" ${selectedCourtCount===''?'selected':'disabled'}>Choisir</option>${[1,2,3,4].map(n=>`<option value="${n}" ${selectedCourtCount===n?'selected':''}>${n} terrain${n>1?'s':''}</option>`).join('')}</select></label>`;
  const coachType=currentCoachScheduleType();
  const scheduleFields=coachType==='coach_b'?(()=>{
    const days=['','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
    const slots=COACH_B_GROUP_BLOCKS;
    const selectedIndex=slots.findIndex(row=>row.audience===(series.audience||'adultes')
      &&row.weekday===Number(series.weekday||1)
      &&row.start===String(series.start_time||'').slice(0,5)
      &&row.end===String(series.end_time||'').slice(0,5));
    const activeIndex=selectedIndex>=0?selectedIndex:0;
    const selected=slots[activeIndex];
    const options=slots.map((row,index)=>'<option value="'+index+'" '+(index===activeIndex?'selected':'')+'>'+days[row.weekday]+' · '+(row.audience==='adultes'?'Adultes':'Enfants')+' · '+row.start+'–'+row.end+'</option>').join('');
    return '<label class="span-2">'+(editing?'Créneau officiel Coach B (verrouillé)':'Créneau officiel Coach B')+'<select name="coach_b_slot" required '+(editing?'disabled':'')+'>'+options+'</select></label>'
      +'<input type="hidden" name="audience" value="'+selected.audience+'">'
      +'<input type="hidden" name="weekday" value="'+selected.weekday+'">'
      +'<input type="hidden" name="start_time" value="'+selected.start+'">'
      +'<input type="hidden" name="end_time" value="'+selected.end+'">';
  })():('<input type="hidden" name="audience" value="'+(series.audience||'adultes')+'" '+(editing?'':'disabled')+'><label>Public<select name="'+(editing?'audience_display':'audience')+'" '+(editing?'disabled':'')+'><option value="adultes" '+(series.audience==='adultes'?'selected':'')+'>Adultes · objectif 28</option><option value="enfants" '+(series.audience==='enfants'?'selected':'')+'>Enfants · objectif 30</option></select></label><input type="hidden" name="weekday" value="'+(series.weekday||1)+'" '+(editing?'':'disabled')+'><label>Jour<select name="'+(editing?'weekday_display':'weekday')+'" '+(editing?'disabled':'')+'><option value="1" '+(Number(series.weekday)===1?'selected':'')+'>Lundi</option><option value="2" '+(Number(series.weekday)===2?'selected':'')+'>Mardi</option><option value="3" '+(Number(series.weekday)===3?'selected':'')+'>Mercredi</option><option value="4" '+(Number(series.weekday)===4?'selected':'')+'>Jeudi</option><option value="5" '+(Number(series.weekday)===5?'selected':'')+'>Vendredi</option><option value="6" '+(Number(series.weekday)===6?'selected':'')+'>Samedi</option></select></label><label>Début<input name="start_time" type="time" required value="'+(series.start_time||'')+'"></label><label>Fin<input name="end_time" type="time" required value="'+(series.end_time||'')+'"></label>');
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">PARAMÉTRAGE ANNUEL</p><h2>${editing?'Modifier le créneau annuel':'Ajouter un créneau collectif'}</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="muted">Les compteurs regroupent les terrains d’un même cours. Les modifications d’un créneau regroupé sont appliquées à ses lignes associées sans multiplier le nombre de séances.</p><form id="group-series-form" class="form-grid" novalidate><input type="hidden" name="id" value="${ids[0]||''}"><input type="hidden" name="series_ids" value="${ids.join(',')}"><label class="span-2">Nom du créneau<input name="title" required value="${escapeHtml(displayTitle)}" placeholder="Ex. Cours adultes débutants"></label>${scheduleFields}${courtField}<label>Objectif annuel<input name="target_sessions" type="number" min="1" value="${series.target_sessions||28}" required></label><label class="span-2">Thème / précision<input name="theme" value="${escapeHtml(series.theme||'')}" placeholder="Facultatif"></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary" type="submit">${editing?'Enregistrer le créneau':'Créer le compteur'}</button></div></form>`);
}

document.addEventListener('change',event=>{
  const select=event.target?.closest?.('#group-series-form [name="coach_b_slot"]');
  if(!select)return;
  const slot=COACH_B_GROUP_BLOCKS[Number(select.value)];
  const form=select.form;
  if(!slot||!form)return;
  form.elements.namedItem('audience').value=slot.audience;
  form.elements.namedItem('weekday').value=String(slot.weekday);
  form.elements.namedItem('start_time').value=slot.start;
  form.elements.namedItem('end_time').value=slot.end;
});

function groupSessionDialog(sessionId=''){
  const session=state.groupSessions.find(x=>x.id===sessionId)||{}; const editing=Boolean(sessionId); const selectedCourtCount=session.court_count==null?(editing?'':1):Number(session.court_count);
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">COURS COLLECTIF</p><h2>${editing?'Modifier ce cours':'Ajouter un cours collectif'}</h2></div><button class="btn icon-btn" data-close>✕</button></div><form id="group-session-form" class="form-grid"><input type="hidden" name="id" value="${sessionId}"><label class="span-2">Intitulé<input name="title" required value="${escapeHtml(session.title||'')}" placeholder="Ex. Entraînement adultes"></label><label>Date<input name="session_date" type="date" required value="${session.session_date||toLocalISO(new Date())}"></label><label>Public<select name="audience"><option value="adultes" ${session.audience==='adultes'?'selected':''}>Adultes</option><option value="enfants" ${session.audience==='enfants'?'selected':''}>Enfants</option></select></label><label>Début<input name="start_time" type="time" required value="${session.start_time||'18:00'}"></label><label>Fin<input name="end_time" type="time" required value="${session.end_time||'19:30'}"></label><label>Nombre de terrains utilisés<select name="court_count" required><option value="" ${selectedCourtCount===''?'selected':'disabled'}>Choisir</option>${[1,2,3,4].map(n=>`<option value="${n}" ${selectedCourtCount===n?'selected':''}>${n} terrain${n>1?'s':''}</option>`).join('')}</select></label><label>Thème<input name="theme" value="${escapeHtml(session.theme||'')}"></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">${editing?'Enregistrer les modifications':'Enregistrer'}</button></div></form>`);
}
function updateBookingDialogAvailability(form, preferredDuration=null, preferredCourt=null){
  if(!form||form.getAttribute('id')!=='booking-form')return;
  const coachId=form.elements.coach_id?.value||'';
  const date=form.elements.date?.value||'';
  const time=form.elements.time?.value||'';
  const previousCourt=Number(preferredCourt??form.elements.court?.value);
  const previousDuration=Number(preferredDuration??form.querySelector('input[name="duration"]:checked')?.value);
  const dateAllowed=!date||isPrivateLessonDateAllowed(date,{allowSchoolHolidays:true});
  const capacityReady=state.supportsCourtCapacity===true||state.supportsOtherCoachOccupancy===true;
  const options=dateAllowed&&capacityReady?getAvailableBookingOptions({
    coachId,
    date,
    time,
    weeklyAvailability:state.weeklyAvailability||[],
    occupancy:[...(state.sharedCourtOccupancy||[]),...(state.playerOtherCoachOccupancy||[])],
    playerBookings:state.bookingRequests||[],
    playerSessions:state.sessions||[],
    unavailability:state.playerUnavailability||[],
    clubCourtCapacity:state.clubCourtCapacity||[],
    capacitySupported:state.supportsCourtCapacity===true
  }):{courts:[],durationsByCourt:{}};
  const courtSelect=form.elements.court;
  const courts=options.courts||[];
  courtSelect.innerHTML=courts.length
    ?courts.map(court=>'<option value="'+court+'">Terrain '+court+'</option>').join('')
    :'<option value="">Aucun terrain disponible</option>';
  courtSelect.disabled=!courts.length;
  const selectedCourt=courts.includes(previousCourt)?previousCourt:(courts[0]||null);
  if(selectedCourt!==null)courtSelect.value=String(selectedCourt);
  const durations=selectedCourt?(options.durationsByCourt[selectedCourt]||[]):[];
  const durationContainer=form.querySelector('[data-booking-duration-options]');
  const selectedDuration=durations.includes(previousDuration)?previousDuration:(durations[0]||null);
  durationContainer.innerHTML=durations.map(minutes=>'<label class="booking-duration-option '+(selectedDuration===minutes?'active':'')+'"><input type="radio" name="duration" value="'+minutes+'" '+(selectedDuration===minutes?'checked':'')+' required><span><strong>'+(minutes===60?'1 heure':minutes===90?'1 h 30':'2 heures')+'</strong></span></label>').join('');
  const feedback=form.querySelector('[data-booking-feedback]');
  if(!date||!time){
    feedback.textContent='Choisis une date et une heure pour afficher les terrains disponibles.';
    feedback.hidden=false;
  }else if(!dateAllowed){
    feedback.textContent='Les cours particuliers ne sont pas disponibles le dimanche ou les jours fériés (sauf le 8 mai).';
    feedback.hidden=false;
  }else if(!capacityReady){
    feedback.textContent='La disponibilité des terrains du club ne peut pas être vérifiée pour le moment. Réessaie plus tard.';
    feedback.hidden=false;
  }else if(!courts.length){
    feedback.textContent='Aucun terrain n’est disponible pour ce coach à cette date et à cette heure. Choisis un autre créneau.';
    feedback.hidden=false;
  }else if(!durations.length){
    feedback.textContent='Aucune durée de cours ne reste disponible sur ce terrain. Choisis un autre terrain ou un autre horaire.';
    feedback.hidden=false;
  }else{
    feedback.textContent='';
    feedback.hidden=true;
  }
  const submit=form.querySelector('button[type="submit"]');
  if(submit)submit.disabled=!durations.length;
  const summary=form.querySelector('[data-booking-slot-summary]');
  if(summary){
    const dateLabel=date?new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'À choisir';
    summary.textContent=dateLabel+' · '+(time?time.replace(':','h'):'horaire à choisir');
  }
}
function bookingDialog(prefill={}){
  const coaches=state.playerCoaches||[];
  const requestedCoach=prefill.coachId?coaches.find(coach=>coach.id===prefill.coachId):null;
  if(prefill.coachId&&!requestedCoach){toast('Ce coach n’est plus associé à ton compte. Actualise les plannings puis réessaie.','error');return;}
  const selectedCoach=requestedCoach||coaches[0];
  const coachName=selectedCoach?([selectedCoach.first_name,selectedCoach.last_name].filter(Boolean).join(' ').trim()||'Ton coach'):'Aucun coach associé';
  const coachField=prefill.coachId
    ?'<input type="hidden" name="coach_id" value="'+escapeHtml(selectedCoach.id)+'"><label class="span-2">Coach sélectionné<input value="'+escapeHtml(coachName)+'" disabled><small class="form-hint">Coach automatiquement repris du planning consulté.</small></label>'
    :'<label class="span-2">Coach<select name="coach_id" required '+(coaches.length?'':'disabled')+'>'+coaches.map((coach,index)=>{const name=[coach.first_name,coach.last_name].filter(Boolean).join(' ').trim()||('Coach '+(index+1));return '<option value="'+escapeHtml(coach.id)+'" '+(selectedCoach?.id===coach.id?'selected':'')+'>'+escapeHtml(name)+'</option>';}).join('')+'</select></label>';
  const selectedDate=prefill.date?new Date(prefill.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'À choisir';
  showDialog('<div class="dialog-head"><div><p class="eyebrow">COURS PARTICULIER</p><h2>Demander ce créneau</h2></div><button class="btn icon-btn" data-close>✕</button></div><div class="booking-selected-slot"><span>CRÉNEAU SÉLECTIONNÉ</span><strong data-booking-slot-summary>'+selectedDate+' · '+(prefill.time?prefill.time.replace(':','h'):'horaire à choisir')+'</strong><small>Le coach est automatiquement sélectionné depuis son planning. Choisis ton terrain et la durée ; il confirmera la demande.</small></div><form id="booking-form" class="form-grid">'+coachField+'<label>Date<input name="date" type="date" required min="'+toLocalISO(new Date())+'" value="'+(prefill.date||'')+'"></label><label>Heure<input name="time" type="time" step="1800" required value="'+(prefill.time||'')+'"></label><fieldset class="booking-duration-field span-2"><legend>Choisis la durée de ton cours</legend><div class="booking-duration-options" data-booking-duration-options></div><p class="form-hint" data-booking-feedback role="status" aria-live="polite" hidden></p></fieldset><label>Terrain souhaité<select name="court" required disabled><option value="">Calcul des terrains disponibles…</option></select></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button type="submit" class="btn primary" disabled>Envoyer la demande</button></div></form>');
  updateBookingDialogAvailability($('#booking-form'),prefill.duration,prefill.court);
}
function sharePlayerDialog(playerId){
  const player=state.players.find(item=>item.id===playerId); if(!player)return;
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">DOSSIER PARTAGÉ</p><h2>Partager ${escapeHtml(player.first_name)} ${escapeHtml(player.last_name)}</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="muted">Le coach invité devra accepter. Après acceptation, il accédera à la fiche d’identité du joueur et créera son propre suivi. Tes séances, bilans et notes privées resteront visibles uniquement par toi.</p><form id="share-player-form" class="stack"><input type="hidden" name="player_id" value="${player.id}"><label>E-mail du coach<input type="email" name="coach_email" required placeholder="coach@email.fr"></label><div class="dialog-actions"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">Envoyer l’invitation</button></div></form>`);
}
function addPlayerDialog(){
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">EFFECTIF</p><h2>Associer un joueur</h2></div><button class="btn icon-btn" data-close>✕</button></div><p class="muted">Le joueur doit avoir créé et confirmé son compte avec cette adresse e-mail. Pour créer un compte à sa place, il faudra une fonction d’invitation sécurisée côté serveur.</p><form id="associate-form" class="stack"><label>E-mail du joueur<input type="email" name="email" required placeholder="joueur@email.fr"></label><div class="dialog-actions"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">Rechercher et associer</button></div></form>`);
}

function playerCardProfileDialog(){
  const details=state.playerProfileDetails||{};
  const strokes=['Coup droit','Revers','Service','Volée de coup droit','Volée de revers','Smash'];
  const strokeOptions=['',...strokes].map(value=>'<option value="'+escapeHtml(value)+'" '+((details.favorite_stroke||'')===value?'selected':'')+'>'+(value?escapeHtml(value):'Choisir mon coup favori')+'</option>').join('');
  showDialog('<div class="dialog-head"><div><p class="eyebrow">MA CARTE JOUEUR</p><h2>Mon coup favori</h2><p class="tiny muted">Tu peux choisir uniquement le coup favori affiché sur ta carte. La photo et le classement FFT sont gérés par ton coach.</p></div><button class="btn icon-btn" data-close>✕</button></div><form id="player-card-profile-form" class="form-grid"><label class="span-2">Mon coup favori<select name="favorite_stroke">'+strokeOptions+'</select></label><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div></form>');
}
function editPlayerDialog(id){
  const p=state.players.find(x=>x.id===id);if(!p)return;
  const usedColors=new Set(state.players.filter(row=>row.id!==id&&row.player_color).map(row=>row.player_color));
  const availableCount=PLAYER_COLORS.filter(color=>!usedColors.has(color)).length;
  const colorOptions=PLAYER_COLORS.map((color,index)=>{
    const used=usedColors.has(color),selected=p.player_color===color;
    return `<label class="player-color-option ${used?'is-used':''} ${selected?'is-selected':''}" title="${used?'Déjà attribuée':'Couleur '+(index+1)}">
      <input type="radio" name="player_color" value="${color}" ${selected?'checked':''} ${used?'disabled':''} required>
      <span style="--swatch:${color}"></span><small>${String(index+1).padStart(2,'0')}</small>
    </label>`;
  }).join('');
  const rankingOptions='<option value="">Choisir un classement</option>'+FFT_RANKINGS.map(item=>'<option value="'+escapeHtml(item.value)+'" '+((p.fft_ranking||'')===item.value?'selected':'')+'>'+escapeHtml(item.label)+'</option>').join('');
  const ageCategories=['8 ans et moins','9 ans','10 ans','11 ans','12 ans','13/14 ans','15/16 ans','17/18 ans','Seniors','+35 ans','+40 ans','+45 ans','+50 ans','+55 ans','+60 ans','+65 ans','+70 ans','+75 ans','+80 ans','+85 ans'];
  const ageOptions=['',...ageCategories].map(value=>`<option value="${escapeHtml(value)}" ${(p.age_category||'')===value?'selected':''}>${value?escapeHtml(value):'Choisir une catégorie'}</option>`).join('');
  showDialog(`<div class="dialog-head"><div><p class="eyebrow">FICHE JOUEUR</p><h2>${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)}</h2></div><button class="btn icon-btn" data-close>✕</button></div><form id="player-form" class="form-grid"><input type="hidden" name="id" value="${p.id}"><label>Prénom<input name="first_name" required value="${escapeHtml(p.first_name)}"></label><label>Nom<input name="last_name" required value="${escapeHtml(p.last_name)}"></label><label>Date de naissance<input type="date" name="birth_date" value="${p.birth_date||''}"></label><label>Classement FFT<select name="fft_ranking">${rankingOptions}</select></label><label>Catégorie d’âge<select name="age_category">${ageOptions}</select></label><label>Profil<select name="player_type"><option ${p.player_type==='Loisir'?'selected':''}>Loisir</option><option ${p.player_type==='Compétition'?'selected':''}>Compétition</option></select></label><section class="player-color-picker span-2"><div class="player-color-picker-head"><div><b>Couleur du joueur</b><small>Une couleur unique parmi les 50 disponibles.</small></div><strong>${availableCount}/50 libres</strong></div><div class="player-color-grid">${colorOptions}</div><small class="player-color-help">Les couleurs déjà utilisées par un autre joueur sont verrouillées.</small></section><div class="dialog-actions span-2"><button type="button" class="btn subtle" data-close>Annuler</button><button class="btn primary">Enregistrer la fiche</button></div></form>`);
}

$('#dialog-content').addEventListener('click',event=>{if(event.target.closest('[data-close]'))return closeDialog();const challenge=event.target.closest('[data-create-challenge]');if(challenge){event.preventDefault();return challengeDialog(challenge.dataset.createChallenge,challenge.dataset.criterion,challenge.dataset.criterionId);}});
$('#dialog-content').addEventListener('change',event=>{if(event.target.form?.getAttribute('id')==='group-series-form'&&event.target.form.dataset.submitting!=='true')event.target.form.dataset.creationRequestId='';if(['theme','level','exercise_one'].includes(event.target.name)&&event.target.form?.getAttribute('id')==='session-builder-form')updateSessionBuilderExerciseOptions();if(event.target.name==='audience' && event.target.form?.getAttribute('id')==='group-series-form'){const target=event.target.form.elements.target_sessions;const weekday=event.target.form.elements.weekday;if(target)target.value=event.target.value==='adultes'?28:30;if(weekday)weekday.value=event.target.value==='adultes'?'1':'3';}if(event.target.name==='birth_date'){ const category=event.target.form?.querySelector('[name=age_category]');if(category&&event.target.value)category.value=calculateAgeCategory(event.target.value, new Date().getFullYear());}if(event.target.matches('input[name=criterion]')){const row=event.target.closest('.criterion-measure-row');const measure=row?.querySelector('.criterion-measure');if(measure)measure.disabled=!event.target.checked;}});
$('#dialog-content').addEventListener('input',event=>{const form=event.target.form;if(form?.getAttribute('id')==='group-series-form'&&form.dataset.submitting!=='true')form.dataset.creationRequestId='';});
$('#dialog-content').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.target;const formId=form.getAttribute('id')||'';
  if(formId==='session-builder-form'){
    const button=form.querySelector('[data-generate-session]');
    if(button){button.disabled=true;button.textContent='Génération…';}
    try{
      const values=Object.fromEntries(new FormData(form));
      if(!values.player_id||!state.players.some(player=>player.id===values.player_id))throw new Error('Choisis un joueur de ton effectif avant de générer la séance.');
      if(!values.session_date||!values.session_time||![60,90,120].includes(Number(values.duration_minutes)))throw new Error('Vérifie la date, l’heure et la durée de la séance.');
      generatedSessionPlan=null;
      generateSessionPlan();
      if(!generatedSessionPlan)throw new Error('La séance n’a pas pu être générée. Vérifie les champs et réessaie.');
      toast('Séance générée. Vérifie son contenu puis clique sur « Utiliser cette séance » pour l’enregistrer.');
    }catch(error){console.error('Coach In · génération de séance',error);toast(error?.message||'La génération a échoué. Vérifie les informations et réessaie.','error');}
    finally{if(button){button.disabled=false;button.textContent='Générer la séance';}}
    return;
  }
  if(form.dataset.submitting==='true')return;
  form.dataset.submitting='true';
  const submitButtons=[...form.querySelectorAll('button[type="submit"],button:not([type])')];
  submitButtons.forEach(button=>{button.dataset.originalText=button.textContent;button.disabled=true;button.classList.remove('is-saved');button.classList.add('is-saving');button.textContent='Enregistrement…';});
  const values=Object.fromEntries(new FormData(form));
  try{
    if(formId==='session-review-form'){
      const session=state.sessions.find(row=>row.id===values.session_id);
      if(!session)throw new Error('Séance introuvable. Actualise la page.');
      const attempts=Number(values.attempts),successes=Number(values.successes),rating=Number(values.coach_rating);
      if(!Number.isInteger(attempts)||attempts<1||attempts>50||!Number.isInteger(successes)||successes<0||successes>attempts)throw new Error('Les réussites doivent être comprises entre 0 et le nombre de tentatives.');
      if(!Number.isInteger(rating)||rating<1||rating>10)throw new Error('Choisis une note entre 1 et 10.');
      const targetMatch=String(session.exercise_2||'').match(/(?:Critère de réussite|RÉUSSITE)\\s*[·:]\\s*([^\\n]+)/i);const review={objective:session.theme||'Séance',success_criterion:targetMatch?.[1]||'',successes,attempts,coach_rating:rating,observation:String(values.observation||'').trim(),next_adjustment:String(values.next_adjustment||'').trim(),reviewed_at:new Date().toISOString()};
      await dataService.saveSessionReview(session.id,state.user.id,review);
      const reviewLines=['Bilan de séance : '+successes+'/'+attempts+' réussites · Appréciation du coach : '+rating+'/10',review.observation?'Observations : '+review.observation:'',review.next_adjustment?'Prochaine étape : '+review.next_adjustment:''].filter(Boolean).join('\n');
      const marker='BILAN DE SÉANCE PARTAGÉ';
      const baseSummary=String(session.player_visible_summary||'').split('\n\n'+marker)[0].trim();
      const playerVisibleSummary=[baseSummary,marker,reviewLines].filter(Boolean).join('\n\n');
      const {error:shareError}=await supabase.from('training_sessions').update({player_visible_summary:playerVisibleSummary}).eq('id',session.id).eq('created_by',state.user.id);
      if(shareError){
        // Le bilan coach est déjà enregistré dans les notes privées. Ne pas
        // signaler un échec global ni pousser à recréer le même bilan.
        console.error('Coach In · partage du bilan de séance non effectué',shareError);
        toast('Bilan enregistré dans ton suivi coach, mais le partage au joueur a échoué. Rouvre ce bilan pour réessayer.');
      }else{
        toast('Bilan enregistré et partagé dans les séances du joueur. La prochaine séance sera adaptée à ces résultats.');
      }
    } else if(formId==='notification-preferences-form'){
      const preferences=Object.fromEntries(['booking_requests','booking_decisions','booking_changes','reminders_24h','messages','progress','session_changes'].map(key=>[key,form.elements[key].checked]));
      state.notificationPreferences=await notificationService.savePreferences(state.user.id,preferences);
      toast('Préférences de notifications enregistrées.');
    } else if(formId==='message-form'){
      const file=form.elements.attachment.files[0]||null;
      await dataService.sendMessage({coachId:state.profile.role==='coach'?state.user.id:values.coach_id,playerId:state.profile.role==='coach'?values.player_id:state.user.id,senderId:state.user.id,body:values.body.trim(),file});
      toast('Message envoyé.');
    } else if(formId==='invite-coach-form'){
      const {error}=await supabase.functions.invoke('manage-coaches',{body:{action:'invite',email:values.email,first_name:values.first_name,last_name:values.last_name}});if(error)throw error;toast('Invitation envoyée au coach.');
    } else if(formId==='availability-form'){
      const startMinutes=Number(values.start_time.slice(0,2))*60+Number(values.start_time.slice(3,5));
      const endMinutes=Number(values.end_time.slice(0,2))*60+Number(values.end_time.slice(3,5));
      const changes={weekday:Number(values.weekday),start_time:values.start_time,end_time:values.end_time,court_number:values.court_number?Number(values.court_number):null,season_start:getCoachSeason(new Date()).start,active:true};
      const check=validateWeeklyAvailabilityChange({coachId:state.user.id,candidate:changes,editingId:values.availability_id||null,existingAvailability:state.weeklyAvailability||[],bookingRequests:state.bookingRequests||[]});
      if(!check.valid)throw new Error(check.errors.join(' '));
      if(values.availability_id){await dataService.updateAvailability(values.availability_id,state.user.id,changes);toast('Disponibilité modifiée. Les changements sont enregistrés pour ton compte.');}
      else {await dataService.createAvailability({coach_id:state.user.id,...changes});toast('Disponibilité ajoutée. Les joueurs associés pourront demander ces créneaux.');}
    } else if(formId==='unavailability-form'){
      const check=validateOneOffCoachBlock({coachId:state.user.id,date:values.date,start_time:values.start_time,end_time:values.end_time,bookingRequests:state.bookingRequests||[],trainingSessions:state.sessions||[],groupSessions:state.groupSessions||[],unavailability:state.coachUnavailability||[]});
      if(!check.valid)throw new Error(check.errors.join(' '));
      const startsAt=new Date(values.date+'T'+values.start_time+':00');
      const endsAt=new Date(values.date+'T'+values.end_time+':00');
      await dataService.createUnavailability({starts_at:startsAt.toISOString(),ends_at:endsAt.toISOString(),private_reason:String(values.private_reason||'').trim()});
      toast('Créneau bloqué. Aucun joueur ne pourra le réserver.');
    } else if(formId==='player-card-form'){
      const playerId=values.player_id;
      const numeric=(value,label)=>{if(value==='')return null;const number=Number(value);if(!Number.isInteger(number)||number<0||number>100)throw new Error(label+' doit être compris entre 0 et 100.');return number;};
      const stats_override=Object.fromEntries(['tec','tac','phy','men'].map(key=>[key,numeric(values[key],key.toUpperCase())]).filter(([,value])=>value!==null));
      const settings=await dataService.savePlayerCardSettings(playerId,{tier:values.tier||null,overall_override:numeric(values.overall_override,'La note globale'),stats_override});
      state.playerCardSettings={...(state.playerCardSettings||{}),[playerId]:settings};
      toast('Carte évolutive enregistrée et partagée sur tous les comptes liés.');
    } else if(formId==='booking-form'){
      const feedback=form.querySelector('[data-booking-feedback]');
      const fail=message=>{if(feedback){feedback.textContent=message;feedback.hidden=false;}throw new Error(message);};
      const coachId=String(values.coach_id||'').trim();
      if(!coachId)fail('Choisis un coach avant d’envoyer ta demande.');
      if(!(state.playerCoaches||[]).some(coach=>coach.id===coachId))fail('Ce coach n’est pas associé à ton compte. Actualise la page ou contacte ton entraîneur.');
      if(!values.date||!values.time)fail('Choisis une date et une heure valides.');
      if(!isPrivateLessonDateAllowed(values.date,{allowSchoolHolidays:true}))fail('Les cours particuliers ne sont pas disponibles le dimanche ou les jours fériés (sauf le 8 mai).');
      if(![60,90,120].includes(Number(values.duration)))fail('Choisis une durée : 1 h, 1 h 30 ou 2 h.');
      if(![1,2,3,4].includes(Number(values.court)))fail('Choisis un terrain disponible.');
      if(feedback){feedback.textContent='';feedback.hidden=true;}
      await bookingService.request({coachId,date:values.date,time:values.time,duration:values.duration,court:values.court});
      toast('Demande envoyée. Elle est en attente de validation.');
    } else if(formId==='share-player-form'){
      await dataService.inviteCoachToPlayer(values.player_id,values.coach_email.trim().toLowerCase());toast('Invitation envoyée au coach. Le partage sera actif après son acceptation.');
    } else if(formId==='group-series-form'){
      if(!form.checkValidity()){
        const invalidField=form.querySelector(':invalid');
        invalidField?.focus();
        invalidField?.reportValidity?.();
        throw new Error('Complète tous les champs obligatoires, notamment le nombre de terrains, les horaires et le nom du cours.');
      }
      const weekday=Number(values.weekday), audience=values.audience;
      const coachType=currentCoachScheduleType();
       const allowed=coachType==='coach_b'
         ? (audience==='adultes'?[1,2,3,4,6]:[2,3,6])
         : (audience==='adultes'?[1,2,3,4,5]:[3,6]);
       if(!allowed.includes(weekday)) throw new Error('Ce jour ne correspond pas au public choisi pour ce coach.');
      if(values.end_time<=values.start_time) throw new Error('L’heure de fin doit être après l’heure de début.');
      const currentSeason=getCoachSeason(new Date());
      const seriesPayload={title:values.title.trim(),audience,weekday,start_time:values.start_time,end_time:values.end_time,court_number:null,court_count:Number(values.court_count),target_sessions:Number(values.target_sessions),theme:values.theme||''};
      const groupedIds=String(values.series_ids||values.id||'').split(',').filter(Boolean);
      if(groupedIds.length>1){
        const outcomes=[];
        for(const id of groupedIds){
          const existing=state.groupSeries.find(row=>row.id===id);
          try{
            outcomes.push(await dataService.updateGroupSeries(id,{
              ...seriesPayload,
              season_start:existing?.season_start||currentSeason.start,
              season_end:existing?.season_end||currentSeason.end,
              court_count:existing?.court_count??null
            },state.user.id));
          }catch(error){
            console.error('Coach In · mise à jour du créneau collectif',id,error);
            outcomes.push({seriesUpdated:false,futureSessionsUpdated:false});
          }
        }
        const summary=summarizeGroupSeriesUpdate(outcomes);
        if(summary.kind==='failure')throw new Error('Aucun créneau collectif n’a pu être enregistré.');
        toast(summary.message,summary.kind==='warning'?'error':undefined);
      }else if(values.id){
        const existing=state.groupSeries.find(row=>row.id===values.id);
        const outcome=await dataService.updateGroupSeries(values.id,{
          ...seriesPayload,
          season_start:existing?.season_start||currentSeason.start,
          season_end:existing?.season_end||currentSeason.end
        },state.user.id);
        const summary=summarizeGroupSeriesUpdate([outcome]);
        toast(summary.message,summary.kind==='warning'?'error':undefined);
      }else{
        const draftSeries={id:'draft-series',coach_id:state.user.id,...seriesPayload,season_start:currentSeason.start,season_end:currentSeason.end};
        const occurrences=buildSeriesOccurrences(draftSeries,{coachType});
        const today=toLocalISO(new Date());
        const futureOccurrences=occurrences.filter(row=>row.session_date>=today);
        const coachAvailable=futureOccurrences.filter(row=>!findScheduleConflict({
          session_date:row.session_date,
          session_time:row.start_time,
          duration_minutes:timeToMinutes(row.end_time)-timeToMinutes(row.start_time)
        }));
        const coachConflicts=futureOccurrences.length-coachAvailable.length;
        if(state.supportsCourtCapacity!==true)throw new Error('La capacité des terrains du club n’est pas vérifiable actuellement. Recharge le planning puis réessaie : aucune série n’a été créée.');
        const available=coachAvailable.filter(row=>hasGroupCourtCapacity(row,state.clubCourtCapacity,Number(seriesPayload.court_count)));
        const capacityConflicts=coachAvailable.length-available.length;
        const pastOccurrences=occurrences.length-futureOccurrences.length;
        if(!available.length)throw new Error('Aucune date future ne dispose à la fois du créneau coach et du nombre de terrains demandé. Vérifie les conflits et la capacité du club.');
        const requestId=form.dataset.creationRequestId||(form.dataset.creationRequestId=createRequestUuid());
        const creation=await dataService.createGroupSeriesWithSessions(
          {coach_id:state.user.id,...seriesPayload,season_start:currentSeason.start,season_end:currentSeason.end},
          available.map(row=>({...row,series_id:null,coach_id:state.user.id})),
          requestId
        );
        const createdSeries=creation.series;
        if(creation.savedCount!==available.length)throw new Error('Toutes les séances prévues n’ont pas été confirmées par la base de données.');
        await dataService.verifyGroupSeriesCreation(createdSeries.id,state.user.id,available.length);
        const skipped=[];
        if(coachConflicts)skipped.push(coachConflicts+' date(s) avec un autre cours ou une réservation du coach');
        if(capacityConflicts)skipped.push(capacityConflicts+' date(s) sans assez de terrains au club');
        if(pastOccurrences)skipped.push(pastOccurrences+' date(s) passée(s) non générée(s)');
        toast(available.length+' date(s) future(s) enregistrée(s) et vérifiée(s)'+(skipped.length?' · '+skipped.join(' · '):'')+'.');
      }
    } else if(formId==='group-session-form'){
      if(values.end_time<=values.start_time) throw new Error('L’heure de fin doit être après l’heure de début.');
      const currentSeason=getCoachSeason(new Date());
      if(values.session_date>=currentSeason.start&&values.session_date<=currentSeason.end&&!isTeachingDate(values.session_date,values.audience,{coachType:currentCoachScheduleType()})) throw new Error('Ce cours collectif ne peut pas être programmé ce jour : vérifie le jour autorisé, les vacances Zone B et les jours fériés.');
      if(values.session_date>=currentSeason.start&&values.session_date<=currentSeason.end&&!isWithinTeachingWindow(values.session_date,values.start_time,values.end_time,values.audience,currentCoachScheduleType())) throw new Error('Ce cours collectif ne respecte pas les horaires autorisés du coach.');
      const groupDuration=timeToMinutes(values.end_time)-timeToMinutes(values.start_time);
      const conflict=findScheduleConflict({session_date:values.session_date,session_time:values.start_time,duration_minutes:groupDuration,excludeGroupId:values.id});
      if(conflict)throw new Error('Ce créneau chevauche déjà '+conflict+'. Choisis un autre horaire.');
      const groupPayload={title:values.title.trim(),theme:values.theme||'',session_date:values.session_date,start_time:values.start_time,end_time:values.end_time,court_number:null,court_count:Number(values.court_count),audience:values.audience};
      if(values.id){await dataService.updateGroupSession(values.id,groupPayload,state.user.id);toast('Cours collectif modifié.');}
      else{await dataService.createGroupSession({coach_id:state.user.id,...groupPayload,status:'scheduled'});toast('Cours collectif ajouté au planning.');}
    } else if(formId==='session-form'){
      if(!state.players.some(player=>player.id===values.player_id))throw new Error('Choisis un joueur associé à ton compte coach.');
      if(!values.session_date||!values.session_time||![60,90,120].includes(Number(values.duration_minutes)))throw new Error('Vérifie le joueur, la date, l’heure et la durée du cours.');
      if(!isPrivateLessonDateAllowed(values.session_date)) throw new Error('Les cours particuliers sont suspendus pendant les vacances scolaires et les jours fériés (sauf le 8 mai).');
      const conflict=findScheduleConflict({session_date:values.session_date,session_time:values.session_time,duration_minutes:Number(values.duration_minutes),excludeSessionId:values.id||null});
      if(conflict)throw new Error('Ce créneau chevauche déjà '+conflict+'. Choisis un autre horaire.');
      const payload={...values,player_id:values.player_id,created_by:state.user.id,duration_minutes:Number(values.duration_minutes),court_number:Number(values.court_number),status:'Prévue'};
      if(values.id){
        const updatedSession=await dataService.updateSession(values.id,payload,state.user.id);
        toast(updatedSession.private_notes_saved===false?'Séance modifiée, mais la note privée n’a pas été enregistrée.':'Séance modifiée.',updatedSession.private_notes_saved===false?'error':undefined);
      }
      else if(values.repeat_session==='yes'){
        const dates=buildPrivateSessionOccurrences({startDate:values.session_date,endDate:values.repeat_until||GROUP_SEASON.end,frequency:values.repeat_frequency||'weekly'});
        if(dates.length>80)throw new Error('La répétition dépasse 80 séances. Raccourcis la période.');
        const validDates=dates.filter(date=>isPrivateLessonDateAllowed(date));
        const skippedRules=dates.length-validDates.length;
        const available=validDates.filter(date=>!findScheduleConflict({session_date:date,session_time:values.session_time,duration_minutes:Number(values.duration_minutes)}));
        const skippedConflicts=validDates.length-available.length;
        if(!available.length)throw new Error('Aucune date disponible dans cette répétition : tous les créneaux sont exclus par les règles du calendrier ou déjà occupés.');
        const recurrenceId=crypto.randomUUID();
        const createdSeries=await dataService.createSessionSeries(available.map(date=>({...payload,session_date:date,recurrence_group_id:recurrenceId})));
        const skipped=skippedRules+skippedConflicts;
        const noteWarning=createdSeries.private_notes_saved===false?' Attention : les séances sont créées, mais les notes privées n’ont pas été enregistrées. Ne relance pas la création.':'';
        const createdCount=createdSeries.sessions?.length??available.length;
        toast(createdCount+' séance(s) créée(s)'+(skipped?' · '+skipped+' date(s) ignorée(s) (indisponibilité ou conflit)':'')+'.'+noteWarning,createdSeries.private_notes_saved===false?'error':undefined);
      }else{
        const createdSession=await dataService.createSession(payload);
        toast(createdSession.private_notes_saved===false?'Séance créée, mais la note privée n’a pas été enregistrée. Ne relance pas la création.':'Séance enregistrée.',createdSession.private_notes_saved===false?'error':undefined);
      }
    } else if(formId==='evaluation-form'){
      const keys=['technical_score','tactical_score','physical_score','mental_score'];
      const scores=Object.fromEntries(keys.map(k=>[k,values[k]===''?null:Number(values[k])]));
      const selected=[...form.querySelectorAll('input[name=criterion]:checked')].map(input=>{
        const item=state.criteria.find(x=>x.id===input.value); if(!item)return null;
        const measured=form.elements[`measure_${item.id}`]?.value ?? '';
        return {criterion_id:item.id,main_theme:item.main_theme,subtheme:item.subtheme,criterion:item.criterion,criterion_type:item.criterion_type,measured_value:measured};
      }).filter(Boolean);
      if(selected.length && form.dataset.criteriaConfirmed!=='true') throw new Error('Valide ta sélection de critères avant d’enregistrer le bilan.');
      if(!hasEvaluationContent(scores,selected)) throw new Error('Renseigne au moins une note ou sélectionne un critère observé.');
      const savedEvaluation=await progressionService.saveEvaluation({playerId:values.player_id,coachId:state.user.id,scores,selectedCriteria:selected,sessionId:values.session_id||null,playerVisibleComment:values.player_visible_comment||'',notifyPlayer:true});
      toast(savedEvaluation.criteria_saved===false
        ? 'Bilan enregistré, mais les critères n’ont pas été associés. Ne recommence pas le bilan : il est déjà présent sur la fiche.'
        : (savedEvaluation.notification_sent===false
          ? 'Bilan enregistré, mais la notification n’a pas pu être envoyée. Tu peux réessayer depuis la fiche du joueur.'
          : (values.session_id?'Bilan enregistré et rattaché à la séance. Le joueur sera notifié.':'Bilan enregistré sur la fiche du joueur. Le joueur sera notifié.')),savedEvaluation.criteria_saved===false?'error':undefined);
      const returnToPlayerSheet=form.dataset.returnToPlayerSheet||values.player_id;
      closeDialog();
      try{
        await refreshAndRender();
        if(returnToPlayerSheet)playerSheetDialog(returnToPlayerSheet);
      }catch(refreshError){
        console.error('Coach In · actualisation après enregistrement du bilan',refreshError);
        toast('Le bilan est bien enregistré. Actualise la page pour voir la fiche à jour.','error');
      }
      return;
    } else if(formId==='library-form'){
      if(values.illustration_url && !/^https:\/\//i.test(values.illustration_url)) throw new Error('L’illustration doit utiliser une adresse HTTPS.');
      const payload={
        coach_id:state.user.id, category:values.category, title:values.title.trim(),
        theme:values.theme.trim(), subtheme:values.subtheme.trim(), level:values.level.trim()||'Tous niveaux',
        keywords:values.keywords.split(',').map(x=>x.trim()).filter(Boolean),
        objective:values.objective.trim(), equipment:values.equipment.trim(), setup:values.setup.trim(),
        instructions:values.instructions.trim(), rotations:values.rotations.trim(), variations:values.variations.trim(),
        duration_minutes:values.duration_minutes?Number(values.duration_minutes):null,
        court_number:values.court_number?Number(values.court_number):null,
        source_week:values.source_week?Number(values.source_week):null,
        illustration_url:values.illustration_url.trim()||null
      };
      if(values.id) await dataService.updateLibraryItem(values.id,payload,state.user.id);
      else await dataService.createLibraryItem(payload);
      toast(values.id?'Séance mise à jour.':'Séance ajoutée à la bibliothèque.');
    } else if(formId==='challenge-form'){
      const playerId=values.player_id;
      const reports=state.evaluations.filter(row=>row.player_id===playerId&&row.created_by===state.user.id);
      const observationDays=selectRecentObservationDays(reports,3);
      if(observationDays.length<3) throw new Error('Trois journées d’observation distinctes sont nécessaires avant de créer un défi.');
      const reportIds=new Set(observationDays.flatMap(day=>day.rows.map(row=>row.id)));
      const dateByEvaluation=new Map(observationDays.flatMap(day=>day.rows.map(row=>[row.id,day.date])));
      const rows=state.evaluationCriteria.filter(row=>reportIds.has(row.evaluation_id))
        .map(row=>({...row,observation_date:dateByEvaluation.get(row.evaluation_id)}));
      const unlocked=state.achievements.filter(row=>row.player_id===playerId&&row.coach_id===state.user.id).map(row=>row.criterion_id);
      const suggested=recommendChallenge(rows,unlocked);
      if(!suggested || suggested.criterion_id!==values.criterion_id) throw new Error('La priorité a changé. Actualise la page avant de créer le défi.');
      const target=Number(values.target_value); if(!Number.isFinite(target)) throw new Error('Saisis un objectif numérique.');
      const {error}=await supabase.from('player_challenges').insert({coach_id:state.user.id,player_id:playerId,criterion_id:values.criterion_id||null,criterion:values.criterion,objective:values.objective.trim(),comparison_operator:values.comparison_operator,target_value:target,current_value:null,tracking_mode:'measured_value',status:'active'}); if(error)throw error; toast('Défi créé.');
    } else if(formId==='associate-form'){
    
const email = String(values.email).trim().toLowerCase();

if(!email)throw new Error('Saisis l’adresse e-mail du joueur.');
const { data: playerId, error } = await supabase.rpc(
  'add_existing_player_to_coach',
  { p_player_email: email }
);

if (error) throw error;
if(!playerId)throw new Error('Aucun compte joueur correspondant à cette adresse n’a été trouvé. Vérifie son e-mail et demande-lui de confirmer son compte.');

toast('Joueur associé à ton effectif.');

    } else if(formId==='player-form'){
      const {id,...changes}=values;
      if(!id||!state.players.some(player=>player.id===id))throw new Error('Ce joueur n’est plus présent dans ton effectif. Actualise la page.');
      changes.first_name=String(changes.first_name||'').trim();
      changes.last_name=String(changes.last_name||'').trim();
      if(!changes.first_name||!changes.last_name)throw new Error('Renseigne le prénom et le nom du joueur.');
      if(!PLAYER_COLORS.includes(changes.player_color))throw new Error('Choisis une couleur parmi les 50 couleurs proposées.');
      if(state.players.some(player=>player.id!==id&&player.player_color===changes.player_color))throw new Error('Cette couleur est déjà attribuée à un autre joueur.');
      const updatedPlayer=await dataService.updatePlayer(id,changes);
      state.players=state.players.map(player=>player.id===id?{...player,...updatedPlayer}:player);
      toast('Fiche joueur enregistrée. La carte a été actualisée.');
    }
    submitButtons.forEach(button=>{button.classList.remove('is-saving');button.classList.add('is-saved');button.textContent='Enregistré';button.setAttribute('aria-label','Enregistrement validé');});
    await new Promise(resolve=>window.setTimeout(resolve,720));
    const returnToPlayerSheet=formId==='evaluation-form'?form.dataset.returnToPlayerSheet:null;
    closeDialog();await refreshAndRender();
    if(returnToPlayerSheet)playerSheetDialog(returnToPlayerSheet);
  }catch(error){
    if(formId==='group-series-form')console.error('Coach In · création du cours collectif',error);
    form.dataset.submitting='false';
    submitButtons.forEach(button=>{button.disabled=false;button.classList.remove('is-saving','is-saved');button.textContent=button.dataset.originalText||'Enregistrer';button.removeAttribute('aria-label');});
    if(formId==='booking-form'){
      updateBookingDialogAvailability(form);
      const feedback=form.querySelector('[data-booking-feedback]');
      if(feedback){feedback.textContent=error.message||'Impossible d’envoyer la demande. Vérifie les informations et réessaie.';feedback.hidden=false;}
      console.error('Coach In · demande de réservation',error);
    }
    toast(error.message||'Une erreur est survenue.','error');
  }
});

function timeToMinutes(value){
  const [hours,minutes]=String(value||'00:00').slice(0,5).split(':').map(Number);
  return (Number.isFinite(hours)?hours:0)*60+(Number.isFinite(minutes)?minutes:0);
}

function findScheduleConflict({session_date,session_time,duration_minutes,excludeGroupId=null,excludeSessionId=null}){
  const start=timeToMinutes(session_time),end=start+Number(duration_minutes||0);
  if(!session_date||end<=start)return null;
  const events=[
    ...(state.sessions||[]).filter(row=>row.session_date===session_date&&row.id!==excludeSessionId&&!['cancelled','annulée','annulee'].includes(String(row.status||'').toLowerCase())).map(row=>({
      start:timeToMinutes(row.session_time),end:timeToMinutes(row.session_time)+Number(row.duration_minutes||60),
      label:'un cours particulier ('+((state.players||[]).find(player=>player.id===row.player_id)?.first_name||'joueur')+')'
    })),
    ...(state.groupSessions||[]).filter(row=>row.session_date===session_date&&row.status!=='cancelled'&&row.id!==excludeGroupId).map(row=>({
      start:timeToMinutes(row.start_time),end:timeToMinutes(row.end_time),
      label:'un cours collectif (« '+(row.title||'cours collectif')+' »)'
    })),
    ...(state.bookingRequests||[]).filter(row=>row.session_date===session_date&&(row.start_time||row.session_time)&&['pending','accepted','confirmed'].includes(String(row.status||'').toLowerCase())).map(row=>({
      start:timeToMinutes(row.start_time||row.session_time),
      end:timeToMinutes(row.start_time||row.session_time)+Number(row.duration_minutes||row.duration||60),
      label:'une réservation '+(String(row.status).toLowerCase()==='pending'?'en attente':'confirmée')
    }))
  ];
  const conflict=events.find(event=>event.end>event.start&&start<event.end&&event.start<end);
  return conflict?.label||null;
}

async function updateBooking(id,status){
  try{await bookingService.review(id,status);toast(status==='accepted'?'Demande acceptée.':'Demande refusée.');await refreshAndRender();}catch(e){toast(e.message,'error');}
}
async function deleteGroupSeries(id){
  const series=state.groupSeries.find(row=>row.id===id);
  if(!series||series.coach_id!==state.user.id){toast('Ce créneau collectif est introuvable ou ne t’appartient pas.','error');return;}
  if(!confirm('Supprimer ce cours collectif récurrent ? Les séances à venir seront annulées et libéreront les créneaux. Les séances passées et leur historique seront conservés.'))return;
  try{
    const result=await dataService.deleteGroupSeries(id,state.user.id);
    toast('Cours collectif supprimé. '+result.futureSessionsCancelled+' séance(s) à venir annulée(s) ; historique conservé.');
    await refreshAndRender();
  }catch(error){toast(error.message||'Impossible de supprimer ce cours collectif.','error');}
}
async function generateGroupSeries(id){
  try{
    const series=state.groupSeries.find(row=>row.id===id); if(!series)throw new Error('Créneau introuvable.');
    const all=buildSeriesOccurrences(series,{coachType:currentCoachScheduleType()});
    const today=toLocalISO(new Date());
    const existing=new Set(state.groupSessions.filter(row=>row.series_id===id).map(row=>row.session_date));
    const missing=all.filter(row=>row.session_date>=today&&!existing.has(row.session_date));
    if(!missing.length){toast('Toutes les dates futures de la saison sont déjà générées.');return;}
    if(state.supportsCourtCapacity!==true)throw new Error('La capacité des terrains du club n’est pas vérifiable actuellement. Recharge le planning puis réessaie.');
    const coachAvailable=missing.filter(row=>!findScheduleConflict({
      session_date:row.session_date,
      session_time:row.start_time,
      duration_minutes:timeToMinutes(row.end_time)-timeToMinutes(row.start_time)
    }));
    const available=coachAvailable.filter(row=>hasGroupCourtCapacity(row,state.clubCourtCapacity,Number(series.court_count)));
    const coachConflicts=missing.length-coachAvailable.length;
    const capacityConflicts=coachAvailable.length-available.length;
    if(!available.length)throw new Error('Aucune date future ne dispose à la fois du créneau coach et du nombre de terrains demandé.');
    await dataService.createGroupSessionsBatch(available);
    const skipped=[];
    if(coachConflicts)skipped.push(coachConflicts+' date(s) en conflit avec le planning du coach');
    if(capacityConflicts)skipped.push(capacityConflicts+' date(s) sans assez de terrains au club');
    toast(available.length+' date(s) ajoutée(s) au planning pour « '+series.title+' »'+(skipped.length?' · '+skipped.join(' · '):'')+'.');
    await refreshAndRender();
  }catch(error){toast(error.message||'Impossible de générer les dates.','error');}
}
async function completeGroupSession(id){
  try{const {error}=await supabase.from('group_sessions').update({status:'completed'}).eq('id',id).eq('coach_id',state.user.id).eq('status','scheduled');if(error)throw error;toast('Cours collectif marqué comme effectué : le compteur est mis à jour.');await refreshAndRender();}catch(e){toast(e.message,'error');}
}
async function cancelGroupSession(id){
  try{const {error}=await supabase.from('group_sessions').update({status:'cancelled'}).eq('id',id).eq('coach_id',state.user.id).eq('status','scheduled');if(error)throw error;toast('Cours collectif annulé : il ne sera pas compté comme réalisé.');await refreshAndRender();}catch(e){toast(e.message,'error');}
}
async function cancelBooking(id){
  try{await bookingService.cancel(id);toast('Réservation annulée.');await refreshAndRender();}catch(e){toast(e.message,'error');}
}
async function markNotificationRead(id){
  try{if(state.profile.role==='coach')await notificationService.markCoachRead(id);else await notificationService.markPlayerRead(id);await refreshAndRender();render('notifications');}catch(e){toast(e.message,'error');}
}
async function markAllNotificationsRead(){
  try{if(state.profile.role==='coach')await notificationService.markAllCoachRead();else await notificationService.markAllPlayerRead();await refreshAndRender();render('notifications');toast('Toutes les notifications sont marquées comme lues.');}catch(e){toast(e.message||'Impossible de mettre à jour les notifications.','error');}
}
async function markVisibleConversationRead(){
  if(state.currentPage!=='messages'||!state.messagePartnerId)return;
  const incoming=(state.messages||[]).filter(m=>m.sender_id!==state.user.id&&!m.read_at&&(state.profile.role==='coach'?m.player_id===state.messagePartnerId:m.coach_id===state.messagePartnerId));
  for(const message of incoming){try{await dataService.markMessageRead(message.id);message.read_at=new Date().toISOString();}catch(error){toast(error.message||'Lecture du message impossible.','error');}}
  if(incoming.length&&state.currentPage==='messages')render('messages');
}
function filterLibrary(){
  const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const q=normalize($('#library-search')?.value||'');
  const category=$('#library-category')?.value||'all', theme=$('#library-theme')?.value||'all', level=$('#library-level')?.value||'all';
  const list=libraryItemsForCoach().filter(x=>(category==='all'||x.category===category)&&(theme==='all'||x.theme===theme)&&(level==='all'||x.level===level)&&normalize([x.title,x.theme,x.subtheme,x.level,x.objective,x.equipment,x.setup,x.instructions,x.rotations,x.variations,(x.keywords||[]).join(' ')].join(' ')).includes(q)).sort((a,b)=>String(a.title).localeCompare(String(b.title),'fr'));
  const target=$('#library-results');
  if(target){let previous='';target.innerHTML=list.map(item=>{const letter=(String(item.title||'#').trim()[0]||'#').toLocaleUpperCase('fr');const heading=letter!==previous?'<h3 class="library-letter-heading">'+escapeHtml(letter)+'</h3>':'';previous=letter;return heading+libraryCard(item);}).join('')||'<p class="muted">Aucun exercice correspondant.</p>';}
  const count=$('.library-count-line span');if(count)count.textContent=list.length+' contenu(s) affiché(s)';
}
async function revokeCoachShare(id,playerId){
 try{await dataService.revokeCoachPlayerInvitation(id);toast('Accès du coach retiré.');await refreshAndRender();playerSheetDialog(playerId);}
 catch(error){toast(error.message||'Impossible de retirer cet accès.','error');}
}
async function respondCoachInvitation(id, accept){
  try{await dataService.respondToCoachInvitation(id,accept);toast(accept?'Partage accepté : le dossier joueur est maintenant accessible.':'Invitation refusée.');await refreshAndRender();}catch(error){toast(error.message||'Impossible de traiter cette invitation.','error');}
}
async function refreshAndRender(){
  const isAdmin=state.profile.is_admin===true||state.profile.role==='admin';
  if(state.profile.role==='coach')await dataService.loadCoachWorkspace(state.user.id);
  else if(!isAdmin)await dataService.loadPlayerWorkspace();
  if(isAdmin)await dataService.loadAdminWorkspace();
  render(state.currentPage);
}

async function refreshNotificationsOnly(){
  if(notificationRefreshPromise)return notificationRefreshPromise;
  notificationRefreshPromise=(async()=>{
    const rows=state.profile.role==='coach'
      ?await notificationService.listCoach()
      :await notificationService.listPlayer();
    state.notifications=rows;
    const cutoff=Date.now()-7*24*60*60*1000;
    const unread=rows.filter(item=>{
      const type=String(item.notification_type||item.type||item.category||'').toLowerCase();
      const isMessage=type.includes('message')||type.includes('chat')||type.includes('conversation');
      const createdAt=new Date(item.created_at||0).getTime();
      return !isMessage&&!item.read_at&&Number.isFinite(createdAt)&&createdAt>cutoff;
    }).length;
    const navButton=$('#navigation [data-page="notifications"]');
    if(navButton){
      let badge=navButton.querySelector('.nav-count');
      if(unread&&!badge){badge=document.createElement('span');badge.className='nav-count';navButton.appendChild(badge);}
      if(badge){badge.textContent=unread>99?'99+':String(unread);badge.setAttribute('aria-label',unread+' notifications non lues');badge.hidden=!unread;}
    }
    if(state.currentPage==='notifications')render('notifications');
  })();
  try{return await notificationRefreshPromise;}
  finally{notificationRefreshPromise=null;}
}

function updateMessageNavigationBadge(){
  const navButton=$('#navigation [data-page="messages"]');
  if(!navButton)return;
  const unread=(state.messages||[]).filter(item=>item.sender_id!==state.user?.id&&!item.read_at).length;
  let badge=navButton.querySelector('.nav-count');
  if(unread&&!badge){badge=document.createElement('span');badge.className='nav-count';navButton.appendChild(badge);}
  if(badge){badge.textContent=unread>99?'99+':String(unread);badge.setAttribute('aria-label',unread+' messages non lus');badge.hidden=!unread;}
}
async function refreshMessagesOnly(){
  if(messageRefreshPromise)return messageRefreshPromise;
  messageRefreshPromise=(async()=>{
    state.messages=await dataService.loadMessagesForCurrentUser();
    if(state.currentPage==='messages')render('messages');
    else updateMessageNavigationBadge();
  })();
  try{return await messageRefreshPromise;}
  finally{messageRefreshPromise=null;}
}

function stopRealtimeChannels(){
  if(messageChannel){const channel=messageChannel;messageChannel=null;supabase.removeChannel(channel).catch(()=>{});}
  if(scheduleChannel){const channel=scheduleChannel;scheduleChannel=null;supabase.removeChannel(channel).catch(()=>{});}
  if(workspaceChannel){const channel=workspaceChannel;workspaceChannel=null;supabase.removeChannel(channel).catch(()=>{});}
  if(workspaceRefreshTimer){window.clearTimeout(workspaceRefreshTimer);workspaceRefreshTimer=null;}
  workspaceRefreshFirstQueuedAt=0;
  workspaceRefreshPromise=null;workspaceRefreshQueued=false;workspaceRetryCount=0;
  scheduleRefreshPromise=null;
  if(scheduleRefreshTimer){window.clearTimeout(scheduleRefreshTimer);scheduleRefreshTimer=null;}
  if(scheduleRetryTimer){window.clearTimeout(scheduleRetryTimer);scheduleRetryTimer=null;}
  scheduleRetryCount=0;
  if(notificationChannel){const channel=notificationChannel;notificationChannel=null;supabase.removeChannel(channel).catch(()=>{});}
  messageRetryCount=0;notificationRetryCount=0;
}

function scheduleWorkspaceRefresh(userId){
  if(!userId||state.user?.id!==userId)return;
  const now=Date.now();
  if(!workspaceRefreshFirstQueuedAt)workspaceRefreshFirstQueuedAt=now;
  if(workspaceRefreshTimer)window.clearTimeout(workspaceRefreshTimer);
  const refreshDelay=Math.min(450,Math.max(0,1600-(now-workspaceRefreshFirstQueuedAt)));
  workspaceRefreshTimer=window.setTimeout(async()=>{
    workspaceRefreshTimer=null;
    workspaceRefreshFirstQueuedAt=0;
    if(state.user?.id!==userId||!state.profile)return;
    // iOS Safari can return from the Photos picker with a selected File while
    // the visibility/focus refresh is pending. Re-rendering here replaces the
    // form and silently discards that File before the coach can submit it.
    const pendingVideoFile = state.currentPage === 'videos'
      ? $('#video-analysis-form [name="video"]')?.files?.length > 0
      : false;
    if(pendingVideoFile)return;
    if(workspaceRefreshPromise){workspaceRefreshQueued=true;return;}
    lastWorkspaceRefreshAt=Date.now();
    workspaceRefreshPromise=(async()=>{
      try{
        const page=state.currentPage||'dashboard';
        const role=state.profile.role;
        if(role==='coach')await dataService.loadCoachWorkspace(userId);
        else if(role==='player')await dataService.loadPlayerWorkspace();
        // Keep the video import DOM intact on iOS Safari: returning from
        // Photos can fire focus/visibility refreshes while the selected File
        // is still attached to the input. Refresh data, but never replace this
        // page automatically; the coach can navigate away and back when ready.
        if(page!=='videos'&&state.user?.id===userId&&state.profile?.role===role)render(page);
      }catch(error){
        console.error('Coach In · synchronisation des espaces',error);
        toast('Une mise à jour n’a pas pu être récupérée. Vérifie ta connexion puis actualise la page.','error');
      }finally{
        workspaceRefreshPromise=null;
        if(workspaceRefreshQueued){
          workspaceRefreshQueued=false;
          scheduleWorkspaceRefresh(userId);
        }
      }
    })();
    await workspaceRefreshPromise;
  },refreshDelay);
}

function refreshWorkspaceOnReturn(){
  if(!state.user?.id||!state.profile||document.visibilityState==='hidden')return;
  if(Date.now()-lastWorkspaceRefreshAt<12000)return;
  lastWorkspaceRefreshAt=Date.now();
  scheduleWorkspaceRefresh(state.user.id);
}
document.addEventListener('visibilitychange',refreshWorkspaceOnReturn);
window.addEventListener('focus',refreshWorkspaceOnReturn);

function subscribeToWorkspaceData(){
  if(workspaceChannel||!state.user||!state.profile)return;
  const userId=state.user.id;
  const isCoach=state.profile.role==='coach';
  const channel=supabase.channel('coach-in-workspace-sync-'+userId);
  const watch=(table,filter)=>channel.on('postgres_changes',{event:'*',schema:'public',table,...(filter?{filter}:{})},()=>scheduleWorkspaceRefresh(userId));
  if(isCoach){
    [
      ['profiles'],['coach_players','coach_id=eq.'+userId],['training_sessions','created_by=eq.'+userId],
      ['evaluations','created_by=eq.'+userId],['evaluation_criteria'],['player_challenges','coach_id=eq.'+userId],
      ['player_achievements','coach_id=eq.'+userId],['player_profile_details'],['booking_requests','coach_id=eq.'+userId],
      ['group_sessions','coach_id=eq.'+userId],['group_course_series','coach_id=eq.'+userId],
      ['group_course_cancellations','coach_id=eq.'+userId],['shared_court_occupancy','coach_id=eq.'+userId],
      ['coach_player_conversations','coach_id=eq.'+userId],
      ['coach_weekly_availability','coach_id=eq.'+userId],['coach_unavailability','coach_id=eq.'+userId],['player_card_settings']
    ].forEach(([table,filter])=>watch(table,filter));
  }else{
    [
      ['profiles'],['coach_players','player_id=eq.'+userId],['training_sessions','player_id=eq.'+userId],
      ['evaluations','player_id=eq.'+userId],['evaluation_criteria'],['player_challenges','player_id=eq.'+userId],
      ['player_achievements','player_id=eq.'+userId],['player_profile_details','player_id=eq.'+userId],
      ['player_card_settings','player_id=eq.'+userId]
    ].forEach(([table,filter])=>watch(table,filter));
  }
  workspaceChannel=channel;
  channel.subscribe(status=>{
    if(status==='SUBSCRIBED'){
      workspaceRetryCount=0;
      // Catch up on changes that may have landed between the initial data load
      // and the moment this Realtime channel became active.
      scheduleWorkspaceRefresh(userId);
    }
    if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)&&workspaceChannel===channel){
      workspaceChannel=null;
      supabase.removeChannel(channel).catch(()=>{});
      if(state.user?.id===userId){
        workspaceRetryCount++;
        // Keep the coach/player link and planning live after transient network
        // failures; retry with a capped backoff instead of silently giving up.
        window.setTimeout(()=>{if(state.user?.id===userId&&!workspaceChannel)subscribeToWorkspaceData();},Math.min(30000,1000*2**Math.min(workspaceRetryCount,5)));
      }
    }
  });
}

supabase.auth.onAuthStateChange((_event,session)=>{
  if(session?.user){
    window.setTimeout(()=>loadWorkspace().catch(error=>showAuth(`Erreur de chargement : ${error.message}`)),0);
  }else{
    stopRealtimeChannels();
    resetState();
    showAuth();
  }
});
supabase.auth.getSession().then(({data,error})=>{if(error)return showAuth(error.message);if(data.session)loadWorkspace().catch(e=>showAuth(`Erreur de chargement : ${e.message}`));else showAuth();});


async function loadWeatherForecast(){
 const panel=$('#weather-panel'); if(!panel)return;
 const request=++weatherRequest;
 const summary=$('#weather-summary'); if(summary)summary.textContent='Chargement des prévisions…';
 try{
  const url='https://api.open-meteo.com/v1/forecast?latitude=43.282&longitude=5.516&current=temperature_2m,weather_code,wind_speed_10m&hourly=precipitation_probability,precipitation,weather_code,wind_speed_10m&forecast_days=2&timezone=Europe%2FParis';
  const response=await fetch(url); if(!response.ok)throw new Error('Prévisions indisponibles');
  const data=await response.json(); if(request!==weatherRequest||state.currentPage!=='planning')return;
  const now=Date.now(); const times=data.hourly.time||[];
  const next=times.map((time,index)=>({time,index,stamp:new Date(time).getTime(),prob:Number(data.hourly.precipitation_probability?.[index]||0),rain:Number(data.hourly.precipitation?.[index]||0)})).filter(row=>row.stamp>=now&&row.stamp<=now+8*3600000);
  const max=next.reduce((best,row)=>row.prob>best.prob?row:best,{prob:0,rain:0,time:''});
  const fmt=time=>new Date(time).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  const current=data.current||{};
  const title=$('#weather-title'); if(title)title.textContent=(current.temperature_2m??'—')+' °C · '+weatherDescription(current.weather_code);
  const icon=$('#weather-icon'); if(icon)icon.textContent=weatherIcon(current.weather_code);
  const windRows=next.map(row=>Number(data.hourly.wind_speed_10m?.[row.index]??0));
  const wind=Math.round(Number(current.wind_speed_10m??(windRows.length?windRows.reduce((sum,value)=>sum+value,0)/windRows.length:0)));
  const rainText=!next.length?'Prévisions horaires indisponibles.':max.prob===0?'Aucune pluie prévue sur les 8 prochaines heures.':'Risque de pluie '+max.prob+' %'+(max.time?' vers '+fmt(max.time):'')+'.';
  if(summary)summary.textContent=rainText+' Vent : '+wind+' km/h.'+(max.rain>0?' Cumul horaire le plus élevé : '+max.rain.toFixed(1)+' mm.':'');
  const riskValue=$('#weather-risk-value'); if(riskValue)riskValue.textContent=next.length?max.prob+' %':'— %';
  const riskBar=$('#weather-risk-bar'); if(riskBar)riskBar.style.width=(next.length?Math.max(0,Math.min(100,max.prob)):0)+'%';
  const riskLabel=$('#weather-risk-label');
  const vigilance=$('#weather-vigilance');
  if(vigilance)vigilance.dataset.level=max.prob>=60?'high':max.prob>=30?'moderate':'low';
  if(riskLabel)riskLabel.textContent=!next.length?'Données indisponibles':max.prob>=60?'Risque élevé · anticipe les terrains':max.prob>=30?'Risque modéré · reste attentif':'Risque faible · conditions plutôt favorables';
 }catch(error){if(request===weatherRequest&&state.currentPage==='planning'&&summary)summary.textContent='La météo ne peut pas être chargée pour le moment. Le planning reste disponible.';}
}
function weatherDescription(code){const c=Number(code);if(c===0)return'ciel dégagé';if([1,2,3].includes(c))return'partiellement nuageux';if([45,48].includes(c))return'brouillard';if([51,53,55,56,57].includes(c))return'bruine';if([61,63,65,66,67,80,81,82].includes(c))return'pluie';if([71,73,75,77,85,86].includes(c))return'neige';if([95,96,99].includes(c))return'orage';return'conditions météo';}
function weatherIcon(code){const c=Number(code);if(c===0)return'☀️';if([1,2].includes(c))return'🌤️';if([3,45,48].includes(c))return'☁️';if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(c))return'🌧️';if([71,73,75,77,85,86].includes(c))return'🌨️';if([95,96,99].includes(c))return'⛈️';return'🌤️';}


function subscribeToNotifications(){
 if(notificationChannel||!state.user||!state.profile)return;
 const isCoach=state.profile.role==='coach';
 const table=isCoach?'coach_notifications':'player_notifications';
 const field=isCoach?'coach_id':'player_id';
 const channel=supabase.channel('coach-in-notifications-'+state.user.id+'-'+Date.now())
  .on('postgres_changes',{event:'INSERT',schema:'public',table,filter:field+'=eq.'+state.user.id},()=>{
   refreshNotificationsOnly().catch(error=>toast(error.message||'Actualisation des notifications impossible.','error'));
   if(!isCoach)scheduleWorkspaceRefresh(state.user.id);
  })
  .on('postgres_changes',{event:'UPDATE',schema:'public',table,filter:field+'=eq.'+state.user.id},()=>{
   refreshNotificationsOnly().catch(error=>toast(error.message||'Actualisation des notifications impossible.','error'));
  });
 notificationChannel=channel;
 channel.subscribe(status=>{
  if(status==='SUBSCRIBED')notificationRetryCount=0;
  if(['CHANNEL_ERROR','TIMED_OUT'].includes(status)&&notificationChannel===channel){
   notificationChannel=null;
   supabase.removeChannel(channel).catch(()=>{});
   if(notificationRetryCount<3){
    notificationRetryCount++;
    window.setTimeout(()=>{if(state.user&&state.profile&&!notificationChannel)subscribeToNotifications();},2000*notificationRetryCount);
   }
  }
 });
}

function subscribeToPlayerSchedule(){
 if(scheduleChannel||!state.user||!state.profile||state.profile.role!=='player')return;
 const userId=state.user.id;
 const refresh=()=>{
  if(scheduleRefreshTimer)window.clearTimeout(scheduleRefreshTimer);
  scheduleRefreshTimer=window.setTimeout(()=>{
   scheduleRefreshTimer=null;
   if(scheduleRefreshPromise)return;
   scheduleRefreshPromise=(async()=>{
    try{
     await dataService.refreshPlayerSchedule();
     if(state.user?.id===userId&&state.profile?.role==='player')render(state.currentPage||'planning');
    }catch(error){console.error('Coach In · synchronisation du planning partagé',error);toast(error.message||'Actualisation du planning des coachs impossible.','error');}
    finally{scheduleRefreshPromise=null;}
   })();
  },90);
 };
 const channel=supabase.channel('coach-in-player-schedule-'+userId)
  .on('postgres_changes',{event:'*',schema:'public',table:'shared_court_occupancy'},refresh)
  .on('postgres_changes',{event:'*',schema:'public',table:'booking_requests',filter:'player_id=eq.'+userId},refresh)
  .on('postgres_changes',{event:'*',schema:'public',table:'coach_weekly_availability'},refresh)
  .on('postgres_changes',{event:'*',schema:'public',table:'coach_unavailability'},refresh)
  .on('postgres_changes',{event:'*',schema:'public',table:'coach_players',filter:'player_id=eq.'+userId},refresh);
 scheduleChannel=channel;
 channel.subscribe(status=>{
  if(status==='SUBSCRIBED'){scheduleRetryCount=0;refresh();}
  if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)&&scheduleChannel===channel){
   scheduleChannel=null;
   supabase.removeChannel(channel).catch(()=>{});
   if(scheduleRetryTimer)window.clearTimeout(scheduleRetryTimer);
   scheduleRetryCount++;
   scheduleRetryTimer=window.setTimeout(()=>{
    scheduleRetryTimer=null;
    if(state.user?.id===userId&&!scheduleChannel)subscribeToPlayerSchedule();
   },Math.min(30000,1000*2**Math.min(scheduleRetryCount,5)));
  }
 });
}

function subscribeToMessages(){
 if(messageChannel||!state.user||!state.profile)return;
 const field=state.profile.role==='coach'?'coach_id':'player_id';
 const channel=supabase.channel('coach-in-messages-'+state.user.id+'-'+Date.now())
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'coach_player_messages',filter:field+'=eq.'+state.user.id},()=>{
   refreshMessagesOnly().catch(error=>toast(error.message||'Actualisation des messages impossible.','error'));
  })
  .on('postgres_changes',{event:'UPDATE',schema:'public',table:'coach_player_messages',filter:field+'=eq.'+state.user.id},()=>{
   refreshMessagesOnly().catch(error=>toast(error.message||'Actualisation des accusés de lecture impossible.','error'));
  });
 messageChannel=channel;
 channel.subscribe(status=>{
  if(status==='SUBSCRIBED')messageRetryCount=0;
  if(['CHANNEL_ERROR','TIMED_OUT'].includes(status)&&messageChannel===channel){
   messageChannel=null;
   supabase.removeChannel(channel).catch(()=>{});
   if(messageRetryCount<3){
    messageRetryCount++;
    window.setTimeout(()=>{if(state.user&&state.profile&&state.currentPage==='messages'&&!messageChannel)subscribeToMessages();},1500*messageRetryCount);
   }
  }
 });
}


// Centre de paramètres du coach : toutes les écritures restent limitées au compte connecté.
$('#page-content').addEventListener('submit', async event => {
  const form = event.target;
  if (form?.getAttribute('id') === 'coach-settings-hub-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Ces réglages sont réservés au compte coach.', 'error'); return; }
    const values = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector('button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Enregistrement…'; }
    try {
      const photoFile = form.querySelector('input[name="avatar_file"]')?.files?.[0] || null;
      const previousAvatar = String(state.profile.avatar_url || '');
      let uploadedPhoto = null;
      if (photoFile) uploadedPhoto = await coachSettingsService.uploadProfilePhoto(photoFile);
      try {
        const updatedProfile = await coachSettingsService.updateProfile({
          firstName: values.first_name, lastName: values.last_name,
          avatarUrl: uploadedPhoto?.storageValue ?? (previousAvatar.startsWith('storage:coach-profile-photos:') ? previousAvatar : (previousAvatar.startsWith('https://') ? previousAvatar : null))
        });
        state.profile = { ...state.profile, ...updatedProfile, avatar_signed_url: uploadedPhoto?.signedUrl ?? state.profile.avatar_signed_url ?? null };
        if (uploadedPhoto && previousAvatar.startsWith('storage:coach-profile-photos:')) {
          const oldPath = previousAvatar.slice('storage:coach-profile-photos:'.length);
          if (oldPath !== uploadedPhoto.path) coachSettingsService.removeProfilePhoto(oldPath).catch(error => console.warn('Ancienne photo conservée temporairement', error));
        }
      } catch (error) {
        if (uploadedPhoto?.path) await coachSettingsService.removeProfilePhoto(uploadedPhoto.path).catch(() => {});
        throw error;
      }
      if (state.coachSettings?.profile_details_available === true) {
        state.coachSettings = await coachSettingsService.saveProfileDetails({ phone: values.phone, professionalTitle: values.professionalTitle, bio: values.bio });
      }
      state.coachSettings = await coachSettingsService.save({ timezone: values.timezone });
      const preferences = {
        ...state.coachSettings,
        home_page: values.home_page,
        planning_start: values.planning_start, planning_end: values.planning_end,
        season_start: values.season_start, season_end: values.season_end,
        slot_activation: values.slot_activation, block_display: values.block_display,
        counter_start: values.counter_start, counter_end: values.counter_end,
        children_goal: values.children_goal, adult_goal: values.adult_goal,
        counter_include_dates: values.counter_include_dates, counter_exclude_dates: values.counter_exclude_dates,
        default_session_profile: values.default_session_profile, default_session_level: values.default_session_level,
        session_balance: values.session_balance, session_duration: values.session_duration,
        equipment: [...form.querySelectorAll('input[name="equipment"]:checked')].map(input => input.value),
        favorite_themes: values.favorite_themes,
        color_pending: values.color_pending, color_confirmed: values.color_confirmed,
        color_cancelled: values.color_cancelled, color_blocked: values.color_blocked
      };
      state.coachSettings = await coachSettingsService.saveAppPreferences(preferences);
      const notificationKeys = ['messages','progress','session_changes','club_news'];
      const notificationValues = Object.fromEntries(notificationKeys.map(key => [key, form.elements[key]?.checked === true]));
      state.notificationPreferences = await notificationService.savePreferences(state.user.id, {
        ...state.notificationPreferences,
        booking_requests: true, booking_decisions: true, booking_changes: true, reminders_24h: true,
        ...notificationValues
      });
      const email = String(values.email || '').trim().toLowerCase();
      if (email && email !== String(state.user?.email || '').trim().toLowerCase()) await authService.updateEmail(email);
      if (values.password) await authService.updatePassword(values.password);
      render('settings');
      toast('Tes paramètres ont été enregistrés.');
    } catch (error) {
      toast(error.message || 'Impossible d’enregistrer tous les paramètres.', 'error');
      if (submit) { submit.disabled = false; submit.textContent = 'Enregistrer les réglages'; }
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-profile-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Cette action est réservée au compte coach.', 'error'); return; }
    const values = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector('button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Enregistrement…'; }
    try {
      const photoFile = form.querySelector('input[name="avatar_file"]')?.files?.[0] || null;
      const previousAvatar = String(state.profile.avatar_url || '');
      let uploadedPhoto = null;
      let updatedProfile = null;
      try {
        if (photoFile) uploadedPhoto = await coachSettingsService.uploadProfilePhoto(photoFile);
        updatedProfile = await coachSettingsService.updateProfile({
          firstName: values.first_name,
          lastName: values.last_name,
          avatarUrl: uploadedPhoto?.storageValue ?? (previousAvatar.startsWith('storage:coach-profile-photos:') ? previousAvatar : (previousAvatar.startsWith('https://') ? previousAvatar : null))
        });
        state.profile = { ...state.profile, ...updatedProfile, avatar_signed_url: uploadedPhoto?.signedUrl ?? state.profile.avatar_signed_url ?? null };
        if (uploadedPhoto && previousAvatar.startsWith('storage:coach-profile-photos:')) {
          const oldPath = previousAvatar.slice('storage:coach-profile-photos:'.length);
          if (oldPath !== uploadedPhoto.path) coachSettingsService.removeProfilePhoto(oldPath).catch(error => console.warn('Ancienne photo conservée temporairement', error));
        }
      } catch (error) {
        if (uploadedPhoto?.path) await coachSettingsService.removeProfilePhoto(uploadedPhoto.path).catch(() => {});
        throw error;
      }
      const accountLabel = $('#account-label');
      if (accountLabel) accountLabel.textContent = [updatedProfile.first_name, updatedProfile.last_name].filter(Boolean).join(' ') + ' · Coach';
      render('settings');
      toast('Profil du coach mis à jour.');
    } catch (error) {
      toast(error.message || 'Impossible de modifier ton profil.', 'error');
      if (submit) { submit.disabled = false; submit.textContent = 'Enregistrer mon profil'; }
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-profile-details-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Cette action est réservée au compte coach.', 'error'); return; }
    const values = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector('button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Enregistrement…'; }
    try {
      state.coachSettings = await coachSettingsService.saveProfileDetails({
        phone: values.phone,
        professionalTitle: values.professionalTitle,
        bio: values.bio
      });
      render('settings');
      toast('Coordonnées et présentation enregistrées.');
    } catch (error) {
      toast(error.message || 'Impossible d’enregistrer ta présentation.', 'error');
      if (submit) { submit.disabled = false; submit.textContent = 'Enregistrer mes informations'; }
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-timezone-form') {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector('button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Enregistrement…'; }
    try {
      state.coachSettings = await coachSettingsService.save({ timezone: values.timezone });
      render('settings');
      toast('Fuseau horaire enregistré.');
    } catch (error) {
      toast(error.message || 'Impossible d’enregistrer le fuseau horaire.', 'error');
      if (submit) { submit.disabled = false; submit.textContent = 'Enregistrer le fuseau horaire'; }
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-notification-preferences-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Ces préférences sont réservées au compte coach.', 'error'); return; }
    const notificationKeys = ['booking_requests','booking_decisions','booking_changes','reminders_24h','messages','progress','session_changes','club_news'];
    const protectedKeys = new Set(['booking_requests','booking_decisions','booking_changes','reminders_24h']);
    const preferences = Object.fromEntries(notificationKeys.map(key => [key, protectedKeys.has(key) || form.elements[key]?.checked === true]));
    const submit = form.querySelector('button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Enregistrement…'; }
    try {
      state.notificationPreferences = await notificationService.savePreferences(state.user.id, preferences);
      render('settings');
      toast('Préférences de notifications enregistrées.');
    } catch (error) {
      toast(error.message || 'Impossible d’enregistrer les notifications.', 'error');
      if (submit) { submit.disabled = false; submit.textContent = 'Enregistrer les notifications'; }
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-app-preferences-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Ces préférences sont réservées au compte coach.', 'error'); return; }
    const values = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector('button[type="submit"]');
    if (submit) { submit.disabled = true; submit.textContent = 'Enregistrement…'; }
    try {
      state.coachSettings = await coachSettingsService.saveAppPreferences(values);
      render('settings');
      toast('Préférences de ton application enregistrées.');
    } catch (error) {
      toast(error.message || 'Impossible d’enregistrer tes préférences.', 'error');
      if (submit) { submit.disabled = false; submit.textContent = 'Enregistrer mes préférences'; }
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-email-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Cette action est réservée au compte coach.', 'error'); return; }
    const email = String(new FormData(form).get('email') || '').trim().toLowerCase();
    if (email === String(state.user?.email || '').trim().toLowerCase()) { toast('Cette adresse e-mail est déjà celle de ton compte.'); return; }
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      await authService.updateEmail(email);
      toast('Demande de changement envoyée. Suis les instructions de confirmation reçues par e-mail.');
      form.reset();
    } catch (error) {
      toast(error.message || 'Impossible de modifier l’adresse e-mail.', 'error');
    } finally {
      if (submit) submit.disabled = false;
    }
    return;
  }
  if (form?.getAttribute('id') === 'coach-password-form') {
    event.preventDefault();
    if (state.profile?.role !== 'coach') { toast('Cette action est réservée au compte coach.', 'error'); return; }
    const password = String(new FormData(form).get('password') || '');
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      await authService.updatePassword(password);
      form.reset();
      toast('Mot de passe mis à jour.');
    } catch (error) {
      toast(error.message || 'Impossible de modifier le mot de passe.', 'error');
    } finally {
      if (submit) submit.disabled = false;
    }
  }
});


// Aperçu local immédiat de la photo coach sélectionnée (avant toute sauvegarde).
let coachPhotoPreviewUrl = null;
document.addEventListener('change', event => {
  const input = event.target;
  if (!input.matches('#coach-settings-hub-form input[name="avatar_file"]')) return;
  const file = input.files?.[0];
  const container = input.form?.querySelector('[data-coach-photo-preview]');
  if (!container) return;
  const filename = container.querySelector('[data-photo-filename]');
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    input.value = '';
    if (filename) filename.textContent = 'Format refusé. Choisis un fichier JPG, PNG ou WEBP.';
    toast('Format photo non accepté. Utilise JPG, PNG ou WEBP.', 'error');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    input.value = '';
    if (filename) filename.textContent = 'Fichier trop volumineux : 5 Mo maximum.';
    toast('La photo doit faire 5 Mo maximum.', 'error');
    return;
  }
  if (coachPhotoPreviewUrl) URL.revokeObjectURL(coachPhotoPreviewUrl);
  coachPhotoPreviewUrl = URL.createObjectURL(file);
  let image = container.querySelector('img.coach-profile-photo-preview');
  if (!image) {
    image = document.createElement('img');
    image.className = 'coach-profile-photo-preview';
    image.alt = 'Aperçu de la nouvelle photo de profil';
    container.prepend(image);
  }
  image.src = coachPhotoPreviewUrl;
  image.dataset.localPreview = 'true';
  const placeholder = container.querySelector('[data-photo-placeholder]');
  if (placeholder) placeholder.remove();
  if (filename) filename.textContent = file.name + ' · ' + (file.size / 1024 / 1024).toFixed(2) + ' Mo · prêt à être enregistré';
});

$('#page-content').addEventListener('click', event => {
  const tab = event.target.closest('[data-settings-tab]');
  if (!tab) return;
  const root = tab.closest('.settings-hub');
  if (!root) return;
  const target = tab.dataset.settingsTab;
  root.querySelectorAll('[data-settings-tab]').forEach(button => button.classList.toggle('is-active', button === tab));
  root.querySelectorAll('[data-settings-pane]').forEach(pane => pane.classList.toggle('is-active', pane.dataset.settingsPane === target));
});
