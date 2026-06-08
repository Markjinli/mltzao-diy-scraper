#!/usr/bin/env node
// mltzao DIY scraper — pure API.
// Pipeline per game:
//   1. budgetList(default_computerNo, gameId)   → N price tiers
//   2. for each tier: computer/info(no, gameId)  → totalScore + components
//   3. for each tier: computerDetailMark(no, gameId, configs) → framerates
//
// All calls use POST JSON. No browser needed.

import { writeFile, mkdir } from 'node:fs/promises';

const BASE = 'https://www.mltzao.com';
const DELAY_GAME_MS = 10_000;
const DELAY_REQ_MS = 250;
const DEFAULT_COMPUTER_NO = 'diy856102';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const STATS = { ok: 0, fail: 0, totalReqs: 0 };

async function postJson(path, body, label = '') {
  STATS.totalReqs++;
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': UA,
      'Accept': 'application/json, text/plain, */*',
      'Origin': BASE,
      'Referer': BASE + '/'
    },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(`${path} HTTP ${r.status}`);
  const j = await r.json();
  if (j.status && j.status !== 200) throw new Error(`${path} -> ${j.msg || j.status}`);
  STATS.ok++;
  return j.data;
}

const CDN = 'https://mloongbld.obs.cn-north-4.myhuaweicloud.com/';

function pickComponents(configs) {
  const out = {};
  for (const slot of (configs || [])) {
    const cat = slot.cateName;
    if (!cat) continue;
    const material = slot.computerCateTypeList?.[0]?.computerCateTypeMaterialList?.[0];
    if (!material) continue;
    out[cat] = {
      name: material.materialName,
      brand: material.brandName,
      price: material.actualSellingPrice,
      summary: material.materialSummary
    };
  }
  return out;
}

function buildFpsTable(fpsDatas, modeName) {
  return (fpsDatas || []).map(r => ({
    mode: modeName,
    resolution: r.recommend,
    avg: Number(r.fps?.[0]) || null,
    max: Number(r.fps?.[1]) || null,
    min: Number(r.fps?.[2]) || null,
    videoUrl: r.videoUrl ? CDN + r.videoUrl : null,
    videoPicUrl: r.videoPicUrl ? CDN + r.videoPicUrl : null
  }));
}

async function scrapeOneConfig(computerNo, gameId) {
  const info = await postJson('/front/goods/computer/info', { computerNo, gameId });
  const mark = await postJson('/front/goods/computerDetailMark', {
    computerNo, gameId, configs: info.configs
  });
  return { info, mark };
}

async function main() {
  await mkdir('D:/1claudecodepowershell/mltzao-diy-scraper/data', { recursive: true });
  const startedAt = new Date().toISOString();

  console.log('[1] Get game list...');
  const gamesRaw = await postJson('/front/game/getGameInfos', {});
  const games = gamesRaw
    .map(g => ({
      id: String(g.id),
      cnName: g.gameCnName,
      enName: g.gameEnName,
      imageUrl: g.imageUrl ? CDN + g.imageUrl : null
    }))
    .filter(g => g.cnName && g.cnName !== '我要推荐游戏');   // drop 41st item
  console.log(`  found ${games.length} games`);

  const all = [];

  for (let gi = 0; gi < games.length; gi++) {
    const game = games[gi];
    console.log(`\n[${gi+1}/${games.length}] ${game.cnName} (id=${game.id})`);

    let budgets = [];
    try {
      budgets = await postJson('/front/goods/computer/budgetList', {
        computerNo: DEFAULT_COMPUTER_NO, gameId: game.id, channelFlag: 0
      });
    } catch (e) {
      console.log(`  ! budgetList failed: ${e.message}`);
      await sleep(DELAY_GAME_MS);
      continue;
    }
    console.log(`  ${budgets.length} price tiers`);

    const gameRecord = {
      gameId: game.id,
      gameName: game.cnName,
      gameNameEn: game.enName,
      gameImageUrl: game.imageUrl,
      url: `https://www.mltzao.com/diy/host/${DEFAULT_COMPUTER_NO}?gameId=${game.id}`,
      scrapeTime: new Date().toISOString(),
      configs: []
    };

    for (let i = 0; i < budgets.length; i++) {
      const tier = budgets[i];
      try {
        const { info, mark } = await scrapeOneConfig(tier.computerNo, game.id);
        const components = pickComponents(info.configs);
        const record = {
          rank: i + 1,
          computerNo: tier.computerNo,
          computerNoUrl: `https://www.mltzao.com/diy/host/${tier.computerNo}?gameId=${game.id}`,
          computerAlias: tier.computerAlias,
          price: tier.price,
          recommendFps: tier.recommendFps,
          cpuBrand: tier.cpuBrand === 1 ? 'Intel' : tier.cpuBrand === 2 ? 'AMD' : `Brand${tier.cpuBrand}`,
          // config metadata
          mainTitle: info.mainTitle,
          secondTitle: info.secondTitle,
          actualSellingPrice: info.actualSellingPrice,
          channelActualSellingPrice: info.channelActualSellingPrice,
          originalPrice: info.originalPrice,
          upDownPrice: info.upDownPrice,
          // 鲁大师
          ludashiScore: mark.totalScore,
          cpuScore: mark.cpuScore,
          gpuScore: mark.gpuScore,
          diskScore: mark.diskScore,
          memoryScore: mark.memoryScore,
          gpuPower: mark.gpuPower,
          cpuMark1: mark.cpuMark1,
          cpuMark2: mark.cpuMark2,
          gpuMark1: mark.gpuMark1,
          gpuMark2: mark.gpuMark2,
          diskMark: mark.diskMark,
          // 帧率 (current game)
          framerates: {
            画质模式: buildFpsTable(mark.fpsDatas, '画质模式'),
            性能模式: buildFpsTable(mark.fpsDatas2, '性能模式')
          },
          // 帧率预测（其他游戏）
          otherGamesFps: {
            '1080P': (mark.gameFps?.['1080P'] || []).map(g => ({ game: g.gameCnName, fps: g.fps })),
            '2K':    (mark.gameFps?.['2K']    || []).map(g => ({ game: g.gameCnName, fps: g.fps })),
            '4K':    (mark.gameFps?.['4K']    || []).map(g => ({ game: g.gameCnName, fps: g.fps }))
          },
          recommendFps: mark.recommendFps,
          recommendFps2: mark.recommendFps2,
          // 组件
          components,
          ok: true
        };
        gameRecord.configs.push(record);
        console.log(`  ${String(i+1).padStart(2)}/${budgets.length} ${tier.computerNo} ¥${tier.price} score=${record.ludashiScore}  fps rows=${record.framerates['画质模式'].length + record.framerates['性能模式'].length}`);
      } catch (e) {
        STATS.fail++;
        console.log(`  ${String(i+1).padStart(2)}/${budgets.length} ${tier.computerNo} FAILED: ${e.message}`);
        gameRecord.configs.push({
          rank: i + 1, computerNo: tier.computerNo, price: tier.price,
          computerAlias: tier.computerAlias, ok: false, error: e.message
        });
      }
      await sleep(DELAY_REQ_MS);
    }

    all.push(gameRecord);

    const safe = game.cnName.replace(/[\\/:*?"<>|]/g, '_');
    await writeFile(
      `D:/1claudecodepowershell/mltzao-diy-scraper/data/${game.id}_${safe}.json`,
      JSON.stringify(gameRecord, null, 2)
    );

    if (gi < games.length - 1) {
      const wait = Math.max(0, DELAY_GAME_MS - budgets.length * DELAY_REQ_MS);
      console.log(`  ... sleep ${Math.round(wait/1000)}s`);
      await sleep(wait);
    }
  }

  // Final aggregate
  const summary = {
    startedAt,
    finishedAt: new Date().toISOString(),
    stats: { ...STATS, games: all.length, configs: all.reduce((s,g)=>s+g.configs.length,0) },
    games: all.map(g => ({
      gameId: g.gameId, gameName: g.gameName, configCount: g.configs.length
    }))
  };
  await writeFile('D:/1claudecodepowershell/mltzao-diy-scraper/data/_summary.json', JSON.stringify(summary, null, 2));
  await writeFile('D:/1claudecodepowershell/mltzao-diy-scraper/data/all.json', JSON.stringify(all));
  console.log(`\nDONE. ${all.length} games. stats=${JSON.stringify(summary.stats)}`);
}

main().catch(e => { console.error('FATAL', e); process.exit(1); });
