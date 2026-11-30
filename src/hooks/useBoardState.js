import { useCallback, useState } from 'react';
import { selectBoardBackground } from '../services/board-backgrounds.js';

/**
 * React state whose setter also publishes the value to a live ref.
 *
 * Transport callbacks and local actions can run again before React commits, so
 * they read `liveRef.current[key]`. The returned setter is the only writer of
 * that key: it resolves the next value against the live value, publishes it and
 * then schedules the React update.
 *
 * @template T
 * @param {{ current: Record<string, unknown> }} liveRef
 * @param {string} key
 * @param {T | (() => T)} initialState
 * @returns {[T, (next: T | ((current: T) => T)) => void]}
 */
export function useLiveState(liveRef, key, initialState) {
    const [value, setValue] = useState(initialState);
    if (!(key in liveRef.current)) liveRef.current[key] = value;

    const setLiveValue = useCallback((next) => {
        const resolved = typeof next === 'function' ? next(liveRef.current[key]) : next;
        liveRef.current[key] = resolved;
        setValue(resolved);
    }, [key, liveRef]);

    return [value, setLiveValue];
}

/**
 * Owns the puzzle, room membership and interaction state of the visible board.
 *
 * `gameState`, `boardBackground`, `currentMembers`, `selectedIndex`,
 * `activeDigit` and `hintsMap` are live: their setters publish to `stateRef`
 * synchronously. Remote cursor and notes-mode state is only read while rendering.
 *
 * @param {object} options
 * @param {{ current: Record<string, unknown> }} options.stateRef - Live callback state.
 * @param {(patch: object) => void} options.updateSession - Session transition command.
 * @param {() => object} options.createInitialGame - Builds the first puzzle.
 */
export function useBoardState({ stateRef, updateSession, createInitialGame }) {
    const [gameState, setGameState] = useLiveState(stateRef, 'gameState', createInitialGame);
    const [boardBackground, setBoardBackground] = useLiveState(stateRef, 'boardBackground', () => selectBoardBackground());
    const [currentMembers, setCurrentMembers] = useLiveState(stateRef, 'currentMembers', []);
    const [selectedIndex, setSelectedIndex] = useLiveState(stateRef, 'selectedIndex', null);
    const [activeDigit, setActiveDigit] = useLiveState(stateRef, 'activeDigit', null);
    const [hostCursorIndex, setHostCursorIndex] = useState(null);
    const [guestCursors, setGuestCursors] = useState(() => new Map());
    const [remoteActiveDigit, setRemoteActiveDigit] = useState(null);
    const [notesMode, setNotesMode] = useState(false);
    const [hintsMap, setHintsMap] = useLiveState(stateRef, 'hintsMap', () => new Map());

    /** Forgets what other players in the room were pointing at. */
    const clearRemoteCursors = useCallback(() => {
        setHostCursorIndex(null);
        setGuestCursors(new Map());
        setRemoteActiveDigit(null);
    }, []);

    /** Drops every selection, cursor, hint and rematch decision tied to the replaced puzzle. */
    const clearBoardInteraction = useCallback(() => {
        setSelectedIndex(null);
        setActiveDigit(null);
        clearRemoteCursors();
        setHintsMap(new Map());
        updateSession({ rematchRequestedBy: null });
    }, [clearRemoteCursors, setActiveDigit, setHintsMap, setSelectedIndex, updateSession]);

    return {
        gameState, setGameState,
        boardBackground, setBoardBackground,
        currentMembers, setCurrentMembers,
        selectedIndex, setSelectedIndex,
        activeDigit, setActiveDigit,
        hostCursorIndex, setHostCursorIndex,
        guestCursors, setGuestCursors,
        remoteActiveDigit, setRemoteActiveDigit,
        notesMode, setNotesMode,
        hintsMap, setHintsMap,
        clearRemoteCursors,
        clearBoardInteraction,
    };
}
