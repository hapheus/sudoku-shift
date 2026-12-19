import React from 'react';
import { SpectatorBackButton } from './SpectatorBackButton.jsx';
import { IconArrowLeft, IconHelpCircle, IconInfo, IconUserPlus } from './AppIcons.jsx';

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
    inviteFriendOpenerRef = null,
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
                            ref={inviteFriendOpenerRef}
                            type="button"
                            id="invite-friend-btn"
                            data-testid="invite-friend-btn"
                            className="game-top-bar__icon-btn game-top-bar__invite-btn"
                            aria-label={messages.inviteFriendBtn || 'Play with a friend'}
                            title={messages.inviteFriendBtn || 'Play with a friend'}
                            onClick={onInviteFriend}
                        >
                            <IconUserPlus />
                        </button>
                    )}
                    <button
                        type="button"
                        id="restart-btn"
                        className="btn-secondary game-top-bar__new-btn game-top-bar__restart-btn"
                        disabled={restartDisabled}
                        onClick={onNewPuzzle}
                    >
                        {restartLabel}
                    </button>
                    <button
                        type="button"
                        id="abort-game-btn"
                        className="btn-secondary game-top-bar__new-btn game-top-bar__abort-btn"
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
                    <IconInfo />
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
                    <IconHelpCircle />
                </button>
                {toolbarActions}
            </div>
        </div>
    );
}
