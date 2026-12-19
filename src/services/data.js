import { supabase } from '../core/supabase.js';
import { state } from '../core/state.js';
import { notificationService } from './notifications.js';
import { OBJECTIVES } from '../domain/session-curriculum.js';
import { getCoachSeason, isCoachSeasonRangeActive } from '../domain/seasons.js';
import { SPECIAL_VACATION_SATURDAYS } from '../domain/group-calendar.js';
import { privateNoteChange } from '../domain/session-notes.js';

async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}


function isMissingCapacityFeature(error) {
  const code=String(error?.code||'');
  const message=String(error?.message||'').toLowerCase();
  return ['42703','42P01','PGRST202','PGRST204','PGRST205'].includes(code)
    || message.includes('could not find the function')
    || message.includes('does not exist')
    || message.includes('schema cache');
}

async function loadClubCourtCapacity() {
  const now=new Date();
  const startDate=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const seasonEnd=getCoachSeason(now).end;
  const endDate=seasonEnd<startDate?startDate:seasonEnd;
  const {data,error}=await supabase.rpc('get_club_court_capacity',{p_start_date:startDate,p_end_date:endDate});
  if(error){
    if(isMissingCapacityFeature(error)){
      console.warn('Coach In: capacité partagée indisponible sur cette base, contrôle conservateur activé.',error.message);
      return {rows:[],supported:false};
    }
    throw error;
  }
  return {rows:data||[],supported:true};
}

async function loadSharedCourtOccupancy(coachIds) {
  if(!coachIds?.length)return [];
  const query=()=>supabase.from('shared_court_occupancy')
    .select('id,coach_id,session_date,start_time,end_time,court_number,court_count,shared_activity_id,audience,source_kind,source_id,status')
    .in('coach_id',coachIds).order('session_date').order('start_time');
  try {
    return await unwrap(query());
  } catch(error) {
    if(!isMissingCapacityFeature(error))throw error;
    return unwrap(supabase.from('shared_court_occupancy')
      .select('id,coach_id,session_date,start_time,end_time,court_number,source_kind,source_id,status')
      .in('coach_id',coachIds).order('session_date').order('start_time'));
  }
}

async function loadPlayerOtherCoachOccupancy() {
  const now=new Date();
  const startDate=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const seasonEnd=getCoachSeason(now).end;
  const endDate=seasonEnd<startDate?startDate:seasonEnd;
  const {data,error}=await supabase.rpc('get_player_other_coach_occupancy',{p_start_date:startDate,p_end_date:endDate});
  if(error){
    if(isMissingCapacityFeature(error)){
      console.warn('Coach In: occupation anonymisée des autres coachs indisponible ; réservation fermée par sécurité.',error.message);
      return {rows:[],supported:false};
    }
    throw error;
  }
  return {
    rows:(data||[]).map(row=>({
      ...row,coach_id:null,court_count:null,shared_activity_id:null,
      audience:null,source_kind:'group_session',source_id:null
    })),
    supported:true
  };
}

async function hydrateStorageUrls(rows, bucket, pathKey, urlKey) {
  const source = rows || [];
  const paths = [...new Set(source.map(row => row[pathKey]).filter(Boolean))];
  if (!paths.length) return source;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
  const urls = new Map((data || []).map(item => [item.path, item.signedUrl || null]));
  if (error) return source.map(row => row[pathKey] ? { ...row, [urlKey]: null } : row);
  return source.map(row => row[pathKey] ? { ...row, [urlKey]: urls.get(row[pathKey]) || null } : row);
}

async function hydrateMessages(rows) {
  return hydrateStorageUrls(rows, 'coach-in-attachments', 'attachment_path', 'attachment_url');
}

async function hydrateVideoAnalyses(rows) {
  return hydrateStorageUrls(rows, 'coach-in-videos', 'video_path', 'video_url');
}

async function hydratePlayerCardPhoto(profile) {
  const prefix='storage:player-card-photos:';
  const value=String(profile?.avatar_url||'');
  if(!value.startsWith(prefix))return profile;
      const path=value.slice(prefix.length).replace(/^\/+/, '');
  try{
    const {data,error}=await supabase.storage.from('player-card-photos').createSignedUrl(path,3600);
    if(error||!data?.signedUrl)return {...profile,avatar_url:null};
    return {...profile,avatar_url:data.signedUrl,avatar_storage_path:path};
  }catch(error){
    console.warn('Coach In: portrait joueur temporairement indisponible',error?.message||error);
    return {...profile,avatar_url:null};
  }
}

export const dataService = {
  async loadAdminWorkspace() {
    const { data, error } = await supabase.from('profiles').select('id,email,first_name,last_name,created_at,archived_at,is_admin').eq('role','coach').order('last_name');
    if (error) throw error;
    state.adminCoaches = data || [];
  },
  async manageCoach(action,payload={}) { const {data,error}=await supabase.functions.invoke('manage-coaches',{body:{action,...payload}}); if(error)throw error; return data; },
  async loadProfile(userId) {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (error) throw error;
    return data;
  },

  async loadCoachWorkspace(userId) {
    const currentSeason = getCoachSeason(new Date());
    const links = await unwrap(supabase.from('coach_players').select('player_id').eq('coach_id', userId));
    const playerIds = links.map(link => link.player_id);
    const [players, sessionRows, privateNotes, evaluations, groupSessions, groupSeriesRows, groupCourseCancellations, bookingRequests, library, customSessionExercises, sessionObjectives, notifications, notificationPreferences, criteria, challenges, achievements, coachInvitations, coachPlayerShares, weeklyAvailability, messages, videoRows, clubCourtCapacityResult, coachUnavailability, playerCardSettings] = await Promise.all([
      playerIds.length ? unwrap(supabase.from('profiles').select('*').in('id', playerIds).eq('role', 'player').order('last_name')) : Promise.resolve([]),
      playerIds.length ? unwrap(supabase.from('training_sessions').select('*').in('player_id', playerIds).eq('created_by', userId).order('session_date', { ascending: false })) : Promise.resolve([]),
      unwrap(supabase.from('coach_session_notes').select('session_id,note').eq('coach_id', userId)),
      playerIds.length ? unwrap(supabase.from('evaluations').select('id,player_id,session_id,evaluated_at,score,technical_score,tactical_score,physical_score,mental_score,player_visible_comment,created_by,created_at').in('player_id', playerIds).eq('created_by', userId).order('evaluated_at', { ascending: false })) : Promise.resolve([]),
      unwrap(supabase.from('group_sessions').select('*').eq('coach_id', userId).gte('session_date',currentSeason.start).lte('session_date',currentSeason.end).order('session_date')),
      unwrap(supabase.from('group_course_series').select('*').eq('coach_id', userId).lte('season_start',currentSeason.end).gte('season_end',currentSeason.start).order('weekday').order('start_time')),
      unwrap(supabase.from('group_course_cancellations').select('*').eq('coach_id', userId).gte('session_date',currentSeason.start).lte('session_date',currentSeason.end).order('session_date')),
      unwrap(supabase.from('booking_requests').select('*').eq('coach_id', userId).order('session_date')),
      unwrap(supabase.from('session_library').select('*').eq('coach_id', userId).order('title')),
      unwrap(supabase.from('coach_session_exercises').select('*').eq('coach_id', userId).eq('active',true).order('theme').order('title')),
      unwrap(supabase.from('coach_session_objectives').select('*').eq('coach_id', userId).eq('active',true).order('display_order')),
      notificationService.listCoach(),
      notificationService.getPreferences(userId),
      unwrap(supabase.from('criteria_catalog').select('*').eq('coach_id', userId).order('display_order')),
      playerIds.length ? unwrap(supabase.from('player_challenges').select('*').in('player_id', playerIds).eq('coach_id', userId).order('created_at', { ascending: false })) : Promise.resolve([]),
      playerIds.length ? unwrap(supabase.from('player_achievements').select('*').in('player_id', playerIds).eq('coach_id', userId).order('unlocked_at', { ascending: false })) : Promise.resolve([]),
      unwrap(supabase.from('coach_player_invitation_inbox').select('*').order('created_at', { ascending: false })),
      unwrap(supabase.from('coach_player_invitations').select('id,player_id,invited_coach_email,status,created_at').eq('inviter_coach_id',userId).in('status',['pending','accepted']).order('created_at',{ascending:false})),
      unwrap(supabase.from('coach_weekly_availability').select('*').eq('coach_id',userId).eq('season_start',currentSeason.start).order('weekday').order('start_time')),
      unwrap(supabase.from('coach_player_messages').select('*').eq('coach_id',userId).order('created_at')),
      unwrap(supabase.from('coach_video_analyses').select('*').eq('coach_id',userId).order('created_at',{ascending:false})),
      loadClubCourtCapacity(),
      unwrap(supabase.from('coach_unavailability').select('*').eq('coach_id',userId).order('starts_at')),
      playerIds.length ? unwrap(supabase.from('player_card_settings').select('*').in('player_id',playerIds)) : Promise.resolve([])
    ]);
    const groupSeries=groupSeriesRows.filter(row=>isCoachSeasonRangeActive(row,currentSeason));
    const pendingBookingPlayerIds=[...new Set(bookingRequests.filter(row=>row.status==='pending').map(row=>row.player_id).filter(id=>id&&!playerIds.includes(id)))];
    const pendingBookingPlayers=pendingBookingPlayerIds.length
      ? await unwrap(supabase.from('profiles').select('*').in('id',pendingBookingPlayerIds).eq('role','player').order('last_name'))
      : [];
    const visiblePlayers=[...players,...pendingBookingPlayers];
    let loadedSessionObjectives=sessionObjectives;
    if(!loadedSessionObjectives.length){
      const defaults=OBJECTIVES.map((item,index)=>({coach_id:userId,objective_id:item.id,theme:item.theme,label:item.label,profile:item.profile,criteria:item.criteria,intent:item.intent,success:item.success,display_order:index+1,active:true}));
      loadedSessionObjectives=await unwrap(supabase.from('coach_session_objectives').insert(defaults).select('*'));
    }
    const evaluationIds = evaluations.map(row => row.id).filter(Boolean);
    const evaluationCriteria = evaluationIds.length
      ? await unwrap(supabase.from('evaluation_criteria').select('*').in('evaluation_id', evaluationIds))
      : [];
    const sessionFavorites = await unwrap(supabase.from('coach_session_favorites').select('session_id').eq('coach_id',userId));
    const favoriteSessionIds = sessionFavorites.map(row => row.session_id);
    const notesBySession = new Map(privateNotes.map(row => [row.session_id, row.note]));
    const sessions = sessionRows.map(row => {
      const note = notesBySession.get(row.id) || '';
      const match = note.match(/\n?\n?<!--COACH_IN_PROGRESS:([A-Za-z0-9+/=]+)-->/);
      let progress_review = null;
      if (match) {
        try { progress_review = JSON.parse(decodeURIComponent(escape(atob(match[1])))); } catch (_) { progress_review = null; }
      }
      return { ...row, coach_private_notes: note.replace(/\n?\n?<!--COACH_IN_PROGRESS:[A-Za-z0-9+/=]+-->/, '').trim(), progress_review };
    });
    const hydratedMessages=await hydrateMessages(messages);
    const videoAnalyses=await hydrateVideoAnalyses(videoRows);
    let videoCorrectionFollowups=[];
    if(playerIds.length){
      const {data:followupsData,error:followupsError}=await supabase.from('coach_video_correction_followups').select('*').eq('coach_id',userId).order('created_at',{ascending:false});
      if(followupsError){
        // La table de suivi vidéo est facultative pour le chargement général du tableau de bord.
        // Ne bloque pas toute la connexion si l'API PostgREST ne l'a pas encore publiée dans son cache.
        if(!['PGRST205','42P01'].includes(followupsError.code)) throw followupsError;
        console.warn('Coach In: suivi des corrections vidéo temporairement indisponible',followupsError.message);
      } else {
        videoCorrectionFollowups=followupsData||[];
      }
    }
    const [clubEvents, profileDetailsRows] = await Promise.all([
      unwrap(supabase.from('club_events').select('*').order('starts_at')),
      playerIds.length ? unwrap(supabase.from('player_profile_details').select('*').in('player_id',playerIds)) : Promise.resolve([])
    ]);
    const playerProfileDetailsById = Object.fromEntries(profileDetailsRows.map(row=>[row.player_id,row]));
    const hydratedPlayers=await Promise.all(visiblePlayers.map(hydratePlayerCardPhoto));
    const conversationRows=await unwrap(supabase.from('coach_player_conversations').select('player_id').eq('coach_id',userId));
    const messagePlayerIds=new Set([...conversationRows.map(row=>row.player_id),...messages.map(row=>row.player_id)]);
    const messagePartners=hydratedPlayers.filter(player=>messagePlayerIds.has(player.id));
    const physicalPrograms = await unwrap(supabase.from('coach_physical_programs').select('*').eq('coach_id',userId).order('created_at',{ascending:false}));
    Object.assign(state, { coachSeason:currentSeason, clubCourtCapacity:clubCourtCapacityResult.rows, supportsCourtCapacity:clubCourtCapacityResult.supported, coachUnavailability, playerCardSettings:Object.fromEntries(playerCardSettings.map(row=>[row.player_id,row])), physicalPrograms, players:hydratedPlayers, messagePartners, sessions, favoriteSessionIds, evaluations, groupSessions, groupSeries, groupCourseCancellations, bookingRequests, library, customSessionExercises, sessionObjectives:loadedSessionObjectives.map(row=>({...row,id:row.objective_id,db_id:row.id})), notifications, notificationPreferences, criteria, evaluationCriteria, challenges, achievements, coachInvitations, coachPlayerShares, weeklyAvailability, messages:hydratedMessages, videoAnalyses, videoCorrectionFollowups, clubEvents, playerProfileDetailsById });
  },

  async refreshPlayerSchedule() {
    const currentSeason = getCoachSeason(new Date());
    const coachIds=(state.playerCoaches||[]).map(row=>row.id).filter(Boolean);
    const [requests,sharedCourtOccupancy,clubCourtCapacityResult,weeklyAvailabilityResult,unavailabilityResult]=await Promise.all([
      unwrap(supabase.from('booking_requests').select('*').order('session_date').order('start_time')),
      loadSharedCourtOccupancy(coachIds),
      coachIds.length?loadClubCourtCapacity():Promise.resolve({rows:[],supported:false}),
      coachIds.length?unwrap(supabase.from('coach_weekly_availability').select('*').in('coach_id',coachIds).eq('season_start',currentSeason.start).eq('active',true).order('weekday').order('start_time')):Promise.resolve([]),
      coachIds.length?supabase.rpc('get_player_coach_unavailability',{p_coach_ids:coachIds}):Promise.resolve({data:[],error:null})
    ]);
    if(unavailabilityResult.error)throw unavailabilityResult.error;
    const nowForLabels=new Date();
    const labelStart=new Date(nowForLabels);labelStart.setDate(labelStart.getDate()-7);
    const labelDate=value=>[value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-');
    const labelEnd=currentSeason.end;
    const scheduleLabels=coachIds.length
      ? await unwrap(supabase.rpc('get_player_coach_schedule_labels',{p_coach_ids:coachIds,p_start_date:labelDate(labelStart),p_end_date:labelEnd<labelDate(nowForLabels)?labelDate(nowForLabels):labelEnd}))
      : [];
    const otherCoachOccupancyResult=coachIds.length&&!clubCourtCapacityResult.supported
      ?await loadPlayerOtherCoachOccupancy()
      :{rows:[],supported:false};
    Object.assign(state,{
      bookingRequests:requests,
      sharedCourtOccupancy,
      playerScheduleLabels:scheduleLabels,
      clubCourtCapacity:clubCourtCapacityResult.rows,
      supportsCourtCapacity:clubCourtCapacityResult.supported,
      weeklyAvailability:weeklyAvailabilityResult,
      playerUnavailability:unavailabilityResult.data||[],
      playerOtherCoachOccupancy:otherCoachOccupancyResult.rows,
      supportsOtherCoachOccupancy:otherCoachOccupancyResult.supported
    });
  },

  async loadPlayerWorkspace() {
    const currentSeason = getCoachSeason(new Date());
    const [sessions, evaluations, requests, notifications, notificationPreferences, challenges, achievements, coachLinks, videoRows] = await Promise.all([
      unwrap(supabase.from('player_sessions').select('*').eq('player_id', state.user.id).order('session_date', { ascending: false })),
      unwrap(supabase.from('player_evaluations').select('*').eq('player_id', state.user.id).order('evaluated_at', { ascending: false })),
      unwrap(supabase.from('booking_requests').select('*').eq('player_id', state.user.id).order('session_date')),
      notificationService.listPlayer(),
      notificationService.getPreferences(state.user.id),
      unwrap(supabase.from('player_challenges').select('*').eq('player_id', state.user.id).order('created_at', { ascending: false })),
      unwrap(supabase.from('player_achievements').select('*').eq('player_id', state.user.id).order('unlocked_at', { ascending: false })),
      unwrap(supabase.from('coach_players').select('coach_id').eq('player_id', state.user.id)),
      unwrap(supabase.from('player_video_analyses').select('*').eq('player_id', state.user.id).order('created_at',{ascending:false}))
    ]);
    const linkedCoachIds = coachLinks.map(row => row.coach_id);
    const historicalCoachIds = [...new Set([
      ...sessions.map(row => row.created_by),
      ...evaluations.map(row => row.created_by),
      ...challenges.map(row => row.coach_id),
      ...achievements.map(row => row.coach_id)
    ].filter(Boolean))];
    const historyOnlyIds = historicalCoachIds.filter(id => !linkedCoachIds.includes(id));
    const evaluationIds = evaluations.map(row => row.id).filter(Boolean);
    const [coachDirectory, playerCoachHistory, messages, evaluationCriteria] = await Promise.all([
      unwrap(supabase.from('player_coach_directory').select('id,first_name,last_name').order('id')),
      historyOnlyIds.length ? unwrap(supabase.from('profiles').select('id,first_name,last_name,email,archived_at').in('id', historyOnlyIds).order('last_name')) : Promise.resolve([]),
      unwrap(supabase.from('coach_player_messages').select('*').eq('player_id',state.user.id).order('created_at')),
      evaluationIds.length ? unwrap(supabase.from('evaluation_criteria').select('*').in('evaluation_id', evaluationIds)) : Promise.resolve([])
    ]);
    const playerCoaches = coachDirectory.filter(row => linkedCoachIds.includes(row.id));
    let coachProfileRows=[];
    if(linkedCoachIds.length){
      const {data:photoRows,error:photoError}=await supabase.rpc('get_linked_coach_profile_photos');
      if(photoError){
        // La migration photo peut ne pas être encore installée sur cet environnement.
        // L'absence de photo ne doit jamais empêcher un joueur d'ouvrir son espace.
        console.warn('Coach In: photos des coachs liées temporairement indisponibles',photoError.message);
      }else{
        coachProfileRows=photoRows||[];
      }
    }
    const coachAvatarById = new Map((coachProfileRows||[]).map(row=>[String(row.coach_id),row.avatar_url]));
    await Promise.all(playerCoaches.map(async coach=>{
      const value=String(coachAvatarById.get(String(coach.id))||'').trim();
      coach.avatar_url=value||null;
      coach.avatar_signed_url=null;
      if(!value)return;
      if(value.startsWith('https://')){
        coach.avatar_signed_url=value;
        return;
      }
      const prefix='storage:coach-profile-photos:';
      if(!value.startsWith(prefix))return;
      const path=value.slice(prefix.length).replace(/^\\/+/, '');
      // Ne signer que le fichier placé dans le dossier du coach lié au joueur.
      if(!path.startsWith(String(coach.id)+'/'))return;
      try{
        const {data,error}=await supabase.storage.from('coach-profile-photos').createSignedUrl(path,3600,{transform:{width:256,height:256,resize:'contain'}});
        if(error)throw error;
        if(data?.signedUrl)coach.avatar_signed_url=data.signedUrl;
        else console.warn('Coach In: URL signée absente pour la photo du coach',coach.id);
      }catch(error){
        console.warn('Coach In: impossible de charger la photo du coach lié',coach.id,error?.message||error);
      }
    }));
    const activeCoachIds = playerCoaches.map(row => row.id);
    const [sharedCourtOccupancy,clubCourtCapacityResult] = await Promise.all([loadSharedCourtOccupancy(activeCoachIds),activeCoachIds.length?loadClubCourtCapacity():Promise.resolve({rows:[],supported:false})]);
    const nowForLabels=new Date();
    const labelStart=new Date(nowForLabels);labelStart.setDate(labelStart.getDate()-7);
    const labelDate=value=>[value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-');
    const labelEnd=currentSeason.end;
    const playerScheduleLabels=activeCoachIds.length
      ? await unwrap(supabase.rpc('get_player_coach_schedule_labels',{p_coach_ids:activeCoachIds,p_start_date:labelDate(labelStart),p_end_date:labelEnd<labelDate(nowForLabels)?labelDate(nowForLabels):labelEnd}))
      : [];
    const otherCoachOccupancyResult=activeCoachIds.length&&!clubCourtCapacityResult.supported
      ?await loadPlayerOtherCoachOccupancy()
      :{rows:[],supported:false};
    const weeklyAvailability = activeCoachIds.length ? await unwrap(supabase.from('coach_weekly_availability').select('*').in('coach_id',activeCoachIds).eq('season_start',currentSeason.start).eq('active',true).order('weekday').order('start_time')) : [];
    const { data: playerUnavailability = [], error: unavailabilityError } = activeCoachIds.length
      ? await supabase.rpc('get_player_coach_unavailability', { p_coach_ids: activeCoachIds })
      : { data: [], error: null };
    if (unavailabilityError) throw unavailabilityError;
    const {data: playerCardSetting, error: playerCardSettingError} = await supabase.from('player_card_settings').select('*').eq('player_id',state.user.id).maybeSingle();
    if (playerCardSettingError) throw playerCardSettingError;
    const [hydratedMessages, videoAnalyses] = await Promise.all([
      hydrateMessages(messages),
      hydrateVideoAnalyses(videoRows)
    ]);
    const [playerProfileDetails, matchJournal, clubEvents] = await Promise.all([
      supabase.from('player_profile_details').select('*').eq('player_id',state.user.id).maybeSingle().then(({data,error})=>{if(error)throw error;return data;}),
      unwrap(supabase.from('player_match_journal').select('*').eq('player_id',state.user.id).order('match_date',{ascending:false})),
      unwrap(supabase.from('club_events').select('*').order('starts_at'))
    ]);
    state.profile=await hydratePlayerCardPhoto(state.profile);
    Object.assign(state, { clubCourtCapacity:clubCourtCapacityResult.rows, supportsCourtCapacity:clubCourtCapacityResult.supported, playerOtherCoachOccupancy:otherCoachOccupancyResult.rows, supportsOtherCoachOccupancy:otherCoachOccupancyResult.supported, players: [state.profile], sessions, evaluations, bookingRequests: requests, sharedCourtOccupancy, playerScheduleLabels, notifications, notificationPreferences, challenges, achievements, evaluationCriteria, playerCoaches, playerCoachHistory, weeklyAvailability, playerUnavailability, playerCardSettings:playerCardSetting?{[state.user.id]:playerCardSetting}:{}, messages:hydratedMessages, videoAnalyses, playerProfileDetails, matchJournal, clubEvents });
  },

  async revokeCoachPlayerInvitation(invitationId) {
    const {error}=await supabase.rpc('revoke_coach_player_invitation',{p_invitation_id:invitationId});
    if(error)throw error;
  },
  async respondToCoachInvitation(invitationId, accept) {
    const { error } = await supabase.rpc('respond_coach_player_invitation', { p_invitation_id: invitationId, p_accept: accept });
    if (error) throw error;
  },
  async inviteCoachToPlayer(playerId, coachEmail) {
    const { data, error } = await supabase.rpc('invite_coach_to_player', { p_player_id: playerId, p_coach_email: coachEmail });
    if (error) throw error;
    return data;
  },
  async createSession(payload) {
    const { coach_private_notes = '', ...sessionPayload } = payload;
    const { data, error } = await supabase.from('training_sessions').insert(sessionPayload).select().single();
    if (error) throw error;
    if (coach_private_notes.trim()) {
      const { error: noteError } = await supabase.from('coach_session_notes').insert({ session_id: data.id, coach_id: payload.created_by, note: coach_private_notes.trim() });
      if (noteError) {
        const { data: removed, error: cleanupError } = await supabase.from('training_sessions')
          .delete().eq('id', data.id).eq('created_by', payload.created_by).select('id').maybeSingle();
        if (!cleanupError && removed) throw noteError;
        console.error('Coach In · séance créée sans note privée, suppression compensatoire impossible', { noteError, cleanupError });
        return { ...data, private_notes_saved: false };
      }
    }
    return { ...data, private_notes_saved: true };
  },
  async createSessionSeries(payloads) {
    if (!Array.isArray(payloads) || !payloads.length) throw new Error('Aucune séance à créer.');
    const notes=String(payloads[0].coach_private_notes||'').trim();
    const rows=payloads.map(({coach_private_notes,...row})=>row);
    const {data,error}=await supabase.from('training_sessions').insert(rows).select();
    if(error)throw error;
    if(notes){
      const {error:noteError}=await supabase.from('coach_session_notes').insert(data.map(row=>({session_id:row.id,coach_id:payloads[0].created_by,note:notes})));
      if(noteError){
        const {data:removed,error:cleanupError}=await supabase.from('training_sessions').delete()
          .in('id',data.map(row=>row.id)).eq('created_by',payloads[0].created_by).select('id');
        if(!cleanupError && removed?.length===data.length)throw noteError;
        const removedIds=new Set((removed||[]).map(row=>row.id));
        const remainingSessions=data.filter(row=>!removedIds.has(row.id));
        console.error('Coach In · série créée sans notes privées, suppression compensatoire incomplète', { noteError, cleanupError, removedCount:removedIds.size, remainingCount:remainingSessions.length, expectedCount:data.length });
        return { sessions:remainingSessions, private_notes_saved:false };
      }
    }
    return { sessions:data, private_notes_saved:true };
  },
  async updateSession(id, changes, coachId) {
    const { coach_private_notes, ...sessionChanges } = changes;
    const noteChange = privateNoteChange(changes);
    const { data, error } = await supabase.from('training_sessions').update(sessionChanges).eq('id', id).eq('created_by', coachId).select().single();
    if (error) throw error;
    // Une mise à jour de statut (ex. annulation) ne doit jamais effacer les notes privées.
    // Les notes ne sont modifiées que si le formulaire les a explicitement fournies.
    if (!noteChange.shouldSave) return { ...data, private_notes_saved:true };
    const { data: existing, error: readError } = await supabase.from('coach_session_notes').select('session_id,note').eq('session_id',id).eq('coach_id',coachId).maybeSingle();
    if (readError) {
      console.error('Coach In · séance modifiée, lecture de la note privée impossible', readError);
      return { ...data, private_notes_saved:false };
    }
    if(existing){
      const {error:noteError}=await supabase.from('coach_session_notes').update({note:noteChange.note}).eq('session_id',id).eq('coach_id',coachId);
      if(noteError) {
        console.error('Coach In · séance modifiée, note privée non actualisée', noteError);
        return { ...data, private_notes_saved:false };
      }
    }else if(noteChange.note){
      const {error:noteError}=await supabase.from('coach_session_notes').insert({session_id:id,coach_id:coachId,note:noteChange.note});
      if(noteError) {
        console.error('Coach In · séance modifiée, note privée non enregistrée', noteError);
        return { ...data, private_notes_saved:false };
      }
    }
    return { ...data, private_notes_saved:true };
  },
  async saveSessionReview(sessionId, coachId, review) {
    const marker = '<!--COACH_IN_PROGRESS:' + btoa(unescape(encodeURIComponent(JSON.stringify(review)))) + '-->';
    const { data: existing, error: readError } = await supabase.from('coach_session_notes')
      .select('session_id,note').eq('session_id', sessionId).eq('coach_id', coachId).maybeSingle();
    if (readError) throw readError;
    const base = String(existing?.note || '').replace(/\n?\n?<!--COACH_IN_PROGRESS:[A-Za-z0-9+/=]+-->/, '').trim();
    const note = [base, marker].filter(Boolean).join('\n\n');
    if (existing) {
      const { error } = await supabase.from('coach_session_notes').update({ note }).eq('session_id', sessionId).eq('coach_id', coachId);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('coach_session_notes').insert({ session_id: sessionId, coach_id: coachId, note });
      if (error) throw error;
    }
    return review;
  },
  async setSessionFavorite(sessionId, isFavorite, coachId) {
    if (isFavorite) {
      const { error } = await supabase.from('coach_session_favorites').insert({ coach_id: coachId, session_id: sessionId });
      if (error && error.code !== '23505') throw error;
    } else {
      const { error } = await supabase.from('coach_session_favorites').delete().eq('coach_id', coachId).eq('session_id', sessionId);
      if (error) throw error;
    }
  },
  async createEvaluation(payload) {
    const { data, error } = await supabase.from('evaluations').insert(payload).select('id,player_id,session_id,evaluated_at,score,technical_score,tactical_score,physical_score,mental_score,player_visible_comment,created_by,created_at').single();
    if (error) throw error;
    return data;
  },
  async updatePlayer(playerId, changes) {
    const allowed = ['first_name','last_name','birth_date','fft_ranking','age_category','player_type','player_color'];
    const payload = Object.fromEntries(Object.entries(changes).filter(([key]) => allowed.includes(key)));
    if (!playerId) throw new Error('Fiche joueur introuvable : identifiant manquant.');
    if (!payload.first_name?.trim() || !payload.last_name?.trim()) throw new Error('Renseigne le prénom et le nom du joueur.');
    if (!payload.player_color) throw new Error('Choisis une couleur pour ce joueur.');
    const { data, error } = await supabase.from('profiles')
      .update({ ...payload, first_name: payload.first_name.trim(), last_name: payload.last_name.trim() })
      .eq('id', playerId).eq('role', 'player')
      .select('id,first_name,last_name,birth_date,fft_ranking,age_category,player_type,player_color,avatar_url,role')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La fiche n’a pas été modifiée. Vérifie que ce joueur est bien associé à ton compte coach et réessaie.');
    return data;
  },
  async updateCoachSessionObjective(id,changes) { const {data,error}=await supabase.from('coach_session_objectives').update({...changes,updated_at:new Date().toISOString()}).eq('objective_id',id).eq('coach_id',state.user.id).select().single(); if(error)throw error; return data; },
  async createCoachSessionExercise(payload) { const {data,error}=await supabase.from('coach_session_exercises').insert({...payload,coach_id:state.user.id}).select().single(); if(error)throw error; return data; },
  async updateCoachSessionExercise(id,changes) { const {data,error}=await supabase.from('coach_session_exercises').update({...changes,updated_at:new Date().toISOString()}).eq('id',id).eq('coach_id',state.user.id).select().single(); if(error)throw error; return data; },
  async deleteCoachSessionExercise(id) { const {error}=await supabase.from('coach_session_exercises').delete().eq('id',id).eq('coach_id',state.user.id); if(error)throw error; },
  async createLibraryItem(payload) {
    const { data, error } = await supabase.from('session_library').insert(payload).select().single();
    if (error) throw error;
    return data;
  },
  async updateLibraryItem(id, changes, coachId) {
    const { data, error } = await supabase.from('session_library').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id).eq('coach_id', coachId).select().single();
    if (error) throw error;
    return data;
  },
  async createPhysicalProgram(payload) { const {data,error}=await supabase.from('coach_physical_programs').insert({...payload,coach_id:state.user.id}).select().single(); if(error)throw error; return data; },
  async deletePhysicalProgram(id) { const {error}=await supabase.from('coach_physical_programs').delete().eq('id',id).eq('coach_id',state.user.id); if(error)throw error; },
  async loadMessagesForCurrentUser() {
    const isCoach = state.profile?.role === 'coach';
    const field = isCoach ? 'coach_id' : 'player_id';
    const { data, error } = await supabase.from('coach_player_messages').select('*')
      .eq(field, state.user.id).order('created_at');
    if (error) throw error;
    return hydrateMessages(data || []);
  },
  async activateCoachConversation(coachId) {
    const {error}=await supabase.rpc('activate_coach_player_conversation',{p_coach_id:coachId});
    if(error)throw error;
  },
  async markMessageRead(messageId) {
    const {error}=await supabase.rpc('mark_coach_in_message_read',{p_message_id:messageId}); if(error)throw error;
  },
  async sendMessage({coachId,playerId,senderId,body,file}) {
    if(!String(body||'').trim()&&!file)throw new Error('Écris un message ou ajoute une pièce jointe.');
    let attachmentPath=null;
    if(file){if(file.size>52428800)throw new Error('Le fichier dépasse 50 Mo.');const allowed=['image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/plain'];if(!allowed.includes(file.type))throw new Error('Type de fichier non autorisé.');const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');attachmentPath=coachId+'/'+playerId+'/'+crypto.randomUUID()+'-'+safeName;const {error:uploadError}=await supabase.storage.from('coach-in-attachments').upload(attachmentPath,file,{contentType:file.type,upsert:false});if(uploadError)throw uploadError;}
    const {data,error}=await supabase.from('coach_player_messages').insert({coach_id:coachId,player_id:playerId,sender_id:senderId,body,attachment_path:attachmentPath,attachment_name:file?.name||null,attachment_mime:file?.type||null,attachment_size:file?.size||null}).select().single();
    if(error){if(attachmentPath)await supabase.storage.from('coach-in-attachments').remove([attachmentPath]);throw error;}return data;
  },
  async createAvailability(payload) { const {data,error}=await supabase.from('coach_weekly_availability').insert(payload).select().single(); if(error)throw error; return data; },
  async updateAvailability(id,coachId,changes) { const {data,error}=await supabase.from('coach_weekly_availability').update(changes).eq('id',id).eq('coach_id',coachId).select().single(); if(error)throw error; if(!data)throw new Error('Ce créneau est introuvable ou ne t’appartient pas.'); return data; },
  async deleteAvailability(id,coachId) { const {error}=await supabase.from('coach_weekly_availability').delete().eq('id',id).eq('coach_id',coachId); if(error)throw error; },
  async createUnavailability(payload) { const {data,error}=await supabase.from('coach_unavailability').insert({...payload,coach_id:state.user.id}).select().single(); if(error)throw error; return data; },
  async deleteUnavailability(id,coachId) { const {error}=await supabase.from('coach_unavailability').delete().eq('id',id).eq('coach_id',coachId); if(error)throw error; },
  async savePlayerCardSettings(playerId,changes) { const {data,error}=await supabase.rpc('save_player_card_settings',{p_player_id:playerId,p_tier:changes.tier??null,p_overall:changes.overall_override??null,p_stats:changes.stats_override||{}}); if(error)throw error; return data; },
  async updateGroupSeries(id,changes,coachId) {
    if (state.profile?.role !== 'coach' || !state.user?.id || coachId !== state.user.id) {
      throw new Error('Action réservée au coach propriétaire du créneau.');
    }
    const { data, error } = await supabase.rpc('update_group_course_series_with_sessions', {
      p_series_id: id,
      p_series: changes,
      p_excluded_dates: SPECIAL_VACATION_SATURDAYS
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    const futureSessionCount = Number(result?.future_session_count);
    if (result?.series_updated !== true || result?.future_sessions_updated !== true || !Number.isInteger(futureSessionCount)) {
      throw new Error('La base n’a pas confirmé la mise à jour atomique du créneau et de ses séances futures.');
    }
    return { seriesUpdated: true, futureSessionsUpdated: true, futureSessionCount };
  },
  async updateGroupSession(id,changes,coachId) { const {data,error}=await supabase.from('group_sessions').update(changes).eq('id',id).eq('coach_id',coachId).select('id').maybeSingle();if(error)throw error;if(!data)throw new Error('Ce cours collectif est introuvable ou ne t’appartient pas.');return data; },
  async createGroupSession(payload) {
    const { data, error } = await supabase.from('group_sessions').insert(payload).select().single();
    if (error) throw error;
    return data;
  },
  async createGroupSeriesWithSessions(seriesPayload, sessionsPayload, requestId) {
    if (!Array.isArray(sessionsPayload) || !sessionsPayload.length) throw new Error('Aucune séance à enregistrer pour ce créneau.');
    if (!requestId) throw new Error('Identifiant de tentative manquant. Recharge le formulaire puis réessaie.');
    const { data, error } = await supabase.rpc('create_group_course_series_with_sessions', {
      p_request_id: requestId,
      p_series: seriesPayload,
      p_sessions: sessionsPayload
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    const savedCount = Number(result?.saved_count);
    if (!result?.series?.id || savedCount !== sessionsPayload.length) {
      throw new Error('La base n’a pas confirmé la création complète de la série et de ses séances.');
    }
    return { series: result.series, savedCount };
  },
  async createGroupSeries(payload) {
    const { data, error } = await supabase.from('group_course_series').insert(payload).select().single();
    if (error) throw error;
    return data;
  },
  async createGroupSessionsBatch(payload) {
    if (!Array.isArray(payload) || !payload.length) throw new Error('Aucune séance à enregistrer pour ce créneau.');
    const { data, error } = await supabase.from('group_sessions')
      .insert(payload)
      .select('id,series_id,coach_id,session_date,status');
    if (error) throw error;
    if (!Array.isArray(data) || data.length !== payload.length) {
      throw new Error('Enregistrement incomplet des séances : ' + (data?.length || 0) + '/' + payload.length + ' occurrence(s) confirmée(s).');
    }
    return data;
  },
  async verifyGroupSeriesCreation(seriesId, coachId, expectedSessionCount) {
    const { data: series, error: seriesError } = await supabase.from('group_course_series')
      .select('id,coach_id,active')
      .eq('id', seriesId)
      .eq('coach_id', coachId)
      .maybeSingle();
    if (seriesError) throw seriesError;
    if (!series || series.active === false) throw new Error('Le créneau annuel n’a pas été retrouvé après son enregistrement.');
    const { data: sessions, error: sessionsError } = await supabase.from('group_sessions')
      .select('id')
      .eq('series_id', seriesId)
      .eq('coach_id', coachId);
    if (sessionsError) throw sessionsError;
    const savedCount = Array.isArray(sessions) ? sessions.length : 0;
    if (savedCount !== expectedSessionCount) {
      throw new Error('Vérification après enregistrement échouée : ' + savedCount + '/' + expectedSessionCount + ' séance(s) retrouvée(s).');
    }
    return { series, savedCount };
  },
  async deleteGroupSeries(id,coachId) {
    if (state.profile?.role !== 'coach' || !state.user?.id || coachId !== state.user.id) {
      throw new Error('Action réservée au coach propriétaire du créneau.');
    }
    if (!id) throw new Error('Identifiant du créneau collectif manquant.');
    const { data, error } = await supabase.rpc('archive_group_course_series', { p_series_id: id });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (result?.series_deactivated !== true || !Number.isInteger(Number(result?.future_sessions_cancelled))) {
      throw new Error('La base n’a pas confirmé l’archivage complet du cours collectif.');
    }
    return {
      seriesDeactivated: true,
      futureSessionsCancelled: Number(result.future_sessions_cancelled)
    };
  },
  async setGroupCourseRainDay({ coachId, sessionDate, audience, weekday, rainy }) {
    const query = supabase.from('group_course_cancellations');
    if (rainy) {
      const { data, error } = await query.upsert({ coach_id:coachId, session_date:sessionDate, audience, weekday, reason:'Pluie' }, { onConflict:'coach_id,session_date,audience' }).select().single();
      if (error) throw error;
      return data;
    }
    const { error } = await query.delete().eq('coach_id',coachId).eq('session_date',sessionDate).eq('audience',audience);
    if (error) throw error;
    return null;
  }
};
