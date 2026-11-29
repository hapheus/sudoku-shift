import { createSudokuGame } from './sudoku-engine.js';
import { findLogicalHint } from './sudoku-hints.js';
import { shiftCol, shiftRow } from './sudoku-shifts.js';
import { getCellCoords, getVariantSpec } from './sudoku-variants.js';

// Verified 6x6 solution (2x3 boxes: boxRows=2, boxCols=3)
export const TUTORIAL_SOL_6 = [
    4, 1, 6, 2, 5, 3,
    2, 5, 3, 4, 1, 6,
    1, 6, 4, 5, 3, 2,
    5, 3, 2, 1, 6, 4,
    6, 4, 1, 3, 2, 5,
    3, 2, 5, 6, 4, 1,
];

// Verified 9x9 solution (3x3 boxes)
export const TUTORIAL_SOL_9 = [
    5, 3, 4, 6, 7, 8, 9, 1, 2,
    6, 7, 2, 1, 9, 5, 3, 4, 8,
    1, 9, 8, 3, 4, 2, 5, 6, 7,
    8, 5, 9, 7, 6, 1, 4, 2, 3,
    4, 2, 6, 8, 5, 3, 7, 9, 1,
    7, 1, 3, 9, 2, 4, 8, 5, 6,
    9, 6, 1, 5, 3, 7, 2, 8, 4,
    2, 8, 7, 4, 1, 9, 6, 3, 5,
    3, 4, 5, 2, 8, 6, 1, 7, 9,
];

// 9x9 Cross-hatching puzzle: four 7s at B2(10), I3(26), D4(30), F7(59) force 7 into E1(4)
export const TUTORIAL_PUZ_9_CROSS = [
    5, 0, 0, 0, 0, 8, 9, 0, 2,
    0, 7, 2, 0, 0, 0, 3, 0, 0,
    1, 0, 8, 3, 4, 0, 0, 6, 7,
    0, 5, 0, 7, 0, 1, 4, 0, 0,
    4, 0, 6, 0, 5, 0, 0, 9, 1,
    0, 1, 0, 9, 0, 4, 8, 0, 0,
    9, 0, 1, 0, 3, 7, 0, 8, 0,
    0, 8, 0, 4, 0, 0, 6, 3, 0,
    3, 0, 5, 0, 8, 6, 0, 0, 9,
];

export const TUTORIAL_CROSS_SEVEN_SOURCES = new Set([10, 26, 30, 59]);

// 9x9 board for Automatic Hint 2-step interactive demo (Row 1 has only C1 = 4 empty -> Full House)
export const TUTORIAL_PUZ_9_HINT = [
    5, 3, 0, 6, 7, 8, 9, 1, 2,
    6, 7, 2, 0, 9, 5, 3, 4, 8,
    1, 9, 8, 3, 4, 2, 5, 0, 7,
    8, 5, 9, 7, 6, 1, 4, 2, 3,
    4, 2, 6, 8, 0, 3, 7, 9, 1,
    7, 1, 3, 9, 2, 4, 8, 5, 6,
    9, 6, 1, 5, 3, 7, 2, 8, 4,
    2, 8, 7, 4, 1, 9, 0, 3, 5,
    3, 4, 5, 2, 8, 6, 1, 7, 9,
];

// 6x6 Shift sandbox initial board
export const TUTORIAL_SHIFT_6 = [
    4, 0, 6, 2, 0, 3,
    2, 5, 3, 0, 1, 6,
    1, 0, 4, 5, 3, 0,
    5, 3, 0, 1, 6, 4,
    6, 4, 1, 0, 2, 5,
    0, 2, 5, 6, 0, 1,
];

// 6x6 Live Multiplayer demonstration board
export const TUTORIAL_MP_BOARD = [
    4, 1, 0, 2, 5, 3,
    2, 5, 3, 0, 0, 6,
    1, 0, 4, 5, 3, 2,
    5, 3, 2, 1, 0, 4,
    6, 4, 0, 3, 2, 5,
    3, 2, 5, 6, 4, 0,
];

export const TUTORIAL_MP_OWNERS = [
    'g', 'u', null, 'g', 'p', 'g',
    'g', 'g', 'u', null, null, 'g',
    'g', null, 'g', 'p', 'g', 'g',
    'u', 'g', 'g', 'g', null, 'p',
    'g', 'p', null, 'g', 'g', 'u',
    'g', 'g', 'u', 'p', 'g', null,
];

export function createTutorialShiftState() {
    return createSudokuGame({
        difficulty: 'easy',
        variant: '2x3',
        puzzle: [...TUTORIAL_SHIFT_6],
        solution: [...TUTORIAL_SOL_6],
    });
}

export function applyTutorialShift(gameState, selectedIndex, axis, direction) {
    const spec = getVariantSpec('2x3');
    const { row, col } = getCellCoords(selectedIndex, '2x3');
    const dir = direction < 0 ? -1 : 1;
    const nextState = axis === 'row'
        ? shiftRow(gameState, row, dir, { recordHistory: false })
        : shiftCol(gameState, col, dir, { recordHistory: false });

    const flashIndices = new Set();
    let nextSelected;
    if (axis === 'row') {
        const bandStart = Math.floor(row / spec.boxRows) * spec.boxRows;
        const targetRow = bandStart + ((row - bandStart + dir + spec.boxRows) % spec.boxRows);
        for (let c = 0; c < spec.gridSize; c++) {
            flashIndices.add(row * spec.gridSize + c);
            flashIndices.add(targetRow * spec.gridSize + c);
        }
        nextSelected = targetRow * spec.gridSize + col;
    } else {
        const stackStart = Math.floor(col / spec.boxCols) * spec.boxCols;
        const targetCol = stackStart + ((col - stackStart + dir + spec.boxCols) % spec.boxCols);
        for (let r = 0; r < spec.gridSize; r++) {
            flashIndices.add(r * spec.gridSize + col);
            flashIndices.add(r * spec.gridSize + targetCol);
        }
        nextSelected = row * spec.gridSize + targetCol;
    }
    return { nextState, nextSelected, flashIndices };
}

export function computeTutorialAutoHint() {
    const hintGame = createSudokuGame({
        difficulty: 'easy',
        variant: '3x3',
        puzzle: [...TUTORIAL_PUZ_9_HINT],
        solution: [...TUTORIAL_SOL_9],
    });
    return findLogicalHint(hintGame);
}

export { SOLVING_STRATEGIES, STRATEGY_TIERS } from './tutorial-strategies.js';
