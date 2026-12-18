import React, { useEffect, useMemo, useRef, useState } from 'react';
import enMessages from '../locales/en.json';
import {
    STAMP_CATALOG,
    STAMP_CATEGORIES,
    countUnlockedStamps,
} from '../domain/stamps.js';
import { CATEGORY_ICON_PATHS, StampEmblem } from './StampArtwork.jsx';

function formatStampDate(isoString, language) {
    if (!isoString) return '';
    const parsed = Date.parse(isoString);
    if (!Number.isFinite(parsed)) return '';
    try {
        return new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-US', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        }).format(new Date(parsed));
    } catch {
        return '';
    }
}

function StampSection({ title, description, iconKey, defaultOpen = false, onToggle = null, testId, children }) {
    return (
        <details
            className="stamp-section"
            open={defaultOpen}
            onToggle={(event) => onToggle?.(event.currentTarget.open)}
            data-testid={testId}
        >
            <summary className="stamp-section__trigger">
                <span className="stamp-section__icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d={CATEGORY_ICON_PATHS[iconKey] || CATEGORY_ICON_PATHS.milestones} />
                    </svg>
                </span>
                <span className="stamp-section__heading">
                    <span className="stamp-section__title">{title}</span>
                    {description && <span className="stamp-section__desc">{description}</span>}
                </span>
                <svg className="stamp-section__chevron" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </summary>
            <div className="stamp-section__content">{children}</div>
        </details>
    );
}

function getCrookedHint(nudges, messages) {
    if (nudges === 0) return messages.stampCrookedHint0 || 'A hidden stamp waits here — though it looks a little crooked.';
    if (nudges === 1) return messages.stampCrookedHint1 || 'Almost straight… give it one more nudge.';
    return messages.stampCrookedHint2 || 'Just a tiny bit more!';
}

function compareHiddenByHint(a, b) {
    if (a.hasHint === b.hasHint) return 0;
    return a.hasHint ? -1 : 1;
}

function CrookedStampMysteryCard({ onDiscover, messages }) {
    const [nudges, setNudges] = useState(0);

    const handleNudge = () => {
        const next = nudges + 1;
        setNudges(next);
        if (next >= 3) {
            onDiscover();
        }
    };

    const subtitle = getCrookedHint(nudges, messages);

    return (
        <button
            type="button"
            className={`stamp-card stamp-card--hidden stamp-card--crooked stamp-card--crooked-${Math.min(nudges, 2)}`}
            onClick={handleNudge}
            data-testid="stamp-hidden-crooked_stamp"
            aria-label={messages.stampCrookedAria || 'Crooked mystery stamp — tap to straighten'}
        >
            <span className="stamp-mystery-emblem" aria-hidden="true">?</span>
            <span className="stamp-card__body">
                <span className="stamp-card__title stamp-card__title--mystery">
                    {messages.stampHiddenTitle || '???'}
                </span>
                <span className="stamp-card__desc stamp-card__desc--mystery">
                    {subtitle}
                </span>
            </span>
        </button>
    );
}

export function StampsView({
    stampsState,
    language = 'en',
    onReplayStamp,
    onDiscoverCrookedStamp,
    onInkRefill = null,
    onFinePrint = null,
    onPawPrint = null,
    messages = enMessages,
}) {
    const unlocked = useMemo(() => stampsState?.unlocked || {}, [stampsState?.unlocked]);
    const unlockedCount = countUnlockedStamps(stampsState);
    const [fadedStampId, setFadedStampId] = useState(null);
    const fadeTimer = useRef(null);
    useEffect(() => () => clearTimeout(fadeTimer.current), []);
    const [replayStreak, setReplayStreak] = useState({ id: null, count: 0 });
    const [openSections, setOpenSections] = useState(() => new Set([STAMP_CATEGORIES[0]]));

    const { unlockedByCategory, visibleLocked, hiddenLocked } = useMemo(() => {
        const byCat = [];
        for (const cat of STAMP_CATEGORIES) {
            const items = STAMP_CATALOG.filter((def) => def.category === cat && Boolean(unlocked[def.id]));
            if (items.length > 0) {
                byCat.push({ category: cat, items });
            }
        }

        const open = STAMP_CATALOG.filter((def) => def.visibility === 'visible' && !unlocked[def.id]);
        const hidden = STAMP_CATALOG
            .filter((def) => def.visibility === 'hidden' && !unlocked[def.id])
            .sort(compareHiddenByHint);

        // Tuck the crooked stamp gently near the top of the hidden grid so curious players spot it.
        const crookedIdx = hidden.findIndex((def) => def.id === 'crooked_stamp');
        if (crookedIdx > 2) {
            const [crooked] = hidden.splice(crookedIdx, 1);
            hidden.splice(2, 0, crooked);
        }

        return { unlockedByCategory: byCat, visibleLocked: open, hiddenLocked: hidden };
    }, [unlocked]);

    const sectionKeys = [...unlockedByCategory.map(({category}) => category), ...(visibleLocked.length ? ["open"] : []), ...(hiddenLocked.length ? ["hidden"] : [])];
    const allSectionsOpen = sectionKeys.length > 0 && sectionKeys.every((key) => openSections.has(key));

    const handleSectionToggle = (key, isOpen) => {
        setOpenSections((prev) => {
            const next = new Set(prev);
            if (isOpen) next.add(key);
            else next.delete(key);
            return next;
        });
    };

    const handleReplayClick = (stampId) => {
        const nextCount = replayStreak.id === stampId ? replayStreak.count + 1 : 1;
        if (nextCount >= 5) {
            setReplayStreak({ id: null, count: 0 });
            setFadedStampId(stampId);
            clearTimeout(fadeTimer.current);
            fadeTimer.current = setTimeout(() => setFadedStampId((cur) => (cur === stampId ? null : cur)), 1400);
            onInkRefill?.();
        } else {
            setReplayStreak({ id: stampId, count: nextCount });
        }
        onReplayStamp(stampId);
    };

    const summaryTitle = (
        unlockedCount === 1
            ? (messages.stampsSummarySingle || '1 Stamp Collected')
            : (messages.stampsSummaryPlural || '{count} Stamps Collected')
    ).replace('{count}', String(unlockedCount));

    const getStampCopy = (id) => messages.stampsItems?.[id] || enMessages.stampsItems?.[id] || {};

    return (
        <section id="stamps-view" className="stamps-view" aria-label={messages.stampsTitle || 'Stamp Book'} data-testid="stamps-view">
            <header className="stamps-header__navbar f7-section-navbar navbar">
                <div className="navbar-bg" />
                <div className="navbar-inner">
                    <h1 className="stamps-header__title title">{messages.stampsTitle || 'Stamp Book'}</h1>
                </div>
            </header>
            <div className="stamps-summary-card">
                    <div className="stamps-summary-badge" aria-hidden="true">
                        <span className="stamps-summary-count">{unlockedCount}</span>
                    </div>
                <div className="stamps-summary-text">
                    <div className="stamps-summary-title" data-testid="stamps-discovered-total">
                        {summaryTitle}
                    </div>
                    <p className="stamps-summary-subtitle">
                        {messages.stampsSummarySubtitle || 'Every special puzzle leaves a lasting impression in your book.'}
                    </p>
                </div>
            </div>

            <div className="stamps-sections">
                {unlockedByCategory.map(({ category, items }, idx) => (
                    <StampSection
                        key={category}
                        title={messages.stampsCategories?.[category] || enMessages.stampsCategories?.[category] || category}
                        description={messages.stampsCategoryDescs?.[category] || enMessages.stampsCategoryDescs?.[category] || ''}
                        iconKey={category}
                        defaultOpen={idx === 0}
                        onToggle={(isOpen) => handleSectionToggle(category, isOpen)}
                        testId={`stamps-section-${category}`}
                    >
                        <div className="stamps-list">
                            {items.map((def) => {
                                const record = unlocked[def.id];
                                const copy = getStampCopy(def.id);
                                const dateStr = formatStampDate(record?.unlockedAt, language);
                                const dateLabel = dateStr
                                    ? (messages.stampUnlockedOn || 'Pressed on {date}').replace('{date}', dateStr)
                                    : '';

                                return (
                                    <React.Fragment key={def.id}>
                                        <button
                                            type="button"
                                            className={`stamp-card stamp-card--unlocked${def.hero ? ' stamp-card--hero' : ''}${fadedStampId === def.id ? ' stamp-card--ink-faded' : ''}`}
                                            data-testid={`stamp-card-${def.id}`}
                                            onClick={() => handleReplayClick(def.id)}
                                        >
                                            <StampEmblem
                                                icon={def.icon}
                                                shape={def.shape}
                                                inkTone={def.inkTone}
                                                size="md"
                                            />
                                            <span className="stamp-card__body">
                                                <span className="stamp-card__title">{copy.title || def.id}</span>
                                                <span className="stamp-card__desc">{copy.desc || ''}</span>
                                                <span className="stamp-card__meta">
                                                    {dateLabel && <span>{dateLabel}</span>}
                                                    <span className="stamp-card__replay">
                                                        {messages.stampReplayHint || 'Replay'} <span aria-hidden="true">›</span>
                                                    </span>
                                                </span>
                                            </span>
                                        </button>
                                        {def.hero && unlocked.settings_cat && !unlocked.paw_print && onPawPrint && (
                                            <button type="button" className="ee-paw-trigger ee-paw-trigger--ink" aria-label={messages.pawPrintLabel} onClick={onPawPrint}>🐾</button>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </div>
                    </StampSection>
                ))}

                {visibleLocked.length > 0 && (
                    <StampSection
                        title={messages.stampsOpenSectionTitle || 'Open Stamps'}
                        description={messages.stampsOpenSectionDesc || 'Goals waiting for your next impression.'}
                        iconKey="open"
                        onToggle={(isOpen) => handleSectionToggle('open', isOpen)}
                        testId="stamps-section-open"
                    >
                        <div className="stamps-list">
                            {visibleLocked.map((def) => {
                                const copy = getStampCopy(def.id);
                                return (
                                    <div
                                        key={def.id}
                                        className="stamp-card stamp-card--locked"
                                        data-testid={`stamp-locked-${def.id}`}
                                    >
                                        <StampEmblem
                                            icon={def.icon}
                                            shape={def.shape}
                                            inkTone={def.inkTone}
                                            locked
                                            size="md"
                                        />
                                        <div className="stamp-card__body">
                                            <div className="stamp-card__title">{copy.title || def.id}</div>
                                            <p className="stamp-card__desc">{copy.criteria || copy.desc || ''}</p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </StampSection>
                )}

                {hiddenLocked.length > 0 && (
                    <StampSection
                        title={messages.stampsHiddenSectionTitle || 'Hidden Stamps'}
                        description={messages.stampsHiddenSectionDesc || 'Secret impressions waiting to be stumbled upon.'}
                        iconKey="hidden"
                        onToggle={(isOpen) => handleSectionToggle('hidden', isOpen)}
                        testId="stamps-section-hidden"
                    >
                        <div className="stamps-hidden-grid">
                            {hiddenLocked.map((def) => {
                                if (def.id === 'crooked_stamp') {
                                    return (
                                        <CrookedStampMysteryCard
                                            key={def.id}
                                            onDiscover={onDiscoverCrookedStamp}
                                            messages={messages}
                                        />
                                    );
                                }
                                const copy = getStampCopy(def.id);
                                const subtitle = def.hasHint && copy.hint
                                    ? copy.hint
                                    : (messages.stampHiddenSubtitle || 'A quiet secret waiting in the grid.');
                                return (
                                    <div
                                        key={def.id}
                                        className={`stamp-card stamp-card--hidden${def.hasHint ? ' stamp-card--has-hint' : ''}`}
                                        data-testid={`stamp-hidden-${def.id}`}
                                    >
                                        <span className="stamp-mystery-emblem" aria-hidden="true">?</span>
                                        <div className="stamp-card__body">
                                            <div className="stamp-card__title stamp-card__title--mystery">
                                                <span aria-hidden="true">{messages.stampHiddenTitle || '???'}</span>
                                                <span className="sr-only">{messages.stampHiddenAria || 'Hidden stamp'}</span>
                                            </div>
                                            <p className="stamp-card__desc stamp-card__desc--mystery">{subtitle}</p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </StampSection>
                )}
            </div>
            {allSectionsOpen && !unlocked.fine_print && onFinePrint && (
                <button
                    type="button"
                    className="stamps-fine-print"
                    data-testid="stamp-fine-print-trigger"
                    onClick={onFinePrint}
                >
                    {messages.stampFinePrintText || 'You really scrolled all the way to the very bottom.'}
                </button>
            )}
        </section>
    );
}
