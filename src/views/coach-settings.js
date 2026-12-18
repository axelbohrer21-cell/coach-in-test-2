import { escapeHtml } from '../core/dom.js';
import { state } from '../core/state.js';

const notificationOptions = [
  ['booking_requests', 'Demandes de réservation', 'Indispensable au traitement des demandes.', true],
  ['booking_decisions', 'Réponses aux demandes', 'Indispensable au suivi des décisions.', true],
  ['booking_changes', 'Annulations et changements', 'Indispensable à la synchronisation des réservations.', true],
  ['reminders_24h', 'Rappels avant les cours', 'Rappel utile à la bonne tenue des cours.', true],
  ['messages', 'Nouveaux messages', 'Quand un joueur t’écrit.', false],
  ['progress', 'Défis et réussites', 'Quand une progression est enregistrée.', false],
  ['session_changes', 'Modifications de séances', 'Quand une séance suivie est modifiée.', false],
  ['club_news', 'Actualités du club', 'Informations et événements du club.', false]
];

const timeZones = [
  ['Europe/Paris', 'France métropolitaine (Paris)'],
  ['Europe/Brussels', 'Belgique (Bruxelles)'],
  ['Europe/London', 'Royaume-Uni (Londres)'],
  ['Europe/Madrid', 'Espagne (Madrid)'],
  ['Europe/Rome', 'Italie (Rome)'],
  ['UTC', 'UTC']
];

export function coachSettingsPage() {
  if (state.profile?.role !== 'coach') {
    return '<section class="panel"><h2>Accès réservé</h2><p>Les paramètres de gestion sont réservés aux coachs.</p></section>';
  }
  const settings = state.coachSettings || { timezone: 'Europe/Paris' };
  const preferences = state.notificationPreferences || {};
  const name = [state.profile.first_name, state.profile.last_name].filter(Boolean).join(' ');
  const email = state.user?.email || state.profile.email || '';
  const timezoneOptions = timeZones.map(([value, label]) =>
    '<option value="' + value + '" ' + (settings.timezone === value ? 'selected' : '') + '>' + label + '</option>'
  ).join('');
  const notifications = notificationOptions.map(([key, label, description, required]) =>
    '<label class="setting-toggle"><span><strong>' + label + '</strong><small>' + description + '</small></span><input type="checkbox" name="' + key + '" ' + (required ? 'checked disabled' : (preferences[key] !== false ? 'checked' : '')) + '></label>'
  ).join('');
  const shortcuts = [
    ['planning', 'Planning et disponibilités', 'Gérer mes plages réservables et mes indisponibilités', '▦'],
    ['group-calendar', 'Cours collectifs', 'Gérer mes groupes, séries et compteurs', '◷'],
    ['sessions', 'Séances et bibliothèque', 'Gérer mes contenus et mes séances', '◎'],
    ['notifications', 'Réservations et notifications', 'Traiter les demandes et consulter les alertes', '♧']
  ].map(([page, title, description, icon]) =>
    '<button type="button" class="panel settings-shortcut" data-settings-go="' + page + '"><span class="settings-shortcut-icon">' + icon + '</span><span><strong>' + title + '</strong><small>' + description + '</small></span><span aria-hidden="true">→</span></button>'
  ).join('');

  return `
    <div class="settings-page">
      <section class="panel settings-intro">
        <div><p class="eyebrow">ESPACE PERSONNEL</p><h2>Paramètres et gestion de mon compte</h2>
        <p>Centralise tes préférences et accède directement aux outils de gestion de ton activité.</p></div>
        <div class="settings-identity"><span class="settings-avatar">${escapeHtml((name || 'C').slice(0,1).toUpperCase())}</span><span><strong>${escapeHtml(name || 'Coach')}</strong><small>${escapeHtml(email)}</small></span></div>
      </section>

      <section class="panel">
        <div class="section-heading"><div><p class="eyebrow">PROFIL DU COACH</p><h3>Mes informations personnelles et professionnelles</h3></div></div>
        <form id="coach-profile-form" class="settings-security-form">
          <label class="field"><span>Prénom</span><input type="text" name="first_name" maxlength="80" value="${escapeHtml(state.profile.first_name || '')}" autocomplete="given-name" required></label>
          <label class="field"><span>Nom</span><input type="text" name="last_name" maxlength="80" value="${escapeHtml(state.profile.last_name || '')}" autocomplete="family-name" required></label>
          <label class="field"><span>Photo de profil</span><input type="file" name="avatar_file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG ou WEBP · 5 Mo maximum. Photo stockée dans un espace privé. La photo choisie apparaît immédiatement ci-dessous ; elle sera conservée après « Enregistrer mon profil ».</small></label><div class="coach-photo-selection-preview" data-coach-photo-preview aria-live="polite">${state.profile.avatar_signed_url ? '<img class="coach-profile-photo-preview" src="' + escapeHtml(state.profile.avatar_signed_url) + '" alt="Photo de profil du coach">' : '<p class="tiny muted" data-photo-placeholder>Aucune nouvelle photo sélectionnée.</p>'}<p class="tiny muted" data-photo-filename></p></div>
          <button class="btn primary" type="submit">Enregistrer mon profil</button>
        </form>
        <p class="tiny muted">Ta photo est stockée en privé et accessible uniquement à ton compte coach. Le rôle, les droits administrateur, l’e-mail et les liens coach-joueur restent protégés.</p>
        <div class="section-heading"><div><h3>Mes coordonnées et ma présentation</h3><p class="muted">Ces informations restent privées dans ton espace coach.</p></div></div>
        ${settings.profile_details_available === false ? '<p class="settings-migration-notice" role="status">' + escapeHtml(settings.profile_details_notice || 'Ces champs seront activés après la mise à niveau de la base.') + '</p>' : ''}
        <form id="coach-profile-details-form">
          <div class="form-grid">
            <label class="field"><span>Téléphone</span><input name="phone" type="tel" value="${escapeHtml(settings.phone || '')}" maxlength="40" autocomplete="tel" placeholder="06 00 00 00 00" ${settings.profile_details_available === false ? 'disabled' : ''}></label>
            <label class="field"><span>Présentation professionnelle</span><input name="professionalTitle" value="${escapeHtml(settings.professional_title || '')}" maxlength="100" placeholder="Ex. Enseignant diplômé d’État" ${settings.profile_details_available === false ? 'disabled' : ''}></label>
          </div>
          <label class="field"><span>Présentation / biographie</span><textarea name="bio" rows="4" maxlength="1000" placeholder="Présente ton expérience et ton approche pédagogique…" ${settings.profile_details_available === false ? 'disabled' : ''}>${escapeHtml(settings.bio || '')}</textarea></label>
          <div class="form-actions"><button class="btn primary" type="submit" ${settings.profile_details_available === false ? 'disabled' : ''}>Enregistrer mes informations</button></div>
        </form>
      </section>

      <section class="panel">
        <div class="section-heading"><div><p class="eyebrow">PERSONNALISATION</p><h3>Préférences de mon espace</h3></div></div>
        <form id="coach-timezone-form">
          <label class="field"><span>Fuseau horaire de référence</span><select name="timezone" required>${timezoneOptions}</select><small>Ce réglage est enregistré pour ton compte coach. Les règles de réservation restent inchangées.</small></label>
          <div class="form-actions"><button class="btn primary" type="submit">Enregistrer le fuseau horaire</button></div>
        </form>
      </section>

      <section class="panel">
        <div class="section-heading"><div><p class="eyebrow">SÉCURITÉ</p><h3>Identifiants de connexion</h3></div></div>
        <p class="settings-help">Les modifications d’adresse e-mail et de mot de passe passent directement par Supabase Auth. Aucun rôle ni droit d’accès n’est modifiable ici.</p>
        <form id="coach-email-form" class="settings-security-form">
          <label class="field"><span>Nouvelle adresse e-mail</span><input type="email" name="email" value="${escapeHtml(email)}" autocomplete="email" required></label>
          <button class="btn subtle" type="submit">Mettre à jour l’e-mail</button>
        </form>
        <form id="coach-password-form" class="settings-security-form">
          <label class="field"><span>Nouveau mot de passe</span><input type="password" name="password" minlength="8" autocomplete="new-password" placeholder="8 caractères minimum" required></label>
          <button class="btn subtle" type="submit">Modifier le mot de passe</button>
        </form>
      </section>

      <section class="panel">
        <div class="section-heading"><div><p class="eyebrow">NOTIFICATIONS</p><h3>Préférences de réception</h3></div></div>
        <p>Les alertes essentielles aux réservations restent actives pour garantir la fiabilité des demandes, décisions, changements et rappels.</p>
        <form id="coach-notification-preferences-form">
          <div class="settings-toggle-list">${notifications}</div>
          <div class="form-actions"><button class="btn primary" type="submit">Enregistrer les notifications</button></div>
        </form>
      </section>

      <section>
        <div class="section-heading"><div><p class="eyebrow">GESTION QUOTIDIENNE</p><h3>Administrer mon activité</h3><p>Ces rubriques utilisent les données propres à ton compte coach.</p></div></div>
        <div class="settings-shortcuts">${shortcuts}</div>
      </section>
    </div>`;
}
