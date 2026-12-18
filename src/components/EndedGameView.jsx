import React from 'react';
import enMessages from '../locales/en.json';

export function EndedGameView({
    status,
    onBrowseLiveGames,
    onStartNewPuzzle,
    messages = enMessages,
}) {
    if (status === 'verifying') {
        return (
            <section
                className="ended-game-view"
                aria-label={messages.gameLinkCheckingTitle || 'Checking live game…'}
            >
                <div
                    className="ended-game-card ended-game-card--loading"
                    role="status"
                    aria-live="polite"
                    data-testid="game-link-verifying"
                >
                    <span className="watch-loading__spinner" aria-hidden="true" />
                    <h1 className="ended-game-card__title">
                        {messages.gameLinkCheckingTitle || 'Checking live game…'}
                    </h1>
                    <p className="ended-game-card__desc">
                        {messages.gameLinkCheckingDesc || 'Connecting to see if this puzzle is still active.'}
                    </p>
                </div>
            </section>
        );
    }

    return (
        <section
            className="ended-game-view"
            data-testid="ended-game-view"
            aria-labelledby="ended-game-heading"
        >
            <div className="ended-game-card">
                <h1 id="ended-game-heading" className="ended-game-card__title">
                    {messages.gameEndedTitle || 'This game has ended'}
                </h1>
                <p className="ended-game-card__desc">
                    {messages.gameEndedDesc || 'This puzzle link is no longer active or the host has left the match.'}
                </p>
                <div className="ended-game-card__actions">
                    <button
                        type="button"
                        className="button button-fill ended-game-card__btn"
                        onClick={onBrowseLiveGames}
                    >
                        {messages.gameEndedBrowseLive || 'Browse Live Games'}
                    </button>
                    <button
                        type="button"
                        className="button button-tonal ended-game-card__btn"
                        onClick={onStartNewPuzzle}
                    >
                        {messages.gameEndedStartNew || 'Start a New Puzzle'}
                    </button>
                </div>
            </div>
        </section>
    );
}
