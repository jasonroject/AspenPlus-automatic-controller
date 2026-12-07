// Attach a probe/advice bundle in the research workspace and open the advice page with it.
import {classifyBundle, loadRules, AdviceInputError} from './aspen-advice.mjs';
import {readAdviceBundle, writeAdviceBundle, describeDocs} from './advice-bundle-session.mjs';

const MAX_FILE = 40 * 1024 * 1024;
const zh = document.documentElement.lang.toLowerCase().startsWith('zh');
const T = zh ? {
  attach: '载入体检结果包',
  open: '打开体检建议',
  nav: '体检与建议',
  empty: '尚未载入探针结果包',
  need: '请先载入结果包，再打开建议页。',
  loaded: parts => `已载入结果包（${parts}）。打开建议页时会带上这份数据。`,
  fail: msg => msg,
} : {
  attach: 'Attach probe bundle',
  open: 'Open model advice',
  nav: 'Model advice',
  empty: 'No probe bundle attached yet',
  need: 'Attach a probe bundle before opening the advice page.',
  loaded: parts => `Bundle loaded (${parts}). Opening advice will use this data.`,
  fail: msg => msg,
};

function partsOf(docs) {
  const kinds = describeDocs(docs);
  const labels = [];
  if (kinds.summary) labels.push('probe');
  if (kinds.graph) labels.push('graph');
  if (kinds.roles) labels.push('roles');
  return labels.join(' + ') || 'probe';
}

export async function filesToDocs(files) {
  const docs = [];
  for (const f of files) {
    if (f.size > MAX_FILE) throw new AdviceInputError(zh ? `“${f.name}”超过 40 MB，不像是体检文件。` : `“${f.name}” is over 40 MB and does not look like a probe file.`);
    const lower = f.name.toLowerCase();
    let texts;
    if (lower.endsWith('.zip')) texts = await (await import('./aspen-zip.mjs')).readZipJson(await f.arrayBuffer(), f.name);
    else if (lower.endsWith('.json')) texts = [{name: f.name, text: await f.text()}];
    else throw new AdviceInputError(zh ? `“${f.name}”不是 .json 或 .zip。` : `“${f.name}” is not a .json or .zip file.`);
    for (const {name, text} of texts) {
      try { docs.push({name, data: JSON.parse(text)}); }
      catch { throw new AdviceInputError(zh ? `“${name}”不是有效的 JSON。` : `“${name}” is not valid JSON.`); }
    }
  }
  return docs;
}

function setStatus(el, text, state) {
  el.textContent = text;
  if (state) el.dataset.state = state;
  else delete el.dataset.state;
}

function adviceHref() {
  const lang = zh ? 'zh' : 'en';
  return `aspen-advice.html?from=workspace&lang=${lang}`;
}

function mount() {
  const toolbar = document.querySelector('.case-toolbar-actions') || document.querySelector('.case-toolbar');
  const nav = document.querySelector('.sidebar nav[aria-label], .sidebar nav');
  if (!toolbar) return;

  const box = document.createElement('div');
  box.className = 'workspace-advice';
  box.id = 'workspace-advice';
  const hint = zh ? 'probe-summary.json，可选 graph.json、roles.json 或 zip' : 'probe-summary.json, optional graph.json, roles.json, or a zip';
  box.innerHTML = `<input id="workspace-advice-files" type="file" multiple accept=".json,.zip,application/json,application/zip" hidden>
<button type="button" class="button secondary" id="workspace-advice-attach" title="${hint}">${T.attach}</button>
<button type="button" class="button primary" id="workspace-advice-open">${T.open}</button>
<p class="workspace-advice-status" id="workspace-advice-status" role="status"></p>`;
  toolbar.after(box);

  if (nav && !nav.querySelector('.workspace-advice-nav')) {
    const a = document.createElement('a');
    a.className = 'nav-item workspace-advice-nav';
    a.href = adviceHref();
    a.textContent = T.nav;
    nav.appendChild(a);
  }

  const files = box.querySelector('#workspace-advice-files');
  const status = box.querySelector('#workspace-advice-status');
  const open = () => {
    if (!readAdviceBundle()) {
      setStatus(status, T.need, 'error');
      files.click();
      return;
    }
    location.href = adviceHref();
  };
  const refresh = () => {
    if (document.body.classList.contains('workspace-mode-htl')) {
      setStatus(status, zh ? '已加载木质素 HTL 示例。' : 'Lignin HTL example loaded.');
      return;
    }
    const bundle = readAdviceBundle();
    setStatus(status, bundle ? T.loaded(partsOf(bundle.docs)) : T.empty);
  };

  box.querySelector('#workspace-advice-attach').addEventListener('click', () => files.click());
  box.querySelector('#workspace-advice-open').addEventListener('click', open);
  document.querySelectorAll('.workspace-advice-nav').forEach(a => a.addEventListener('click', ev => {
    if (readAdviceBundle()) return;
    ev.preventDefault();
    setStatus(status, T.need, 'error');
    files.click();
  }));
  files.addEventListener('change', async () => {
    if (!files.files.length) return;
    try {
      const docs = await filesToDocs([...files.files]);
      classifyBundle(docs, await loadRules());
      if (!writeAdviceBundle(docs, {source: 'workspace'})) throw new Error(zh ? '无法把结果包写入本机会话。' : 'Could not store the bundle in this browser session.');
      window.dispatchEvent(new Event('workspace-bundle-change'));
      refresh();
    } catch (e) {
      setStatus(status, T.fail(e && e.message ? e.message : String(e)), 'error');
    } finally {
      files.value = '';
    }
  });
  refresh();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
window.addEventListener('workspace-mode-change', () => {
  const status = document.querySelector('#workspace-advice-status');
  if (!status) return;
  if (document.body.classList.contains('workspace-mode-htl')) {
    status.textContent = zh ? '已加载木质素 HTL 示例。' : 'Lignin HTL example loaded.';
    delete status.dataset.state;
  } else {
    const bundle = readAdviceBundle();
    status.textContent = bundle ? T.loaded(partsOf(bundle.docs)) : T.empty;
    delete status.dataset.state;
  }
});
window.addEventListener('workspace-bundle-change', () => {
  const status = document.querySelector('#workspace-advice-status');
  if (!status || document.body.classList.contains('workspace-mode-htl')) return;
  const bundle = readAdviceBundle();
  status.textContent = bundle ? T.loaded(partsOf(bundle.docs)) : T.empty;
  delete status.dataset.state;
});
