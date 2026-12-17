import { escapeHtml } from '../core/dom.js';
import { state } from '../core/state.js';

const optionalNotifications = [
  ['messages', 'Nouveaux messages', 'Quand un joueur t’écrit.'],
  ['progress', 'Défis et réussites', 'Quand une progression est enregistrée.'],
  ['session_changes', 'Modifications de séances', 'Quand une séance suivie est modifiée.'],
  ['club_news', 'Actualités du club', 'Informations et événements du club.']
];

const protectedNotifications = [
  'Demandes de réservation',
  'Réponses aux demandes',
  'Annulations et changements',
  'Rappels avant les cours'
];

export function coachSettingsPage() {
  if (state.profile?.role !== 'coach') {
    return '<section class="panel"><h2>Accès réservé</h2><p>Les paramètres de gestion sont réservés aux coachs.</p></section>';
  }
  const preferences = state.notificationPreferences || {};
  const name = [state.profile.first_name, state.profile.last_name].filter(Boolean).join(' ');
  const email = state.user?.email || state.profile.email || '';
  const notifications = optionalNotifications.map(([key, label, description]) =>
    '<label class="coach-setting-toggle"><span><strong>' + label + '</strong><small>' + description + '</small></span><input type="checkbox" name="' + key + '" ' + (preferences[key] !== false ? 'checked' : '') + '></label>'
  ).join('');
  const shortcuts = [
    ['planning', 'Planning et disponibilités', 'Gérer mes plages réservables et mes indisponibilités', '▦'],
    ['group-calendar', 'Cours collectifs', 'Gérer mes groupes, séries et compteurs', '◷'],
    ['sessions', 'Séances et bibliothèque', 'Gérer mes contenus et mes séances', '◎'],
    ['notifications', 'Réservations et notifications', 'Traiter les demandes et consulter les alertes', '♧'],
    ['reports', 'Bilans et progression', 'Consulter mes évaluations, critères et défis', '✦']
  ].map(([page, title, description, icon]) =>
    '<button type="button" class="coach-settings-card" data-settings-go="' + page + '"><span class="coach-settings-card-icon">' + icon + '</span><span><strong>' + title + '</strong><small>' + description + '</small></span><span aria-hidden="true">→</span></button>'
  ).join('');

  return `
    <div class="coach-settings-page">
      <section class="panel">
        <div class="coach-settings-heading"><div><p class="eyebrow">ESPACE PERSONNEL</p><h2>Paramètres et gestion de mon compte</h2><p class="muted">Administre ton activité et tes préférences depuis ton espace coach.</p></div><span class="coach-settings-avatar" aria-hidden="true">${escapeHtml((name || 'C').slice(0,1).toUpperCase())}</span></div>
        <dl class="coach-settings-profile-grid">
          <div><dt>Nom du compte</dt><dd>${escapeHtml(name || 'Non renseigné')}</dd></div>
          <div><dt>Adresse e-mail</dt><dd>${escapeHtml(email || 'Non renseignée')}</dd></div>
          <div><dt>Type de compte</dt><dd>Coach</dd></div>
        </dl>
        <p class="tiny muted">Le rôle, les droits et les relations coach-joueur ne sont jamais modifiables depuis cet écran. Les changements de nom et de photo seront raccordés à une opération serveur dédiée qui protège ces champs.</p>
      </section>

      <section class="panel">
        <div class="coach-settings-heading"><div><p class="eyebrow">SÉCURITÉ</p><h3>Identifiants de connexion</h3><p class="muted">Les modifications passent directement par Supabase Auth.</p></div></div>
        <form id="coach-settings-email-form" class="coach-settings-security-form">
          <label class="field"><span>Nouvelle adresse e-mail</span><input type="email" name="email" value="${escapeHtml(email)}" autocomplete="email" required></label>
          <button class="btn subtle" type="submit">Mettre à jour l’e-mail</button>
        </form>
        <form id="coach-settings-password-form" class="coach-settings-security-form">
          <label class="field"><span>Nouveau mot de passe</span><input type="password" name="password" minlength="8" autocomplete="new-password" placeholder="8 caractères minimum" required></label>
          <button class="btn subtle" type="submit">Modifier le mot de passe</button>
        </form>
      </section>

      <section class="panel">
        <div class="coach-settings-heading"><div><p class="eyebrow">PRÉFÉRENCES</p><h3>Mes notifications</h3><p class="muted">Choisis les alertes facultatives que tu souhaites recevoir.</p></div></div>
        <div class="coach-settings-protected"><strong>Alertes essentielles toujours actives</strong><div class="coach-settings-protected-list">${protectedNotifications.map(label => '<span><span aria-hidden="true">✓</span>' + label + '</span>').join('')}</div><p class="tiny muted">Ces alertes restent actives pour garantir le suivi fiable des réservations et des cours.</p></div>
        <form id="coach-settings-notifications-form">
          <div class="coach-settings-toggle-list">${notifications}</div>
          <div class="coach-settings-actions"><p class="tiny muted">Ces préférences sont propres à ton compte coach.</p><button class="btn primary" type="submit">Enregistrer mes préférences</button></div>
          <p id="coach-settings-feedback" class="tiny muted" role="status" aria-live="polite"></p>
        </form>
      </section>

      <section class="coach-settings-management">
        <div class="coach-settings-heading"><div><p class="eyebrow">GESTION QUOTIDIENNE</p><h3>Administrer mon activité</h3><p class="muted">Accède aux outils de gestion déjà reliés à tes données personnelles de coach.</p></div></div>
        <div class="coach-settings-grid">${shortcuts}</div>
      </section>
    </div>`;
}
