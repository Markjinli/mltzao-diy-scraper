#!/usr/bin/env node
// Build single-file HTML from data/all.json.
// 3 filters (CPU / GPU core / RAM), all options visible, gray-out invalid combos.

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const OUT_DIR = 'D:/1claudecodepowershell/mltzao-diy-scraper';
const DATA = JSON.parse(await readFile(`${OUT_DIR}/data/all.json`, 'utf8'));

// ---------- normalizers ----------
function normCpu(s) {
  if (!s) return null;
  // strip brand prefix, keep model
  return s.replace(/^(Intel|AMD)\s*/i, '').trim();
}
function normGpu(s) {
  if (!s) return null;
  // extract RTX / RX / ARC core: e.g. "技嘉 RTX 5060 WINDFORCE OC 8G" -> "RTX 5060"
  const m = s.match(/(RTX|RX|Arc)\s*(\d{3,4})(\s*Ti)?/i);
  if (!m) return s.trim();
  return `${m[1].toUpperCase()} ${m[2]}${m[3] || ''}`.trim();
}
function normRam(s) {
  if (!s) return null;
  // 佰维（BIWIN）时空行者DW100 48GB（24Gx2）6000 C28 → 2 × 24G = 48G, DDR5 6000MHz
  if (/佰维|BIWIN/i.test(s)) return 'DDR5 48G 6000MHz';
  // capture: DDR4/DDR5 + capacity (e.g. 16G / 32GB / 16Gx2 / 24Gx2) + frequency
  const type = (s.match(/DDR\s*([45])/i) || [])[1];
  // capacity: real stick sizes only (4/8/16/24/32/48/64/96/128), exclude model codes like "D500G"
  const capM = s.match(/(?<![A-Za-z\d])(4|8|16|24|32|48|64|96|128)\s*GB?\b/i);
  const freqM = s.match(/(\d{4,5})/g);
  if (!type || !capM || !freqM) return s.trim();
  return `DDR${type} ${capM[1]}G ${freqM[freqM.length - 1]}MHz`;
}

// ---------- build index ----------
// For each (game, config) build a record keyed by (cpu, gpu, ram).
// Then aggregate: for each unique triple, a list of (game, configId, price, avgFps_画质, avgFps_性能) across resolutions.

const rows = []; // { game, gameId, computerNo, price, cpu, gpu, ram, fps: { mode: { res: avg } }, ludashiScore, config }
for (const g of DATA) {
  for (const c of g.configs) {
    if (!c.ok) continue;
    const cpu = normCpu(c.components?.['CPU']?.name);
    const gpu = normGpu(c.components?.['显卡']?.name);
    const ram = normRam(c.components?.['内存']?.name);
    if (!cpu || !gpu || !ram) continue;

    const fps = {};
    for (const mode of ['画质模式', '性能模式']) {
      fps[mode] = {};
      for (const fr of (c.framerates?.[mode] || [])) {
        if (fr.resolution && fr.avg != null) fps[mode][fr.resolution] = fr.avg;
      }
    }
    rows.push({
      game: g.gameName, gameId: g.gameId,
      computerNo: c.computerNo, price: c.price, ludashiScore: c.ludashiScore,
      cpu, gpu, ram, fps,
      url: c.computerNoUrl
    });
  }
}

console.log(`rows: ${rows.length}`);

// All unique values
const cpus = [...new Set(rows.map(r => r.cpu))].sort();
const gpus = [...new Set(rows.map(r => r.gpu))].sort();
const rams = [...new Set(rows.map(r => r.ram))].sort();
console.log(`unique CPUs: ${cpus.length}, GPUs: ${gpus.length}, RAMs: ${rams.length}`);

// ---------- HTML ----------
const json = JSON.stringify({ rows, cpus, gpus, rams });
// escape for inlining
const jsonEsc = json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>mltzao DIY 配置筛选器</title>
<style>
  body { font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
         margin: 0; padding: 24px; background: #f7f8fa; color: #222; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: #666; font-size: 13px; margin-bottom: 16px; }
  .filter-block { background: #fff; border: 1px solid #e6e8eb; border-radius: 8px;
                  padding: 14px 16px; margin-bottom: 14px; }
  .filter-title { font-weight: 600; margin-bottom: 10px; font-size: 14px; }
  .filter-title .hint { font-weight: 400; color: #999; font-size: 12px; margin-left: 8px; }
  .opts { display: flex; flex-wrap: wrap; gap: 6px; }
  .opt { padding: 5px 11px; border: 1px solid #d0d4d9; border-radius: 14px;
         background: #fff; cursor: pointer; font-size: 13px; user-select: none;
         transition: all .12s; }
  .opt:hover:not(.disabled) { border-color: #2b6cff; color: #2b6cff; }
  .opt.active { background: #2b6cff; border-color: #2b6cff; color: #fff; }
  .opt.active.disabled { background: #2b6cff; color: #fff; border-color: #2b6cff; opacity: .85; }
  .opt.disabled { background: #f0f1f3; color: #b8bcc2; border-color: #e6e8eb; cursor: pointer; }
  .opt .count { font-size: 11px; opacity: .7; margin-left: 4px; }
  .reset { float: right; font-size: 12px; color: #2b6cff; cursor: pointer; }
  .reset:hover { text-decoration: underline; }
  .selection { background: #fff; border: 1px solid #e6e8eb; border-radius: 8px;
               padding: 10px 16px; margin-bottom: 14px; font-size: 13px; color: #555; }
  .selection b { color: #222; }
  .result-block { background: #fff; border: 1px solid #e6e8eb; border-radius: 8px;
                  padding: 16px; }
  .result-title { font-weight: 600; margin-bottom: 10px; font-size: 14px;
                  display: flex; align-items: center; gap: 12px; }
  .result-title .total { color: #666; font-weight: 400; font-size: 12px; }
  .result-title .sort-toggle { margin-left: auto; font-size: 12px; color: #2b6cff;
                                cursor: pointer; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid #f0f1f3; }
  th { background: #f7f8fa; font-weight: 600; color: #555; font-size: 12px; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  td.fps-good { color: #1a8e3a; font-weight: 600; }
  td.fps-mid  { color: #b08400; }
  td.fps-bad  { color: #c0392b; }
  tr:hover { background: #fafbfc; }
  .fps-cell { display: flex; gap: 6px; align-items: center; }
  .fps-cell .v { min-width: 38px; text-align: right; }
  .fps-cell .res { color: #888; font-size: 11px; min-width: 38px; }
  a { color: #2b6cff; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .empty { text-align: center; padding: 40px; color: #999; }
  .group-hint { font-size: 11px; color: #999; margin-top: 4px; }
</style>
</head>
<body>
<h1>mltzao DIY 主机配置筛选器</h1>
<div class="sub">点击 CPU / 显卡 / 内存 三项配置，查看该组合下各游戏的帧数表现。平均帧从高到低排序。</div>

<div class="filter-block">
  <div class="filter-title">① CPU 型号 <span class="hint" id="cpuHint"></span>
    <span class="reset" onclick="clearDim('cpu')">清空</span></div>
  <div class="opts" id="cpuOpts"></div>
</div>

<div class="filter-block">
  <div class="filter-title">② 显卡核心 <span class="hint" id="gpuHint"></span>
    <span class="reset" onclick="clearDim('gpu')">清空</span></div>
  <div class="opts" id="gpuOpts"></div>
</div>

<div class="filter-block">
  <div class="filter-title">③ 内存（类型+容量+频率）<span class="hint" id="ramHint"></span>
    <span class="reset" onclick="clearDim('ram')">清空</span></div>
  <div class="opts" id="ramOpts"></div>
</div>

<div class="selection" id="selection">请选择 CPU、显卡、内存 三项以查看结果。</div>

<div class="result-block" id="resultBlock">
  <div class="empty">请先完成三项选择。</div>
</div>

<script>
const DATA = ${jsonEsc};

const sel = { cpu: null, gpu: null, ram: null };
let sortBy = 'avg_desc';  // 'avg_desc' | 'price_asc' | 'price_desc'

function clearDim(d) { sel[d] = null; autoFillLast(); render(); }

// Click handler: toggle off if same value, else set.
// Clicking a grayed option clears the other two dims (single-dim intent).
function clickOpt(dim, v, wasGray) {
  const wasActive = sel[dim] === v;
  if (wasActive) { sel[dim] = null; }
  else {
    if (wasGray) { sel.cpu = null; sel.gpu = null; sel.ram = null; }
    sel[dim] = v;
  }
  autoFillLast();
  render();
}

// When exactly one dim is unselected and that dim has exactly one valid option
// (countValid > 0), auto-pick it so the user lands on a complete triple.
function autoFillLast() {
  const dims = ['cpu', 'gpu', 'ram'];
  const nullDims = dims.filter(d => sel[d] == null);
  if (nullDims.length !== 1) return;
  const dim = nullDims[0];
  const all = DATA[dim === 'cpu' ? 'cpus' : dim === 'gpu' ? 'gpus' : 'rams'];
  const valid = all.filter(v => countValid(dim, v) > 0);
  if (valid.length === 1) sel[dim] = valid[0];
}

// Count how many rows have a given value in dim, given current other selections
function countValid(dim, value) {
  return DATA.rows.filter(r => {
    if (sel.cpu && r.cpu !== sel.cpu) return false;
    if (sel.gpu && r.gpu !== sel.gpu) return false;
    if (sel.ram && r.ram !== sel.ram) return false;
    return r[dim] === value;
  }).length;
}

// Final matching rows: all 3 selected
function matchedRows() {
  if (!sel.cpu || !sel.gpu || !sel.ram) return [];
  return DATA.rows.filter(r => r.cpu === sel.cpu && r.gpu === sel.gpu && r.ram === sel.ram);
}

function renderOpts() {
  for (const dim of ['cpu', 'gpu', 'ram']) {
    const all = DATA[dim === 'cpu' ? 'cpus' : dim === 'gpu' ? 'gpus' : 'rams'];
    const el = document.getElementById(dim + 'Opts');
    el.innerHTML = '';
    for (const v of all) {
      const n = countValid(dim, v);
      const btn = document.createElement('div');
      btn.className = 'opt' + (n === 0 ? ' disabled' : '') + (sel[dim] === v ? ' active' : '');
      btn.innerHTML = v + (n ? ' <span class="count">(' + n + ')</span>' : '');
      // always clickable: grayed options auto-switch other dims to first valid combo
      btn.onclick = () => clickOpt(dim, v, n === 0);
      el.appendChild(btn);
    }
    document.getElementById(dim + 'Hint').textContent =
      sel[dim] ? '已选: ' + sel[dim] : '未选';
  }
}

function fpsClass(v) {
  if (v == null) return '';
  if (v >= 90) return 'fps-good';
  if (v >= 50) return 'fps-mid';
  return 'fps-bad';
}

function renderResult() {
  const block = document.getElementById('resultBlock');
  const sel3 = document.getElementById('selection');
  if (!sel.cpu || !sel.gpu || !sel.ram) {
    sel3.innerHTML = '<b>已选:</b> ' +
      (sel.cpu ? 'CPU=' + sel.cpu : '<span style="color:#bbb">CPU?</span>') + ' / ' +
      (sel.gpu ? '显卡=' + sel.gpu : '<span style="color:#bbb">显卡?</span>') + ' / ' +
      (sel.ram ? '内存=' + sel.ram : '<span style="color:#bbb">内存?</span>');
    block.innerHTML = '<div class="empty">请先完成三项选择。</div>';
    return;
  }
  const rows = matchedRows();
  // group by (game, fps triple) — within each group, compute mean
  // For sorting we use: for each row, build flat fps list, average across all res
  function avgFps(r) {
    const vals = [];
    for (const mode of ['画质模式', '性能模式'])
      for (const res in r.fps[mode]) vals.push(r.fps[mode][res]);
    if (!vals.length) return 0;
    return vals.reduce((a,b)=>a+b, 0) / vals.length;
  }
  for (const r of rows) r._avg = avgFps(r);

  // sort: avg desc primary, then by price asc (cheapest of same fps first)
  rows.sort((a,b) => {
    if (sortBy === 'avg_desc') {
      if (b._avg !== a._avg) return b._avg - a._avg;
      return a.price - b.price;
    } else if (sortBy === 'price_asc') return a.price - b.price;
    else return b.price - a.price;
  });

  // gather all resolution keys actually used (in stable order)
  const resKeys = [];
  for (const r of rows) {
    for (const mode of ['画质模式', '性能模式'])
      for (const res in r.fps[mode])
        if (!resKeys.includes(res)) resKeys.push(res);
  }
  resKeys.sort(); // 1080P, 2K, 4K
  const modes = ['画质模式', '性能模式'].filter(m => rows.some(r => Object.keys(r.fps[m]).length));

  sel3.innerHTML = '<b>已选:</b> CPU=' + sel.cpu + ' / 显卡=' + sel.gpu + ' / 内存=' + sel.ram +
    ' &nbsp; <span style="color:#666">匹配 ' + rows.length + ' 条配置</span>';

  let html = '<div class="result-title">各游戏帧数表现 <span class="total">(' + rows.length + ')</span>' +
    '<span class="sort-toggle" onclick="toggleSort()">排序: ' +
    (sortBy === 'avg_desc' ? '平均帧↓' : sortBy === 'price_asc' ? '价格↑' : '价格↓') + '</span></div>';

  if (!rows.length) { html += '<div class="empty">无匹配配置。</div>'; block.innerHTML = html; return; }

  // Header
  let h = '<table><thead><tr><th>#</th><th>游戏</th><th class="num">价格</th><th class="num">鲁大师</th>';
  for (const m of modes) for (const r of resKeys) h += '<th class="num">' + m + '<br>' + r + '</th>';
  h += '<th>链接</th></tr></thead><tbody>';

  rows.forEach((r, i) => {
    h += '<tr><td>' + (i+1) + '</td><td>' + r.game + '</td>' +
         '<td class="num">¥' + r.price + '</td>' +
         '<td class="num">' + (r.ludashiScore || '-') + '</td>';
    for (const m of modes) for (const k of resKeys) {
      const v = r.fps[m][k];
      h += '<td class="num ' + fpsClass(v) + '">' + (v == null ? '-' : v) + '</td>';
    }
    h += '<td><a href="' + r.url + '" target="_blank">查看</a></td></tr>';
  });
  h += '</tbody></table>';
  block.innerHTML = html + h;
}

function toggleSort() {
  sortBy = sortBy === 'avg_desc' ? 'price_asc' : sortBy === 'price_asc' ? 'price_desc' : 'avg_desc';
  renderResult();
}

function render() { renderOpts(); renderResult(); }
render();
</script>
</body>
</html>
`;

await mkdir(OUT_DIR, { recursive: true });
await writeFile(`${OUT_DIR}/index.html`, html, 'utf8');
console.log(`index.html: ${(html.length/1024).toFixed(0)}KB`);
console.log(`rows embedded: ${rows.length}, cpus=${cpus.length}, gpus=${gpus.length}, rams=${rams.length}`);
