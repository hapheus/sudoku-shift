import React from 'react';
import { Button } from 'framework7-react';
import { getVariantSpec, normalizeVariant } from '../domain/sudoku-variants.js';
import { IconCompass, IconX } from './AppIcons.jsx';
import { DifficultySelector } from './DifficultySelector.jsx';
import { PlayerNameBadge } from './PlayerNameBadge.jsx';
import { StoreDownloadLinks } from './StoreDownloadLinks.jsx';
import { VariantSelector } from './VariantSelector.jsx';

export function SetupView({
    hidden = false,
    variant,
    difficulty,
    canResumeGame,
    resumableGame = null,
    isNativeApp,
    landscapeArtwork = null,
    showTutorialHint = false,
    onVariantChange,
    onDifficultyChange,
    onPlay,
    onResume,
    onOpenTutorial = null,
    onDismissTutorialHint = null,
    onOpenLegalPage,
    isTitleShifted = false,
    onTitleTap = null,
    playerName = null,
    onChangePlayerName = null,
    onRandomizePlayerName = null,
    messages,
}) {
    let resumeLabel = messages.resumePuzzle;
    if (resumableGame) {
        const resumeSpec = getVariantSpec(normalizeVariant(resumableGame.variant));
        const diffLabels = {
            easy: messages.diffEasy || 'Easy',
            medium: messages.diffMedium || 'Medium',
            hard: messages.diffHard || 'Hard',
            expert: messages.diffExpert || 'Expert',
        };
        const resumeDiff = diffLabels[resumableGame.difficulty] || diffLabels.medium;
        resumeLabel = (messages.resumePuzzleWithDetails || 'Resume {variant} {difficulty}')
            .replace('{variant}', resumeSpec.shortLabel)
            .replace('{difficulty}', resumeDiff);
    }
    return (
        <section hidden={hidden} id="play-setup" className="play-setup split-layout" aria-label={messages.setupTitle}>
            <div className="split-region split-region--primary">
                <header className="play-setup__header f7-large-header">
                    <h1
                        className={`play-setup__title${isTitleShifted ? ' play-setup__title--shifted' : ''}`}
                    >
                        {onTitleTap ? <button type="button" className="ee-title-trigger" onClick={onTitleTap}>{messages.gameTitle}</button> : messages.gameTitle}
                    </h1>
                    {messages.splashTagline && (
                        <p className="play-setup__tagline">{messages.splashTagline}</p>
                    )}
                    {playerName && onChangePlayerName && (
                        <PlayerNameBadge
                            playerName={playerName}
                            onChangePlayerName={onChangePlayerName}
                            onRandomizePlayerName={onRandomizePlayerName}
                            variant="setup"
                            messages={messages}
                        />
                    )}
                </header>
                {showTutorialHint && onOpenTutorial && (
                    <aside
                        id="setup-tutorial-nudge"
                        className="tutorial-nudge"
                        aria-label={messages.tutorialNudgeTitle}
                    >
                        <span className="tutorial-nudge__icon" aria-hidden="true">
                            <IconCompass className="tutorial-icon" />
                        </span>
                        <div className="tutorial-nudge__copy">
                            <p className="tutorial-nudge__title">{messages.tutorialNudgeTitle}</p>
                            <p className="tutorial-nudge__desc">{messages.tutorialNudgeDesc}</p>
                        </div>
                        <div className="tutorial-nudge__actions">
                            <button
                                type="button"
                                id="setup-tutorial-nudge-open"
                                className="tutorial-nudge__cta"
                                onClick={onOpenTutorial}
                            >
                                {messages.tutorialNudgeAction}
                            </button>
                            {onDismissTutorialHint && (
                                <button
                                    type="button"
                                    id="setup-tutorial-nudge-dismiss"
                                    className="tutorial-nudge__dismiss"
                                    aria-label={messages.tutorialNudgeDismiss}
                                    onClick={onDismissTutorialHint}
                                >
                                    <IconX className="tutorial-icon tutorial-icon--sm" />
                                </button>
                            )}
                        </div>
                    </aside>
                )}
                {landscapeArtwork && (
                    <div className="setup-enamel-tray" aria-hidden="true">
                        <img
                            src={landscapeArtwork.src}
                            alt=""
                            className="setup-enamel-tray__artwork"
                            decoding="async"
                        />
                    </div>
                )}
            </div>
            <div className="split-region split-region--secondary">
                <div className="setup-controls f7-inset-card">
                    <VariantSelector
                        variant={variant}
                        onChange={onVariantChange}
                        messages={messages}
                    />
                    <DifficultySelector
                        difficulty={difficulty}
                        onChange={onDifficultyChange}
                        messages={messages}
                    />
                </div>

                <div className="play-setup__actions">
                    <Button
                        type="button"
                        id="start-game-btn"
                        fill
                        large
                        className="btn-primary play-setup__cta"
                        onClick={onPlay}
                    >
                        {messages.startPuzzle}
                    </Button>
                    {canResumeGame && (
                        <Button
                            type="button"
                            id="resume-game-btn"
                            tonal
                            large
                            className="btn-secondary play-setup__resume"
                            onClick={onResume}
                        >
                            {resumeLabel}
                        </Button>
                    )}
                    {onOpenTutorial && !showTutorialHint && (
                        <button
                            type="button"
                            id="setup-tutorial-btn"
                            className="setup-tutorial-link"
                            onClick={onOpenTutorial}
                        >
                            <IconCompass className="tutorial-icon tutorial-icon--sm" />
                            <span>{messages.tutorialSetupLink}</span>
                        </button>
                    )}
                </div>

                {!isNativeApp && (
                    <footer id="web-start-footer" className="play-setup__web-footer" aria-label={messages.webFooterLabel}>
                        <StoreDownloadLinks
                            appStoreId="app-store-link"
                            playStoreId="play-store-link"
                            messages={messages}
                        />
                        <nav className="web-legal-links" aria-label={messages.legalLinksLabel}>
                            <a
                                id="privacy-link"
                                href="/privacy"
                                className="web-legal-link"
                                onClick={(e) => {
                                    e.preventDefault();
                                    onOpenLegalPage('privacy');
                                }}
                            >
                                {messages.privacyTitle}
                            </a>
                            <span className="web-legal-links__sep" aria-hidden="true">·</span>
                            <a
                                id="impressum-link"
                                href="/impressum"
                                className="web-legal-link"
                                onClick={(e) => {
                                    e.preventDefault();
                                    onOpenLegalPage('impressum');
                                }}
                            >
                                {messages.impressumTitle}
                            </a>
                        </nav>
                    </footer>
                )}
            </div>
        </section>
    );
}
