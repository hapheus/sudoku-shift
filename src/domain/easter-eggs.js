/**
 * Pure detection helpers for gameplay, shift, and board Easter Eggs.
 */

import { getVariantSpec } from './sudoku-variants.js';

/**
 * True if either main diagonal (A1..I9) or anti-diagonal (I1..A9) of a 9x9 board
 * contains all digits 1..9 exactly once.
 */
export function hasPerfectDiagonal(board, variant = '3x3') {
    if (!Array.isArray(board) || variant !== '3x3' || board.length !== 81) return false;
    const main = new Set();
    const anti = new Set();
    for (let i = 0; i < 9; i += 1) {
        const m = board[i * 9 + i];
        const a = board[i * 9 + (8 - i)];
        if (m >= 1 && m <= 9) main.add(m);
        if (a >= 1 && a <= 9) anti.add(a);
    }
    return main.size === 9 || anti.size === 9;
}

/**
 * True if elapsedSeconds formatted as MM:SS is a palindrome (e.g. 01:10, 02:20, 12:21)
 * and at least 60 seconds have elapsed.
 */
export function isPalindromeDuration(elapsedSeconds) {
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 60) return false;
    const total = Math.floor(elapsedSeconds);
    const mins = String(Math.floor(total / 60)).padStart(2, '0');
    const secs = String(total % 60).padStart(2, '0');
    const digits = `${mins}${secs}`;
    return digits === digits.split('').reverse().join('');
}

/**
 * True if a single cell holds every possible pencil note (1..6 or 1..9).
 */
export function hasFullNotesInCell(notesForCell, variant = '3x3') {
    if (!Array.isArray(notesForCell)) return false;
    const spec = getVariantSpec(variant);
    return notesForCell.length >= spec.maxDigit;
}

/**
 * Track consecutive ascending correct digits 1 -> 2 -> ... -> maxDigit.
 */
export function advanceDigitSequence(currentProgress, digit, maxDigit) {
    if (!Number.isInteger(digit) || digit < 1 || digit > maxDigit) return { progress: 0, completed: false };
    if (digit === currentProgress + 1) {
        const next = currentProgress + 1;
        return next >= maxDigit
            ? { progress: 0, completed: true }
            : { progress: next, completed: false };
    }
    return { progress: digit === 1 ? 1 : 0, completed: false };
}

/**
 * Track shifting the same row/col in the exact same direction `groupSize` times in a row
 * (landing back at the starting configuration — "Vollkreis").
 */
export function advanceShiftCircle(prev, { axis, direction, groupSize, groupIndex = 0, beforeLayout, afterLayout }) {
    const key = `${axis}:${direction}:${groupIndex}:${groupSize}`;
    if (prev && prev.key === key) {
        const nextCount = prev.count + 1;
        if (prev.startLayout ? prev.startLayout === afterLayout : nextCount >= groupSize) {
            return { key: null, count: 0, completed: true };
        }
        return { key, count: nextCount, startLayout: prev.startLayout, completed: false };
    }
    return { key, count: 1, startLayout: beforeLayout, completed: false };
}

/**
 * Track 8 shifts within 3000ms ("Erdbeben").
 */
export function advanceShiftQuake(timestamps, now, { count = 8, windowMs = 3000 } = {}) {
    const recent = [...(Array.isArray(timestamps) ? timestamps : []), now].filter((ts) => now - ts <= windowMs);
    if (recent.length >= count) {
        return { timestamps: [], triggered: true };
    }
    return { timestamps: recent, triggered: false };
}

const RUBIK_LOOPS = new Set([
    'up,right,down,left',
    'right,down,left,up',
    'down,left,up,right',
    'left,up,right,down',
    'up,left,down,right',
    'left,down,right,up',
    'down,right,up,left',
    'right,up,left,down',
]);

/**
 * Track a 4-direction square loop of shifts (e.g. up -> right -> down -> left).
 */
export function advanceRubikSquare(history, dirKey) {
    const next = [...(Array.isArray(history) ? history : []), dirKey].slice(-4);
    if (next.length === 4 && RUBIK_LOOPS.has(next.join(','))) {
        return { history: [], completed: true };
    }
    return { history: next, completed: false };
}
