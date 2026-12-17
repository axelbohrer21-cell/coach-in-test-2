import { escapeHtml } from '../core/dom.js';
import { state } from '../core/state.js';

const notificationOptions = [
  ['booking_requests', 'Demandes de réservation'],
  ['booking_decisions', 'Réponses aux demandes'],
  ['booking_changes', 'Annulations et changements'],
  ['reminders_24h', 'Rappels avant les cours'],
  ['messages', 'Nouveaux messages'],
  ['progress', 'Défis et réussites'],
  ['session_changes', 'Modifications de séances'],
  ['club_news', 'Actualités du club']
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
  const notifications = notificationOptions.map(([key, label]) =>
    '<label class="setting-toggle"><span>' + label + '</span><input type="checkbox" name="' + key + '" ' + (preferences[key] !== false ? 'checked' : '') + '></label>'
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

      <form id="coach-timezone-form" class="panel">
        <div class="section-heading"><div><p class="eyebrow">PERSONNALISATION</p><h3>Préférences de mon espace</h3></div></div>
        <div class="form-grid">
          <label class="field"><span>Fuseau horaire</span><select name="timezone" required>${timezoneOptions}</select><small>Utilisé pour afficher les dates de ton espace. Les horaires de réservation restent exprimés selon l’heure du club (Europe/Paris).</small></label>
        </div>
        <div class="form-actions"><button class="btn primary" type="submit">Enregistrer le fuseau horaire</button></div>
      </form>
      <form id="coach-notification-preferences-form" class="panel">
        <div class="section-heading"><div><p class="eyebrow">NOTIFICATIONS</p><h3>Préférences de réception</h3></div></div>
        <p>Les alertes indispensables à la sécurité et à la fiabilité des réservations restent actives côté système.</p>
        <div class="settings-toggle-list">${notifications}</div>
        <div class="form-actions"><button class="btn primary" type="submit">Enregistrer les notifications</button></div>
      </form>

      <section class="panel">
        <div class="section-heading"><div><p class="eyebrow">SÉCURITÉ</p><h3>Accès à mon compte</h3></div></div>
        <p class="settings-help">Les changements d’adresse e-mail et de mot de passe passent directement par Supabase Auth. Une confirmation de la nouvelle adresse peut être demandée.</p>
        <form id="coach-email-form" class="settings-security-form">
          <label class="field"><span>Nouvelle adresse e-mail</span><input type="email" name="email" value="${escapeHtml(email)}" autocomplete="email" required></label>
          <button class="btn subtle" type="submit">Mettre à jour l’e-mail</button>
        </form>
        <form id="coach-password-form" class="settings-security-form">
          <label class="field"><span>Nouveau mot de passe</span><input type="password" name="password" minlength="8" autocomplete="new-password" placeholder="8 caractères minimum" required></label>
          <button class="btn subtle" type="submit">Modifier le mot de passe</button>
        </form>
      </section>

      <section class="settings-management">
        <div class="section-heading"><div><p class="eyebrow">GESTION QUOTIDIENNE</p><h3>Administrer mon activité</h3><p>Ces rubriques utilisent les données et les règles déjà propres à ton compte coach.</p></div></div>
        <div class="settings-shortcuts">${shortcuts}</div>
      </section>
    </div>`;
}
