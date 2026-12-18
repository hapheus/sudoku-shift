import React, { useEffect, useRef, useState } from 'react';
import enMessages from '../locales/en.json';
import { useOverscrollEasterEgg } from '../hooks/useOverscrollEasterEgg.js';
import { resolveJoinPolicy } from '../services/join-settings.js';
import { isValidPlayerName, MAX_PLAYER_NAME_LENGTH } from '../services/player-name.js';
import { PlayerTag } from './PlayerTag.jsx';
import {
    IconAudioLines,
    IconBookOpen,
    IconCompass,
    IconContrast,
    IconGlobe,
    IconHelpCircle,
    IconMusic,
    IconUserCheck,
    IconUsers,
    IconVolume1,
    IconVolume2,
    IconVolumeX,
} from './AppIcons.jsx';

const ACTIVE_OPTION_CLASS = 'button-active segmented-label--active';

function AudioSetting({
    name, sliderId, LegendIcon, legend, volumeAriaLabel, options,
    enabled, percent, onChangeEnabled, onChangeVolume, messages,
}) {
    return (
        <div className="f7-inset-list__item">
            <fieldset className="settings-fieldset">
                <legend className="settings-fieldset__legend">
                    <span className="settings-fieldset__legend-inner">
                        <LegendIcon className="settings-icon settings-icon--legend" />
                        <span>{legend}</span>
                    </span>
                </legend>
                <div className="segmented segmented-strong segmented-options segmented-options--2" role="radiogroup" aria-label={legend}>
                    {options.map((opt) => {
                        const active = Boolean(enabled) === opt.value;
                        const OptionIcon = opt.Icon;
                        return (
                            <label
                                key={String(opt.value)}
                                className={`button segmented-label ${active ? ACTIVE_OPTION_CLASS : ''}`}
                            >
                                <input
                                    type="radio"
                                    name={name}
                                    value={String(opt.value)}
                                    checked={active}
                                    onChange={() => onChangeEnabled(opt.value)}
                                />
                                <OptionIcon className="settings-icon settings-icon--option" />
                                <span>{opt.label}</span>
                            </label>
                        );
                    })}
                </div>
                <div className={`settings-volume-row ${!enabled ? 'settings-volume-row--disabled' : ''}`}>
                    <label htmlFor={sliderId} className="settings-volume-row__label">
                        <IconVolume1 className="settings-icon settings-icon--volume" />
                        <span>{messages.volumeLabel || 'Volume'}</span>
                    </label>
                    <input
                        id={sliderId}
                        type="range"
                        className="settings-volume-row__slider"
                        min={0}
                        max={100}
                        step={5}
                        value={percent}
                        disabled={!enabled}
                        aria-label={volumeAriaLabel}
                        onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
                    />
                    <span className="settings-volume-row__value">{`${percent}%`}</span>
                </div>
            </fieldset>
        </div>
    );
}

export function SettingsPanel({
    hidden = false,
    theme,
    language,
    playerName = '',
    playerTag = '',
    joinsAllowed = false,
    joinsAutoAccept = false,
    musicEnabled = true,
    musicVolume = 0.45,
    soundEnabled = true,
    soundVolume = 0.65,
    onChangeTheme,
    onChangeLanguage,
    onChangePlayerName = () => {},
    onRandomizePlayerName = () => {},
    onChangeJoinsAllowed = () => {},
    onChangeJoinsAutoAccept = () => {},
    onChangeMusicEnabled = () => {},
    onChangeMusicVolume = () => {},
    onChangeSoundEnabled = () => {},
    onChangeSoundVolume = () => {},
    onOpenGuide,
    onOpenTutorial = null,
    onOverscrollCat = null,
    showCatTracks = false,
    onCatTracks = null,
    messages = enMessages,
}) {
    const panelRef = useRef(null);
    const [draftPlayerName, setDraftPlayerName] = useState(playerName || '');

    useOverscrollEasterEgg({
        active: !hidden && Boolean(onOverscrollCat),
        containerRef: panelRef,
        onTrigger: onOverscrollCat,
    });

    useEffect(() => {
        setDraftPlayerName(playerName || '');
    }, [playerName]);

    const isPlayerNameInvalid = draftPlayerName.length > 0 && !isValidPlayerName(draftPlayerName);
    const langOptions = [
        { value: 'en', label: messages.langEn },
        { value: 'de', label: messages.langDe },
    ];

    const musicOptions = [
        { value: true, label: messages.musicOn || 'On', Icon: IconVolume2 },
        { value: false, label: messages.musicOff || 'Off', Icon: IconVolumeX },
    ];

    const soundOptions = [
        { value: true, label: messages.soundOn || 'On', Icon: IconVolume2 },
        { value: false, label: messages.soundOff || 'Off', Icon: IconVolumeX },
    ];

    const joinPolicy = resolveJoinPolicy(joinsAllowed, joinsAutoAccept);

    const musicPercent = Math.round(Math.min(1, Math.max(0, Number(musicVolume) || 0)) * 100);
    const soundPercent = Math.round(Math.min(1, Math.max(0, Number(soundVolume) || 0)) * 100);

    return (
        <section ref={panelRef} hidden={hidden} id="settings-panel" className="settings-panel split-layout" aria-label={messages.settingsTitle}>
            <div className="split-region split-region--primary">
                <header className="settings-panel__header f7-section-navbar navbar">
                    <div className="navbar-bg" />
                    <div className="navbar-inner">
                        <h1 className="settings-panel__title title">{messages.settingsTitle}</h1>
                    </div>
                </header>

                <div className="f7-inset-list">
                    <div className="f7-inset-list__item settings-fieldset settings-player-name">
                        <label htmlFor="player-name-input" className="settings-fieldset__legend">
                            <span className="settings-fieldset__legend-inner">
                                <IconUserCheck className="settings-icon settings-icon--legend" />
                                <span>{messages.settingsPlayerName || 'Player Name'}</span>
                            </span>
                        </label>
                        <div className="settings-player-name__row">
                            <input
                                id="player-name-input"
                                type="text"
                                className="settings-player-name__input"
                                value={draftPlayerName}
                                maxLength={MAX_PLAYER_NAME_LENGTH}
                                pattern="[A-Za-z0-9_\-]+"
                                placeholder={messages.playerNamePlaceholder || 'Enter your name'}
                                aria-invalid={isPlayerNameInvalid ? 'true' : undefined}
                                aria-describedby={isPlayerNameInvalid ? 'player-name-error player-name-hint' : 'player-name-hint'}
                                onChange={(e) => {
                                    const raw = e.target.value;
                                    setDraftPlayerName(raw);
                                    if (isValidPlayerName(raw)) {
                                        onChangePlayerName(raw);
                                    }
                                }}
                                onBlur={() => {
                                    if (!isValidPlayerName(draftPlayerName)) {
                                        setDraftPlayerName(playerName || '');
                                    }
                                }}
                            />
                            <button
                                type="button"
                                id="randomize-player-name-btn"
                                className="settings-player-name__randomize-btn"
                                aria-label={messages.playerNameRandomize || 'Randomize player name'}
                                onClick={() => onRandomizePlayerName()}
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                    <path d="M3 3v5h5" />
                                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                                    <path d="M16 16h5v5" />
                                </svg>
                            </button>
                        </div>
                        {isPlayerNameInvalid && (
                            <p id="player-name-error" className="settings-player-name__error" role="alert">
                                {messages.playerNameInvalid || 'Only letters, numbers, - and _ are allowed.'}
                            </p>
                        )}
                        <p id="player-name-hint" className="settings-player-name__hint">
                            {messages.playerNameHint || 'Shown to co-op partners and spectators. Duplicate names get a number suffix automatically.'}
                        </p>
                        {playerTag && (
                            <div className="settings-player-name__tag-row">
                                <span className="settings-player-name__tag-label">
                                    {messages.playerTagLabel || 'Your Tag'}:
                                </span>
                                <code id="player-tag-display" className="settings-player-name__tag">
                                    <PlayerTag tag={playerTag} />
                                </code>
                            </div>
                        )}
                    </div>
                </div>

                <div className="f7-inset-list">
                    <div className="f7-inset-list__item settings-group-row">
                        <label htmlFor="sudoku-theme" className="settings-fieldset__legend settings-fieldset__legend-inner">
                            <IconContrast className="settings-icon settings-icon--legend" />
                            <span>{messages.settingsTheme}</span>
                        </label>
                        <select id="sudoku-theme" className="settings-select" value={theme} onChange={(event) => onChangeTheme(event.target.value)}>
                            <option value="system">{messages.themeSystem}</option>
                            <option value="dark">{messages.themeDark}</option>
                            <option value="light">{messages.themeLight}</option>
                        </select>
                    </div>
                    <div className="f7-inset-list__item settings-group-row">
                        <label htmlFor="sudoku-join-policy" className="settings-fieldset__legend settings-fieldset__legend-inner">
                            <IconUsers className="settings-icon settings-icon--legend" />
                            <span>{messages.settingsJoins}</span>
                        </label>
                        <select
                            id="sudoku-join-policy"
                            className="settings-select"
                            value={joinPolicy}
                            onChange={(event) => {
                                const policy = event.target.value;
                                onChangeJoinsAllowed(policy !== 'disabled');
                                onChangeJoinsAutoAccept(policy === 'auto');
                            }}
                        >
                            <option value="disabled">{messages.settingsJoinsOff}</option>
                            <option value="confirm">{messages.settingsJoinsAllow}</option>
                            <option value="auto">{messages.settingsJoinsAutoAccept}</option>
                        </select>
                    </div>
                </div>
            </div>
            <div className="split-region split-region--secondary">
                <div className="f7-inset-list">
                    <AudioSetting
                        name="sudoku-music"
                        sliderId="sudoku-music-volume"
                        LegendIcon={IconMusic}
                        legend={messages.settingsMusic || 'Background Music'}
                        volumeAriaLabel={messages.musicVolumeLabel || 'Volume: Background Music'}
                        options={musicOptions}
                        enabled={musicEnabled}
                        percent={musicPercent}
                        onChangeEnabled={onChangeMusicEnabled}
                        onChangeVolume={onChangeMusicVolume}
                        messages={messages}
                    />
                    <AudioSetting
                        name="sudoku-sounds"
                        sliderId="sudoku-sound-volume"
                        LegendIcon={IconAudioLines}
                        legend={messages.settingsSounds || 'Sound Effects'}
                        volumeAriaLabel={messages.soundVolumeLabel || 'Volume: Sound Effects'}
                        options={soundOptions}
                        enabled={soundEnabled}
                        percent={soundPercent}
                        onChangeEnabled={onChangeSoundEnabled}
                        onChangeVolume={onChangeSoundVolume}
                        messages={messages}
                    />
                </div>

                <div className="f7-inset-list">
                    {onOpenTutorial && (
                        <div className="f7-inset-list__item settings-guide-row settings-tutorial-row">
                            <div className="settings-guide-row__copy">
                                <h2 className="settings-guide-row__title">
                                    <IconCompass className="tutorial-icon" />
                                    <span>{messages.tutorialSettingsTitle}</span>
                                </h2>
                                <p className="settings-guide-row__desc">{messages.tutorialSettingsDesc}</p>
                            </div>
                            <button
                                type="button"
                                id="settings-tutorial-btn"
                                className="button button-tonal btn-secondary settings-guide-row__btn"
                                onClick={onOpenTutorial}
                            >
                                <IconCompass className="tutorial-icon tutorial-icon--sm" />
                                <span>{messages.tutorialOpenBtn}</span>
                            </button>
                        </div>
                    )}
                    <div className="f7-inset-list__item settings-guide-row">
                        <div className="settings-guide-row__copy">
                            <h2 className="settings-guide-row__title">
                                <IconBookOpen className="settings-icon settings-icon--title" />
                                <span>{messages.settingsGuideTitle}</span>
                            </h2>
                            <p className="settings-guide-row__desc">{messages.settingsGuideDesc}</p>
                        </div>
                        <button
                            type="button"
                            id="settings-guide-btn"
                            className="button button-tonal btn-secondary settings-guide-row__btn"
                            onClick={onOpenGuide}
                        >
                            <IconHelpCircle className="settings-icon settings-icon--btn" />
                            <span>{messages.openGuide}</span>
                        </button>
                    </div>
                    <div className="f7-inset-list__item">
                        <label className="settings-language">
                            <span className="settings-language__label">
                                <IconGlobe className="settings-icon settings-icon--legend" />
                                <span>{messages.settingsLanguage}</span>
                            </span>
                            <select className="settings-select" value={language} onChange={(event) => onChangeLanguage(event.target.value)}>
                                {langOptions.map(({ value, label }) => (
                                    <option key={value} value={value}>{label}</option>
                                ))}
                            </select>
                        </label>
                    </div>
                </div>
            </div>
            {showCatTracks && onCatTracks && <button className="ee-paw-trigger" type="button" aria-label={messages.catTracksLabel} onClick={onCatTracks}>🐾</button>}
        </section>
    );
}
