import { z } from 'zod';
import { icon } from './catalog';
import { initialPreset, type Preset } from './resolution';

interface RenderView {
  readonly structureNote?: string;
  setQuality(quality: Preset, limitResolution: boolean): void;
  capture(progress: (fraction: number) => void, signal: AbortSignal): Promise<Blob>;
}

export function renderControls(view: RenderView, filename: () => string) {
  const get = (id: string) => document.getElementById(id)!;
  const button = (id: string) => get(id) as HTMLButtonElement;
  get('render-controls').insertAdjacentHTML(
    'beforeend',
    `<button id="quality" class="glass" aria-label="Render quality" aria-expanded="false"
        aria-controls="quality-panel" disabled>
  <span id="quality-name">High</span><i>${icon('down')}</i>
</button>
<div id="quality-panel" class="glass" hidden>
  <div>Live resolution <output id="live-size"></output></div>
  <div role="group" aria-label="Render quality">
    <button data-quality="auto" aria-pressed="false">Auto</button>
    <button data-quality="eco" aria-pressed="false">Eco</button>
    <button data-quality="high" aria-pressed="true">High</button>
    <button data-quality="ultra" aria-pressed="false">Ultra</button>
  </div>
  <div id="detail-description" aria-live="polite"></div>
  <label class="live-limit"><input id="limit-resolution" type="checkbox" />Limit live resolution to 1×</label>
  <button id="save-cell">Save PNG <span id="still-size"></span></button>
  <div id="capture-error" role="alert" hidden></div>
</div>
`,
  );
  document.body.insertAdjacentHTML(
    'beforeend',
    `    <dialog id="exporting" aria-labelledby="export-title">
      <div><strong id="export-title">Rendering PNG</strong><output id="export-count"></output></div>
      <progress id="export-progress" aria-label="Render progress" max="1" value="0"></progress>
      <button id="cancel-export" autofocus>Cancel</button>
    </dialog>
`,
  );
  const qualityPanel = get('quality-panel');
  const exporting = document.querySelector<HTMLDialogElement>('#exporting')!;
  function qualityMenu(open: boolean) {
    if (open) describe();
    button('quality').setAttribute('aria-expanded', String(open));
    qualityPanel.hidden = !open;
  }
  button('quality').onclick = () => qualityMenu(qualityPanel.hidden === true);
  document.addEventListener('pointerdown', (e) => {
    if (!exporting.open && !get('render-controls').contains(e.target as Node)) qualityMenu(false);
  });
  const qualitySchema = z.enum(['auto', 'eco', 'high', 'ultra']);
  const limit = get('limit-resolution') as HTMLInputElement;
  let selected: Preset = initialPreset;
  limit.onchange = () => view.setQuality(selected, limit.checked);
  const descriptions = {
    auto: 'Adjusts detail and resolution to frame rate',
    eco: 'Core shapes and motion',
    high: 'Molecular surfaces and fine strands',
    ultra: 'Exterior atom sites and denser surroundings',
  };
  function describe() {
    get('detail-description').textContent = view.structureNote ?? descriptions[selected];
  }
  const presets = document.querySelectorAll<HTMLButtonElement>('[data-quality]');
  for (const preset of presets) {
    const quality = qualitySchema.parse(preset.dataset.quality);
    preset.setAttribute('aria-pressed', String(selected === quality));
    if (selected === quality) get('quality-name').textContent = preset.textContent;
    preset.onclick = () => {
      selected = quality;
      view.setQuality(quality, limit.checked);
      describe();
      for (const choice of presets) choice.setAttribute('aria-pressed', String(choice === preset));
      get('quality-name').textContent = preset.textContent;
    };
  }
  const saveCell = button('save-cell');
  const progress = document.querySelector<HTMLProgressElement>('#export-progress')!;
  function captureProgress(fraction: number) {
    progress.value = fraction;
    get('export-count').textContent = Math.round(fraction * 100) + '%';
    get('export-title').textContent = fraction === 1 ? 'Encoding PNG' : 'Rendering PNG';
  }
  async function save() {
    if (exporting.open) return;
    const name = filename();
    const controller = new AbortController();
    button('cancel-export').onclick = () => controller.abort();
    exporting.oncancel = (e) => {
      e.preventDefault();
      controller.abort();
    };
    captureProgress(0);
    exporting.showModal();
    const error = get('capture-error');
    error.hidden = true;
    try {
      const image = await view.capture(captureProgress, controller.signal);
      if (controller.signal.aborted) return;
      const link = document.createElement('a');
      link.download = name;
      link.href = URL.createObjectURL(image);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (e) {
      if (controller.signal.aborted) return;
      qualityMenu(true);
      error.textContent = 'Unable to save this frame · ' + String(e);
      error.hidden = false;
    } finally {
      exporting.close();
    }
  }
  get('render-controls').addEventListener('focusout', (e) => {
    if (
      !exporting.open &&
      e.relatedTarget &&
      !get('render-controls').contains(e.relatedTarget as Node)
    )
      qualityMenu(false);
  });

  saveCell.onclick = save;
  return {
    save,
    get busy() {
      return exporting.open;
    },
    dismiss() {
      if (qualityPanel.hidden) return false;
      qualityMenu(false);
      button('quality').focus();
      return true;
    },
  };
}
