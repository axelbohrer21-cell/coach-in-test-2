const installButton = document.getElementById('pwa-install');

if (installButton) {
  let deferredInstallPrompt = null;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const userAgent = navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const showInstallHelp = () => {
    let dialog = document.getElementById('pwa-install-help');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'pwa-install-help';
      dialog.className = 'dialog';

      const content = document.createElement('div');
      content.className = 'stack';
      const heading = document.createElement('h2');
      heading.textContent = 'Installer Coach In';
      const instructions = document.createElement('p');
      instructions.className = 'muted';
      instructions.textContent = isIOS
        ? 'Dans Safari, appuie sur le bouton Partager, fais défiler les options puis choisis « Sur l’écran d’accueil ». Termine avec « Ajouter ».'
        : 'Dans le menu de ton navigateur, choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn primary full';
      close.textContent = 'J’ai compris';
      close.addEventListener('click', () => dialog.close());

      content.append(heading, instructions, close);
      dialog.append(content);
      document.body.append(dialog);
    }
    if (!dialog.open) dialog.showModal();
  };

  if (!isStandalone && isIOS) installButton.hidden = false;
  else if (isStandalone) installButton.hidden = true;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      showInstallHelp();
      return;
    }

    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    await promptEvent.prompt();
    const result = await promptEvent.userChoice;
    if (result?.outcome === 'accepted') installButton.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installButton.hidden = true;
  });
}
