import { explorerMode, openingScene, resumeScene } from './navigation';
import { mount } from './mount';

async function launch() {
  const id = location.hash.split('?')[0];
  const cinema = document.querySelector<HTMLTemplateElement>('#view-cinema');
  // Bookmarks from the combined build still reach the separate lab.
  if (id === '#lab' || id === '#diffusion') {
    location.replace((cinema ? './cell-odyssey-lab.html' : './lab.html') + location.hash);
    return;
  }
  if (id === '#cinema' || id === '#illustration') {
    if (!cinema) {
      location.replace('./cinema.html' + location.hash);
      return;
    }
    mount(cinema);
    await import('./cinema');
    return;
  }
  const home = !id || id === '#home';
  const template = home ? '#view-home' : id === '#about' ? '#view-about' : '#view-explorer';
  const view = document.querySelector<HTMLTemplateElement>(template)!;
  if (home && resumeScene(view)) return;
  // Keep the startup screen in place while the hosted styles arrive.
  // The portable templates already contain their styles inline.
  const sheets = view.content.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
  await Promise.all(
    Array.from(
      sheets,
      (sheet) =>
        new Promise<void>((resolve, reject) => {
          sheet.onload = () => resolve();
          sheet.onerror = () => reject(new Error('Failed to load ' + sheet.href));
          document.head.append(sheet);
        }),
    ),
  );
  mount(view);
  if (id === '#about') return;
  if (home) {
    const [{ startPreview }, { createPlayer }] = await Promise.all([
      import('./intro'),
      import('./preview-player'),
    ]);
    startPreview(createPlayer);
  } else {
    openingScene(explorerMode());
    await import('./explorer');
  }
}

void launch().catch((cause) => {
  console.error('A Cell Odyssey startup failed', cause);
  if (document.getElementById('startup')) {
    document.documentElement.classList.add('startup-failed');
    return;
  }
  const preview = document.getElementById('preview-status');
  if (preview) {
    preview.hidden = true;
    document.getElementById('preview')!.setAttribute('aria-busy', 'false');
    document.getElementById('motion')!.hidden = true;
    document.getElementById('subject')!.textContent = 'Preview unavailable';
    return;
  }
  document.getElementById('loading')!.hidden = true;
  const error = document.getElementById('error')!;
  error.textContent = 'Could not load this scene. Reload the page to try again.';
  error.hidden = false;
});
