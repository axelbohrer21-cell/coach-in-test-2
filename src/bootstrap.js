const errorBox = document.getElementById('auth-error');
const showBootError = (message) => {
  if (!errorBox) return;
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
};

const loadScript = (src) => new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = src;
  script.crossOrigin = 'anonymous';
  script.async = true;
  script.onload = resolve;
  script.onerror = () => reject(new Error('Le CDN Supabase a refusé ou n’a pas terminé le chargement du script.'));
  document.head.appendChild(script);
});

try {
  // Version explicitement figée. L'ancienne empreinte SRI ne correspond pas
  // au fichier réellement servi et empêchait Safari d'exécuter le script.
  await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js');

  if (!window.supabase?.createClient) {
    throw new Error('Le script Supabase a été téléchargé mais createClient est absent.');
  }

  await import('./app.js?v=club-events-info-typography-v7');
} catch (error) {
  console.error('Coach In : démarrage impossible', error);
  const detail = error instanceof Error ? error.message : String(error);
  showBootError('Coach In ne peut pas démarrer : ' + detail + ' Actualise la page après quelques instants.');
}
