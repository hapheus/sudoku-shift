import { useEffect, useLayoutEffect, useRef } from 'react';
import { getPlayerResults } from '../domain/game-contributions.js';
import { inferVariantFromBoardLength } from '../domain/sudoku-variants.js';

function buildSolveStampPayload({ gameState, currentMembers, isCoopMatch, myId, isSilent }) {
    const playerResults = isCoopMatch ? getPlayerResults(gameState, currentMembers) : [];
    const myContrib = gameState.playerContributions?.find(({ id }) => id === myId);
    const totalHints = (gameState.playerContributions || []).reduce((sum, p) => sum + (p.hintsUsed || 0), 0);

    return {
        puzzleKey: gameState.puzzleId,
        variant: gameState.variant || inferVariantFromBoardLength(gameState.board?.length),
        difficulty: gameState.difficulty,
        elapsedSeconds: gameState.elapsedSeconds || 0,
        hintsUsed: isCoopMatch ? totalHints : (myContrib?.hintsUsed || totalHints),
        isCoop: isCoopMatch,
        playerResults,
        board: gameState.board,
        isSilent,
    };
}

function syncGameStatusStamps({
    prev, gameState, isCoopMatch, isSpectating, isPlayingGame,
    currentMembers, myId, musicEnabled, soundEnabled, stamps, easterEggs,
}) {
    const status = gameState.status;
    if (prev.status !== 'solved' && status === 'solved' && prev.puzzleId === gameState.puzzleId) {
        if (isSpectating) {
            stamps.recordSpectatedGameSolved();
        } else if (isPlayingGame) {
            const unlocked = stamps.recordPuzzleSolved(buildSolveStampPayload({
                gameState, currentMembers, isCoopMatch, myId,
                isSilent: !musicEnabled && !soundEnabled,
            }));
            easterEggs.triggerSolveFx(unlocked);
        }
        return { status, wasCoopSolved: isCoopMatch && !isSpectating, puzzleId: gameState.puzzleId };
    }
    return { status, wasCoopSolved: status === 'solved' && prev.wasCoopSolved, puzzleId: gameState.puzzleId };
}

function syncTicTacToeStamps(ttt, isSpectating, myId, stamps) {
    if (!ttt || isSpectating) return;
    stamps.recordTicTacToeTriggered();
    if (ttt.winner && myId && ttt.players?.[ttt.winner] === myId) {
        stamps.recordTicTacToeWon();
    }
}

export function useStampGameTracking({ gameState, navTab, isPlayingGame, isSpectating, isCoopSession, onlineGameId,
    currentMembers, onlineClientRef, myRole, musicEnabled, soundEnabled, stamps, easterEggs, nightGhost, ticTacToeGame }) {
    const prevGameMetaRef = useRef({ status: gameState.status, wasCoopSolved: false, puzzleId: gameState.puzzleId });
    const prevScopeRef = useRef({ puzzleId: gameState.puzzleId, status: gameState.status, roomId: onlineGameId, myRole: null, awaitingGuestPuzzle: false });
    const playingForStamps = navTab === 'play' && isPlayingGame && !isSpectating && gameState.status !== 'solved';
    const { setPuzzleScope, recordAudible } = stamps;
    useLayoutEffect(() => {
        const prev = prevScopeRef.current;
        const newPuzzle = prev.puzzleId !== gameState.puzzleId;
        const enteredGuest = myRole === 'guest' && (prev.myRole !== 'guest' || prev.roomId !== onlineGameId);
        const awaitingGuestPuzzle = myRole === 'guest' && !newPuzzle && (prev.awaitingGuestPuzzle || (enteredGuest && prev.roomId !== onlineGameId));
        const joinedAsGuest = enteredGuest || (myRole === 'guest' && prev.awaitingGuestPuzzle && newPuzzle);
        const isCoopRematch = newPuzzle && prev.status === 'solved' && prev.roomId === onlineGameId && isCoopSession && !joinedAsGuest;
        setPuzzleScope(`${isSpectating ? 'watch' : 'play'}:${gameState.puzzleId}`, { isCoopRematch, playing: playingForStamps, joinedAsGuest });
        prevScopeRef.current = { puzzleId: gameState.puzzleId, status: gameState.status, roomId: onlineGameId, myRole, awaitingGuestPuzzle };
        if (playingForStamps && (musicEnabled || soundEnabled)) recordAudible();
    }, [gameState, isCoopSession, isSpectating, musicEnabled, myRole, onlineGameId, playingForStamps, recordAudible, setPuzzleScope, soundEnabled]);

    useEffect(() => {
        if (nightGhost && !isSpectating) {
            stamps.recordNightGhost();
        }
    }, [isSpectating, nightGhost, stamps]);

    useEffect(() => {
        syncTicTacToeStamps(ticTacToeGame, isSpectating, onlineClientRef.current?.clientId, stamps);
    }, [isSpectating, onlineClientRef, stamps, ticTacToeGame]);

    useEffect(() => {
        prevGameMetaRef.current = syncGameStatusStamps({
            prev: prevGameMetaRef.current,
            gameState,
            isCoopMatch: isCoopSession || Boolean(gameState.wasMultiplayer),
            isSpectating,
            isPlayingGame,
            currentMembers,
            myId: onlineClientRef.current?.clientId,
            musicEnabled,
            soundEnabled,
            stamps,
            easterEggs,
        });
    }, [
        currentMembers,
        easterEggs,
        gameState,
        isCoopSession,
        isPlayingGame,
        isSpectating,
        musicEnabled,
        onlineClientRef,
        soundEnabled,
        stamps,
    ]);

}
