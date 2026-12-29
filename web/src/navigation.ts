import { readRecord, writeRecord } from './browser-storage';

// Only trusted destinations can become startup links. Some browsers deny
// storage on file: URLs, so the launcher also works without persistence.
export const destinations = ['cell', 'metabolism', 'cycle', 'cinema'] as const;
export type Destination = (typeof destinations)[number];

function preference(key: 'scene' | 'skip-intro', value?: string) {
  try {
    if (value !== undefined) writeRecord(key, value);
    return readRecord(key);
  } catch {
    return null;
  }
}

export function lastScene() {
  const saved = preference('scene');
  return destinations.find((id) => id === saved) ?? 'cell';
}

export function remember(scene: Destination) {
  preference('scene', scene);
}

export function skipIntro(skip?: boolean) {
  return preference('skip-intro', skip?.toString()) === 'true';
}

export function explorerMode() {
  const id = location.hash.slice(1).split('?')[0];
  if (id === 'metabolism' || id === 'm9') return 'metabolism';
  if (id === 'cycle') return id;
  return 'cell';
}

// The launcher can identify the requested scene before the renderer loads.
export function openingScene(mode: ReturnType<typeof explorerMode>) {
  const loading = document.getElementById('loading')!;
  for (const tab of document.querySelectorAll<HTMLElement>('[data-mode]')) {
    const selected = tab.dataset.mode === mode;
    tab.setAttribute('aria-pressed', String(selected));
    if (selected) loading.textContent = 'Opening ' + tab.textContent!.trim() + '…';
  }
  loading.hidden = false;
}

export function resumeScene(home: HTMLTemplateElement) {
  if (location.hash || !skipIntro()) return false;
  const target = home.content.querySelector<HTMLAnchorElement>(
    '[data-scene="' + lastScene() + '"]',
  )!;
  location.replace(target.getAttribute('href')!);
  return true;
}
