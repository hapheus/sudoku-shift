import React, { useEffect, useRef, useState } from 'react';
import { isValidPlayerName, MAX_PLAYER_NAME_LENGTH } from '../services/player-name.js';
import enMessages from '../locales/en.json';

export function PlayerNameBadge({
    playerName,
    onChangePlayerName,
    onRandomizePlayerName = null,
    variant = 'setup',
    messages = enMessages,
}) {
    const [isEditing, setIsEditing] = useState(false);
    const [draft, setDraft] = useState(playerName || '');
    const [statusNote, setStatusNote] = useState('');
    const inputRef = useRef(null);

    useEffect(() => {
        if (!isEditing) {
            setDraft(playerName || '');
        }
    }, [isEditing, playerName]);

    useEffect(() => {
        if (isEditing) {
            inputRef.current?.focus();
            inputRef.current?.select?.();
        }
    }, [isEditing]);

    if (!playerName) return null;

    const isInvalid = draft.length > 0 && !isValidPlayerName(draft);

    const handleSubmit = (event) => {
        event.preventDefault();
        if (!isValidPlayerName(draft)) return;
        if (draft !== playerName) {
            onChangePlayerName?.(draft);
            const note = (messages.playerNameUpdated || 'Player name updated to {name}.').replace('{name}', draft);
            setStatusNote(note);
        }
        setIsEditing(false);
    };

    const handleCancel = () => {
        setDraft(playerName || '');
        setIsEditing(false);
    };

    const handleRandomize = () => {
        const next = onRandomizePlayerName?.();
        if (typeof next === 'string' && next) {
            setDraft(next);
            const note = (messages.playerNameUpdated || 'Player name updated to {name}.').replace('{name}', next);
            setStatusNote(note);
        }
    };

    const isBoard = variant === 'board';

    return (
        <div className={`player-name-wrap player-name-wrap--${variant}`}>
            <span className="sr-only" aria-live="polite">{statusNote}</span>
            {!isEditing ? (
                <button
                    type="button"
                    data-testid={isBoard ? 'board-player-name-badge' : 'player-name-badge'}
                    className={isBoard
                        ? 'telemetry-pill telemetry-pill--action player-name-badge--board'
                        : 'player-name-badge'}
                    title={messages.editPlayerNameAria || 'Edit player name'}
                    onClick={() => {
                        setDraft(playerName || '');
                        setIsEditing(true);
                    }}
                >
                    {!isBoard && (
                        <span className="player-name-badge__prefix">
                            {`${messages.playingAsLabel || 'Playing as'} `}
                        </span>
                    )}
                    <span className="player-name-badge__name">{playerName}</span>
                    <span className="sr-only">{` — ${messages.editPlayerNameAria || 'Edit player name'}`}</span>
                    <svg
                        className="player-name-badge__icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                    >
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" />
                    </svg>
                </button>
            ) : (
                <form className="player-name-editor" onSubmit={handleSubmit} noValidate>
                    <div className="player-name-editor__row">
                        <input
                            ref={inputRef}
                            type="text"
                            data-testid="player-name-quick-input"
                            className={`player-name-editor__input${isInvalid ? ' player-name-editor__input--invalid' : ''}`}
                            value={draft}
                            maxLength={MAX_PLAYER_NAME_LENGTH}
                            aria-label={messages.playerNameLabel || 'Player name'}
                            aria-invalid={isInvalid}
                            placeholder={messages.playerNamePlaceholder || 'Enter your name'}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                    e.preventDefault();
                                    handleCancel();
                                }
                            }}
                        />
                        {onRandomizePlayerName && (
                            <button
                                type="button"
                                data-testid="player-name-quick-randomize"
                                className="player-name-editor__btn player-name-editor__btn--icon"
                                aria-label={messages.playerNameRandomize || 'Randomize player name'}
                                title={messages.playerNameRandomize || 'Randomize player name'}
                                onClick={handleRandomize}
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="3" y="3" width="18" height="18" rx="3" />
                                    <circle cx="8.5" cy="8.5" r="1" fill="currentColor" />
                                    <circle cx="15.5" cy="15.5" r="1" fill="currentColor" />
                                    <circle cx="12" cy="12" r="1" fill="currentColor" />
                                </svg>
                            </button>
                        )}
                        <button
                            type="submit"
                            className="player-name-editor__btn player-name-editor__btn--save"
                            disabled={!isValidPlayerName(draft)}
                        >
                            {messages.savePlayerName || 'Save'}
                        </button>
                        <button
                            type="button"
                            className="player-name-editor__btn"
                            onClick={handleCancel}
                        >
                            {messages.cancelEditPlayerName || 'Cancel'}
                        </button>
                    </div>
                    {isInvalid && (
                        <p className="player-name-editor__error" role="alert">
                            {messages.playerNameInvalid || 'Only letters, numbers, - and _ are allowed.'}
                        </p>
                    )}
                </form>
            )}
        </div>
    );
}
