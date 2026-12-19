import React from 'react';
import { getPlayerResults } from '../domain/game-contributions.js';
import { DialogCard } from './DialogCard.jsx';
import { NightGhostArtwork } from './LandscapeArtwork.jsx';
import { SolveSummary } from './SolveSummary.jsx';
import { SpectatorHintsFeed } from './SpectatorHintsFeed.jsx';
import { StatusBanner } from './StatusBanner.jsx';
import { PlayerNameBadge } from './PlayerNameBadge.jsx';
import { SudokuBoard } from './SudokuBoard.jsx';
import { TicTacToeView } from './TicTacToeView.jsx';

export function GamePlayView({
    mainAriaLabel,
    topBar,
    landscapeLayout = false,
    guide = null,
    showGameInfo = false,
    onCloseGameInfo,
    gameInfoOpenerRef,
    notices = null,
    connectionStatus,
    mode,
    isSpectating,
    myRole,
    myClientId,
    currentMembers,
    spectatedGameMode,
    gameState,
    elapsedSeconds = null,
    ticTacToeGame = null,
    onTicTacToeMove = () => {},
    onReconnect,
    onContinueSolo = null,
    joinPolicy = null,
    onCycleJoinPolicy = null,
    playerName = null,
    onChangePlayerName = null,
    onRandomizePlayerName = null,
    selectedIndex,
    activeDigit,
    hintsByCell,
    floatingReactions,
    cellRefs,
    onCellSelect,
    onArtworkTap,
    artworkGlowing = false,
    onGhostTap,
    playerCursorIndex,
    partnerCursorIndices,
    unitCelebration,
    hintHighlight,
    fistBump = null,
    nightGhost = null,
    dismissNightGhost,
    boardBackground,
    actionFeedback,
    isCoopSession,
    restartLabel,
    restartDisabled,
    onPlayAgain,
    onBackToSetup = null,
    activeBoardVariant,
    onSelectHint,
    onApplyHint,
    bottomControls,
    messages,
}) {
    const notifications = <>{notices}{actionFeedback && (
        <div id="action-feedback" className="action-feedback" role="status">{actionFeedback}</div>
    )}</>;
    const displayElapsedSeconds = elapsedSeconds ?? gameState.elapsedSeconds ?? 0;
    const status = (
        <StatusBanner
            connectionStatus={connectionStatus}
            mode={mode}
            isSpectating={isSpectating}
            myRole={myRole}
            myClientId={myClientId}
            currentMembers={currentMembers}
            spectatedGameMode={spectatedGameMode}
            gameState={gameState}
            elapsedSeconds={displayElapsedSeconds}
            onReconnect={onReconnect}
            onContinueSolo={onContinueSolo}
            messages={messages}
        />
    );
    const joinPolicyOptions = [
        { value: 'disabled', label: messages.boardJoinsOff || 'Joins: Off' },
        { value: 'confirm', label: messages.boardJoinsAsk || messages.boardJoinsAllow || 'Joins: Allow' },
        { value: 'auto', label: messages.boardJoinsAuto || 'Joins: Auto' },
    ];
    const showHostStrip = Boolean(
        !isSpectating
        && myRole === 'host'
        && gameState.status !== 'solved'
        && (joinPolicy || playerName),
    );
    const hostStrip = showHostStrip ? (
        <div className="board-host-strip" data-testid="board-host-strip">
            {playerName && onChangePlayerName && (
                <div className="board-host-strip__name">
                    <p className="board-host-strip__label">{messages.playingAsLabel || 'Playing as'}</p>
                    <PlayerNameBadge
                        playerName={playerName}
                        onChangePlayerName={onChangePlayerName}
                        onRandomizePlayerName={onRandomizePlayerName}
                        variant="board"
                        messages={messages}
                    />
                </div>
            )}
            {joinPolicy && (
                <div className="board-host-strip__joins">
                    <p className="board-host-strip__label" id="board-join-policy-label">
                        {messages.boardJoinsLabel || 'Joins'}
                    </p>
                    <div
                        className="segmented segmented-strong segmented-options segmented-options--3 board-host-strip__segments"
                        role="radiogroup"
                        aria-labelledby="board-join-policy-label"
                    >
                        {joinPolicyOptions.map((option) => {
                            const active = joinPolicy === option.value;
                            return (
                                <label
                                    key={option.value}
                                    id={option.value === 'confirm' ? 'board-join-policy-btn' : undefined}
                                    data-testid={option.value === 'confirm' ? 'board-join-policy-btn' : `board-join-policy-${option.value}`}
                                    className={`button segmented-label${active ? ' segmented-label--active' : ''}`}
                                >
                                    <input
                                        type="radio"
                                        name="board-join-policy"
                                        value={option.value}
                                        checked={active}
                                        onChange={() => onCycleJoinPolicy?.(option.value)}
                                        disabled={!onCycleJoinPolicy}
                                    />
                                    <span>{option.label}</span>
                                </label>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    ) : null;
    const info = showGameInfo && (
        <DialogCard
            id="game-info-dialog"
            title={messages.gameInfoTitle}
            closeLabel={messages.closeLabel}
            onClose={onCloseGameInfo}
            panel={landscapeLayout}
            returnFocusRef={gameInfoOpenerRef}
        >
            {status}
            {hostStrip}
        </DialogCard>
    );
    const controlsPanel = landscapeLayout && info ? info : guide;
    const playerResults = gameState.status === 'solved' ? getPlayerResults(gameState, currentMembers) : [];
    const multiplayerResult = isCoopSession || gameState.wasMultiplayer || (isSpectating && spectatedGameMode === 'online');
    const toolbar = (
        <div className="gameplay-stage__toolbar">
            {topBar}
        </div>
    );
    return (
        <main
            className="game-screen"
            aria-label={mainAriaLabel}
            onPointerDownCapture={nightGhost ? (event) => { if (!event.target.closest(".night-ghost__flight")) dismissNightGhost(); } : undefined}
            onKeyDownCapture={nightGhost ? (event) => { if (!event.target.closest(".night-ghost__flight") && event.key !== "Tab") dismissNightGhost(); } : undefined}
        >
            <h1 className="sr-only">{mainAriaLabel}</h1>
            {landscapeLayout && toolbar}

            <div className="gameplay-stage split-panes">
                <div className="gameplay-stage__board">
                    <div className="gameplay-stage__board-content">
                        {ticTacToeGame && ticTacToeGame.phase !== 'transition' ? (
                            <TicTacToeView
                                game={ticTacToeGame}
                                playerId={myClientId}
                                isSpectating={isSpectating}
                                onMove={onTicTacToeMove}
                                messages={messages}
                            />
                        ) : (
                            <div className={ticTacToeGame?.phase === 'transition' ? 'tic-tac-toe-transition-stage tic-tac-toe-transition-stage--active' : 'tic-tac-toe-transition-stage'}>
                                <SudokuBoard
                                    gameState={gameState}
                                    selectedIndex={selectedIndex}
                                    activeDigit={activeDigit}
                                    hintsByCell={hintsByCell}
                                    floatingReactions={floatingReactions}
                                    cellRefs={cellRefs}
                                    onCellSelect={onCellSelect}
                                    onArtworkTap={onArtworkTap}
                                    artworkGlowing={artworkGlowing}
                                    onGhostTap={onGhostTap}
                                    myRole={myRole}
                                    playerCursorIndex={playerCursorIndex}
                                    partnerCursorIndices={partnerCursorIndices}
                                    unitCelebration={unitCelebration}
                                    hintHighlight={hintHighlight}
                                    fistBump={fistBump}
                                    nightGhost={nightGhost}
                                    boardBackground={boardBackground}
                                    messages={messages}
                                />
                                {ticTacToeGame?.phase === 'transition' && (
                                    <div className="tic-tac-toe-transition" role="status" aria-live="polite">
                                        <p className="tic-tac-toe-transition__text">
                                            {messages?.ticTacToeTransition || "You undo me. I undo you. Let's settle this."}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <div className="gameplay-stage__controls">
                    <div className="gameplay-stage__controls-content">
                        {!controlsPanel && notifications}
                        {controlsPanel ? <div className="gameplay-stage__guide">{notifications}{controlsPanel}</div> : <div className="gameplay-stage__side">

                            {gameState.status === 'solved' ? (
                                <SolveSummary
                                    difficulty={gameState.difficulty}
                                    elapsedSeconds={displayElapsedSeconds}
                                    mode={multiplayerResult ? 'online' : 'solo'}
                                    playerResults={playerResults}
                                    isSpectating={isSpectating}
                                    restartLabel={restartLabel}
                                    restartDisabled={restartDisabled}
                                    onPlayAgain={onPlayAgain}
                                    onBackToSetup={onBackToSetup}
                                    messages={messages}
                                />
                            ) : (
                                <>
                                    <SpectatorHintsFeed
                                        hintsByCell={hintsByCell}
                                        variant={activeBoardVariant}
                                        canApply={!isSpectating}
                                        onSelectHint={onSelectHint}
                                        onApplyHint={onApplyHint}
                                        messages={messages}
                                    />

                                    {bottomControls}
                                </>
                            )}
                        </div>}
                    </div>
                    {!landscapeLayout && toolbar}
                    {!landscapeLayout && <NightGhostArtwork nightGhost={nightGhost} side="bottom" />}
                </div>
            </div>
            {!landscapeLayout && info}
        </main>
    );
}
