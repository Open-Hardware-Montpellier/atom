const status = document.getElementById('installer-status');
try {
  await import('./vendor/esp-web-tools/install-button.js');
  await customElements.whenDefined('esp-web-install-button');
  document.querySelector('esp-web-install-button').hidden = false;
  status.hidden = true;
} catch {
  status.classList.add('error');
  status.textContent = 'Impossible de charger l’assistant. Actualisez la page et réessayez.';
}
