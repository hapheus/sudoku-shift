import React from 'react';
import { SpectatorBackButton } from './SpectatorBackButton.jsx';
import { IconArrowLeft } from './AppIcons.jsx';

export function GameToolbar({
    isSpectating,
    showSpectatorStatus,
    canBackToSetup,
    canJoinSpectated,
    onlineGameId,
    pendingJoinRequest,
    showPuzzleActions,
    restartLabel,
    restartDisabled,
    isWaitingForRematch,
    onBackToSetup,
    onJoin,
    onCancelJoin,
    onExitSpectating,
    onNewPuzzle,
    onAbort,
    onCancelRematch,
    isGameInfoOpen,
    gameInfoOpenerRef,
    onToggleInfo,
    isHelpOpen,
    onToggleGuide,
    canInviteFriend = false,
    onInviteFriend = null,
    messages,
}) {
    const toolbarStart = isSpectating ? (
        showSpectatorStatus && (
            <span>
                <strong>{messages.spectatingBar}</strong> — {messages.spectatingReadOnly}
            </span>
        )
    ) : (
        canBackToSetup && (
            <button
                type="button"
                id="back-to-setup-btn"
                className="game-top-bar__back-btn"
                onClick={onBackToSetup}
            >
                <IconArrowLeft className="back-btn__icon" />
                <span>{messages.backToSetup}</span>
            </button>
        )
    );
    const toolbarActions = isSpectating ? (
        <div className="spectator-bar__actions">
            {canJoinSpectated && (
                pendingJoinRequest?.gameId === onlineGameId ? (
                    <button
                        type="button"
                        id="cancel-join-from-watch-btn"
                        className="spectator-bar__back-btn"
                        onClick={onCancelJoin}
                    >
                        {`${messages.watchJoinPending || 'Waiting...'} (${messages.cancelJoinRequest || 'Cancel'})`}
                    </button>
                ) : (
                    <button
                        type="button"
                        id="join-from-watch-btn"
                        className="spectator-bar__join-btn"
                        disabled={Boolean(pendingJoinRequest)}
                        onClick={onJoin}
                    >
                        {messages.joinGame}
                    </button>
                )
            )}
            <SpectatorBackButton
                label={messages.backToLobby}
                shortLabel={messages.backToSetup}
                onClick={onExitSpectating}
            />
        </div>
    ) : (
        showPuzzleActions && (
            <>
                <div className="game-top-bar__puzzle-actions">
                    {canInviteFriend && onInviteFriend && (
                        <button
                            type="button"
                            id="invite-friend-btn"
                            data-testid="invite-friend-btn"
                            className="btn-secondary game-top-bar__invite-btn"
                            onClick={onInviteFriend}
                        >
                            {messages.inviteFriendBtn || 'Play with a friend'}
                        </button>
                    )}
                    <button
                        type="button"
                        id="restart-btn"
                        className="btn-secondary game-top-bar__new-btn"
                        disabled={restartDisabled}
                        onClick={onNewPuzzle}
                    >
                        {restartLabel}
                    </button>
                    <button
                        type="button"
                        id="abort-game-btn"
                        className="btn-secondary game-top-bar__new-btn"
                        onClick={onAbort}
                    >
                        {messages.abortGame}
                    </button>
                </div>
                {isWaitingForRematch && (
                    <button
                        type="button"
                        id="cancel-restart-btn"
                        className="btn-secondary"
                        onClick={onCancelRematch}
                    >
                        {messages.cancelRequest}
                    </button>
                )}
            </>
        )
    );

    return (
        <div id={isSpectating ? 'spectator-bar' : undefined} className="game-top-bar">
            {toolbarStart || <span />}
            <div className="game-top-bar__actions">
                <button
                    ref={gameInfoOpenerRef}
                    type="button"
                    id="game-info-btn"
                    className="game-top-bar__icon-btn"
                    aria-label={isGameInfoOpen ? messages.closeGameInfo : messages.openGameInfo}
                    title={isGameInfoOpen ? messages.closeGameInfo : messages.openGameInfo}
                    aria-expanded={isGameInfoOpen}
                    aria-controls={isGameInfoOpen ? 'game-info-dialog' : undefined}
                    onClick={onToggleInfo}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 11v5m0-8h.01" />
                    </svg>
                </button>
                <button
                    type="button"
                    id="game-help-btn"
                    className="game-top-bar__icon-btn"
                    aria-label={isHelpOpen ? messages.closeGuide : messages.openGuide}
                    title={isHelpOpen ? messages.closeGuide : messages.openGuide}
                    aria-expanded={isHelpOpen}
                    aria-controls={isHelpOpen ? 'help-dialog' : undefined}
                    onClick={onToggleGuide}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                        <path d="M12 17h.01" />
                    </svg>
                </button>
                {toolbarActions}
            </div>
        </div>
    );
}
