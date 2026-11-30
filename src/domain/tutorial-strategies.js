/**
 * Optional Sudoku Solving Strategies catalog (3 tiers, 20 strategies)
 * with mathematically verified 9x9 board examples.
 */

const rc = (row, col) => (row - 1) * 9 + (col - 1);

const rowIndices = (row) => Array.from({ length: 9 }, (_, c) => (row - 1) * 9 + c);
const colIndices = (col) => Array.from({ length: 9 }, (_, r) => r * 9 + (col - 1));
const boxIndices = (boxRow, boxCol) => {
    const out = [];
    for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) {
            out.push((boxRow * 3 + dr) * 9 + (boxCol * 3 + dc));
        }
    }
    return out;
};
const unique = (...lists) => Array.from(new Set(lists.flat()));

export const STRATEGY_TIERS = ['tier1', 'tier2', 'tier3'];

export const SOLVING_STRATEGIES = [
    // =========================================================================
    // Tier 1: Basics & Subsets
    // =========================================================================
    {
        id: 'hiddenSingle',
        tier: 'tier1',
        pattern: '1/9',
        board: {
            givens: {
                [rc(1, 4)]: 6,
                [rc(1, 6)]: 8,
                [rc(2, 2)]: 7,
                [rc(3, 4)]: 3,
                [rc(3, 5)]: 4,
                [rc(3, 9)]: 7,
                [rc(4, 4)]: 7,
                [rc(7, 6)]: 7,
            },
            notes: {
                [rc(1, 5)]: [1, 2, 7],
                [rc(2, 4)]: [1, 2],
                [rc(2, 5)]: [1, 9],
                [rc(2, 6)]: [5, 9],
                [rc(3, 6)]: [2, 5],
            },
            primary: [rc(1, 5)],
            focus: [rc(2, 2), rc(3, 9), rc(4, 4), rc(7, 6)],
            shaded: unique(boxIndices(0, 1), rowIndices(2), rowIndices(3), colIndices(4), colIndices(6)),
            keepNotes: { [rc(1, 5)]: [7] },
            placeDigit: { [rc(1, 5)]: 7 },
        },
    },
    {
        id: 'nakedSingle',
        tier: 'tier1',
        pattern: '{5}',
        board: {
            givens: {
                [rc(5, 1)]: 4,
                [rc(5, 2)]: 2,
                [rc(5, 8)]: 9,
                [rc(5, 9)]: 1,
                [rc(1, 5)]: 7,
                [rc(3, 5)]: 3,
                [rc(8, 5)]: 8,
                [rc(4, 4)]: 6,
            },
            notes: {
                [rc(5, 5)]: [5],
            },
            primary: [rc(5, 5)],
            focus: [rc(5, 1), rc(5, 2), rc(5, 8), rc(5, 9), rc(1, 5), rc(3, 5), rc(8, 5), rc(4, 4)],
            shaded: unique(rowIndices(5), colIndices(5), boxIndices(1, 1)),
            keepNotes: { [rc(5, 5)]: [5] },
            placeDigit: { [rc(5, 5)]: 5 },
        },
    },
    {
        id: 'nakedPair',
        tier: 'tier1',
        pattern: '{2,4} · {2,4}',
        board: {
            givens: {
                [rc(3, 1)]: 1,
                [rc(3, 3)]: 8,
                [rc(3, 6)]: 6,
                [rc(3, 8)]: 9,
            },
            notes: {
                [rc(3, 2)]: [2, 4],
                [rc(3, 4)]: [2, 3, 4, 5],
                [rc(3, 5)]: [2, 4],
                [rc(3, 7)]: [2, 5, 7],
                [rc(3, 9)]: [3, 4, 7],
            },
            primary: [rc(3, 2), rc(3, 5)],
            shaded: rowIndices(3),
            keepNotes: {
                [rc(3, 2)]: [2, 4],
                [rc(3, 5)]: [2, 4],
            },
            elimNotes: {
                [rc(3, 4)]: [2, 4],
                [rc(3, 7)]: [2],
                [rc(3, 9)]: [4],
            },
        },
    },
    {
        id: 'hiddenPair',
        tier: 'tier1',
        pattern: '5,6 ⊂ 2',
        board: {
            givens: {
                [rc(4, 1)]: 8,
                [rc(4, 3)]: 9,
                [rc(4, 6)]: 1,
                [rc(4, 8)]: 2,
            },
            notes: {
                [rc(4, 2)]: [3, 5, 6, 7],
                [rc(4, 4)]: [3, 4, 7],
                [rc(4, 5)]: [4, 5, 6, 7],
                [rc(4, 7)]: [3, 4],
                [rc(4, 9)]: [3, 4, 7],
            },
            primary: [rc(4, 2), rc(4, 5)],
            shaded: rowIndices(4),
            keepNotes: {
                [rc(4, 2)]: [5, 6],
                [rc(4, 5)]: [5, 6],
            },
            elimNotes: {
                [rc(4, 2)]: [3, 7],
                [rc(4, 5)]: [4, 7],
            },
        },
    },
    {
        id: 'triples',
        tier: 'tier1',
        pattern: '{1,3,4} × 3',
        board: {
            givens: {
                [rc(1, 2)]: 5,
                [rc(1, 6)]: 8,
                [rc(1, 8)]: 9,
            },
            notes: {
                [rc(1, 1)]: [1, 3],
                [rc(1, 3)]: [1, 4],
                [rc(1, 4)]: [3, 4],
                [rc(1, 5)]: [1, 2, 6, 7],
                [rc(1, 7)]: [2, 3, 6],
                [rc(1, 9)]: [2, 4, 7],
            },
            primary: [rc(1, 1), rc(1, 3), rc(1, 4)],
            shaded: rowIndices(1),
            keepNotes: {
                [rc(1, 1)]: [1, 3],
                [rc(1, 3)]: [1, 4],
                [rc(1, 4)]: [3, 4],
            },
            elimNotes: {
                [rc(1, 5)]: [1],
                [rc(1, 7)]: [3],
                [rc(1, 9)]: [4],
            },
        },
    },
    {
        id: 'quads',
        tier: 'tier1',
        pattern: '{4,5,6,8} × 4',
        board: {
            givens: {
                [rc(7, 1)]: 9,
                [rc(7, 3)]: 1,
                [rc(9, 2)]: 3,
            },
            notes: {
                [rc(7, 2)]: [4, 6],
                [rc(8, 1)]: [4, 5, 8],
                [rc(8, 2)]: [5, 8],
                [rc(8, 3)]: [6, 8],
                [rc(9, 1)]: [2, 4, 7],
                [rc(9, 3)]: [2, 5, 6, 7],
            },
            primary: [rc(7, 2), rc(8, 1), rc(8, 2), rc(8, 3)],
            shaded: boxIndices(2, 0),
            keepNotes: {
                [rc(7, 2)]: [4, 6],
                [rc(8, 1)]: [4, 5, 8],
                [rc(8, 2)]: [5, 8],
                [rc(8, 3)]: [6, 8],
            },
            elimNotes: {
                [rc(9, 1)]: [4],
                [rc(9, 3)]: [5, 6],
            },
        },
    },
    {
        id: 'brcRbc',
        tier: 'tier1',
        pattern: 'Box ↔ Line',
        board: {
            givens: {
                [rc(4, 3)]: 9,
                [rc(5, 2)]: 2,
                [rc(6, 1)]: 7,
                [rc(6, 2)]: 1,
                [rc(6, 3)]: 3,
            },
            notes: {
                [rc(4, 1)]: [5, 8],
                [rc(4, 2)]: [4, 8],
                [rc(5, 1)]: [4, 5],
                [rc(5, 3)]: [5, 6],
                [rc(4, 4)]: [3, 8],
                [rc(4, 7)]: [4, 8],
            },
            primary: [rc(4, 1), rc(4, 2)],
            shaded: unique(boxIndices(1, 0), rowIndices(4)),
            keepNotes: {
                [rc(4, 1)]: [8],
                [rc(4, 2)]: [8],
            },
            elimNotes: {
                [rc(4, 4)]: [8],
                [rc(4, 7)]: [8],
            },
        },
    },

    // =========================================================================
    // Tier 2: Pro (Fish, Single-Digit Patterns & Uniqueness)
    // =========================================================================
    {
        id: 'xWing',
        tier: 'tier2',
        pattern: '2 × 2',
        board: {
            givens: {
                [rc(2, 1)]: 6,
                [rc(2, 5)]: 9,
                [rc(8, 2)]: 4,
                [rc(8, 6)]: 1,
            },
            notes: {
                [rc(2, 3)]: [4, 8],
                [rc(2, 7)]: [1, 8],
                [rc(8, 3)]: [2, 8],
                [rc(8, 7)]: [6, 8],
                [rc(4, 3)]: [3, 8],
                [rc(6, 3)]: [5, 8],
                [rc(5, 7)]: [2, 8],
            },
            primary: [rc(2, 3), rc(2, 7), rc(8, 3), rc(8, 7)],
            shaded: unique(rowIndices(2), rowIndices(8), colIndices(3), colIndices(7)),
            keepNotes: {
                [rc(2, 3)]: [8],
                [rc(2, 7)]: [8],
                [rc(8, 3)]: [8],
                [rc(8, 7)]: [8],
            },
            elimNotes: {
                [rc(4, 3)]: [8],
                [rc(6, 3)]: [8],
                [rc(5, 7)]: [8],
            },
        },
    },
    {
        id: 'swordfish',
        tier: 'tier2',
        pattern: '3 × 3',
        board: {
            givens: {
                [rc(1, 3)]: 4,
                [rc(4, 6)]: 1,
                [rc(7, 9)]: 6,
            },
            notes: {
                [rc(2, 3)]: [4, 9],
                [rc(5, 3)]: [2, 9],
                [rc(2, 6)]: [1, 9],
                [rc(8, 6)]: [6, 9],
                [rc(5, 9)]: [3, 9],
                [rc(8, 9)]: [5, 9],
                [rc(2, 1)]: [3, 9],
                [rc(5, 5)]: [4, 9],
                [rc(8, 8)]: [2, 9],
            },
            primary: [rc(2, 3), rc(5, 3), rc(2, 6), rc(8, 6), rc(5, 9), rc(8, 9)],
            shaded: unique(rowIndices(2), rowIndices(5), rowIndices(8), colIndices(3), colIndices(6), colIndices(9)),
            keepNotes: {
                [rc(2, 3)]: [9],
                [rc(5, 3)]: [9],
                [rc(2, 6)]: [9],
                [rc(8, 6)]: [9],
                [rc(5, 9)]: [9],
                [rc(8, 9)]: [9],
            },
            elimNotes: {
                [rc(2, 1)]: [9],
                [rc(5, 5)]: [9],
                [rc(8, 8)]: [9],
            },
        },
    },
    {
        id: 'skyscraper',
        tier: 'tier2',
        pattern: '2 ∥ 2',
        board: {
            givens: {
                [rc(1, 2)]: 3,
                [rc(2, 8)]: 7,
            },
            notes: {
                [rc(4, 2)]: [2, 5],
                [rc(8, 2)]: [2, 6],
                [rc(5, 8)]: [2, 9],
                [rc(8, 8)]: [2, 4],
                [rc(4, 7)]: [2, 3],
                [rc(5, 3)]: [2, 7],
            },
            primary: [rc(8, 2), rc(8, 8)],
            secondary: [rc(4, 2), rc(5, 8)],
            shaded: unique(colIndices(2), colIndices(8), rowIndices(8)),
            keepNotes: {
                [rc(4, 2)]: [2],
                [rc(8, 2)]: [2],
                [rc(5, 8)]: [2],
                [rc(8, 8)]: [2],
            },
            elimNotes: {
                [rc(4, 7)]: [2],
                [rc(5, 3)]: [2],
            },
        },
    },
    {
        id: 'kite',
        tier: 'tier2',
        pattern: 'Row + Col',
        board: {
            givens: {
                [rc(5, 4)]: 8,
                [rc(2, 8)]: 4,
            },
            notes: {
                [rc(5, 2)]: [2, 6],
                [rc(5, 7)]: [6, 7],
                [rc(4, 8)]: [1, 6],
                [rc(8, 8)]: [3, 6],
                [rc(8, 2)]: [3, 6],
            },
            primary: [rc(5, 2), rc(8, 8)],
            secondary: [rc(5, 7), rc(4, 8)],
            shaded: unique(rowIndices(5), colIndices(8), boxIndices(1, 2)),
            keepNotes: {
                [rc(5, 2)]: [6],
                [rc(5, 7)]: [6],
                [rc(4, 8)]: [6],
                [rc(8, 8)]: [6],
            },
            elimNotes: {
                [rc(8, 2)]: [6],
            },
        },
    },
    {
        id: 'turbot',
        tier: 'tier2',
        pattern: 'A → B → C',
        board: {
            givens: {
                [rc(2, 4)]: 1,
                [rc(8, 9)]: 5,
            },
            notes: {
                [rc(2, 2)]: [4, 7],
                [rc(2, 7)]: [3, 4],
                [rc(8, 7)]: [4, 6],
                [rc(7, 9)]: [2, 4],
                [rc(7, 2)]: [4, 7],
            },
            primary: [rc(2, 2), rc(7, 9)],
            secondary: [rc(2, 7), rc(8, 7)],
            shaded: unique(rowIndices(2), colIndices(7), boxIndices(2, 2)),
            keepNotes: {
                [rc(2, 2)]: [4],
                [rc(2, 7)]: [4],
                [rc(8, 7)]: [4],
                [rc(7, 9)]: [4],
            },
            elimNotes: {
                [rc(7, 2)]: [4],
            },
        },
    },
    {
        id: 'bugPlusOne',
        tier: 'tier2',
        pattern: '2…2 + 3',
        board: {
            givens: {
                [rc(1, 1)]: 5,
                [rc(1, 3)]: 4,
                [rc(1, 4)]: 6,
                [rc(1, 6)]: 9,
                [rc(1, 7)]: 2,
                [rc(1, 9)]: 1,
                [rc(2, 2)]: 6,
                [rc(3, 2)]: 9,
                [rc(5, 2)]: 2,
                [rc(6, 2)]: 1,
                [rc(8, 2)]: 5,
                [rc(9, 2)]: 4,
            },
            notes: {
                [rc(1, 2)]: [3, 7, 8],
                [rc(1, 5)]: [3, 7],
                [rc(1, 8)]: [7, 8],
                [rc(4, 2)]: [3, 7],
                [rc(7, 2)]: [7, 8],
                [rc(4, 5)]: [3, 8],
                [rc(7, 8)]: [3, 8],
            },
            focus: [rc(1, 2)],
            primary: [rc(1, 5), rc(1, 8), rc(4, 2), rc(7, 2)],
            shaded: unique(rowIndices(1), colIndices(2)),
            keepNotes: {
                [rc(1, 2)]: [7],
                [rc(1, 5)]: [7],
                [rc(1, 8)]: [7],
                [rc(4, 2)]: [7],
                [rc(7, 2)]: [7],
            },
            placeDigit: { [rc(1, 2)]: 7 },
        },
    },
    {
        id: 'uniqueRect',
        tier: 'tier2',
        pattern: 'UR 1–4',
        board: {
            givens: {
                [rc(7, 1)]: 9,
                [rc(7, 3)]: 1,
                [rc(8, 1)]: 2,
                [rc(8, 3)]: 7,
                [rc(7, 8)]: 8,
                [rc(8, 8)]: 3,
            },
            notes: {
                [rc(7, 2)]: [4, 5],
                [rc(8, 2)]: [4, 5],
                [rc(7, 7)]: [4, 5],
                [rc(8, 7)]: [2, 4, 5, 9],
            },
            primary: [rc(7, 2), rc(8, 2), rc(7, 7)],
            focus: [rc(8, 7)],
            shaded: unique(boxIndices(2, 0), boxIndices(2, 2)),
            keepNotes: {
                [rc(7, 2)]: [4, 5],
                [rc(8, 2)]: [4, 5],
                [rc(7, 7)]: [4, 5],
            },
            elimNotes: {
                [rc(8, 7)]: [4, 5],
            },
        },
    },

    // =========================================================================
    // Tier 3: Master (Wings, Chains & Advanced)
    // =========================================================================
    {
        id: 'xyWing',
        tier: 'tier3',
        pattern: 'XY · XZ · YZ',
        board: {
            givens: {
                [rc(1, 5)]: 6,
                [rc(2, 1)]: 8,
                [rc(3, 6)]: 9,
            },
            notes: {
                [rc(2, 5)]: [4, 7],
                [rc(2, 2)]: [4, 5],
                [rc(3, 4)]: [5, 7],
                [rc(3, 2)]: [3, 5],
                [rc(2, 4)]: [2, 5],
            },
            focus: [rc(2, 5)],
            secondary: [rc(2, 2), rc(3, 4)],
            shaded: unique(rowIndices(2), rowIndices(3), boxIndices(0, 0), boxIndices(0, 1)),
            keepNotes: {
                [rc(2, 5)]: [4, 7],
                [rc(2, 2)]: [4, 5],
                [rc(3, 4)]: [5, 7],
            },
            elimNotes: {
                [rc(3, 2)]: [5],
                [rc(2, 4)]: [5],
            },
        },
    },
    {
        id: 'xyzWing',
        tier: 'tier3',
        pattern: 'XYZ · XZ · YZ',
        board: {
            givens: {
                [rc(4, 1)]: 8,
                [rc(5, 4)]: 7,
                [rc(6, 6)]: 1,
            },
            notes: {
                [rc(4, 4)]: [2, 5, 9],
                [rc(5, 6)]: [2, 5],
                [rc(4, 8)]: [2, 9],
                [rc(4, 5)]: [2, 6],
                [rc(4, 6)]: [2, 7],
            },
            focus: [rc(4, 4)],
            secondary: [rc(5, 6), rc(4, 8)],
            shaded: unique(boxIndices(1, 1), rowIndices(4)),
            keepNotes: {
                [rc(4, 4)]: [2, 5, 9],
                [rc(5, 6)]: [2, 5],
                [rc(4, 8)]: [2, 9],
            },
            elimNotes: {
                [rc(4, 5)]: [2],
                [rc(4, 6)]: [2],
            },
        },
    },
    {
        id: 'wWing',
        tier: 'tier3',
        pattern: 'AB — A — AB',
        board: {
            givens: {
                [rc(8, 3)]: 7,
                [rc(8, 7)]: 2,
            },
            notes: {
                [rc(2, 1)]: [6, 8],
                [rc(6, 5)]: [6, 8],
                [rc(8, 1)]: [4, 6],
                [rc(8, 5)]: [3, 6],
                [rc(6, 1)]: [3, 8],
                [rc(2, 5)]: [4, 8],
            },
            primary: [rc(2, 1), rc(6, 5)],
            secondary: [rc(8, 1), rc(8, 5)],
            shaded: unique(rowIndices(8), colIndices(1), colIndices(5)),
            keepNotes: {
                [rc(2, 1)]: [6, 8],
                [rc(6, 5)]: [6, 8],
                [rc(8, 1)]: [6],
                [rc(8, 5)]: [6],
            },
            elimNotes: {
                [rc(6, 1)]: [8],
                [rc(2, 5)]: [8],
            },
        },
    },
    {
        id: 'chains',
        tier: 'tier3',
        pattern: 'X / XY Chain',
        board: {
            givens: {
                [rc(2, 3)]: 8,
                [rc(4, 5)]: 6,
            },
            notes: {
                [rc(2, 2)]: [1, 4],
                [rc(2, 5)]: [4, 7],
                [rc(6, 5)]: [7, 9],
                [rc(6, 8)]: [1, 9],
                [rc(6, 2)]: [1, 5],
                [rc(2, 8)]: [1, 3],
            },
            primary: [rc(2, 2), rc(6, 8)],
            secondary: [rc(2, 5), rc(6, 5)],
            shaded: unique(rowIndices(2), colIndices(5), rowIndices(6)),
            keepNotes: {
                [rc(2, 2)]: [1, 4],
                [rc(2, 5)]: [4, 7],
                [rc(6, 5)]: [7, 9],
                [rc(6, 8)]: [1, 9],
            },
            elimNotes: {
                [rc(6, 2)]: [1],
                [rc(2, 8)]: [1],
            },
        },
    },
    {
        id: 'finnedSwordfish',
        tier: 'tier3',
        pattern: '3 × 3 + Fin',
        board: {
            givens: {
                [rc(1, 8)]: 4,
                [rc(7, 7)]: 2,
            },
            notes: {
                [rc(2, 2)]: [3, 6],
                [rc(2, 5)]: [3, 9],
                [rc(5, 5)]: [1, 3],
                [rc(5, 8)]: [3, 7],
                [rc(8, 2)]: [3, 8],
                [rc(8, 8)]: [3, 5],
                [rc(8, 7)]: [3, 4],
                [rc(7, 8)]: [3, 6],
                [rc(9, 8)]: [3, 5],
            },
            primary: [rc(2, 2), rc(2, 5), rc(5, 5), rc(5, 8), rc(8, 2), rc(8, 8)],
            focus: [rc(8, 7)],
            shaded: unique(rowIndices(2), rowIndices(5), rowIndices(8), boxIndices(2, 2)),
            keepNotes: {
                [rc(2, 2)]: [3],
                [rc(2, 5)]: [3],
                [rc(5, 5)]: [3],
                [rc(5, 8)]: [3],
                [rc(8, 2)]: [3],
                [rc(8, 8)]: [3],
                [rc(8, 7)]: [3],
            },
            elimNotes: {
                [rc(7, 8)]: [3],
                [rc(9, 8)]: [3],
            },
        },
    },
    {
        id: 'emptyRectForcing',
        tier: 'tier3',
        pattern: 'ER · Force',
        board: {
            givens: {
                [rc(5, 1)]: 4,
                [rc(5, 3)]: 6,
                [rc(6, 1)]: 7,
                [rc(6, 3)]: 3,
            },
            notes: {
                [rc(2, 6)]: [5, 8],
                [rc(4, 6)]: [2, 8],
                [rc(4, 1)]: [1, 8],
                [rc(4, 3)]: [5, 8],
                [rc(5, 2)]: [2, 8],
                [rc(6, 2)]: [1, 8],
                [rc(2, 2)]: [4, 8],
            },
            primary: [rc(2, 6), rc(4, 6)],
            secondary: [rc(4, 1), rc(4, 3), rc(5, 2), rc(6, 2)],
            shaded: unique(boxIndices(1, 0), rowIndices(2), colIndices(2), colIndices(6)),
            keepNotes: {
                [rc(2, 6)]: [8],
                [rc(4, 6)]: [8],
                [rc(4, 1)]: [8],
                [rc(4, 3)]: [8],
                [rc(5, 2)]: [8],
                [rc(6, 2)]: [8],
            },
            elimNotes: {
                [rc(2, 2)]: [8],
            },
        },
    },
];
