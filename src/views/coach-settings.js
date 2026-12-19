import { escapeHtml } from '../core/dom.js';
import { state } from '../core/state.js';

const notificationOptions = [
  ['messages','Nouveaux messages','Quand un joueur t’écrit.',false],
  ['progress','Défis et réussites','Quand une progression est enregistrée.',false],
  ['session_changes','Modifications de séances','Quand une séance suivie est modifiée.',false],
  ['club_news','Actualités du club','Informations et événements du club.',false]
];
const timeZones=[['Europe/Paris','France métropolitaine (Paris)'],['Europe/Brussels','Belgique (Bruxelles)'],['Europe/London','Royaume-Uni (Londres)'],['Europe/Madrid','Espagne (Madrid)'],['Europe/Rome','Italie (Rome)'],['UTC','UTC']];
const select=(name,label,values,current,help='')=>'<label class="field"><span>'+label+'</span><select name="'+name+'">'+values.map(([v,l])=>'<option value="'+v+'" '+(String(current)===v?'selected':'')+'>'+l+'</option>').join('')+'</select>'+(help?'<small>'+help+'</small>':'')+'</label>';
const field=(name,label,value,type='text',help='')=>'<label class="field"><span>'+label+'</span><input name="'+name+'" type="'+type+'" value="'+escapeHtml(String(value??''))+'">'+(help?'<small>'+help+'</small>':'')+'</label>';
export function coachSettingsPage(){
 if(state.profile?.role!=='coach')return '<section class="panel"><h2>Accès réservé</h2><p>Les paramètres sont réservés aux coachs.</p></section>';
 const s=state.coachSettings||{}, p=s.preferences||{}, n=state.notificationPreferences||{};
 const today=new Date(),todayISO=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
 const name=[state.profile.first_name,state.profile.last_name].filter(Boolean).join(' '),email=state.user?.email||state.profile.email||'';
 const nav=[['profile','Profil et espace','Identité, coordonnées et connexion','♙'],['planning','Planning et disponibilités','Horaires, activation et blocages','▦'],['groups','Cours collectifs et compteurs','Périodes, dates et objectifs','◷'],['sessions','Séances et bibliothèque','Contenus, matériel et structure','◎'],['visual','Réservations et notifications','Couleurs et alertes','♧']];
 const navHtml=nav.map(([id,t,d,i],idx)=>'<button type="button" class="settings-category '+(idx===0?'is-active':'')+'" data-settings-tab="'+id+'"><span class="settings-category-icon">'+i+'</span><span><strong>'+t+'</strong><small>'+d+'</small></span><span>›</span></button>').join('');
 const notificationHtml=notificationOptions.map(([key,label,desc])=>'<label class="setting-toggle"><span><strong>'+label+'</strong><small>'+desc+'</small></span><input type="checkbox" name="'+key+'" '+(n[key]!==false?'checked':'')+'></label>').join('');
 return `<div class="settings-page settings-hub">
 <section class="panel settings-intro"><div><p class="eyebrow">ESPACE COACH</p><h2>Paramètres</h2><p>Configure ton espace et tes habitudes de travail. Chaque réglage est enregistré pour ton compte coach.</p></div><div class="settings-identity"><span class="settings-avatar">${escapeHtml((name||'C').slice(0,1).toUpperCase())}</span><span><strong>${escapeHtml(name||'Coach')}</strong><small>${escapeHtml(email)}</small></span></div></section>
 <div class="settings-hub-layout"><nav class="settings-category-list" aria-label="Rubriques des paramètres">${navHtml}</nav>
 <section class="panel settings-editor">
 <form id="coach-settings-hub-form">
 <section class="settings-pane is-active" data-settings-pane="profile"><p class="eyebrow">MON ESPACE</p><h3>Profil et espace personnel</h3>
 <div class="form-grid">${field('first_name','Prénom',state.profile.first_name)}${field('last_name','Nom',state.profile.last_name)}</div>
 <label class="field"><span>Photo de profil</span><input type="file" name="avatar_file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG ou WEBP · 5 Mo maximum. La photo est enregistrée dans ton espace privé.</small></label>
 <div class="coach-photo-selection-preview" data-coach-photo-preview>${state.profile.avatar_signed_url?'<img class="coach-profile-photo-preview" src="'+escapeHtml(state.profile.avatar_signed_url)+'" alt="Photo du coach">':'<p class="tiny muted" data-photo-placeholder>Aucune nouvelle photo sélectionnée.</p>'}<p class="tiny muted" data-photo-filename></p></div>
 <div class="form-grid">${field('phone','Téléphone',s.phone,'tel')}${field('professionalTitle','Présentation professionnelle',s.professional_title)}</div>
 <label class="field"><span>Biographie</span><textarea name="bio" rows="3" maxlength="1000">${escapeHtml(s.bio||'')}</textarea></label>
 ${select('timezone','Fuseau horaire',timeZones,s.timezone||'Europe/Paris')}
 ${select('home_page','Page d’accueil au démarrage',[['dashboard','Tableau de bord'],['planning','Planning des coachs'],['players','Mes joueurs'],['sessions','Séances'],['notifications','Notifications']],p.home_page||'dashboard')}
 <div class="settings-subheading">Connexion sécurisée</div><p class="settings-help">L’adresse e-mail et le mot de passe restent gérés par Supabase Auth. Les rôles et les liens coach-joueur ne sont pas modifiables ici.</p>
 <div class="form-grid">${field('email','Adresse e-mail',email,'email')}${field('password','Nouveau mot de passe','','password','8 caractères minimum')}</div>
 </section>
 <section class="settings-pane" data-settings-pane="planning"><p class="eyebrow">ORGANISATION</p><h3>Planning et disponibilités</h3><p class="settings-help">Définis tes préférences de présentation et de période. Les horaires déjà validés, les cours collectifs verrouillés et le planning de l’autre coach ne sont jamais écrasés par ces réglages.</p>
 <div class="form-grid">${field('planning_start','Début de journée',p.planning_start||'08:00','time')}${field('planning_end','Fin de journée',p.planning_end||'22:00','time')}</div>
 <div class="form-grid">${field('season_start','Début de saison',p.season_start||'2026-09-14','date')}${field('season_end','Fin de saison',p.season_end||'2027-06-20','date')}</div>
 <div class="form-grid">${select('slot_activation','Activation des créneaux',[['manual','Activation manuelle'],['season','Sur toute la période de saison']],p.slot_activation||'season')}${select('block_display','Affichage des blocages',[['visible','Afficher les créneaux bloqués'],['compact','Afficher en mode compact']],p.block_display||'visible')}</div>
 <div class="settings-notice">Les préférences sont enregistrées ici. Elles ne modifient pas automatiquement les disponibilités réelles tant que tu ne les appliques pas dans le planning.</div>
 </section>
 <section class="settings-pane" data-settings-pane="groups"><p class="eyebrow">SUIVI ANNUEL</p><h3>Cours collectifs et compteurs</h3><p class="settings-help">Crée un créneau récurrent en choisissant son jour et son horaire : Coach In génère automatiquement toutes les occurrences de la saison, en respectant les jours fériés et le calendrier scolaire Zone B. Chaque coach conserve ses propres créneaux et compteurs.</p>
 <div class="form-grid">${field('counter_start','Début du compteur',p.counter_start||'2026-09-14','date')}${field('counter_end','Fin du compteur',p.counter_end||'2027-06-20','date')}</div>
 <div class="form-grid">${field('children_goal','Objectif cours enfants',p.children_goal??30,'number')}${field('adult_goal','Objectif autres cours collectifs',p.adult_goal??28,'number')}</div>
 <div class="settings-counter-toolbar"><div><strong>Créneaux récurrents</strong><small>Un compteur indépendant par jour, horaire et public.</small></div><button type="button" class="btn primary" data-action="add-group-series">+ Ajouter un créneau</button></div>
 <div class="settings-counter-series">${(state.groupSeries||[]).filter(row=>row.active!==false).sort((a,b)=>Number(a.weekday)-Number(b.weekday)||String(a.start_time).localeCompare(String(b.start_time))).map(row=>{const days=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];const dates=(state.groupSessions||[]).filter(session=>session.series_id===row.id&&session.status==='scheduled').length;return '<article class="settings-counter-card"><div><strong>'+escapeHtml(row.title||'Cours collectif')+'</strong><small>'+days[Number(row.weekday)]+' · '+String(row.start_time||'').slice(0,5)+'–'+String(row.end_time||'').slice(0,5)+' · '+(row.audience==='enfants'?'Enfants':'Adultes')+' · Objectif '+Number(row.target_sessions||0)+'</small><small>'+dates+' date(s) matérialisée(s) dans le planning</small></div><div class="settings-counter-actions"><button type="button" class="btn subtle" data-edit-series="'+escapeHtml(row.id)+'">Modifier</button><button type="button" class="btn primary" data-generate-series="'+escapeHtml(row.id)+'">Générer / compléter les dates</button></div></article>';}).join('')||'<p class="settings-empty">Aucun créneau récurrent. Ajoute un jour et un horaire pour créer ton premier compteur.</p>'}</div>
 <div class="settings-counter-toolbar"><div><strong>Exceptions ponctuelles</strong><small>Ajoute une séance exceptionnelle ou annule une seule date sans toucher à la récurrence.</small></div><button type="button" class="btn subtle" data-action="new-group-session">+ Ajouter une date</button></div>
 <div class="settings-counter-exceptions">${(state.groupSessions||[]).filter(row=>row.session_date>=todayISO&&row.status==='scheduled').sort((a,b)=>String(a.session_date).localeCompare(String(b.session_date))).slice(0,12).map(row=>'<article class="settings-counter-exception"><span><strong>'+escapeHtml(row.title||'Cours collectif')+'</strong><small>'+escapeHtml(row.session_date)+' · '+String(row.start_time||'').slice(0,5)+'–'+String(row.end_time||'').slice(0,5)+'</small></span><button type="button" class="btn danger subtle" data-cancel-group="'+escapeHtml(row.id)+'">Annuler cette date</button></article>').join('')||'<p class="settings-empty">Aucune date planifiée à venir.</p>'}</div>
 <label class="field"><span>Dates supplémentaires hors récurrence (une date par ligne, AAAA-MM-JJ)</span><textarea name="counter_include_dates" rows="2" placeholder="2027-05-08">${escapeHtml((p.counter_include_dates||[]).join('\\n'))}</textarea><small>Ces dates alimentent le compteur correspondant au jour de la semaine. Pour créer aussi le cours dans le planning, utilise « Ajouter une date ».</small></label>
 <label class="field"><span>Dates à exclure ponctuellement du compteur (une date par ligne, AAAA-MM-JJ)</span><textarea name="counter_exclude_dates" rows="2" placeholder="2027-01-04">${escapeHtml((p.counter_exclude_dates||[]).join('\\n'))}</textarea></label>
 <div class="settings-notice">Annuler une date ne supprime pas l’historique : la séance est marquée comme annulée et n’est plus comptée comme réalisée. Les jours fériés sont écartés automatiquement selon les règles actuelles du calendrier collectif.</div>
 </section>
 <section class="settings-pane" data-settings-pane="sessions"><p class="eyebrow">PÉDAGOGIE</p><h3>Séances et bibliothèque</h3><p class="settings-help">Ces préférences servent de base aux propositions de séances. Chaque séance peut toujours être adaptée manuellement.</p>
 <div class="form-grid">${select('default_session_profile','Public habituel',[['child','Enfants'],['teen','Adolescents'],['adult','Adultes']],p.default_session_profile||'teen')}${select('default_session_level','Niveau habituel',[['beginner','Débutant / loisir'],['intermediate','Intermédiaire'],['competition','Compétition']],p.default_session_level||'intermediate')}</div>
 <div class="form-grid">${select('session_balance','Orientation des séances',[['balanced','Équilibrée'],['technique','Priorité technique'],['tactical','Priorité tactique'],['physical','Priorité physique']],p.session_balance||'balanced')}${select('session_duration','Durée par défaut',[['60','1 heure'],['90','1 h 30'],['120','2 heures']],String(p.session_duration||'60'))}</div>
 <div class="settings-subheading">Matériel à proposer</div>
 ${['plots','échelle de coordination','haies','cordes à sauter','élastiques','haltères','médecine-ball','balles'].map((v)=>'<label class="setting-toggle"><span><strong>'+v[0].toUpperCase()+v.slice(1)+'</strong></span><input type="checkbox" name="equipment" value="'+v+'" '+((p.equipment||['plots','balles','échelle de coordination']).includes(v)?'checked':'')+'></label>').join('')}
 <label class="field"><span>Thèmes favoris (un par ligne)</span><textarea name="favorite_themes" rows="3">${escapeHtml((p.favorite_themes||['Construction','Attaque','Défense']).join('\n'))}</textarea></label>
 </section>
 <section class="settings-pane" data-settings-pane="visual"><p class="eyebrow">EXPÉRIENCE</p><h3>Réservations et notifications</h3><p class="settings-help">Les couleurs personnalisent uniquement l’affichage : elles ne changent jamais le statut réel d’une réservation.</p>
 <div class="form-grid">${field('color_pending','Couleur en attente',p.color_pending||'#e5a23b','color')}${field('color_confirmed','Couleur confirmée',p.color_confirmed||'#2f9e72','color')}${field('color_cancelled','Couleur annulée',p.color_cancelled||'#9b5962','color')}${field('color_blocked','Couleur créneau bloqué',p.color_blocked||'#65758b','color')}</div>
 <div class="settings-subheading">Notifications facultatives</div><div class="settings-toggle-list">${notificationHtml}</div>
 <p class="settings-notice">Les alertes indispensables aux demandes, décisions, annulations, changements et rappels de réservation restent actives pour protéger le bon fonctionnement des réservations.</p>
 </section>
 <div class="settings-form-actions"><button class="btn primary" type="submit">Enregistrer les réglages</button></div>
 </form></section></div></div>`;
}
