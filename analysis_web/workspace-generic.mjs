// Generic research-workspace shell: import and/or probe bundle, with the lignin HTL archive as an example.
import {classifyBundle, loadRules, energyRows, AdviceInputError} from './aspen-advice.mjs';
import {energyHTML, flowsheetHTML} from './aspen-advice-view.mjs';
import {readSession, writeSession, validateWorkspaceShape} from './workspace-session.mjs';
import {readAdviceBundle, writeAdviceBundle} from './advice-bundle-session.mjs';
import {assess} from './universal-core.mjs';
import {
  readMode, writeMode, resolveWorkspaceMode, inspectSources, workspaceHeading,
  lcaDisclosure, importedBalances, hasImportedProject, hasProbeSummary,
} from './workspace-v1.mjs';

const zh = document.documentElement.lang.toLowerCase().startsWith('zh');
const workspacePage = zh ? 'workspace.zh.html' : 'index.en.html';
const T = zh ? {
  family: 'Process Studio',
  genericBrand: '过程工作台',
  emptyLead: '先导入过程表或载入探针结果包，即可查看能量合计、流程图或物料/能量平衡。木质素水热液化归档是可加载的示例项目，不是唯一的工作台。',
  importJson: '导入项目 JSON',
  importHint: '通用导入器保存的 process-project.json',
  mapTables: '在导入器中映射表格',
  attach: '载入体检结果包',
  openAdvice: '打开体检建议',
  loadHtl: '加载木质素 HTL 示例',
  loadProbe: '加载热回收探针示例',
  leaveHtl: '返回通用工作台',
  exampleBadge: '示例项目',
  exampleNote: '木质素水热液化研究归档（20 工况、STD/HR、三维设备与预测网格）仅适用于此示例，不会为其他模型自动生成。',
  noEnergy: '还没有探针摘要。载入 probe-summary.json（可加 graph.json、roles.json 或 zip）后，这里会显示加热、冷却、轴功与内部换热。净值不含内部换热。',
  noFlow: '还没有 graph.json，因此不显示流程图。任意模型不会自动生成三维工厂。',
  noBalance: '还没有导入的过程表，因此没有物料/能量平衡。请导入通用导入器的项目 JSON，或到导入器中映射 CSV/Excel。',
  lcaHeading: '生命周期评价',
  energyHeading: '能量合计',
  flowHeading: '流程图',
  balanceHeading: '物料与能量平衡',
  startHeading: '开始分析一个 Aspen 模型',
  product: 'Process Studio',
  defaultTitle: '过程工作台',
  footprintOn: '以下足迹来自你提供的影响因子、声明产品和功能单位。',
  invent: '本站不会编造影响因子、产品流股或功能单位。',
  filesStay: '文件只在本机浏览器里处理，网站不会启动 Aspen。',
} : {
  family: 'Process Studio',
  genericBrand: 'Process workspace',
  emptyLead: 'Import process tables and/or attach a probe bundle to see energy totals, a flowsheet, or mass/energy balances. The lignin HTL archive is a loadable example, not the only workspace.',
  importJson: 'Import project JSON',
  importHint: 'process-project.json saved from the universal importer',
  mapTables: 'Map tables in the importer',
  attach: 'Attach probe bundle',
  openAdvice: 'Open model advice',
  loadHtl: 'Load lignin HTL example',
  loadProbe: 'Load heat-recovery probe example',
  leaveHtl: 'Back to generic workspace',
  exampleBadge: 'Example project',
  exampleNote: 'The lignin HTL research archive (20 conditions, STD/HR, 3D equipment, and the prediction grid) is available for this example only. It is not auto-generated for other models.',
  noEnergy: 'No probe summary yet. Attach probe-summary.json (optional graph.json, roles.json, or a zip) to see heating, cooling, shaft work, and internal exchange. Net excludes internal exchange.',
  noFlow: 'No graph.json is present, so no flowsheet is drawn. A 3D plant is not generated for arbitrary models.',
  noBalance: 'No imported process tables, so mass/energy balances are unavailable. Import a project JSON from the universal importer, or map CSV/Excel there.',
  lcaHeading: 'Life cycle assessment',
  energyHeading: 'Energy totals',
  flowHeading: 'Flowsheet',
  balanceHeading: 'Mass and energy balances',
  startHeading: 'Start with an Aspen Plus model',
  product: 'Process Studio',
  defaultTitle: 'Process workspace',
  footprintOn: 'The footprint below uses the impact factors, declared product, and functional unit you supplied.',
  invent: 'This site will not invent impact factors, product streams, or functional units.',
  filesStay: 'Files stay in this browser. The site never starts Aspen.',
};

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}

function sourcesNow() {
  return inspectSources({session: readSession(sessionStorage), bundle: readAdviceBundle()});
}

function currentMode() {
  const src = sourcesNow();
  return resolveWorkspaceMode({search: location.search, hash: location.hash, modeState: readMode(), hasProject: src.hasProject, hasBundle: src.hasBundle});
}


function syncGenericNav(mode) {
  const nav = document.querySelector('.sidebar nav');
  let box = document.getElementById('generic-side-nav');
  if (!nav) return;
  if (mode === 'htl-example') { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.id = 'generic-side-nav';
    nav.appendChild(box);
  }
  const items = zh
    ? [['#generic-workspace', '概览'], ['#generic-energy, .energy-panel', '能量'], ['#generic-flowsheet, .pfd-panel', '流程图'], ['#generic-balances', '平衡'], ['#generic-lca', 'LCA']]
    : [['#generic-workspace', 'Overview'], ['#generic-energy, .energy-panel', 'Energy'], ['#generic-flowsheet, .pfd-panel', 'Flowsheet'], ['#generic-balances', 'Balances'], ['#generic-lca', 'LCA']];
  box.innerHTML = items.map(([sel, label]) => `<a class="nav-item" href="${sel.split(',')[0]}">${label}</a>`).join('');
}

function applyShell(mode, heading) {
  document.body.dataset.workspaceMode = mode;
  document.body.classList.toggle('workspace-mode-empty', mode === 'empty');
  document.body.classList.toggle('workspace-mode-generic', mode === 'generic');
  document.body.classList.toggle('workspace-mode-htl', mode === 'htl-example');
  const title = heading || T.defaultTitle;
  document.title = mode === 'htl-example'
    ? (zh ? '木质素水热液化 · 示例' : 'Lignin HTL · example')
    : `${title} · ${T.product}`;
  const brandText = document.querySelector('.brand > span:not(.brand-mark)');
  if (brandText) {
    const small = brandText.querySelector('small');
    const label = mode === 'htl-example'
      ? (zh ? '水热液化研究示例' : 'HTL research example')
      : T.genericBrand;
    brandText.childNodes[0].textContent = 'Process Studio';
    if (small) small.textContent = label;
  }
  const sideLabel = document.querySelector('.sidebar-label');
  if (sideLabel) sideLabel.textContent = zh ? '研究工作台' : 'Research Workspace';
  window.dispatchEvent(new CustomEvent('workspace-mode-change', {detail: {mode}}));
}

function actionsHTML(mode, src) {
  const files = `<input id="generic-project-file" type="file" accept=".json,application/json" hidden>
<input id="generic-probe-files" type="file" multiple accept=".json,.zip,application/json,application/zip" hidden>`;
  if (mode === 'htl-example') {
    return `${files}<div class="generic-actions">
<button type="button" class="button secondary" id="generic-leave-htl">${esc(T.leaveHtl)}</button>
</div>`;
  }
  // Loaded: toolbar owns Attach / Open advice. Do not leave empty-state copy or example links.
  if (mode === 'generic' && (src.hasProject || src.hasBundle)) {
    return files;
  }
  // Empty: one primary, one secondary, examples as text links. No disabled Open advice.
  return `${files}<div class="generic-actions">
<button type="button" class="button primary" id="generic-attach">${esc(T.attach)}</button>
<button type="button" class="button secondary" id="generic-import-json" title="${esc(T.importHint)}">${esc(T.importJson)}</button>
<div class="generic-action-links">
<a href="universal.html?from=workspace">${esc(T.mapTables)}</a>
<button type="button" class="text-link" id="generic-load-probe">${esc(T.loadProbe)}</button>
<button type="button" class="text-link" id="generic-load-htl">${esc(T.loadHtl)}</button>
</div>
</div>
<p class="generic-note">${esc(T.filesStay)}</p>`;
}

function balanceHTML(project) {
  const data = importedBalances(project);
  if (!data.available) return `<section class="generic-panel" id="generic-balances"><h2>${esc(T.balanceHeading)}</h2><p>${esc(T.noBalance)}</p></section>`;
  const rows = data.results.map(row => {
    const b = row.balance;
    const flag = b.complete && b.within_tolerance ? (zh ? '在容差内' : 'within tolerance') : (b.complete ? (zh ? '超出容差' : 'outside tolerance') : (zh ? '不完整' : 'incomplete'));
    const errs = (b.errors || []).map(e => `<li>${esc(e)}</li>`).join('');
    const tot = b.total
      ? `<p>${zh ? '边界质量残差' : 'Boundary mass residual'} ${esc(b.total.mass_residual_kg_h)} kg/h；${zh ? '能量残差' : 'energy residual'} ${esc(b.total.energy_residual_kW)} kW</p>`
      : '';
    const units = (b.blocks || []).map(u => `<tr><td>${esc(u.id)}</td><td class="num">${esc(u.mass_residual_kg_h)}</td><td class="num">${esc(u.energy_residual_kW)}</td><td>${u.within_tolerance ? 'ok' : 'off'}</td></tr>`).join('');
    return `<article class="generic-case-balance"><h3>${esc(row.id || 'case')} · ${esc(flag)}</h3>${tot}${units ? `<table class="generic-table"><thead><tr><th>${zh ? '块' : 'Block'}</th><th>${zh ? '质量残差 kg/h' : 'Mass residual kg/h'}</th><th>${zh ? '能量残差 kW' : 'Energy residual kW'}</th><th></th></tr></thead><tbody>${units}</tbody></table>` : ''}${errs ? `<ul>${errs}</ul>` : ''}</article>`;
  }).join('');
  return `<section class="generic-panel" id="generic-balances"><h2>${esc(T.balanceHeading)}</h2>${rows}</section>`;
}

function lcaHTML(project) {
  const disc = lcaDisclosure(project, {zh});
  if (!disc.ready) {
    return `<section class="generic-panel generic-lca-withheld" id="generic-lca"><h2>${esc(T.lcaHeading)}</h2><p data-lca="withheld">${esc(disc.message)}</p><p>${esc(T.invent)}</p></section>`;
  }
  let body = '';
  try {
    const report = assess(project);
    body = (report.results || []).map(r => {
      const complete = (r.impacts || []).filter(i => i.complete);
      if (!complete.length) {
        const errs = [...(r.issues || []), ...(r.impacts || []).flatMap(i => i.errors || [])];
        return `<article><h3>${esc(r.id)}</h3><p data-lca="incomplete">${esc(zh ? '足迹不完整，因此不显示合计。' : 'The footprint is incomplete, so no total is shown.')}</p>${errs.length ? `<ul>${errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}</article>`;
      }
      const items = complete.map(i => `<li>${esc(i.category)}: ${esc(i.nominal_subtotal)} ${esc(i.unit || '')} (${esc(i.method || '')})</li>`).join('');
      return `<article><h3>${esc(r.id)}</h3><ul>${items}</ul></article>`;
    }).join('');
  } catch (e) {
    body = `<p data-lca="withheld">${esc(e.message)}</p><p>${esc(T.invent)}</p>`;
  }
  return `<section class="generic-panel" id="generic-lca"><h2>${esc(T.lcaHeading)}</h2><p>${esc(T.footprintOn)}</p>${body}</section>`;
}

async function probePanels(bundle) {
  if (!hasProbeSummary(bundle)) {
    return `<section class="generic-panel" id="generic-energy"><h2>${esc(T.energyHeading)}</h2><p>${esc(T.noEnergy)}</p></section>
<section class="generic-panel" id="generic-flowsheet"><h2>${esc(T.flowHeading)}</h2><p>${esc(T.noFlow)}</p></section>`;
  }
  const rules = await loadRules();
  const result = classifyBundle(bundle.docs, rules);
  const energy = energyRows(result.summary);
  const energyBlock = energyHTML(energy);
  const flow = result.graph ? flowsheetHTML(result.graph, result.summary, {items: []}) : `<section class="generic-panel" id="generic-flowsheet"><h2>${esc(T.flowHeading)}</h2><p>${esc(T.noFlow)}</p></section>`;
  return `<div class="advice-host">${energyBlock}${flow}</div>`;
}

async function render() {
  const root = document.getElementById('generic-workspace');
  if (!root) return;
  const src = sourcesNow();
  const mode = currentMode();
  const summary = src.bundle && src.bundle.docs.map(d => d.data).find(d => d && String(d.schema || '').startsWith('aspen-probe/'));
  const heading = workspaceHeading({mode, project: src.project, summary, zh});
  applyShell(mode, heading);
  syncGenericNav(mode);
  writeMode(mode, {projectName: heading});

  if (mode === 'htl-example') {
    root.hidden = false;
    root.className = 'generic-workspace generic-workspace-banner advice-host';
    root.innerHTML = `<div class="example-banner"><span class="example-badge">${esc(T.exampleBadge)}</span><strong>${esc(heading)}</strong><p>${esc(T.exampleNote)}</p>${actionsHTML(mode, src)}</div>`;
    bind(root, mode);
    if (typeof window.bootHtlArchive === 'function') window.bootHtlArchive();
    return;
  }

  root.hidden = false;
  root.className = 'generic-workspace advice-host';
  const start = mode === 'empty' || (!src.hasProject && !src.hasBundle);
  root.innerHTML = `
<section class="generic-hero${start ? '' : ' generic-hero-loaded'}">
  ${start ? `<h1>${esc(T.startHeading)}</h1><p class="lead">${esc(T.emptyLead)}</p>${actionsHTML(mode, src)}` : `<p class="eyebrow">${esc(T.product)}</p><h1>${esc(heading)}</h1>${actionsHTML(mode, src)}`}
</section>
<div id="generic-probe-panels">${start ? '' : '<p class="generic-note">…</p>'}</div>
${src.hasProject ? balanceHTML(src.project) : (start ? '' : balanceHTML(src.project))}
${start ? '' : lcaHTML(src.project)}
`;
  bind(root, mode);
  if (!start || src.hasBundle) {
    const host = root.querySelector('#generic-probe-panels');
    if (host) host.innerHTML = await probePanels(src.bundle);
    addEnergyLegend(root);
  }
}

function bind(root) {
  const projectInput = root.querySelector('#generic-project-file');
  const probeInput = root.querySelector('#generic-probe-files');
  root.querySelector('#generic-import-json')?.addEventListener('click', () => projectInput?.click());
  root.querySelector('#generic-attach')?.addEventListener('click', () => {
    const existing = document.querySelector('#workspace-advice-attach');
    if (existing) existing.click();
    else probeInput?.click();
  });
  root.querySelector('#generic-open-advice')?.addEventListener('click', () => {
    const existing = document.querySelector('#workspace-advice-open');
    if (existing) existing.click();
    else if (hasProbeSummary(readAdviceBundle())) location.href = `aspen-advice.html?from=workspace&lang=${zh ? 'zh' : 'en'}`;
  });
  root.querySelector('#generic-load-htl')?.addEventListener('click', () => loadHtlExample());
  root.querySelector('#generic-leave-htl')?.addEventListener('click', () => leaveHtlExample());
  root.querySelector('#generic-load-probe')?.addEventListener('click', () => loadProbeExample().catch(err => showError(err)));
  projectInput?.addEventListener('change', () => importProjectFiles(projectInput).catch(err => showError(err)));
  probeInput?.addEventListener('change', () => importProbeFiles(probeInput).catch(err => showError(err)));
}


function addEnergyLegend(root) {
  const host = root.querySelector('.energy-bars .chart-caption');
  if (!host || host.parentElement.querySelector('.energy-legend')) return;
  const items = zh
    ? [['heating', '外部加热'], ['cooling', '外部冷却'], ['shaft_work', '轴功'], ['overall', '净值'], ['internal_exchange', '内部换热']]
    : [['heating', 'Heating'], ['cooling', 'Cooling'], ['shaft_work', 'Shaft work'], ['overall', 'Net'], ['internal_exchange', 'Internal exchange']];
  const ul = document.createElement('ul');
  ul.className = 'energy-legend';
  ul.setAttribute('aria-label', zh ? '能量图例' : 'Energy legend');
  ul.innerHTML = items.map(([k, l]) => `<li data-group="${k}">${esc(l)}</li>`).join('');
  host.after(ul);
}

function showError(err) {
  const root = document.getElementById('generic-workspace');
  if (!root) return;
  let box = root.querySelector('#generic-error');
  if (!box) {
    box = document.createElement('p');
    box.id = 'generic-error';
    box.className = 'generic-error';
    box.setAttribute('role', 'alert');
    root.prepend(box);
  }
  box.textContent = err && err.message ? err.message : String(err);
}

async function importProjectFiles(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { throw new Error(zh ? '不是有效的 JSON。' : 'That file is not valid JSON.'); }
  validateWorkspaceShape(data);
  if (!writeSession(sessionStorage, {project: data, calculated: false, draft: null})) {
    throw new Error(zh ? '无法把项目写入本机会话。' : 'Could not store the project in this browser session.');
  }
  writeMode('generic', {projectName: data.meta && data.meta.name});
  await render();
}

async function importProbeFiles(input) {
  const files = input.files ? [...input.files] : [];
  input.value = '';
  if (!files.length) return;
  const {filesToDocs} = await import('./workspace-advice.mjs').catch(() => ({filesToDocs: null}));
  let docs;
  if (filesToDocs) docs = await filesToDocs(files);
  else {
    docs = [];
    for (const f of files) {
      if (!/\.json$/i.test(f.name)) throw new AdviceInputError(zh ? '请选择 JSON 或使用工具栏载入 zip。' : 'Choose JSON, or use the toolbar to attach a zip.');
      docs.push({name: f.name, data: JSON.parse(await f.text())});
    }
  }
  classifyBundle(docs, await loadRules());
  if (!writeAdviceBundle(docs, {source: 'workspace'})) throw new Error(zh ? '无法写入结果包。' : 'Could not store the probe bundle.');
  writeMode('generic');
  window.dispatchEvent(new Event('workspace-bundle-change'));
  await render();
}

async function loadProbeExample() {
  const names = ['probe-summary.json', 'graph.json', 'roles.json'];
  const docs = await Promise.all(names.map(async n => ({name: n, data: await (await fetch('data/aspen-probe-example/' + n)).json()})));
  classifyBundle(docs, await loadRules());
  if (!writeAdviceBundle(docs, {source: 'example'})) throw new Error(zh ? '无法写入示例结果包。' : 'Could not store the example probe bundle.');
  writeMode('generic', {projectName: docs[0].data.model && docs[0].data.model.file});
  window.dispatchEvent(new Event('workspace-bundle-change'));
  history.replaceState(null, '', `${workspacePage}?example=probe`);
  await render();
}

function loadHtlExample() {
  writeMode('htl-example', {projectName: zh ? '木质素水热液化' : 'Lignin hydrothermal liquefaction'});
  history.replaceState(null, '', `${workspacePage}?example=htl`);
  render();
}

function leaveHtlExample() {
  writeMode(sourcesNow().hasProject || sourcesNow().hasBundle ? 'generic' : 'empty');
  history.replaceState(null, '', workspacePage);
  render();
}

export {render as renderGenericWorkspace, currentMode};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => render());
else render();
window.addEventListener('workspace-bundle-change', () => render());
