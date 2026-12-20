const errorBox = document.getElementById('auth-error');
const showBootError = (message) => {
  if (!errorBox) return;
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
};

try {
  // Supabase est maintenant inclus dans le bundle Vite de Coach In.
  // Aucun script UMD distant ni CDN tiers n'est requis au démarrage.
  await import('./app.js');
} catch (error) {
  console.error('Coach In : démarrage impossible', error);
  const detail = error instanceof Error ? error.message : String(error);
  showBootError('Coach In ne peut pas démarrer : ' + detail + ' Actualise la page après quelques instants.');
}
