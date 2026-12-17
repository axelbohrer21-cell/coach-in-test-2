import { supabase } from '../core/supabase.js';

export const authService = {
  async signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.user;
  },
  async signUp({ email, password, firstName, lastName, inviteToken = null, primaryCoach = null }) {
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { emailRedirectTo: window.location.origin, data: { first_name: firstName, last_name: lastName, ...(inviteToken ? { coach_invite_token: inviteToken } : {}), ...(primaryCoach ? { primary_coach: primaryCoach } : {}) } }
    });
    if (error) throw error;
    return data;
  },
  async updateEmail(email) {
    const value = String(email || '').trim().toLowerCase();
    if (!value) throw new Error('Saisis une adresse e-mail valide.');
    const { data, error } = await supabase.auth.updateUser({ email: value });
    if (error) throw error;
    return data.user;
  },
  async updatePassword(password) {
    const value = String(password || '');
    if (value.length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
    const { data, error } = await supabase.auth.updateUser({ password: value });
    if (error) throw error;
    return data.user;
  },
  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },
  async getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data.user;
  }
};
