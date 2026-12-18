#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { HERO_STAMP_ID, STAMP_CATALOG, createDefaultStampsState } from '../src/domain/stamps.js';
import { STAMPS_STORAGE_KEY } from '../src/services/stamps-storage.js';
import { promoAudioInitScript } from './promo/audio-capture.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const VIEWPORT = { width: 430, height: 932 };

function encodeClipWithAudio(webmPath, wavPath, mp4Path) {
    const args = ['-y', '-i', webmPath];
    if (wavPath && fs.existsSync(wavPath)) {
        args.push('-i', wavPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', mp4Path);
    } else {
        args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-an', '-movflags', '+faststart', mp4Path);
    }
    execFileSync('ffmpeg', args, { stdio: 'ignore' });
}

function buildSeedForStamp(stampId) {
    const state = createDefaultStampsState();
    const now = '2026-12-18T12:00:00.000Z';

    if (stampId === HERO_STAMP_ID) {
        // Hero reveal: unlocked but unseen, tab still locked -> triggers full comet + starburst + auto-nav!
        state.tabUnlocked = false;
        state.stats.totalSolved = 1;
        state.unlocked[HERO_STAMP_ID] = { id: HERO_STAMP_ID, unlockedAt: now, celebrationSeen: false };
        return state;
    }

    // All other stamps: Stamp Book already open, hero already seen
    state.tabUnlocked = true;
    state.stats.totalSolved = 10;
    state.unlocked[HERO_STAMP_ID] = { id: HERO_STAMP_ID, unlockedAt: now, celebrationSeen: true };

    if (!['crooked_stamp', 'title_shift', 'settings_cat', 'light_switch', 'indecisive_name'].includes(stampId)) {
        state.unlocked[stampId] = { id: stampId, unlockedAt: now, celebrationSeen: false };
    }
    return state;
}

async function runStampScenario(page, stampId) {
    if (stampId === HERO_STAMP_ID) {
        await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1600);
        await page.locator('.stamp-celebration-btn').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1800);
        return;
    }

    if (stampId === 'crooked_stamp') {
        await page.locator('#nav-stamps').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        const hiddenSection = page.locator('[data-testid="stamps-section-hidden"]');
        await hiddenSection.evaluate((el) => {
            el.open = true;
            el.scrollIntoView({ block: 'start' });
        });
        await page.waitForTimeout(450);
        const crooked = page.locator('[data-testid="stamp-hidden-crooked_stamp"]');
        for (let i = 0; i < 3; i += 1) {
            await crooked.click();
            await page.waitForTimeout(380);
        }
        await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1800);
        return;
    }

    if (stampId === 'title_shift') {
        const title = page.locator('.play-setup__title');
        await page.waitForTimeout(350);
        for (let i = 0; i < 5; i += 1) {
            await title.click();
            await page.waitForTimeout(180);
        }
        await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1800);
        return;
    }

    if (stampId === 'settings_cat') {
        await page.locator('#nav-settings').click();
        await page.locator('#settings-panel').waitFor({ state: 'visible' });
        await page.waitForTimeout(400);
        await page.evaluate(() => {
            const panel = document.querySelector('#settings-panel');
            const scrollEl = panel?.closest('.landscape-screen__main') || document.scrollingElement;
            if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
            for (let i = 0; i < 4; i += 1) {
                panel?.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
            }
        });
        await page.locator('[data-testid="settings-cat-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(2100);
        await page.locator('[data-testid="settings-cat-dialog"] button').click();
        await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1700);
        return;
    }

    if (stampId === 'light_switch') {
        await page.locator('#nav-settings').click();
        await page.locator('#settings-panel').waitFor({ state: 'visible' });
        const lightRadio = page.locator('input[name="app-theme"][value="light"]').locator('..');
        const darkRadio = page.locator('input[name="app-theme"][value="dark"]').locator('..');
        for (let i = 0; i < 3; i += 1) {
            await lightRadio.click();
            await page.waitForTimeout(180);
            await darkRadio.click();
            await page.waitForTimeout(180);
        }
        await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1700);
        return;
    }

    if (stampId === 'indecisive_name') {
        await page.locator('#nav-settings').click();
        await page.locator('#settings-panel').waitFor({ state: 'visible' });
        const randomBtn = page.locator('#randomize-player-name-btn');
        for (let i = 0; i < 10; i += 1) {
            await randomBtn.click();
            await page.waitForTimeout(110);
        }
        await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1700);
        return;
    }

    // Standard unseen stamp unlock celebration on Setup screen
    await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
    await page.waitForTimeout(1900);
}

async function main() {
    const { values } = parseArgs({
        options: {
            lang: { type: 'string', default: 'de' },
            theme: { type: 'string', default: 'dark' },
            only: { type: 'string' },
            out: { type: 'string' },
        },
    });

    const lang = ['de', 'en'].includes(values.lang) ? values.lang : 'de';
    const theme = ['dark', 'light'].includes(values.theme) ? values.theme : 'dark';
    const filterSet = values.only ? new Set(values.only.split(',').map((s) => s.trim()).filter(Boolean)) : null;
    const outputDir = path.resolve(values.out ?? path.join(root, 'artifacts/stamp-clips', lang));
    const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-stamp-clips-build-'));
    const videoTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-stamp-clips-raw-'));
    fs.mkdirSync(outputDir, { recursive: true });

    let browser;
    let server;
    try {
        process.env.VITE_ITCH_BUILD = 'true';
        const config = { root, mode: 'itch', build: { outDir: buildDir }, logLevel: 'warn' };
        await build(config);
        server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
        const { port } = server.httpServer.address();
        const url = `http://127.0.0.1:${port}/`;

        browser = await chromium.launch({
            headless: true,
            args: ['--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'],
        });

        for (const [index, def] of STAMP_CATALOG.entries()) {
            if (filterSet && !filterSet.has(def.id)) continue;
            const num = String(index + 1).padStart(2, '0');
            const seed = buildSeedForStamp(def.id);

            const context = await browser.newContext({
                viewport: VIEWPORT,
                deviceScaleFactor: 2,
                recordVideo: { dir: videoTmpDir, size: VIEWPORT },
            });
            const page = await context.newPage();
            await page.addInitScript({ content: promoAudioInitScript() });
            await page.addInitScript(({ storageKey, langValue, themeValue, stateJson }) => {
                localStorage.setItem('sudoku_lang', langValue);
                localStorage.setItem('sudoku_theme', themeValue);
                localStorage.setItem('sudoku_sound_enabled', 'true');
                localStorage.setItem('sudoku_sound_volume', '0.85');
                localStorage.setItem('sudoku_music_enabled', 'false');
                localStorage.setItem(storageKey, stateJson);
            }, {
                storageKey: STAMPS_STORAGE_KEY,
                langValue: lang,
                themeValue: theme,
                stateJson: JSON.stringify(seed),
            });

            await page.goto(url, { waitUntil: 'networkidle' });
            await runStampScenario(page, def.id);

            const wavBase64 = await page.evaluate(() => window.__promoAudio?.exportWavBase64?.() || null);
            const video = page.video();
            await page.close();
            const webmPath = await video.path();
            await context.close();

            let wavPath = null;
            if (wavBase64) {
                wavPath = path.join(videoTmpDir, `${num}-${def.id}.wav`);
                fs.writeFileSync(wavPath, Buffer.from(wavBase64, 'base64'));
            }

            const mp4Path = path.join(outputDir, `${num}-${def.id}.mp4`);
            encodeClipWithAudio(webmPath, wavPath, mp4Path);
            fs.rmSync(webmPath, { force: true });
            if (wavPath) fs.rmSync(wavPath, { force: true });
            console.log(mp4Path);
        }
    } finally {
        await browser?.close();
        await server?.close();
        fs.rmSync(buildDir, { recursive: true, force: true });
        fs.rmSync(videoTmpDir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
