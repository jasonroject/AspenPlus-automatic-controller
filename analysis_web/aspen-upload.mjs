import {readAdviceBundle, writeAdviceBundle} from './advice-bundle-session.mjs';
// 上传体检文件 -> 浏览器内分析 + 建议。引擎、规则表、zip 读取都是首次选择文件时才懒加载。
const $ = s => document.querySelector(s);
const MAX_FILE = 40 * 1024 * 1024;
let engine = null;

async function loadEngine() {
  if (!engine) {
    const [core, view] = await Promise.all([import('./aspen-advice.mjs'), import('./aspen-advice-view.mjs')]);
    engine = {core, view, rules: await core.loadRules()};
  }
  return engine;
}

async function filesToDocs(files, core) {
  const docs = [];
  for (const f of files) {
    if (f.size > MAX_FILE) throw new core.AdviceInputError(`“${f.name}”超过 40 MB，不像是体检文件。`);
    const lower = f.name.toLowerCase();
    let texts;
    if (lower.endsWith('.zip')) texts = await (await import('./aspen-zip.mjs')).readZipJson(await f.arrayBuffer(), f.name);
    else if (lower.endsWith('.json')) texts = [{name: f.name, text: await f.text()}];
    else throw new core.AdviceInputError(`“${f.name}”不是 .json 或 .zip。请上传 python -m aspen_study probe 输出目录里的 probe-summary.json、graph.json、roles.json，或把它们打成 zip。`);
    for (const {name, text} of texts) {
      try { docs.push({name, data: JSON.parse(text)}); }
      catch { throw new core.AdviceInputError(`“${name}”不是有效的 JSON（文件可能被截断或不是文本）。`); }
    }
  }
  return docs;
}

function show(error) {
  const box = $('#advice-error');
  box.hidden = !error;
  box.textContent = error || '';
}

function setDropCollapsed(on) {
  const drop = $('#advice-drop');
  if (!drop) return;
  drop.classList.toggle('is-collapsed', on);
  drop.setAttribute('aria-expanded', on ? 'false' : 'true');
}

function bindAdviceView(root, view, docs) {
  const setHot = id => {
    root.querySelectorAll('.is-active, .is-current').forEach(el => el.classList.remove('is-active', 'is-current'));
    const cap = root.querySelector('#advice-hot-caption');
    if (!id || id === 'global') {
      if (cap) cap.textContent = '点击一条建议或一条证据，会在流程图上高亮对应模块。';
      return;
    }
    root.querySelectorAll(`[data-node="${CSS.escape(id)}"]`).forEach(el => {
      el.classList.add('is-active');
      el.querySelectorAll('.pfd-node').forEach(n => n.classList.add('is-active'));
    });
    if (cap) cap.textContent = '当前高亮：' + id;
    root.querySelector(`[data-node="${CSS.escape(id)}"]`)?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  };
  root.addEventListener('click', e => {
    const ev = e.target.closest('.ev-item');
    if (ev) {
      e.stopPropagation();
      ev.classList.add('is-current');
      const resolved = view.resolvePointer(ev.dataset.path, docs);
      const item = ev.closest('.advice-item');
      if (item) item.classList.add('is-current');
      setHot(ev.dataset.highlight || resolved.highlight || item?.dataset.target);
      return;
    }
    const node = e.target.closest('[data-node]');
    if (node) {
      setHot(node.dataset.node);
      const item = root.querySelector(`.advice-item[data-target="${CSS.escape(node.dataset.node)}"]`);
      if (item) {
        item.classList.add('is-current');
        item.scrollIntoView({block: 'nearest'});
      }
      return;
    }
    const item = e.target.closest('.advice-item');
    if (item) {
      item.classList.add('is-current');
      setHot(item.dataset.target);
    }
  });
}

function workspaceHref() {
  const q = new URLSearchParams(location.search);
  if (q.get('lang') === 'en') return 'index.en.html';
  const ref = document.referrer || '';
  return ref.includes('index.en.html') ? 'index.en.html' : 'workspace.zh.html';
}

function bindWorkspaceReturn() {
  const link = document.getElementById('advice-workspace-link');
  if (link) link.href = workspaceHref();
}

export async function analyze(docsOrFiles, {isFiles = true, persist = true, source = 'advice-upload', statusText = null} = {}) {
  show('');
  $('#advice-status').textContent = '分析中…';
  try {
    const {core, view, rules} = await loadEngine();
    const docs = isFiles ? await filesToDocs(docsOrFiles, core) : docsOrFiles;
    const result = core.classifyBundle(docs, rules);
    const advice = core.advise(result.summary, result.graph, result.roles, rules);
    const out = $('#advice-out');
    out.innerHTML = view.resultHTML(result, advice, core.energyRows(result.summary));
    bindAdviceView(out, view, {summary: result.summary, graph: result.graph, roles: result.roles});
    $('#advice-download').hidden = false;
    $('#advice-download').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(advice, null, 1)], {type: 'application/json'}));
      a.download = 'advice.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    if (persist) writeAdviceBundle(docs, {source});
    $('#advice-status').textContent = statusText || `完成：${advice.counts.total} 条（严重 ${advice.counts.critical}，警告 ${advice.counts.warn}）。文件只在本机浏览器里处理，没有上传。`;
    setDropCollapsed(true);
  } catch (e) {
    $('#advice-out').innerHTML = '';
    $('#advice-download').hidden = true;
    $('#advice-status').textContent = '';
    setDropCollapsed(false);
    show(e && e.name === 'AdviceInputError' ? e.message : '处理失败：' + (e && e.message ? e.message : e));
  }
}

async function loadExample() {
  const names = ['probe-summary.json', 'graph.json', 'roles.json'];
  const docs = await Promise.all(names.map(async n => ({name: n, data: await (await fetch('data/aspen-probe-example/' + n)).json()})));
  await analyze(docs, {isFiles: false, source: 'example'});
}

const input = $('#advice-files'), drop = $('#advice-drop');
input.addEventListener('change', () => input.files.length && analyze([...input.files]));
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.dataset.active = '1'; }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); delete drop.dataset.active; }));
drop.addEventListener('drop', e => e.dataTransfer.files.length && analyze([...e.dataTransfer.files]));
$('#advice-example').addEventListener('click', () => loadExample().catch(e => show('示例加载失败：' + e.message)));
$('#advice-reopen').addEventListener('click', () => setDropCollapsed(false));
bindWorkspaceReturn();
const params = new URLSearchParams(location.search);
if (params.has('example')) loadExample().catch(e => show('示例加载失败：' + e.message));
else {
  const bundle = readAdviceBundle();
  if (bundle) {
    const fromWorkspace = params.get('from') === 'workspace' || bundle.source === 'workspace';
    const statusText = fromWorkspace
      ? '已从研究工作台载入结果包。文件只在本机浏览器里处理，没有上传。'
      : '已载入上次分析的结果包。文件只在本机浏览器里处理，没有上传。';
    analyze(bundle.docs, {isFiles: false, persist: false, statusText}).catch(e => show(e && e.message ? e.message : String(e)));
  }
}
