import { vi } from 'vitest';

const LIVE_BOARD_KEYS = {
    setGameState: 'gameState',
    setBoardBackground: 'boardBackground',
    setCurrentMembers: 'currentMembers',
    setSelectedIndex: 'selectedIndex',
    setActiveDigit: 'activeDigit',
    setHintsMap: 'hintsMap',
    setPendingHint: 'pendingHint',
};

/** Models a `useLiveState` setter: publishes to the callback ref and records the call. */
export function liveSetter(stateRef, key) {
    return vi.fn((next) => {
        stateRef.current[key] = typeof next === 'function' ? next(stateRef.current[key]) : next;
    });
}

/** Live setters for the board fields that App publishes through `useBoardState`. */
export function liveBoardSetters(stateRef, names = Object.keys(LIVE_BOARD_KEYS)) {
    return Object.fromEntries(names.map(name => [name, liveSetter(stateRef, LIVE_BOARD_KEYS[name])]));
}
