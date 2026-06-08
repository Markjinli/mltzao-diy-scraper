#!/usr/bin/env node
// Merge all per-game JSONs into a single CSV + Markdown report.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const DIR = 'D:/1claudecodepowershell/mltzao-diy-scraper/data';

const files = (await readdir(DIR))
  .filter(f => /^\d+_.+\.json$/.test(f))
  .sort();

console.log(`Reading ${files.length} game files...`);

const games = [];
for (const f of files) {
  const j = JSON.parse(await readFile(`${DIR}/${f}`, 'utf8'));
  games.push(j);
}
console.log(`Loaded ${games.length} games, ${games.reduce((s,g)=>s+g.configs.length,0)} configs`);

// ============== CSV ==============
// One row per (game, config, framerate row). Long form.
const csvRows = [];
csvRows.push([
  '游戏', '配置序号', '配置代码', '配置别名', 'CPU品牌',
  '价格(元)', '鲁大师总分', 'CPU分', 'GPU分', '磁盘分', '内存分',
  '帧率模式', '分辨率', '平均帧', '最高帧', '最低帧',
  '机箱', 'CPU', '显卡', '主板', '内存', '硬盘', 'CPU散热', '电源',
  '配置URL'
].join(','));

for (const g of games) {
  for (const c of g.configs) {
    if (!c.ok) {
      csvRows.push([
        g.gameName, c.rank, c.computerNo, c.computerAlias, '',
        c.price, '', '', '', '', '',
        'ERROR', '', '', '', '',
        '', '', '', '', '', '', '', '',
        c.computerNoUrl || ''
      ].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(','));
      continue;
    }
    const cmp = c.components || {};
    const fr = [
      ...(c.framerates['画质模式'] || []),
      ...(c.framerates['性能模式'] || [])
    ];
    if (fr.length === 0) {
      // write one row with no framerate data
      csvRows.push([
        g.gameName, c.rank, c.computerNo, c.computerAlias, c.cpuBrand,
        c.price, c.ludashiScore, c.cpuScore, c.gpuScore, c.diskScore, c.memoryScore,
        '-', '-', '-', '-', '-',
        cmp['机箱']?.name, cmp['CPU']?.name, cmp['显卡']?.name, cmp['主板']?.name,
        cmp['内存']?.name, cmp['硬盘']?.name, cmp['CPU散热']?.name, cmp['电源']?.name,
        c.computerNoUrl
      ].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(','));
    } else {
      for (const f of fr) {
        csvRows.push([
          g.gameName, c.rank, c.computerNo, c.computerAlias, c.cpuBrand,
          c.price, c.ludashiScore, c.cpuScore, c.gpuScore, c.diskScore, c.memoryScore,
          f.mode, f.resolution, f.avg, f.max, f.min,
          cmp['机箱']?.name, cmp['CPU']?.name, cmp['显卡']?.name, cmp['主板']?.name,
          cmp['内存']?.name, cmp['硬盘']?.name, cmp['CPU散热']?.name, cmp['电源']?.name,
          c.computerNoUrl
        ].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(','));
      }
    }
  }
}
await writeFile(`${DIR}/report.csv`, csvRows.join('\n'), 'utf8');
console.log(`report.csv: ${csvRows.length - 1} rows`);

// ============== MD ==============
const md = [];
md.push('# mltzao.com 主机定制 - 全游戏配置报告');
md.push('');
md.push(`> 共 ${games.length} 个游戏，${games.reduce((s,g)=>s+g.configs.length,0)} 条配置记录`);
md.push(`> 抓取时间：${new Date().toISOString()}`);
md.push('');
md.push('## 目录');
md.push('');
for (const g of games) {
  md.push(`- [${g.gameName} (id=${g.gameId})](#${g.gameName.replace(/\s/g, '-')}) — ${g.configs.length} 配置`);
}
md.push('');

for (const g of games) {
  md.push(`## ${g.gameName}`);
  md.push(`- Game ID: \`${g.gameId}\``);
  md.push(`- 配置数: ${g.configs.length}`);
  md.push(`- 入口URL: ${g.url}`);
  md.push('');

  for (const c of g.configs) {
    if (!c.ok) {
      md.push(`### ❌ #${c.rank} ${c.computerAlias || c.computerNo} — ¥${c.price}`);
      md.push(`- 配置代码: \`${c.computerNo}\``);
      md.push(`- 错误: ${c.error}`);
      md.push(`- URL: ${c.computerNoUrl}`);
      md.push('');
      continue;
    }
    md.push(`### #${c.rank} ${c.computerAlias} — ¥${c.price}`);
    md.push(`- 鲁大师: **${c.ludashiScore}** (CPU ${c.cpuScore} / GPU ${c.gpuScore} / 磁盘 ${c.diskScore} / 内存 ${c.memoryScore})`);
    md.push(`- GPU功耗: ${c.gpuPower}W | CPU Mark1/2: ${c.cpuMark1}/${c.cpuMark2} | GPU Mark1/2: ${c.gpuMark1}/${c.gpuMark2}`);
    md.push(`- 价格: 优惠¥${c.actualSellingPrice} / 原价¥${c.upDownPrice > 0 ? c.upDownPrice : '-'} / 差价¥${c.upDownPrice}`);
    md.push(`- URL: ${c.computerNoUrl}`);

    const cmp = c.components || {};
    md.push('');
    md.push('**配置:**');
    md.push('');
    md.push('| 类别 | 品牌 | 型号 |');
    md.push('|------|------|------|');
    for (const k of ['机箱','CPU','显卡','主板','内存','硬盘','CPU散热','电源','机箱风扇','机械硬盘']) {
      if (cmp[k]) md.push(`| ${k} | ${cmp[k].brand || '-'} | ${cmp[k].name} |`);
    }
    md.push('');

    md.push('**帧率:**');
    md.push('');
    md.push('| 模式 | 分辨率 | 平均 | 最高 | 最低 |');
    md.push('|------|--------|------|------|------|');
    for (const f of (c.framerates['画质模式'] || [])) {
      md.push(`| 画质模式 | ${f.resolution} | ${f.avg} | ${f.max} | ${f.min} |`);
    }
    for (const f of (c.framerates['性能模式'] || [])) {
      md.push(`| 性能模式 | ${f.resolution} | ${f.avg} | ${f.max} | ${f.min} |`);
    }
    md.push('');

    // Show other games predicted FPS at 1080P (first 10)
    const og1080 = (c.otherGamesFps?.['1080P'] || []).slice(0, 12);
    if (og1080.length) {
      md.push(`**其他游戏预测(1080P):** ${og1080.map(o => `${o.game}=${o.fps}`).join(' | ')}`);
      md.push('');
    }
  }
}

await writeFile(`${DIR}/report.md`, md.join('\n'), 'utf8');
console.log(`report.md: ${md.length} lines`);

// ============== Wide CSV (one row per config, framerates as columns) ==============
const wc = [];
wc.push([
  '游戏','游戏ID','配置序号','配置代码','配置别名','CPU品牌','价格','鲁大师分',
  '画质_1080P_平均','画质_1080P_最高','画质_1080P_最低',
  '画质_2K_平均','画质_2K_最高','画质_2K_最低',
  '画质_4K_平均','画质_4K_最高','画质_4K_最低',
  '性能_1080P_平均','性能_1080P_最高','性能_1080P_最低',
  '性能_2K_平均','性能_2K_最高','性能_2K_最低',
  '性能_4K_平均','性能_4K_最高','性能_4K_最低',
  'CPU','显卡','主板','内存','硬盘','电源','CPU散热','机箱','URL'
].join(','));
for (const g of games) {
  for (const c of g.configs) {
    if (!c.ok) continue;
    const flat = (mode, res) => {
      const f = (c.framerates[mode] || []).find(x => x.resolution === res);
      return f ? [f.avg, f.max, f.min] : ['','',''];
    };
    const cmp = c.components || {};
    wc.push([
      g.gameName, g.gameId, c.rank, c.computerNo, c.computerAlias, c.cpuBrand, c.price, c.ludashiScore,
      ...flat('画质模式','1080P'), ...flat('画质模式','2K'), ...flat('画质模式','4K'),
      ...flat('性能模式','1080P'), ...flat('性能模式','2K'), ...flat('性能模式','4K'),
      cmp['CPU']?.name, cmp['显卡']?.name, cmp['主板']?.name, cmp['内存']?.name,
      cmp['硬盘']?.name, cmp['电源']?.name, cmp['CPU散热']?.name, cmp['机箱']?.name,
      c.computerNoUrl
    ].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(','));
  }
}
await writeFile(`${DIR}/report_wide.csv`, wc.join('\n'), 'utf8');
console.log(`report_wide.csv: ${wc.length - 1} rows`);

console.log('\nDONE.');
