// Reload on any scene change, including a saved startup choice before the
// first template mounts. A new document also releases old workers and GPU buffers.
window.addEventListener('hashchange', () => location.reload());

export function mount(view: HTMLTemplateElement) {
  document.title = view.dataset.title!;
  document.body.replaceChildren(view.content);
}
