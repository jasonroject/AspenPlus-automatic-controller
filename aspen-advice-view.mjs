// 建议面板与能量表的纯 HTML 渲染（无 DOM 依赖，可在 Node 测试）。样式在 aspen-advice.css（ink-vivid）。
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const SEVERITY_ZH = {critical: '严重', warn: '警告', suggest: '建议', info: '提示'};
export const CATEGORY_ZH = {convergence: '收敛与运行', 'thermo/phase': '物性与相态', reaction: '反应', units: '单位', energy: '能量', 'heat-integration': '热集成', 'data-completeness': '数据完整性', 'lca-readiness': 'LCA 就绪度'};
export const STATE_ZH = {ok: '正常', warning: '有警告', error: '有错误', unknown: '未知'};
export const CONFIDENCE_ZH = {verified: '直接读数', heuristic: '经验推断'};
const GROUP_META = [
  ['heating', '外部加热', ''],
  ['cooling', '外部冷却', ''],
  ['shaft_work', '轴功', ''],
  ['internal_exchange', '内部换热', '不计入净值'],
  ['overall', '净值（带符号）', '加热+冷却+轴功'],
];
const kw = v => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-US', {maximumFractionDigits: 3}));
const signOf = v => (v === null || v === undefined || v === 0 ? '' : v < 0 ? '-' : '+');

export function resolvePointer(path, docs = {}) {
  const m = /^(probe-summary|graph|roles)\.json#(\/.*)?$/.exec(String(path || ''));
  if (!m) return {ok: false, why: '不是“文件名#JSON Pointer”的形式', highlight: null, value: undefined};
  const key = { 'probe-summary': 'summary', graph: 'graph', roles: 'roles' }[m[1]];
  const doc = docs[key];
  if (!doc) return {ok: false, why: `没上传 ${m[1]}.json，无法解析这条证据`, highlight: null, value: undefined};
  const parts = (m[2] || '').split('/').slice(1).map(x => x.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = doc;
  for (const p of parts) {
    if (cur !== null && typeof cur === 'object' && p in cur) cur = cur[p];
    else return {ok: false, why: `路径在 ${m[1]}.json 里找不到：“${p}”`, highlight: null, value: undefined};
  }
  const [a, b] = parts;
  let highlight = null;
  if (m[1] === 'probe-summary') {
    if (a === 'blocks' && /^\d+$/.test(b)) highlight = doc.blocks?.[+b]?.id ?? null;
    else if ((a === 'energy_gaps' || a === 'unverified_paths') && /^\d+$/.test(b)) highlight = doc[a]?.[+b]?.block ?? null;
  } else if (m[1] === 'graph') {
    if (a === 'blocks' && /^\d+$/.test(b)) highlight = doc.blocks?.[+b]?.id ?? null;
    else if (a === 'streams' && /^\d+$/.test(b)) highlight = doc.streams?.[+b]?.id ?? null;
  } else if (m[1] === 'roles') {
    if ((a === 'blocks' || a === 'streams') && b) highlight = b;
  }
  if (highlight === 'global') highlight = null;
  return {ok: true, value: cur, highlight, why: null};
}

export function adviceHTML(advice, docs = null) {
  if (!advice.items.length) return '<div class="advice-panel"><h3>模型建议</h3><p class="advice-empty">没有发现需要提醒的问题。这不等于模型没有问题：规则只覆盖探针读到的字段。</p></div>';
  return '<div class="advice-panel"><h3>模型建议</h3><ol class="advice-list">' + advice.items.map(it => `<li class="advice-item" data-severity="${esc(it.severity)}" data-rule="${esc(it.rule)}" data-confidence="${esc(it.confidence)}" data-target="${esc(it.target)}" tabindex="0">
<header><span class="advice-sev">${esc(SEVERITY_ZH[it.severity])}</span> <strong>${esc(it.title_zh)}</strong>
${it.confidence === 'heuristic' ? '<span class="confidence-tag">推断</span>' : ''}
<span class="advice-meta">${esc(CATEGORY_ZH[it.category] || it.category)} · ${it.target === 'global' ? '整体' : esc(it.target)} · ${esc(CONFIDENCE_ZH[it.confidence])}</span></header>
<p>${esc(it.detail_zh)}</p><p class="advice-action"><b>建议：</b>${esc(it.action_zh)}</p>
<details><summary>证据（${it.evidence.length}）</summary><ul>${it.evidence.map(e => {
    const resolved = docs ? resolvePointer(e.path, docs) : null;
    const hl = resolved?.highlight;
    return `<li class="ev-item" data-path="${esc(e.path)}"${hl ? ` data-highlight="${esc(hl)}"` : ''}><code>${esc(e.path)}</code> = <code>${esc(JSON.stringify(e.value))}${e.unit ? ' ' + esc(e.unit) : ''}</code>${hl ? `<span class="ev-hl">指向 ${esc(hl)}</span>` : resolved && !resolved.ok ? `<span class="ev-hl">${esc(resolved.why)}</span>` : ''}</li>`;
  }).join('')}</ul></details></li>`).join('') + '</ol></div>';
}

function energyKpisHTML({totals}) {
  const t = totals || {};
  return `<div class="energy-kpis">${GROUP_META.map(([k, label, note]) => {
    const g = t[k] || {};
    const incomplete = g.complete === false;
    const extra = [note, incomplete ? '仅供参考' : ''].filter(Boolean).join(' · ');
    return `<article class="energy-kpi" data-group="${k}" data-complete="${incomplete ? 'false' : 'true'}">
      <span class="energy-kpi-label">${label}</span>
      <strong class="energy-kpi-value">${kw(g.kW)}</strong>
      <span class="energy-kpi-unit">kW${extra ? ' · ' + extra : ''}</span>
    </article>`;
  }).join('')}</div>`;
}

function energyBarsHTML({totals, totalsComplete}) {
  const t = totals || {};
  const max = Math.max(...GROUP_META.map(([k]) => Math.abs((t[k] || {}).kW ?? 0)), 1e-9);
  const bars = GROUP_META.map(([k, label]) => {
    const g = t[k] || {};
    const v = g.kW;
    const pct = v == null ? 0 : Math.max(2, Math.round(100 * Math.abs(v) / max));
    const left = v != null && v < 0 ? `<span class="ebar-fill" style="width:${pct}%"></span>` : '';
    const right = v != null && v >= 0 ? `<span class="ebar-fill" style="width:${pct}%"></span>` : '';
    const incomplete = g.complete === false || v == null || (k !== 'internal_exchange' && totalsComplete === false);
    return `<div class="ebar${incomplete ? ' is-incomplete' : ''}" data-group="${k}" data-sign="${signOf(v)}">
<div class="ebar-label">${label}</div>
<div class="ebar-track" aria-hidden="true"><div class="ebar-neg">${left}</div><div class="ebar-zero"></div><div class="ebar-pos">${right}</div></div>
<div class="ebar-val">${kw(v)} kW</div></div>`;
  }).join('');
  return `<div class="energy-bars" role="img" aria-label="能量合计对比（kW，带符号）">${bars}</div>`;
}

function energyTableHTML({rows, totals, totalsComplete}, caption = '') {
  const t = totals || {};
  const body = rows.map(r => `<tr data-status="${esc(r.status)}"><td>${esc(r.block)}</td><td>${esc(r.type)}</td><td><span class="state-badge" data-state="${esc(r.status)}">${esc(STATE_ZH[r.status] || r.status)}</span></td><td>${esc(r.label)}</td>
<td class="num">${r.value === null ? '—' : esc(r.value)}</td><td>${esc(r.unit)}</td><td class="num">${kw(r.kW)}</td><td>${r.verified === null ? '' : `<span class="verify-badge" data-verified="${r.verified ? '1' : '0'}">${r.verified ? '已验证' : '未验证'}</span>`}</td></tr>`).join('');
  const tot = [['外部加热', 'heating'], ['外部冷却', 'cooling'], ['轴功', 'shaft_work'], ['内部换热（不计入外购）', 'internal_exchange'], ['净值（加热+冷却+轴功，不含内部换热）', 'overall']]
    .map(([label, k]) => `<tr data-group="${k}"><th scope="row" colspan="6">${label}</th><td class="num">${kw((t[k] || {}).kW)}</td><td></td></tr>`).join('');
  const cap = caption ? `<caption>${caption}</caption>` : '';
  return `<div class="table-scroll"><table class="energy-table">${cap}<thead><tr><th>块</th><th>类型</th><th>状态</th><th>项目</th><th>原生值</th><th>单位</th><th>kW</th><th>读取</th></tr></thead><tbody>${body}</tbody><tfoot>${tot}${totalsComplete ? '' : '<tr><td colspan="8">合计不完整：有块缺读数或单位无法换算，合计仅供参考。</td></tr>'}</tfoot></table></div>`;
}

const ENERGY_NOTE = 'kW 由原生单位换算；缺失为 —，不当 0。净值是带符号的代数和，不是总能耗。内部换热单列，不计入净值。';

export function energySummaryHTML(energy) {
  return `<section class="energy-panel"><h3>能量合计</h3>
<p class="energy-note">${ENERGY_NOTE}</p>
${energyKpisHTML(energy)}${energyBarsHTML(energy)}</section>`;
}

export function energyHTML({rows, totals, totalsComplete}) {
  return `<section class="energy-panel"><h3>能量合计</h3>
<p class="energy-note">${ENERGY_NOTE}</p>
${energyKpisHTML({totals})}
${energyBarsHTML({totals, totalsComplete})}
${energyTableHTML({rows, totals, totalsComplete}, "逐块能量表")}</section>`;
}

export function headerHTML(result, advice) {
  const S = result.summary, c = advice.counts;
  const inputs = [['probe-summary', result.names.summary], ['graph', result.names.graph], ['roles', result.names.roles]].map(([k, v]) => `${k}：${v ? esc(v) : '未提供'}`).join('　');
  const counts = [['critical', '严重'], ['warn', '警告'], ['suggest', '建议'], ['info', '提示']]
    .map(([k, label]) => `<li data-sev="${k}"><b>${c[k] ?? 0}</b> ${label}</li>`).join('');
  return `<section class="advice-head"><div class="advice-head-row"><h2>${esc(S.model.file)}</h2>
<span class="state-badge" data-state="${esc(S.status.state)}">${esc(STATE_ZH[S.status.state])}</span></div>
<p class="advice-files">${inputs}${S.migrated_from ? '　（旧版 aspen-probe/1，已在浏览器里升级）' : ''}</p>
<ul class="advice-counts">${counts}</ul>
${result.warnings.map(w => `<p class="advice-note">${esc(w)}</p>`).join('')}</section>`;
}

export function skippedHTML(advice) {
  const sk = advice.skipped || [];
  if (!sk.length) return '';
  const groups = new Map();
  for (const s of sk) {
    const miss = (s.missing_inputs || []).join(',');
    const key = miss || '_engine';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const title = key => {
    if (key === 'graph') return '因为没上传 graph.json，所以跳过了这些检查：';
    if (key === 'roles') return '因为没上传 roles.json，所以跳过了这些检查：';
    if (key === 'graph,roles') return '因为没上传 graph.json 和 roles.json，所以跳过了这些检查：';
    return '引擎还跳过了：';
  };
  const body = [...groups].map(([key, rows]) => `<div class="skip-group" data-skip="${esc(key)}"><b>${title(key)}</b><ul>${rows.map(s => `<li><code>${esc(s.rule)}</code> ${esc(s.reason_zh)}</li>`).join('')}</ul></div>`).join('');
  return `<section class="advice-skipped"><h3>跳过的检查</h3>${body}</section>`;
}

/** 最长路径分层 + 重心排序；无 graph 时按 summary 块排成一行。 */
export function layoutFlowsheet(graph, summary) {
  const nodes = new Map();
  const edges = [];
  const blocks = graph?.blocks?.length ? graph.blocks : (summary?.blocks || []);
  blocks.forEach((b, i) => nodes.set(b.id, {id: b.id, kind: 'block', type: b.type, layer: 0, ord: i}));
  const streams = graph?.streams || [];
  for (const s of streams) {
    let a = s.from, z = s.to;
    if (a === 'BOUNDARY') { a = `in:${s.id}`; nodes.set(a, {id: a, kind: 'in', sid: s.id, layer: 0, ord: nodes.size}); }
    if (z === 'BOUNDARY') { z = `out:${s.id}`; nodes.set(z, {id: z, kind: 'out', sid: s.id, layer: 0, ord: nodes.size}); }
    if (nodes.has(a) && nodes.has(z)) edges.push({id: s.id, a, z, back: false, cls: s.class || 'MATERIAL'});
  }
  if (!nodes.size) return {nodes, edges, width: 320, height: 120};
  const adj = new Map([...nodes.keys()].map(k => [k, []]));
  edges.forEach(e => adj.get(e.a)?.push(e));
  const state = new Map();
  const dfs = n => { state.set(n, 1); for (const e of adj.get(n) || []) { if (state.get(e.z) === 1) e.back = true; else if (!state.get(e.z)) dfs(e.z); } state.set(n, 2); };
  [...nodes.keys()].filter(k => k.startsWith('in:')).concat([...nodes.keys()]).forEach(k => { if (!state.get(k)) dfs(k); });
  const fwd = edges.filter(e => !e.back);
  for (let it = 0; it < nodes.size; it++) {
    let ch = false;
    for (const e of fwd) { const l = nodes.get(e.a).layer + 1; if (nodes.get(e.z).layer < l) { nodes.get(e.z).layer = l; ch = true; } }
    if (!ch) break;
  }
  const maxL = Math.max(...[...nodes.values()].map(n => n.layer));
  const layers = Array.from({length: maxL + 1}, () => []);
  nodes.forEach(n => layers[n.layer].push(n));
  const pos = n => n.row ?? 0;
  layers.forEach(L => L.forEach((n, i) => { n.row = i; }));
  for (let pass = 0; pass < 3; pass++) layers.forEach((L, li) => {
    if (!li) return;
    L.forEach(n => { const ps = fwd.filter(e => e.z === n.id).map(e => pos(nodes.get(e.a))); n.bc = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : n.row; });
    L.sort((a, b) => a.bc - b.bc || a.ord - b.ord).forEach((n, i) => { n.row = i; });
  });
  const colW = 176, rowH = 100, W = 116, H = 54, padX = 56, padTop = 40, padBot = 48;
  const maxN = Math.max(...layers.map(l => l.length), 1);
  layers.forEach((L, li) => L.forEach(n => {
    n.x = padX + li * colW + (n.kind === 'block' ? W / 2 : 0);
    n.y = padTop + (n.row + (maxN - L.length) / 2) * rowH + H / 2;
    n.w = n.kind === 'block' ? W : 14;
    n.h = n.kind === 'block' ? H : 14;
  }));
  return {nodes, edges, width: padX * 2 + Math.max(maxL, 0) * colW + W, height: padTop + maxN * rowH + padBot};
}

function blockStatus(summary, id) {
  return summary?.blocks?.find(b => b.id === id)?.status || 'unknown';
}
function blockKw(summary, id) {
  const b = summary?.blocks?.find(x => x.id === id);
  if (!b?.energy?.length) return null;
  const vals = b.energy.map(e => e.kW).filter(v => v != null);
  if (!vals.length) return null;
  return vals.reduce((a, c) => a + c, 0);
}

export function flowsheetHTML(graph, summary, advice) {
  const hasGraph = !!(graph && graph.blocks);
  const {nodes, edges, width, height} = layoutFlowsheet(graph, summary);
  const targets = new Set((advice?.items || []).map(i => i.target).filter(t => t && t !== 'global'));
  const edgeSvg = edges.map(e => {
    const a = nodes.get(e.a), z = nodes.get(e.z);
    const d = `M${a.x},${a.y} C${(a.x + z.x) / 2},${a.y} ${(a.x + z.x) / 2},${z.y} ${z.x},${z.y}`;
    const mx = (a.x + z.x) / 2, my = (a.y + z.y) / 2 - 8;
    const heat = e.cls && e.cls !== 'MATERIAL';
    return `<g class="pfd-edge" data-node="${esc(e.id)}"><path d="${d}" fill="none" ${e.back || heat ? 'stroke-dasharray="6 4"' : ''} marker-end="url(#adv-arr)"/><text class="pfd-label" x="${mx}" y="${my}" text-anchor="middle">${esc(e.id)}</text></g>`;
  }).join('');
  const nodeSvg = [...nodes.values()].map(n => {
    if (n.kind !== 'block') {
      return `<g class="pfd-port" data-node="${esc(n.sid)}"><circle cx="${n.x}" cy="${n.y}" r="5"/><title>${esc(n.sid)}</title></g>`;
    }
    const st = blockStatus(summary, n.id);
    const cls = ['pfd-node', st === 'warning' ? 'is-warn' : '', st === 'error' ? 'is-error' : ''].filter(Boolean).join(' ');
    const mark = targets.has(n.id) ? ' ◆' : '';
    const kW = blockKw(summary, n.id);
    const duty = kW == null ? '' : `${kw(kW)} kW`;
    const dutyCls = st === 'error' ? 'pfd-duty is-error' : 'pfd-duty';
    return `<g data-node="${esc(n.id)}" tabindex="0" role="button" aria-label="块 ${esc(n.id)}，${esc(STATE_ZH[st] || st)}">
<rect class="${cls}" x="${n.x - n.w / 2}" y="${n.y - n.h / 2}" width="${n.w}" height="${n.h}" rx="10"/>
<text class="pfd-id" x="${n.x}" y="${n.y - 4}" text-anchor="middle">${esc(n.id)}${mark}</text>
<text class="pfd-type" x="${n.x}" y="${n.y + 12}" text-anchor="middle">${esc(n.type || '')}</text>
${duty ? `<text class="${dutyCls}" x="${n.x}" y="${n.y + n.h / 2 + 14}" text-anchor="middle">${duty}</text>` : ''}</g>`;
  }).join('');
  const note = hasGraph
    ? '来自 graph.json。点击一条建议或一条证据，会用红圈高亮对应模块；虚线是回路或非物流。◆ 表示至少有一条建议指向该块。'
    : '没有上传 graph.json，无法画流股连线。下面按探针里的块列出，仅作对照。';
  const body = nodes.size
    ? `<div class="pfd-canvas"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="工艺流程图">
<defs><marker id="adv-arr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z"/></marker></defs>
${edgeSvg}${nodeSvg}</svg></div>
<p id="advice-hot-caption">点击一条建议或一条证据，会在流程图上高亮对应模块。</p>`
    : `<div class="pfd-canvas"><p class="flow-missing">${note}</p></div>`;
  return `<section class="pfd-panel" id="advice-pfd"><h3>流程图</h3><p class="energy-note">${note}</p>${body}</section>`;
}

export function resultHTML(result, advice, energy) {
  const docs = {summary: result.summary, graph: result.graph, roles: result.roles};
  return headerHTML(result, advice)
    + energySummaryHTML(energy)
    + flowsheetHTML(result.graph, result.summary, advice)
    + skippedHTML(advice)
    + adviceHTML(advice, docs)
    + `<section class="energy-panel energy-table-panel"><h3>逐块能量表</h3>${energyTableHTML(energy)}</section>`;
}
