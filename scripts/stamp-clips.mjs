#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import {
    HERO_STAMP_ID,
    STAMP_CATALOG,
    createDefaultStampsState,
} from '../src/domain/stamps.js';
import {
    createSudokuGame,
    serializeGameState,
    setCellValue,
} from '../src/domain/sudoku-engine.js';
import { STAMPS_STORAGE_KEY } from '../src/services/stamps-storage.js';
import { TUTORIAL_COMPLETED_KEY } from '../src/services/tutorial-progress.js';
import { promoAudioInitScript } from './promo/audio-capture.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const VIEWPORT = { width: 430, height: 932 };

// Online-only stamps require a live Centrifugo broker + 2 browser peers (host + guest/spectator).
const ONLINE_ONLY_STAMPS = new Set([
    'better_together',
    'in_sync',
    'one_more_round',
    'great_minds',
    'shift_showdown',
    'three_in_a_row',
    'from_the_sidelines',
    'whispered_hint',
    'golden_assist',
    'party_starter',
    'cursor_tag',
    'guardian_angel',
    'hand_in_hand',
    'guest_of_honor',
    'double_act',
]);

// Valid 9x9 Sudoku solution whose main diagonal is 1, 2, 3, 4, 5, 6, 7, 8, 9 (for perfect_diagonal).
const DIAGONAL_SOLUTION_9X9 = [
    1, 4, 5, 2, 3, 7, 6, 9, 8,
    6, 2, 7, 1, 8, 9, 3, 4, 5,
    8, 9, 3, 5, 6, 4, 1, 2, 7,
    2, 1, 6, 4, 7, 8, 9, 5, 3,
    3, 7, 4, 9, 5, 1, 8, 6, 2,
    5, 8, 9, 3, 2, 6, 4, 7, 1,
    4, 5, 1, 8, 9, 2, 7, 3, 6,
    9, 6, 2, 7, 1, 3, 5, 8, 4,
    7, 3, 8, 6, 4, 5, 2, 1, 9,
];

function encodeClipWithAudio(webmPath, wavPath, mp4Path) {
    const args = ['-y', '-i', webmPath];
    if (wavPath && fs.existsSync(wavPath)) {
        args.push('-i', wavPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', mp4Path);
    } else {
        args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-an', '-movflags', '+faststart', mp4Path);
    }
    execFileSync('ffmpeg', args, { stdio: 'ignore' });
}

/**
 * Build a real solo game snapshot with `emptyCount` cells left to fill.
 * Returns { snapshotJson, remainingCells: [{ index, digit }], givenIndex, boardSpec }.
 */
function buildNearlySolvedSnapshot({
    variant = '2x3',
    difficulty = 'easy',
    emptyCount = 1,
    elapsedSeconds = 120,
    distinctDigits = false,
    diagonal9x9 = false,
    withHistoryCount = 0,
} = {}) {
    let game = createSudokuGame({ variant, difficulty });
    if (diagonal9x9) {
        const givens = DIAGONAL_SOLUTION_9X9.map((_, i) => i !== 0 && i !== 80);
        const board = DIAGONAL_SOLUTION_9X9.map((v, i) => (i === 80 ? 0 : v));
        game = {
            ...game,
            variant: '3x3',
            difficulty,
            board,
            givens,
            solution: [...DIAGONAL_SOLUTION_9X9],
            notes: Array.from({ length: 81 }, () => []),
            cellOwners: Array(81).fill(null),
            cellAuthors: Array(81).fill(null),
            conflicts: [],
            filledCount: 80,
            status: 'in_progress',
            history: [],
            elapsedSeconds,
        };
        return {
            snapshotJson: JSON.stringify({ gameState: serializeGameState(game), roomId: null }),
            remainingCells: [{ index: 80, digit: DIAGONAL_SOLUTION_9X9[80] }],
            givenIndex: 0,
        };
    }

    const nonGiven = [];
    for (let i = 0; i < game.board.length; i += 1) {
        if (!game.givens[i]) nonGiven.push(i);
    }

    let chosenEmpty = [];
    if (distinctDigits) {
        const maxDigit = variant === '2x3' ? 6 : 9;
        for (let d = 1; d <= maxDigit; d += 1) {
            const idx = nonGiven.find((cell) => game.solution[cell] === d && !chosenEmpty.includes(cell));
            if (idx !== undefined) chosenEmpty.push(idx);
        }
        // Guarantee all 1..maxDigit are empty and fillable even if a digit was all-given
        if (chosenEmpty.length < maxDigit) {
            chosenEmpty = [];
            const mutableGivens = [...game.givens];
            const mutableBoard = [...game.board];
            for (let d = 1; d <= maxDigit; d += 1) {
                const idx = game.solution.findIndex((val, i) => val === d && !chosenEmpty.includes(i));
                mutableGivens[idx] = false;
                mutableBoard[idx] = 0;
                chosenEmpty.push(idx);
            }
            game = { ...game, givens: mutableGivens, board: mutableBoard };
        }
    } else {
        chosenEmpty = nonGiven.slice(-emptyCount);
    }

    const emptySet = new Set(chosenEmpty);
    let toFill = nonGiven.filter((i) => !emptySet.has(i));
    if (toFill.length === 0) {
        // Guarantee at least one user-placed cell so #resume-game-btn is always visible on Setup.
        const fallbackIdx = game.board.findIndex((_, i) => !emptySet.has(i));
        if (fallbackIdx >= 0) {
            const mutableGivens = [...game.givens];
            mutableGivens[fallbackIdx] = false;
            game = { ...game, givens: mutableGivens };
            toFill = [fallbackIdx];
        }
    }
    const historyStart = Math.max(0, toFill.length - withHistoryCount);

    for (let i = 0; i < toFill.length; i += 1) {
        const cell = toFill[i];
        const recordHistory = i >= historyStart;
        game = setCellValue(game, cell, game.solution[cell], { recordHistory });
    }
    game = { ...game, elapsedSeconds };

    const givenIndex = game.givens.findIndex(Boolean);
    return {
        snapshotJson: JSON.stringify({ gameState: serializeGameState(game), roomId: null }),
        remainingCells: chosenEmpty.map((index) => ({ index, digit: game.solution[index] })),
        givenIndex: givenIndex >= 0 ? givenIndex : 0,
    };
}

function buildPriorDates(endDateKey, count) {
    const [y, m, d] = endDateKey.split('-').map(Number);
    const endUtc = Date.UTC(y, m - 1, d);
    const out = [];
    for (let i = count; i >= 1; i -= 1) {
        const dt = new Date(endUtc - i * 86_400_000);
        out.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`);
    }
    return out;
}

const DATE_BY_STAMP = {
    morning_coffee: '2026-06-15T06:30:00',
    midnight_ink: '2026-06-15T00:00:00',
    nine_by_nine: '2026-09-09T14:00:00',
    wish_time: '2026-06-15T11:11:00',
    leet_time: '2026-06-15T13:37:00',
    season_spring: '2026-04-12T14:00:00',
    season_summer: '2026-07-12T14:00:00',
    season_autumn: '2026-10-12T14:00:00',
    season_winter: '2026-01-12T14:00:00',
    month_01: '2026-01-15T14:00:00',
    month_02: '2026-02-15T14:00:00',
    month_03: '2026-03-15T14:00:00',
    month_04: '2026-04-15T14:00:00',
    month_05: '2026-05-15T14:00:00',
    month_06: '2026-06-15T14:00:00',
    month_07: '2026-07-15T14:00:00',
    month_08: '2026-08-15T14:00:00',
    month_09: '2026-09-15T14:00:00',
    month_10: '2026-10-15T14:00:00',
    month_11: '2026-11-15T14:00:00',
    month_12: '2026-12-15T14:00:00',
    leap_day: '2028-02-29T14:00:00',
    advent_1: '2026-11-29T14:00:00',
    advent_2: '2026-12-06T14:00:00',
    advent_3: '2026-12-13T14:00:00',
    advent_4: '2026-12-20T14:00:00',
    christmas_eve: '2026-12-24T18:00:00',
    christmas_days: '2026-12-25T14:00:00',
    new_year: '2026-12-31T23:55:00',
    pi_day: '2026-03-14T14:00:00',
    easter: '2026-04-05T14:00:00',
    halloween: '2026-10-31T20:00:00',
    valentines: '2026-02-14T14:00:00',
    summer_solstice: '2026-06-21T14:00:00',
    winter_solstice: '2026-12-21T14:00:00',
    friday_13th: '2026-11-13T14:00:00',
    witching_hour: '2026-06-15T00:59:59',
};

const STREAK_DAYS = {
    streak_3: 3,
    streak_7: 7,
    streak_14: 14,
    streak_30: 30,
    streak_100: 100,
};

/**
 * Prepare ONLY legitimate pre-existing history (NEVER unlocking `stampId`!)
 * so the real user interaction in `runRealScenario` genuinely earns `stampId`.
 */
function prepareScenario(stampId) {
    const state = createDefaultStampsState();
    const pastIso = '2026-05-01T10:00:00.000Z';
    const extraStorage = {};
    let clockIso = DATE_BY_STAMP[stampId] || '2026-06-15T14:00:00';
    let puzzle = null;

    if (stampId === HERO_STAMP_ID) {
        // Completely fresh player: tabUnlocked = false, 0 stamps unlocked!
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy', elapsedSeconds: 95 });
        extraStorage.sudoku_solo_snapshot_v1 = puzzle.snapshotJson;
        return { state, extraStorage, clockIso, puzzle };
    }

    // For all post-unlock stamps: Stamp Book is already open and non-target stamps are marked
    // previously earned so incidental side-stamps (e.g. full_circle during Konami code) never
    // interrupt the clip — ONLY the target `stampId` is unlocked and genuinely earned live!
    state.tabUnlocked = true;
    for (const def of STAMP_CATALOG) {
        if (def.id === stampId) continue;
        state.unlocked[def.id] = { id: def.id, unlockedAt: pastIso, celebrationSeen: true };
    }
    state.stats.totalSolved = 5;
    state.stats.solvedVariants = ['2x3', '3x3'];
    state.stats.solvedDifficulties = ['easy', 'medium'];

    if (stampId === 'two_worlds') {
        state.stats.solvedVariants = ['2x3'];
        puzzle = buildNearlySolvedSnapshot({ variant: '3x3', difficulty: 'easy' });
    } else if (stampId === 'full_spectrum') {
        state.stats.solvedDifficulties = ['easy', 'medium', 'hard'];
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'expert' });
    } else if (stampId === 'compact_master') {
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'expert' });
    } else if (stampId === 'masterpiece') {
        puzzle = buildNearlySolvedSnapshot({ variant: '3x3', difficulty: 'expert' });
    } else if (stampId === 'regular') {
        state.stats.totalSolved = 9;
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy' });
    } else if (stampId === 'collector') {
        state.stats.totalSolved = 49;
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy' });
    } else if (stampId === 'century_ink') {
        state.stats.totalSolved = 99;
        puzzle = buildNearlySolvedSnapshot();
    } else if (stampId === 'versatile_master') {
        state.stats.solvedCombinations = ['2x3', '3x3'].flatMap((v) => ['easy', 'medium', 'hard', 'expert'].map((d) => `${v}:${d}`)).filter((id) => id !== '3x3:expert');
        puzzle = buildNearlySolvedSnapshot({variant: '3x3', difficulty: 'expert'});
    } else if (stampId === 'shift_artist') {
        state.stats.totalShifts = 99;
        puzzle = buildNearlySolvedSnapshot();
    } else if (stampId === 'second_chance') {
        puzzle = buildNearlySolvedSnapshot();
        const id = JSON.parse(puzzle.snapshotJson).gameState.puzzleId;
        extraStorage[`sudoku_stamp_metrics:play:${id}`] = JSON.stringify({lastPlayedAt: new Date(clockIso).getTime() - 8 * 86400000});
    } else if (['nine_by_nine', 'upside_down', 'sid_concert'].includes(stampId)) {
        puzzle = buildNearlySolvedSnapshot({variant: '3x3'});
    } else if (stampId === 'quick_spark') {
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy', elapsedSeconds: 45 });
    } else if (stampId === 'in_the_flow') {
        puzzle = buildNearlySolvedSnapshot({ variant: '3x3', difficulty: 'medium', elapsedSeconds: 180 });
    } else if (stampId === 'all_on_your_own' || stampId === 'clean_ink' || stampId === 'no_safety_net') {
        puzzle = buildNearlySolvedSnapshot({ variant: '3x3', difficulty: 'medium', elapsedSeconds: 360 });
    } else if (stampId === 'unmoved') {
        puzzle = buildNearlySolvedSnapshot({ variant: '3x3', difficulty: 'hard', elapsedSeconds: 360 });
    } else if (stampId === 'perfect_diagonal') {
        puzzle = buildNearlySolvedSnapshot({ variant: '3x3', difficulty: 'medium', diagonal9x9: true });
    } else if (stampId === 'mirror_time') {
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy', elapsedSeconds: 140 }); // 02:20
    } else if (stampId === 'silent_solver') {
        extraStorage.sudoku_music_enabled = 'false';
        extraStorage.sudoku_sound_enabled = 'false';
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy' });
    } else if (stampId === 'number_scale' || stampId === 'favorite_digit') {
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy', distinctDigits: true });
    } else if (stampId === 'rewind_tape') {
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy', emptyCount: 2, withHistoryCount: 11 });
    } else if (stampId === 'graduated') {
        extraStorage[TUTORIAL_COMPLETED_KEY] = JSON.stringify(['s6', 's9', 'shift']);
    } else if (stampId === 'gallery_lover') {
        state.stats.seenBackgrounds = Array.from({ length: 9 }, (_, i) => `prior-bg-${i + 1}`);
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy' });
    } else if (STREAK_DAYS[stampId]) {
        const days = STREAK_DAYS[stampId];
        state.stats.solvedDates = buildPriorDates(clockIso.slice(0, 10), days - 1);
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy' });
    } else if (!['crooked_stamp', 'ink_refill', 'fine_print', 'title_shift', 'light_switch', 'indecisive_name', 'settings_cat', 'cat_tracks', 'paw_print'].includes(stampId)) {
        puzzle = buildNearlySolvedSnapshot({ variant: '2x3', difficulty: 'easy' });
    }

    if (puzzle) {
        extraStorage.sudoku_solo_snapshot_v1 = puzzle.snapshotJson;
    }

    return { state, extraStorage, clockIso, puzzle };
}

async function placeCellDigit(page, index, digit) {
    await page.locator(`[data-index="${index}"]`).click();
    await page.locator('.numpad .numpad-btn').nth(digit - 1).click();
}

async function waitForStampDialog(page) {
    if (await page.locator('.sudoku-board:not(.sudoku-board--solved)').isVisible()) {
        await page.locator('#back-to-setup-btn').click();
    }
    const tutorial = page.locator('#tutorial-dialog');
    if (await tutorial.isVisible()) await tutorial.locator('.dialog-card__close').click();
    await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(1600);
}

async function runRealScenario(page, stampId, puzzle) {
    if (stampId === HERO_STAMP_ID) {
        await page.locator('#resume-game-btn').click();
        await page.waitForTimeout(300);
        const { index, digit } = puzzle.remainingCells[0];
        await placeCellDigit(page, index, digit);
        await page.locator('#solve-setup-btn').waitFor({ state: 'visible' });
        await page.waitForTimeout(600);
        await page.locator('#solve-setup-btn').click();
        await waitForStampDialog(page);
        await page.locator('.stamp-celebration-btn').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1700);
        return;
    }

    if (stampId === 'crooked_stamp') {
        await page.locator('#nav-stamps').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        await page.locator('[data-testid="stamps-section-hidden"]').evaluate((el) => {
            el.open = true;
            el.scrollIntoView({ block: 'start' });
        });
        await page.waitForTimeout(350);
        const crooked = page.locator('[data-testid="stamp-hidden-crooked_stamp"]');
        for (let i = 0; i < 3; i += 1) {
            await crooked.click();
            await page.waitForTimeout(320);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'ink_refill') {
        await page.locator('#nav-stamps').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        const card = page.locator(`[data-testid="stamp-card-${HERO_STAMP_ID}"]`);
        for (let i = 0; i < 5; i += 1) {
            await card.click();
            await page.locator('[data-testid="stamp-celebration-dialog"]').waitFor({ state: 'visible' });
            await page.waitForTimeout(220);
            await page.locator('.stamp-celebration-btn').click();
            await page.waitForTimeout(140);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'fine_print') {
        await page.locator('#nav-stamps').click();
        await page.locator('[data-testid="stamps-view"]').waitFor({ state: 'visible' });
        await page.evaluate(() => {
            document.querySelectorAll('details.stamp-section').forEach((el) => {
                if (!el.open) {
                    el.querySelector('summary')?.click();
                }
            });
        });
        const trigger = page.locator('[data-testid="stamp-fine-print-trigger"]');
        await trigger.scrollIntoViewIfNeeded();
        await page.waitForTimeout(350);
        await trigger.click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'title_shift') {
        const title = page.locator('.play-setup__title');
        await page.waitForTimeout(300);
        for (let i = 0; i < 5; i += 1) {
            await title.click();
            await page.waitForTimeout(150);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'settings_cat') {
        await page.locator('#nav-settings').click();
        await page.locator('#settings-panel').waitFor({ state: 'visible' });
        await page.waitForTimeout(350);
        await page.evaluate(() => {
            const panel = document.querySelector('#settings-panel');
            const scrollEl = panel?.closest('.landscape-screen__main') || document.scrollingElement;
            if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
            for (let i = 0; i < 4; i += 1) {
                panel?.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true }));
            }
        });
        await page.locator('[data-testid="settings-cat-dialog"]').waitFor({ state: 'visible' });
        await page.waitForTimeout(1800);
        await page.locator('[data-testid="settings-cat-dialog"] button').click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'light_switch') {
        await page.locator('#nav-settings').click();
        await page.locator('#settings-panel').waitFor({ state: 'visible' });
        const themeSelect = page.locator('#sudoku-theme');
        for (let i = 0; i < 3; i += 1) {
            await themeSelect.selectOption('light');
            await page.waitForTimeout(160);
            await themeSelect.selectOption('dark');
            await page.waitForTimeout(160);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'indecisive_name') {
        await page.locator('#nav-settings').click();
        await page.locator('#settings-panel').waitFor({ state: 'visible' });
        const randomBtn = page.locator('#randomize-player-name-btn');
        for (let i = 0; i < 10; i += 1) {
            await randomBtn.click();
            await page.waitForTimeout(100);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'graduated') {
        await page.locator('#setup-tutorial-btn').click();
        await page.locator('#tutorial-dialog').waitFor({ state: 'visible' });
        await page.locator('.tut-lesson-card').nth(3).click();
        const nextBtn = page.locator('.tut-step-footer__next');
        for (let i = 0; i < 3; i += 1) {
            await nextBtn.waitFor({ state: 'visible' });
            await nextBtn.click();
            await page.waitForTimeout(250);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'gallery_lover') {
        await page.locator('#resume-game-btn').click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'cat_tracks' || stampId === 'paw_print') {
        await page.locator(stampId === 'cat_tracks' ? '#nav-settings' : '#nav-stamps').click();
        await page.locator('.ee-paw-trigger').click();
        await waitForStampDialog(page);
        return;
    }

    // All remaining stamps happen on the live game board!
    await page.locator('#resume-game-btn').click();
    await page.locator('.sudoku-board').waitFor({ state: 'visible' });
    await page.waitForTimeout(250);

    if (stampId === 'pencil_snap') {
        const { index } = puzzle.remainingCells[0];
        await page.locator(`[data-index="${index}"]`).click();
        await page.locator('#notes-btn').click();
        for (let d = 1; d <= 6; d += 1) {
            await page.locator('.numpad .numpad-btn').nth(d - 1).click();
            await page.waitForTimeout(120);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'stubborn_clue') {
        for (let i = 0; i < 7; i += 1) {
            await page.locator(`[data-index="${puzzle.givenIndex}"]`).click();
            await page.waitForTimeout(130);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'number_scale') {
        for (const { index, digit } of puzzle.remainingCells) {
            await placeCellDigit(page, index, digit);
            await page.waitForTimeout(160);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'final_spotlight') {
        await page.clock.runFor(5200);
        await page.clock.resume();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'sleepy_cell') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        await page.clock.runFor(61_000);
        await page.clock.resume();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'rewind_tape') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        for (let i = 0; i < 10; i += 1) {
            await page.locator(i % 2 === 0 ? '#shift-col-left-btn' : '#shift-col-right-btn').click();
            await page.waitForTimeout(70);
        }
        for (let i = 0; i < 10; i += 1) {
            await page.locator('#undo-btn').click();
            await page.waitForTimeout(120);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'favorite_digit') {
        const { index, digit } = puzzle.remainingCells[0];
        // Tap digit first with no cell selected -> locks digit, then tap the empty cell
        await page.locator('.numpad .numpad-btn').nth(digit - 1).click();
        await page.waitForTimeout(220);
        await page.locator(`[data-index="${index}"]`).click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'full_circle') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        for (let i = 0; i < 6; i += 1) {
            await page.locator('#shift-col-left-btn').click();
            await page.waitForTimeout(220);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'shift_quake') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        for (let i = 0; i < 8; i += 1) {
            await page.locator(i % 2 === 0 ? '#shift-col-left-btn' : '#shift-col-right-btn').click();
            await page.waitForTimeout(90);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'rubik_square') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        for (const btn of ['#shift-row-up-btn', '#shift-col-right-btn', '#shift-row-down-btn', '#shift-col-left-btn']) {
            await page.locator(btn).click();
            await page.waitForTimeout(220);
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'old_school' || stampId === 'sid_concert') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        const seq = [
            '#shift-row-up-btn', '#shift-row-up-btn',
            '#shift-row-down-btn', '#shift-row-down-btn',
            '#shift-col-left-btn', '#shift-col-right-btn',
            '#shift-col-left-btn', '#shift-col-right-btn',
        ];
        for (const btn of seq) {
            await page.locator(btn).click();
            await page.waitForTimeout(130);
        }
        await page.locator('#konami-btn-b').click();
        await page.waitForTimeout(180);
        await page.locator('#konami-btn-a').click();
        if (stampId === 'sid_concert') {
            for (const digit of [1, 2, 3, 4]) {
                const given = page.locator('.sudoku-cell--given').filter({ hasText: new RegExp(`^${digit}$`) }).first();
                await given.click();
            }
        }
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'shift_artist') {
        await page.locator(`[data-index="${puzzle.remainingCells[0].index}"]`).click();
        await page.locator('#shift-col-right-btn').click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'new_perspective' || stampId === 'turning_point') {
        const { index, digit } = puzzle.remainingCells[0];
        await page.locator(`[data-index="${index}"]`).click();
        await page.locator('#shift-col-right-btn').click();
        await page.waitForTimeout(220);
        // After shifting, the selected cell moved with the shift — place digit right into the selected cell!
        await page.locator('.numpad .numpad-btn').nth(digit - 1).click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'full_motion') {
        const { index, digit } = puzzle.remainingCells[0];
        await page.locator(`[data-index="${index}"]`).click();
        for (const btn of ['#shift-row-up-btn', '#shift-row-down-btn', '#shift-col-left-btn', '#shift-col-right-btn']) {
            await page.locator(btn).click();
            await page.waitForTimeout(160);
        }
        await page.locator('.numpad .numpad-btn').nth(digit - 1).click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'grand_rearrangement') {
        const { index, digit } = puzzle.remainingCells[0];
        await page.locator(`[data-index="${index}"]`).click();
        for (let i = 0; i < 10; i += 1) {
            await page.locator(i % 2 === 0 ? '#shift-col-left-btn' : '#shift-col-right-btn').click();
            await page.waitForTimeout(110);
        }
        await page.locator('.numpad .numpad-btn').nth(digit - 1).click();
        await waitForStampDialog(page);
        return;
    }

    if (stampId === 'witching_hour' || stampId === 'ghost_buddy') {
        // Clock was paused at 00:59:59.200 -> resume so it crosses 01:00:00 live on camera!
        await page.clock.resume();
        await page.locator('.night-ghost').waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(1600);
        if (stampId === 'ghost_buddy') {
            await page.locator('.night-ghost__flight').click();
            await waitForStampDialog(page);
            return;
        }
        // Find whichever cell is currently empty after the Night Ghost swapped bands/stacks
        const emptyIdx = await page.evaluate(() => {
            const cells = [...document.querySelectorAll('[data-index]')];
            const empty = cells.find((el) => !el.textContent?.trim());
            return empty ? Number(empty.getAttribute('data-index')) : null;
        });
        if (emptyIdx !== null) {
            await placeCellDigit(page, emptyIdx, puzzle.remainingCells[0].digit);
        }
        await waitForStampDialog(page);
        return;
    }

    // Standard real solve on the 1-cell-left board (milestones, precision, streaks, seasons, months, holidays, times!)
    const { index, digit } = puzzle.remainingCells[0];
    await placeCellDigit(page, index, digit);
    if (stampId === 'upside_down' || stampId === 'art_break') {
        await page.locator('.sudoku-board--solved').waitFor({state: 'visible'});
        const board = JSON.parse(puzzle.snapshotJson).gameState.solution;
        const digits = stampId === 'upside_down' ? [6, 9, 6, 9] : [1, 2, 3, 4, 5];
        for (const value of digits) await page.locator(`[data-index="${board.indexOf(value)}"]`).click({ force: true });
    }
    await waitForStampDialog(page);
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
    const skippedOnline = [];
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
            if (ONLINE_ONLY_STAMPS.has(def.id)) {
                skippedOnline.push(def.id);
                continue;
            }
            const num = String(index + 1).padStart(2, '0');
            const { state, extraStorage, clockIso, puzzle } = prepareScenario(def.id);

            const context = await browser.newContext({
                viewport: VIEWPORT,
                deviceScaleFactor: 2,
                recordVideo: { dir: videoTmpDir, size: VIEWPORT },
            });
            const page = await context.newPage();

            const needsClockControl = ['final_spotlight', 'sleepy_cell', 'witching_hour', 'ghost_buddy'].includes(def.id);
            if (['witching_hour', 'ghost_buddy'].includes(def.id)) {
                await page.clock.install({ time: new Date('2026-06-15T00:59:59.200') });
                await page.clock.pauseAt(new Date('2026-06-15T00:59:59.200'));
            } else if (needsClockControl) {
                await page.clock.install({ time: new Date(clockIso) });
            } else {
                await page.clock.setFixedTime(new Date(clockIso));
            }

            await page.addInitScript({ content: promoAudioInitScript() });
            await page.addInitScript(({ storageKey, langValue, themeValue, stateJson, extra }) => {
                localStorage.setItem('sudoku_lang', langValue);
                localStorage.setItem('sudoku_theme', themeValue);
                localStorage.setItem('sudoku_sound_enabled', 'true');
                localStorage.setItem('sudoku_sound_volume', '0.85');
                localStorage.setItem('sudoku_music_enabled', 'false');
                localStorage.setItem('sudoku_tutorial_hint_dismissed', 'true');
                localStorage.setItem(storageKey, stateJson);
                for (const [k, v] of Object.entries(extra)) {
                    localStorage.setItem(k, String(v));
                }
            }, {
                storageKey: STAMPS_STORAGE_KEY,
                langValue: lang,
                themeValue: theme,
                stateJson: JSON.stringify(state),
                extra: extraStorage,
            });

            await page.goto(url, { waitUntil: 'networkidle' });
            await runRealScenario(page, def.id, puzzle);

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

        if (skippedOnline.length > 0) {
            console.log(`\nSkipped ${skippedOnline.length} online Co-op/Watch stamps (require live Centrifugo broker): ${skippedOnline.join(', ')}`);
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
