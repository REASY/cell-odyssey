// The standalone HTML has its own embedded workers and never registers this.
if (window.isSecureContext && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('A Cell Odyssey offline installation unavailable', error);
    });
  });
}
