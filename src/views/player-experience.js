import { state } from '../core/state.js';
import { escapeHtml, formatDate } from '../core/dom.js';
import { getFftRankingCard } from '../domain/fft-ranking.js';

const safe = value => escapeHtml(String(value ?? ''));
const safeHttpUrl = value => { try { const url = new URL(String(value||'')); return ['https:','http:'].includes(url.protocol) ? safe(url.href) : ''; } catch (_) { return ''; } };
const localToday = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
};
const formatStamp = value => value ? new Date(value).toLocaleString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}) : 'Date à préciser';
const initials = profile => [profile?.first_name?.[0],profile?.last_name?.[0]].filter(Boolean).join('').toUpperCase() || 'CI';

export function playerGameCardMarkup(profile={},reports=state.evaluations||[],sessions=state.sessions||[],achievements=state.achievements||[],settings={},options={}) {
  const details=options.profileDetails||{};
  const ranking=profile.fft_ranking||details.fft_ranking||'';
  const card=getFftRankingCard(ranking);
  const rankingMarkup=card.ranking?'<div class="fut-metal-rank"><small>CLASSEMENT FFT</small><strong>'+safe(card.ranking)+'</strong></div>':'';
  const photo=String(profile.avatar_url||'');
  const portrait=photo.startsWith('https://')?'<img src="'+safe(photo)+'" alt="Portrait du joueur">':'<div class="fut-card-photo-placeholder"><strong>'+safe(initials(profile))+'</strong><span>PHOTO JOUEUR</span><small>Portrait à ajouter</small></div>';
  const tennisIdentity=[details.favorite_stroke?'<span>COUP FAVORI · <b>'+safe(details.favorite_stroke)+'</b></span>':'',details.ambition?'<span>AMBITION · <b>'+safe(details.ambition)+'</b></span>':''].filter(Boolean).join('');
  const editable=options.editable?' data-edit-own-player-card="'+safe(profile.id)+'" role="button" tabindex="0" aria-label="Modifier ma carte joueur"':'';
  const recentReports=[...(reports||[])].filter(row=>!profile.id||row.player_id===profile.id).sort((a,b)=>String(b.evaluated_at||b.created_at||'').localeCompare(String(a.evaluated_at||a.created_at||''))).slice(0,3);
  const sectors=[['Technique','technical_score'],['Tactique','tactical_score'],['Mental','mental_score'],['Physique','physical_score']];
  const sectorIcons={Technique:'🎾',Tactique:'♟',Mental:'🧠',Physique:'🏋'};
  const sectorMarkup='<div class="fut-metal-sectors">'+sectors.map(([label,key])=>{const values=recentReports.map(row=>Number(row[key])).filter(value=>Number.isFinite(value)&&value>=0&&value<=20);const average=values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;const percent=average===null?0:Math.max(0,Math.min(100,average/20*100));return '<div class="fut-metal-sector sector-'+label.toLowerCase()+'"><div class="fut-metal-sector-heading"><span class="fut-metal-sector-icon" aria-hidden="true">'+sectorIcons[label]+'</span><b>'+label+'</b></div><i role="img" aria-label="'+label+' : '+(average===null?'pas encore évalué':'progression affichée')+'"><em style="width:'+percent+'%"></em></i></div>';}).join('')+'</div>';
  const photoEdit=options.allowPhotoUpload?'<label class="fut-card-photo-edit" title="Ajouter ou remplacer la photo">📷<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-player-card-photo="'+safe(profile.id)+'" aria-label="Ajouter ou remplacer la photo du joueur"></label>':'';
  const playerName=[profile.first_name,profile.last_name].filter(Boolean).join(' ');
  const age=profile.birth_date?Math.max(0,Math.floor((new Date().setHours(0,0,0,0)-new Date(profile.birth_date+'T00:00:00').getTime())/31557600000)):null;
  const profileMeta=[age===null?'':age+' ans',profile.age_category||'',profile.player_type||'',details.favorite_stroke?'Coup favori · '+details.favorite_stroke:''].filter(Boolean).join(' · ');
  const progressionMarkup=card.ranking?(card.tier.next?'<div class="fut-metal-progression"><div class="fut-metal-progression-copy"><span>PROCHAIN PALIER · '+safe(card.tier.next.toUpperCase())+'</span><strong>'+card.progress+' %</strong></div><div class="fut-metal-progression-track" role="img" aria-label="Progression vers le palier '+safe(card.tier.next)+' : '+card.progress+' pour cent"><i style="width:'+card.progress+'%"></i></div></div>':'<div class="fut-metal-progression fut-metal-progression-max"><div class="fut-metal-progression-copy"><span>PALIER MAXIMAL</span><strong>PLATINE · 100 %</strong></div><div class="fut-metal-progression-track" role="img" aria-label="Palier maximal atteint"><i style="width:100%"></i></div></div>'):'<div class="fut-metal-progression fut-metal-progression-empty"><span>Renseigne ton classement FFT pour suivre ton prochain palier.</span></div>';
  return '<section class="player-game-card fut-inspired-card fut-metal-card player-card-refresh tier-'+card.tier.id+(options.editable?' player-card-self-editable':'')+'"'+editable+'><div class="fut-metal-header"><span>COACH <b>IN</b></span><small>PLAYER CARD</small></div><div class="player-card-refresh-rank">'+(card.ranking?'<small>CLASSEMENT FFT</small><strong>'+safe(card.ranking)+'</strong>':'<small>CLASSEMENT FFT</small><strong>À renseigner</strong>')+'</div><div class="fut-metal-portrait">'+portrait+'<div class="fut-metal-photo-shade"></div>'+photoEdit+'</div><div class="fut-metal-player"><div class="fut-metal-name"><h2>'+safe(playerName||'Joueur COACH IN')+'</h2><span>'+safe(profileMeta||'FICHE À COMPLÉTER')+'</span></div><div class="fut-metal-crest"><span>'+card.tier.mark+'</span><b>'+safe(card.tier.name.toUpperCase())+'</b></div></div>'+progressionMarkup+sectorMarkup+'<div class="fut-metal-footer"><span>MES 4 PILIERS · 3 DERNIERS BILANS</span><span>COACH IN</span></div></section>';
}
export function playerUltimateCard() {
  const profile=state.profile||{};
  return playerGameCardMarkup(profile,state.evaluations||[],state.sessions||[],state.achievements||[],state.playerCardSettings?.[profile.id]||{},{editable:true,profileDetails:state.playerProfileDetails||{}});
}

export function playerTennisPage() {
  const profile = state.profile || {};
  const details = state.playerProfileDetails || {};
  const sessions = state.sessions || [];
  const reports = state.evaluations || [];
  const achievements = state.achievements || [];
  const matches = state.matchJournal || [];
  const latestChallenge = (state.challenges||[]).find(row=>row.status==='active');
  const wins = matches.filter(row=>row.result==='Victoire').length;
  const bestRecent = matches.find(row=>row.result==='Victoire');
  const skills = achievements.slice(0,6).map(row=>'<span class="passport-skill">✦ '+safe(row.criterion)+'</span>').join('');
  return `
    <section class="passport-hero">
      <div class="passport-avatar passport-avatar-current">${String(profile.avatar_url||'').startsWith('https://')?'<img src="'+safe(profile.avatar_url)+'" alt="Portrait du joueur">':safe(initials(profile))}</div>
      <div class="passport-identity"><p class="eyebrow">MON PROFIL TENNIS · COACH IN</p><h2>${safe(profile.first_name)} ${safe(profile.last_name)}</h2><p>${safe(profile.player_type||'Profil joueur')} · ${safe(profile.age_category||'Catégorie non renseignée')}</p><div class="passport-tags"><span>Classement FFT : <b>${safe(profile.fft_ranking||'Non renseigné')}</b></span><span>Depuis le ${formatDate(profile.created_at,{month:'long',year:'numeric'})}</span></div></div>
      <span class="passport-stamp">CI<span>+</span></span>
    </section>
    <section class="panel">
      <div class="section-heading"><div><p class="eyebrow">MES ACQUIS</p><h2>Les compétences gagnées</h2></div><span class="tag tag-green">${achievements.length} palier(s)</span></div>
      <div class="passport-skills">${skills||'<p class="chart-empty">Tes réussites validées par tes coachs apparaîtront ici. Elles ne sont jamais ajoutées automatiquement.</p>'}</div>
      ${bestRecent?'<p class="passport-highlight">🏆 Dernière victoire renseignée : <b>'+safe(bestRecent.opponent_name||'Adversaire')+'</b> · '+safe(bestRecent.score||'Score non renseigné')+'</p>':''}
    </section>
    `;
}

export function playerMatchesPage() {
  const rows = [...(state.matchJournal||[])].sort((a,b)=>String(b.match_date).localeCompare(String(a.match_date)));
  const wins=rows.filter(row=>row.result==='Victoire').length;
  const losses=rows.filter(row=>row.result==='Défaite').length;
  return `
    <section class="welcome-panel match-journal-hero"><div><p class="eyebrow">MON TENNIS · JOURNAL DE MATCH</p><h2>Chaque match t’apprend quelque chose.</h2><p>Note tes résultats, tes sensations et ce que tu veux retrouver à l’entraînement. Ce journal reste privé : seul ton compte joueur y accède.</p></div><div class="welcome-mark">✎</div></section>
    <div class="stats-grid"><article class="stat-card green"><span>Victoires</span><strong>${wins}</strong><small>Matchs renseignés</small></article><article class="stat-card orange"><span>Défaites</span><strong>${losses}</strong><small>Matchs renseignés</small></article><article class="stat-card blue"><span>Matchs</span><strong>${rows.length}</strong><small>Dans ton journal personnel</small></article><article class="stat-card purple"><span>Taux de victoire</span><strong>${rows.length?Math.round(wins/rows.length*100)+'%':'—'}</strong><small>Sur les résultats renseignés</small></article></div>
    <section class="panel"><div class="section-heading"><div><p class="eyebrow">APRÈS TON MATCH</p><h2>Ajouter un match</h2></div><span class="tag">Carnet personnel</span></div>
      <form id="player-match-form" class="form-grid">
        <label>Date du match<input type="date" name="match_date" value="${localToday()}" required></label>
        <label>Résultat<select name="result" required><option value="Victoire">Victoire</option><option value="Défaite">Défaite</option><option value="Égalité">Égalité</option></select></label>
        <label>Adversaire<input name="opponent_name" maxlength="100" placeholder="Nom de l’adversaire" required></label>
        <label>Classement adverse<input name="opponent_ranking" maxlength="30" placeholder="Ex. : 15/3"></label>
        <label>Tournoi / championnat<input name="competition" maxlength="120" placeholder="Nom de la compétition"></label>
        <label>Score<input name="score" maxlength="80" placeholder="Ex. : 6/4 3/6 10/7"></label>
        <label class="span-2">Comment je me suis senti<textarea name="feelings" rows="2" maxlength="800" placeholder="Énergie, confiance, stress, concentration…"></textarea></label>
        <label>Ce qui a bien fonctionné<textarea name="worked_well" rows="3" maxlength="1000" placeholder="Mes réussites du jour…"></textarea></label>
        <label>Ce que je veux améliorer<textarea name="to_improve" rows="3" maxlength="1000" placeholder="Un point à retravailler…"></textarea></label>
        <div class="span-2 dialog-actions"><button class="btn primary" type="submit">＋ Enregistrer mon match</button></div>
      </form>
    </section>
    <section class="panel"><div class="section-heading"><div><p class="eyebrow">MON HISTORIQUE</p><h2>Mes matchs</h2></div><span class="tag">${rows.length} enregistré(s)</span></div>
      ${rows.map(row=>`<article class="match-journal-card"><div class="match-journal-top"><div><span class="journal-date">${formatDate(row.match_date,{day:'2-digit',month:'long',year:'numeric'})} · ${safe(row.competition||'Match')}</span><h3>${safe(row.opponent_name||'Adversaire')} <small>${safe(row.opponent_ranking||'')}</small></h3></div><span class="tag ${row.result==='Victoire'?'tag-green':row.result==='Défaite'?'tag-orange':''}">${safe(row.result)}</span></div><strong class="match-score">${safe(row.score||'Score non renseigné')}</strong><div class="match-reflection-grid"><div><b>Mes sensations</b><p>${safe(row.feelings||'Non renseigné')}</p></div><div><b>Ce qui a marché</b><p>${safe(row.worked_well||'Non renseigné')}</p></div><div><b>À retravailler</b><p>${safe(row.to_improve||'Non renseigné')}</p></div></div><div class="match-card-actions"><button class="btn danger" data-delete-match="${safe(row.id)}">Supprimer</button></div></article>`).join('')||'<div class="empty-state"><div class="empty-icon">✎</div><h3>Ton journal commence ici</h3><p>Ajoute ton prochain match pour garder une trace de tes sensations et de tes progrès.</p></div>'}
    </section>`;
}

export function clubLifePage(isCoach=false) {
  const events=[...(state.clubEvents||[])].filter(row=>!Number.isNaN(new Date(row.starts_at).getTime())).sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at)));
  const now=Date.now();
  const eventEnd=row=>new Date(row.ends_at||row.starts_at).getTime();
  const upcoming=events.filter(row=>eventEnd(row)>=now);
  const past=events.filter(row=>eventEnd(row)<now);
  const seasonLabel=row=>{
    const date=new Date(row.starts_at);
    const year=date.getFullYear()-(date.getMonth()<8?1:0);
    return `${year}–${year+1}`;
  };
  const pastSeasons=[...new Set(past.map(seasonLabel))].sort((a,b)=>Number(b.slice(0,4))-Number(a.slice(0,4)));
  const dateRange=row=>{
    const start=new Date(row.starts_at);
    const end=row.ends_at?new Date(row.ends_at):start;
    if(Number.isNaN(start.getTime())) return 'Date à confirmer';
    const day=value=>value.toLocaleDateString('fr-FR',{day:'numeric'});
    const month=value=>value.toLocaleDateString('fr-FR',{month:'long'});
    const year=value=>value.toLocaleDateString('fr-FR',{year:'numeric'});
    const sameDay=start.toDateString()===end.toDateString();
    const sameMonth=start.getMonth()===end.getMonth()&&start.getFullYear()===end.getFullYear();
    if(sameDay) return start.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    if(sameMonth) return `Du ${day(start)} au ${day(end)} ${month(end)} ${year(end)}`;
    return `Du ${start.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})} au ${end.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})}`;
  };
  const timeRange=row=>{
    const start=new Date(row.starts_at);
    const end=row.ends_at?new Date(row.ends_at):null;
    if(Number.isNaN(start.getTime())) return '';
    const time=value=>value.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
    if(!end||Number.isNaN(end.getTime())||start.getTime()===end.getTime()) return time(start);
    if(start.toDateString()===end.toDateString()) return `${time(start)} – ${time(end)}`;
    const stamp=value=>value.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})+' · '+time(value);
    return `${stamp(start)} → ${stamp(end)}`;
  };
  const eventCard=(row,isPast=false)=>{
    const link=safeHttpUrl(row.signup_url);
    const start=new Date(row.starts_at);
    const dateLabel=dateRange(row);
    const end=row.ends_at?new Date(row.ends_at):null;
    const validEnd=end&&!Number.isNaN(end.getTime())?end:null;
    const clock=value=>value.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
    const scheduleMarkup=validEnd&&start.toDateString()!==validEnd.toDateString()
      ? '<span class="club-event-time-point"><small>DÉBUT</small><strong>'+clock(start)+'</strong></span><span class="club-event-time-separator" aria-hidden="true">→</span><span class="club-event-time-point"><small>FIN</small><strong>'+clock(validEnd)+'</strong></span>'
      : '<strong class="club-event-time-single">'+safe(timeRange(row)||'Horaire à confirmer')+'</strong>';
    return `<article class="club-event-card ${isPast?'is-past':''}">
      <div class="club-event-date"><span class="club-event-date-month">${Number.isNaN(start.getTime())?'CLUB':start.toLocaleDateString('fr-FR',{month:'short'}).replace('.','')}</span><strong>${Number.isNaN(start.getTime())?'—':start.toLocaleDateString('fr-FR',{day:'2-digit'})}</strong><span class="club-event-date-year">${Number.isNaN(start.getTime())?'':start.toLocaleDateString('fr-FR',{year:'numeric'})}</span></div>
      <div class="club-event-body">
        <div class="club-event-meta"><span class="club-event-type">${safe(row.event_type||'Événement')}</span><span class="club-event-state">${isPast?'✓ ÉVÉNEMENT TERMINÉ':'● À VENIR'}</span></div>
        <h3>${safe(row.title)}</h3>
        <div class="club-event-date-range"><span aria-hidden="true">▦</span><strong>${safe(dateLabel)}</strong></div>
        ${row.description?'<p>'+safe(row.description)+'</p>':''}
        <div class="club-event-details">
          <div class="club-event-info-tile club-event-time-tile"><span class="club-event-info-icon" aria-hidden="true">◷</span><div class="club-event-info-copy"><b>HORAIRES</b><div class="club-event-schedule">${scheduleMarkup}</div></div></div>
          <div class="club-event-info-tile club-event-place-tile"><span class="club-event-info-icon" aria-hidden="true">⌖</span><div class="club-event-info-copy"><b>LIEU</b><strong class="club-event-place-value">${safe(row.location||'Lieu à confirmer')}</strong></div></div>
        </div>
        ${link?'<a class="btn subtle club-signup" href="'+link+'" target="_blank" rel="noopener noreferrer">Informations / inscription ↗</a>':''}
      </div>
      ${isCoach&&row.created_by===state.user?.id?'<button class="btn danger" data-delete-club-event="'+safe(row.id)+'">Supprimer</button>':''}
    </article>`;
  };
  return `
    <section class="welcome-panel club-life-hero"><div><p class="eyebrow">MON CLUB · LA VIE DU CLUB</p><h2>Le tennis se vit aussi en dehors du court.</h2><p>Retrouve ici les tournois, animations, stages et rendez-vous proposés par le club.</p></div><div class="welcome-mark">♧</div></section>
    ${isCoach?`<section class="panel"><div class="section-heading"><div><p class="eyebrow">COMMUNICATION CLUB</p><h2>Publier un événement</h2></div><span class="tag">Visible par les joueurs</span></div><form id="club-event-form" class="form-grid">
      <label class="span-2">Nom de l’événement<input name="title" maxlength="140" placeholder="Ex. : Tournoi interne de printemps" required></label>
      <label>Type<select name="event_type"><option>Tournoi</option><option>Stage</option><option>Animation</option><option>Vie du club</option><option>Compétition</option><option>Autre</option></select></label>
      <label>Lieu<input name="location" maxlength="160" placeholder="Ex. : Tennis Club…"></label>
      <label>Date et heure de début<input type="datetime-local" name="starts_at" required></label>
      <label>Date et heure de fin<input type="datetime-local" name="ends_at"></label>
      <label class="span-2">Description<textarea name="description" rows="3" maxlength="1500" placeholder="Programme, public concerné, informations utiles…"></textarea></label>
      <label class="span-2">Lien d’inscription (facultatif)<input type="url" name="signup_url" placeholder="https://…"></label>
      <div class="span-2 dialog-actions"><button class="btn primary" type="submit">＋ Publier dans la vie du club</button></div>
    </form></section>`:''}
    <section class="panel"><div class="section-heading"><div><p class="eyebrow">À VENIR</p><h2>Les prochains rendez-vous</h2></div><span class="tag tag-green">${upcoming.length} événement(s)</span></div>${upcoming.map(eventCard).join('')||'<div class="empty-state"><h3>Pas encore d’événement annoncé</h3><p>Les prochains tournois, stages et animations apparaîtront ici.</p></div>'}</section>
    ${past.length?`<section class="panel club-history-panel"><div class="section-heading"><div><p class="eyebrow">SOUVENIRS DU CLUB</p><h2>Historique des saisons</h2><p class="club-history-subtitle">Tous les événements terminés, classés par saison sportive.</p></div><span class="tag">${past.length} archive(s)</span></div>${pastSeasons.map(season=>`<section class="club-season-group"><div class="club-season-heading"><span class="club-season-icon">▣</span><div><span>ARCHIVES DE LA SAISON</span><h3>Saison ${season}</h3></div><b>${past.filter(row=>seasonLabel(row)===season).length} événement(s)</b></div>${past.filter(row=>seasonLabel(row)===season).slice().reverse().map(row=>eventCard(row,true)).join('')}</section>`).join('')}</section>`:''}`;
}
