// Run separately after frontend npm ci: node --test tests/rule-studio-browser.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { start } from '../rule-studio/server.mjs';
const { chromium } = createRequire(new URL('../frontend/package.json', import.meta.url))('@playwright/test');

test('local review UI saves drafts, approves manual work and reviews generated choices', { timeout: 60000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'studio-browser-'));
  let app, browser, count = 0;
  const errors = [];
  try {
    app = await start({ port:0, dbPath:join(directory,'test.sqlite'), fetcher:async (url) => {
      if (url.endsWith('/api/tags')) return Response.json({models:[{name:'qwen3:8b'}]});
      count++; return Response.json({message:{content:JSON.stringify({text:`Strike lucky pose ${count}. Vote for a winner.`,source:count%2?'Artist-name joke':'Mini-game',mechanic:`pose ${count}`,seconds:30,history_id:null})}});
    }});
    browser = await chromium.launch({channel:'msedge',headless:true});
    const page = await browser.newPage({viewport:{width:1536,height:1000}});
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${app.server.address().port}`);
    await page.locator('.song').first().click();
    await page.locator('#manual').fill('A draft that survives navigation');
    await page.locator('.song').nth(1).click();
    await page.locator('.song').first().click();
    assert.equal(await page.locator('#manual').inputValue(),'A draft that survives navigation');
    await page.reload(); await page.locator('.song').first().click();
    assert.equal(await page.locator('#manual').inputValue(),'A draft that survives navigation');
    await page.getByRole('button',{name:'Save manual rule',exact:true}).click();
    await page.locator('.approved').waitFor();
    assert.match(await page.locator('#coverage').innerText(),/1 \/ 997 approved/);
    await page.locator('.song').nth(1).click();
    await page.getByRole('button',{name:'Generate three choices',exact:true}).click();
    await page.locator('.cards .card .rule').nth(2).waitFor({timeout:20000});
    await page.locator('.cards .card').first().getByRole('button',{name:'Reject',exact:true}).click();
    await page.locator('#modal select').selectOption('not funny');
    await page.getByRole('button',{name:'Record rejection',exact:true}).click();
    await page.locator('#modal').waitFor({state:'hidden'});
    await page.locator('.card.rejected').waitFor();
    await page.locator('.cards .card').nth(1).getByRole('button',{name:'TV preview',exact:true}).click();
    await page.locator('.tv').waitFor();
    await page.getByRole('button',{name:'Close',exact:true}).click();
    mkdirSync(resolve('test-results'),{recursive:true});
    await page.screenshot({path:resolve('test-results/rule-studio-desktop.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:resolve('test-results/rule-studio-mobile.png'),fullPage:true});
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close(); await app?.close();
    if (!resolve(directory).startsWith(resolve(tmpdir()))) throw Error('Cleanup outside temp');
    rmSync(directory,{recursive:true,force:true});
  }
});
