#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { STAMP_CATALOG, createDefaultStampsState } from '../src/domain/stamps.js';
import { STAMPS_STORAGE_KEY } from '../src/services/stamps-storage.js';

const root = fileURLToPath(new URL('../', import.meta.url));

function buildAllUnlockedStampsState() {
    const state = createDefaultStampsState();
    state.tabUnlocked = true;
    state.stats.totalSolved = 100;
    state.stats.totalShifts = 100;
    state.stats.solvedCombinations = ['2x3', '3x3'].flatMap((v) => ['easy', 'medium', 'hard', 'expert'].map((d) => `${v}:${d}`));
    state.stats.solvedVariants = ['2x3', '3x3'];
    state.stats.solvedDifficulties = ['easy', 'medium', 'hard', 'expert'];
    state.stats.coopSolved = 5;
    state.stats.tutorialCompleted = true;
    const now = '2026-12-18T12:00:00.000Z';
    for (const def of STAMP_CATALOG) {
        state.unlocked[def.id] = {
            id: def.id,
            unlockedAt: now,
            celebrationSeen: true,
        };
    }
    return state;
}

function buildPartialStampsState() {
    const state = createDefaultStampsState();
    state.tabUnlocked = true;
    state.stats.totalSolved = 3;
    state.stats.solvedVariants = ['2x3', '3x3'];
    state.stats.solvedDifficulties = ['easy', 'medium'];
    const now = '2026-12-18T12:00:00.000Z';
    for (const id of ['first_impression', 'two_worlds', 'new_perspective', 'all_on_your_own', 'old_school']) {
        state.unlocked[id] = {
            id,
            unlockedAt: now,
            celebrationSeen: true,
        };
    }
    return state;
}

async function openStampBook(page, { lang, theme, stampsState }) {
    await page.addInitScript(({ storageKey, langValue, themeValue, stateJson }) => {
        localStorage.setItem('sudoku_lang', langValue);
        localStorage.setItem('sudoku_theme', themeValue);
        localStorage.setItem(storageKey, stateJson);
    }, {
        storageKey: STAMPS_STORAGE_KEY,
        langValue: lang,
        themeValue: theme,
        stateJson: JSON.stringify(stampsState),
    });
}

async function main() {
    const { values } = parseArgs({
        options: {
            lang: { type: 'string', default: 'de' },
            out: { type: 'string' },
        },
    });

    const lang = ['de', 'en'].includes(values.lang) ? values.lang : 'de';
    const outputDir = path.resolve(values.out ?? path.join(root, 'artifacts/stamp-screenshots', lang));
    const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-stamp-screenshots-'));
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

        browser = await chromium.launch({ headless: true });

        // 1. Overview screenshots (partial state showing unlocked categories + open + hidden + crooked stamp)
        for (const theme of ['dark', 'light']) {
            const context = await browser.newContext({
                viewport: { width: 430, height: 932 },
                deviceScaleFactor: 2,
            });
            const page = await context.newPage();
            await openStampBook(page, { lang, theme, stampsState: buildPartialStampsState() });
            await page.goto(url, { waitUntil: 'networkidle' });
            await page.locator('#nav-stamps').click();
            await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });

            // Capture top overview (unlocked categories + 4-tab BottomNav)
            const overviewPath = path.join(outputDir, `00-stamp-book-${theme}.png`);
            await page.screenshot({ path: overviewPath, animations: 'disabled' });
            console.log(overviewPath);

            // Expand Hidden Stamps section and scroll to it to capture the mystery grid + Crooked Stamp
            const hiddenSection = page.locator('[data-testid="stamps-section-hidden"]');
            await hiddenSection.evaluate((el) => {
                el.open = true;
                el.scrollIntoView({ block: 'start' });
            });
            const hiddenPath = path.join(outputDir, `00-stamp-book-hidden-${theme}.png`);
            await page.screenshot({ path: hiddenPath, animations: 'disabled' });
            console.log(hiddenPath);
            await context.close();
        }

        // 2. Individual celebration screenshots for all 30 stamps (dark theme, crisp mobile portrait)
        const context = await browser.newContext({
            viewport: { width: 430, height: 760 },
            deviceScaleFactor: 2,
        });
        const page = await context.newPage();
        await openStampBook(page, { lang, theme: 'dark', stampsState: buildAllUnlockedStampsState() });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.locator('#nav-stamps').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        await page.evaluate(() => {
            document.querySelectorAll('details.stamp-section').forEach((el) => {
                el.open = true;
            });
        });

        for (const [index, def] of STAMP_CATALOG.entries()) {
            const num = String(index + 1).padStart(2, '0');
            const card = page.locator(`[data-testid="stamp-card-${def.id}"]`);
            await card.scrollIntoViewIfNeeded();
            await card.click();
            const dialog = page.locator('[data-testid="stamp-celebration-dialog"]');
            await dialog.waitFor({ state: 'visible' });

            const filename = path.join(outputDir, `${num}-${def.id}.png`);
            await page.screenshot({ path: filename, animations: 'disabled' });
            console.log(filename);

            await page.keyboard.press('Escape');
            await dialog.waitFor({ state: 'hidden' });
        }

        await context.close();
    } finally {
        await browser?.close();
        await server?.close();
        fs.rmSync(buildDir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
