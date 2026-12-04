// A single n8n editor handles the whole collection. Changing workflows only
// replaces its graph, so the editor bundle and iframe stay warm.
const library = document.querySelector('.wf-layout');
const panels = new Map([...library.querySelectorAll('.wf-panel')].map(panel => [panel.id, panel]));
const legacy = new Map([...panels.values()].map(panel => ['workflow-' + panel.dataset.legacyId, panel]));
const links = [...library.querySelectorAll('.wf-list a')];
const topic = library.querySelector('.wf-filter select');
const picker = library.querySelector('.wf-picker select');
const stage = library.querySelector('.wf-stage');
const message = stage.querySelector('.wf-stage-message');
const retry = message.querySelector('button');
const graphs = new Map();
const origin = 'https://n8n-preview-service.internal.n8n.cloud';
const componentURL = document.querySelector('link[rel="modulepreload"][href*="n8n-demo"]').href;

let selected;
let demo;
let editorReady = false;
let revision = 0;
let deadline;
let component;
let componentAttempts = 0;

function loadComponent() {
  if (!component) {
    const url = new URL(componentURL);
    if (componentAttempts) url.searchParams.set('retry', componentAttempts);
    componentAttempts++;
    component = import(url.href).catch(error => {
      component = undefined;
      throw error;
    });
  }
  return component;
}

function status(text = '', failed = false) {
  message.hidden = !text;
  message.querySelector('span').textContent = text;
  retry.hidden = !failed;
  stage.setAttribute('aria-busy', String(Boolean(text) && !failed));
}

function graphFor(panel) {
  const url = panel.querySelector('.wf-download').href;
  if (!graphs.has(url)) {
    const request = fetch(url, {signal: AbortSignal.timeout(20000)}).then(async response => {
      if (!response.ok) throw new Error('Download unavailable');
      const graph = await response.json();
      if (!Array.isArray(graph.nodes) || !graph.connections) throw new Error('Invalid graph');
      return graph;
    }).catch(error => {
      graphs.delete(url);
      throw error;
    });
    graphs.set(url, request);
  }
  return graphs.get(url);
}

function stopEditor() {
  clearTimeout(deadline);
  demo?.remove();
  demo = undefined;
  editorReady = false;
}

function failPreview() {
  revision++;
  stopEditor();
  status('Live preview unavailable.', true);
}

function frame() {
  return demo?.shadowRoot?.querySelector('iframe');
}

window.addEventListener('message', event => {
  const iframe = frame();
  if (!iframe || event.origin !== origin || event.source !== iframe.contentWindow) return;
  let command;
  try { command = JSON.parse(event.data).command; } catch { return; }
  if (command === 'error') return failPreview();
  if (command !== 'n8nReady') return;
  editorReady = true;
  // On its initial handshake the component opens its current workflow itself.
  iframe.title = selected.querySelector('h2').textContent + ' workflow canvas';
  if (demo.dataset.selection === selected.id) {
    clearTimeout(deadline);
    status();
  }
});

async function render(panel) {
  const version = ++revision;
  status('Loading live canvas…');
  clearTimeout(deadline);
  deadline = setTimeout(failPreview, 30000);
  try {
    const [graph] = await Promise.all([graphFor(panel), loadComponent()]);
    if (version !== revision) return;
    if (!demo) {
      demo = document.createElement('n8n-demo');
      demo.setAttribute('collapseformobile', 'false');
      demo.setAttribute('hidecanvaserrors', 'true');
      demo.setAttribute('theme', document.documentElement.dataset.theme);
    }
    demo.setAttribute('workflow', JSON.stringify(graph));
    demo.dataset.selection = panel.id;
    if (!demo.isConnected) {
      stage.append(demo);
    } else if (editorReady) {
      // The pinned editor uses this message for its own initial render.
      const iframe = frame();
      iframe.title = panel.querySelector('h2').textContent + ' workflow canvas';
      iframe.contentWindow.postMessage(JSON.stringify({command: 'openWorkflow', workflow: graph, hideNodeIssues: true}), origin);
      clearTimeout(deadline);
      status();
    }
  } catch {
    if (version === revision) failPreview();
  }
}

function filterTopics(value) {
  topic.value = value;
  for (const group of library.querySelectorAll('.wf-list section')) {
    group.hidden = Boolean(value) && group.dataset.topic !== value;
  }
  for (const group of picker.querySelectorAll('optgroup')) {
    group.hidden = group.disabled = Boolean(value) && group.label !== value;
  }
}

function display(panel, push = false) {
  if (push && location.hash !== '#' + panel.id) history.pushState(null, '', '#' + panel.id);
  if (topic.value && topic.value !== panel.dataset.topic) filterTopics('');
  picker.value = panel.id;
  if (panel === selected) return;
  selected = panel;
  for (const item of panels.values()) item.hidden = item !== panel;
  for (const link of links) {
    if (link.hash === '#' + panel.id) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  render(panel);
}

function fromHash() {
  const key = location.hash.slice(1);
  return panels.get(key) || legacy.get(key) || panels.values().next().value;
}

for (const link of links) {
  const panel = panels.get(link.hash.slice(1));
  const prefetch = () => graphFor(panel).catch(() => {});
  link.addEventListener('pointerenter', prefetch);
  link.addEventListener('focus', prefetch);
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    display(panel, true);
    if (scrollY > panel.offsetTop) panel.scrollIntoView({block: 'start'});
  });
}
topic.addEventListener('change', () => {
  filterTopics(topic.value);
  if (topic.value) display([...panels.values()].find(panel => panel.dataset.topic === topic.value), true);
});
picker.addEventListener('change', () => display(panels.get(picker.value), true));
window.addEventListener('hashchange', () => display(fromHash()));
retry.addEventListener('click', () => render(selected));
new MutationObserver(() => {
  stopEditor();
  render(selected);
}).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});

topic.parentElement.hidden = picker.parentElement.hidden = stage.hidden = false;
library.classList.add('wf-enhanced');
display(fromHash());
