import { supabase } from '../core/supabase.js';
import { state } from '../core/state.js';
import { normalizeCoachTimeZone, normalizeCoachProfileName, normalizeCoachProfileDetails, normalizeCoachAppPreferences } from '../domain/coach-settings.js';

const DEFAULT_TIME_ZONE = 'Europe/Paris';
const COACH_PHOTO_BUCKET = 'coach-profile-photos';
const PROFILE_DETAILS_MIGRATION_MESSAGE = 'Les coordonnées et la présentation professionnelle seront disponibles après la mise à niveau sécurisée de la base. Le reste des paramètres reste utilisable.';

function isMissingProfileDetailsColumns(error) {
  return ['PGRST204', '42703'].includes(error?.code);
}

function requireCoach() {
  if (!state.user?.id || state.profile?.role !== 'coach') {
    throw new Error('Ces paramètres sont réservés au compte coach connecté.');
  }
  return state.user.id;
}

export const coachSettingsService = {
  async load() {
    const coachId = requireCoach();
    // Read stable columns first: the production app remains usable while
    // additive professional-profile columns are awaiting their migration.
    const { data: base, error: baseError } = await supabase
      .from('coach_settings')
      .select('coach_id,timezone,updated_at')
      .eq('coach_id', coachId)
      .maybeSingle();
    if (baseError) throw baseError;

    const defaults = base || { coach_id: coachId, timezone: DEFAULT_TIME_ZONE, updated_at: null };
    const { data: prefRow, error: prefError } = await supabase.from('coach_settings').select('preferences').eq('coach_id', coachId).maybeSingle();
    if (prefError && !isMissingProfileDetailsColumns(prefError)) throw prefError;
    const appPrefs = normalizeCoachAppPreferences(prefRow?.preferences);
    const prefsAvailable = !prefError;
    const { data: details, error: detailsError } = await supabase
      .from('coach_settings')
      .select('phone,professional_title,bio')
      .eq('coach_id', coachId)
      .maybeSingle();

    if (detailsError) {
      if (!isMissingProfileDetailsColumns(detailsError)) throw detailsError;
      return {
        ...defaults, ...appPrefs, app_preferences_available: prefsAvailable,
        phone: null,
        professional_title: null,
        bio: null,
        profile_details_available: false,
        profile_details_notice: PROFILE_DETAILS_MIGRATION_MESSAGE
      };
    }

    return {
      ...defaults, ...appPrefs, app_preferences_available: prefsAvailable,
      phone: details?.phone ?? null,
      professional_title: details?.professional_title ?? null,
      bio: details?.bio ?? null,
      profile_details_available: true,
      profile_details_notice: null
    };
  },

  async uploadProfilePhoto(file) {
    const coachId = requireCoach();
    if (!(file instanceof File)) throw new Error('Choisis une photo avant de continuer.');
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) throw new Error('Format accepté : JPG, PNG ou WEBP.');
    if (file.size > 5 * 1024 * 1024) throw new Error('La photo ne doit pas dépasser 5 Mo.');
    let uploadFile = file;
    try {
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const webp = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.82));
        if (webp?.type === 'image/webp') uploadFile = webp;
      }
      image.close?.();
    } catch (compressionError) {
      console.warn('Coach In: compression photo indisponible, fichier original conservé.', compressionError);
    }
    const extension = uploadFile.type === 'image/webp' ? 'webp' : ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[uploadFile.type] || 'jpg';
    const path = coachId + '/' + crypto.randomUUID() + '.' + extension;
    const { error } = await supabase.storage.from(COACH_PHOTO_BUCKET).upload(path, uploadFile, {
      contentType: uploadFile.type || file.type,
      upsert: false
    });
    if (error) throw error;
    const { data, error: signedError } = await supabase.storage.from(COACH_PHOTO_BUCKET).createSignedUrl(path, 3600);
    if (signedError) {
      await supabase.storage.from(COACH_PHOTO_BUCKET).remove([path]);
      throw signedError;
    }
    return { storageValue: 'storage:' + COACH_PHOTO_BUCKET + ':' + path, path, signedUrl: data.signedUrl };
  },

  async resolveProfilePhoto() {
    requireCoach();
    const value = String(state.profile?.avatar_url || '');
    const prefix = 'storage:' + COACH_PHOTO_BUCKET + ':';
    if (!value.startsWith(prefix)) {
      state.profile.avatar_signed_url = value.startsWith('https://') ? value : null;
      return state.profile.avatar_signed_url;
    }
    const path = value.slice(prefix.length);
    if (!path.startsWith(state.user.id + '/')) throw new Error('La photo ne correspond pas au compte coach connecté.');
    const { data, error } = await supabase.storage.from(COACH_PHOTO_BUCKET).createSignedUrl(path, 3600);
    if (error) throw error;
    state.profile.avatar_signed_url = data.signedUrl;
    return data.signedUrl;
  },

  async removeProfilePhoto(path) {
    const coachId = requireCoach();
    if (!path || !path.startsWith(coachId + '/')) return;
    const { error } = await supabase.storage.from(COACH_PHOTO_BUCKET).remove([path]);
    if (error) throw error;
  },

  async updateProfile({ firstName, lastName, avatarUrl = null }) {
    const coachId = requireCoach();
    const profile = normalizeCoachProfileName({ firstName, lastName });
    const first = profile.firstName;
    const last = profile.lastName;
    const avatar = String(avatarUrl || '').trim() || null;
    if (avatar && (avatar.length > 2048 || (!avatar.startsWith('https://') && !avatar.startsWith('storage:' + COACH_PHOTO_BUCKET + ':' + coachId + '/')))) {
      throw new Error('La photo doit utiliser une adresse HTTPS valide.');
    }
    const { data, error } = await supabase.rpc('update_coach_profile', {
      p_first_name: first,
      p_last_name: last,
      p_avatar_url: avatar
    });
    if (error) throw error;
    const updated = Array.isArray(data) ? data[0] : data;
    if (!updated || updated.id !== coachId) throw new Error('La mise à jour du profil n’a pas été confirmée.');
    return updated;
  },

  async save({ timezone }) {
    const coachId = requireCoach();
    // Timezone is part of the original schema; do not write newer columns
    // before the professional-profile migration is applied.
    const { data, error } = await supabase
      .from('coach_settings')
      .upsert({
        coach_id: coachId,
        timezone: normalizeCoachTimeZone(timezone),
        updated_at: new Date().toISOString()
      }, { onConflict: 'coach_id' })
      .select('coach_id,timezone,updated_at')
      .single();
    if (error) throw error;
    return {
      ...state.coachSettings,
      ...data,
      profile_details_available: state.coachSettings?.profile_details_available === true
    };
  },

  async saveAppPreferences(preferences) {
    const coachId = requireCoach();
    if (state.coachSettings?.app_preferences_available !== true) throw new Error('La personnalisation sera disponible après la mise à niveau sécurisée de la base.');
    const normalized = normalizeCoachAppPreferences({ ...state.coachSettings, ...preferences });
    const { data, error } = await supabase.from('coach_settings').upsert({
      coach_id: coachId, timezone: state.coachSettings?.timezone || DEFAULT_TIME_ZONE,
      preferences: normalized, updated_at: new Date().toISOString()
    }, { onConflict: 'coach_id' }).select('coach_id,timezone,preferences,updated_at').single();
    if (error) throw error;
    return { ...state.coachSettings, ...normalized, app_preferences_available: true, ...data };
  },

  async saveProfileDetails(details) {
    const coachId = requireCoach();
    if (state.coachSettings?.profile_details_available !== true) {
      throw new Error(PROFILE_DETAILS_MIGRATION_MESSAGE);
    }
    const normalized = normalizeCoachProfileDetails(details);
    const payload = {
      coach_id: coachId,
      timezone: state.coachSettings?.timezone || DEFAULT_TIME_ZONE,
      phone: normalized.phone,
      professional_title: normalized.professionalTitle,
      bio: normalized.bio,
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('coach_settings')
      .upsert(payload, { onConflict: 'coach_id' })
      .select('coach_id,timezone,phone,professional_title,bio,updated_at')
      .single();
    if (error) throw error;
    return { ...state.coachSettings, ...data, app_preferences_available: state.coachSettings?.app_preferences_available === true };
  }
};
