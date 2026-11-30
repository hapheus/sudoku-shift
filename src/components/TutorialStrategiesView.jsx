import React, { useMemo, useState } from 'react';
import { SOLVING_STRATEGIES, STRATEGY_TIERS } from '../domain/tutorial-strategies.js';
import enMessages from '../locales/en.json';
import { IconArrowLeft, IconArrowRight, IconChevronRight } from './AppIcons.jsx';
import { TutorialBoard } from './TutorialBoard.jsx';

const TIER_LABEL_KEYS = {
    tier1: 'tutorialStratTier1',
    tier2: 'tutorialStratTier2',
    tier3: 'tutorialStratTier3',
};

function handleTierKeyDown(event, activeTier, onSelectTier) {
    const idx = STRATEGY_TIERS.indexOf(activeTier);
    if (idx === -1) return;
    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % STRATEGY_TIERS.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + STRATEGY_TIERS.length) % STRATEGY_TIERS.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = STRATEGY_TIERS.length - 1;
    if (nextIdx < 0) return;
    event.preventDefault();
    onSelectTier(STRATEGY_TIERS[nextIdx]);
    const tabs = event.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
    tabs?.[nextIdx]?.focus();
}

function buildStrategyBoardState(boardSpec, applied) {
    const cells = Array.from({ length: 81 }, (_, idx) => boardSpec.givens?.[idx] || 0);
    if (applied && boardSpec.placeDigit) {
        for (const [idxStr, digit] of Object.entries(boardSpec.placeDigit)) {
            cells[Number(idxStr)] = digit;
        }
    }

    const primarySet = new Set(boardSpec.primary || []);
    const secondarySet = new Set(boardSpec.secondary || []);
    const focusSet = new Set(boardSpec.focus || []);
    const shadedSet = new Set(boardSpec.shaded || []);
    const placedSet = new Set(Object.keys(boardSpec.placeDigit || {}).map(Number));

    const getCellProps = (idx, _row, _col, val) => {
        const rawNotes = boardSpec.notes?.[idx];
        const rawElim = boardSpec.elimNotes?.[idx];
        const rawKeep = boardSpec.keepNotes?.[idx];
        const elimSet = rawElim ? new Set(rawElim) : null;
        const keepSet = rawKeep ? new Set(rawKeep) : null;

        let visibleNotes = null;
        if (val === 0 && rawNotes) {
            const filtered = applied && elimSet
                ? rawNotes.filter((d) => !elimSet.has(d))
                : rawNotes;
            visibleNotes = new Set(filtered);
        }

        let cls = '';
        if (applied && placedSet.has(idx)) {
            cls = 'tut-cell--user tut-cell--solved';
        } else if (focusSet.has(idx)) {
            cls = val > 0 ? 'tut-cell--source-digit' : 'tut-cell--target';
        } else if (primarySet.has(idx)) {
            cls = 'tut-cell--unit-focus';
        } else if (secondarySet.has(idx)) {
            cls = 'tut-cell--strategy-link';
        } else if (shadedSet.has(idx)) {
            cls = val > 0 ? 'tut-cell--given tut-cell--peer' : 'tut-cell--peer';
        } else if (val > 0) {
            cls = 'tut-cell--given';
        }

        return {
            cls,
            notes: visibleNotes,
            keepNotes: keepSet,
            elimNotes: applied ? null : elimSet,
        };
    };

    return { cells, getCellProps };
}

function buildLegendItems(board, messages) {
    const items = [];
    if (board.primary?.length) {
        items.push({ key: 'primary', dot: 'tut-legend-dot--user', label: messages.tutorialStratLegendPattern });
    }
    if (board.focus?.length) {
        items.push({ key: 'focus', dot: 'tut-legend-dot--hint', label: messages.tutorialStratLegendFocus });
    }
    if (board.secondary?.length) {
        items.push({ key: 'secondary', dot: 'tut-legend-dot--link', label: messages.tutorialStratLegendLink });
    }
    const hasPlacement = Boolean(board.placeDigit && Object.keys(board.placeDigit).length > 0);
    if (hasPlacement) {
        items.push({ key: 'solved', dot: 'tut-legend-dot--solved', label: messages.tutorialStratLegendSolved });
    } else if (board.elimNotes && Object.keys(board.elimNotes).length > 0) {
        items.push({ key: 'elim', dot: 'tut-legend-dot--elim', label: messages.tutorialStratLegendElim });
    }
    return items;
}

function StrategyDetail({ strategy, messages, onSelectStrategy }) {
    const [applied, setApplied] = useState(false);
    const { cells, getCellProps } = useMemo(
        () => buildStrategyBoardState(strategy.board, applied),
        [strategy, applied],
    );
    const legendItems = useMemo(
        () => buildLegendItems(strategy.board, messages),
        [strategy, messages],
    );

    const tierStrategies = SOLVING_STRATEGIES.filter((item) => item.tier === strategy.tier);
    const currentIdx = tierStrategies.findIndex((item) => item.id === strategy.id);
    const prevStrategy = currentIdx > 0 ? tierStrategies[currentIdx - 1] : null;
    const nextStrategy = currentIdx >= 0 && currentIdx < tierStrategies.length - 1
        ? tierStrategies[currentIdx + 1]
        : null;

    const selectAdjacent = (target) => {
        setApplied(false);
        onSelectStrategy(target.id);
    };

    return (
        <div className="tut-strategy-detail">
            <div className="tut-strategy-detail__meta">
                <span className="tut-tier-pill">{messages[TIER_LABEL_KEYS[strategy.tier]]}</span>
                <code className="tut-strategy-card__pattern">{strategy.pattern}</code>
            </div>

            <div className="tut-legend-strip">
                {legendItems.map((item) => (
                    <span key={item.key} className="tut-legend-pill">
                        <span className={`tut-legend-dot ${item.dot}`} />
                        {item.label}
                    </span>
                ))}
            </div>

            <TutorialBoard
                size={9}
                cells={cells}
                getCellProps={getCellProps}
                ariaLabel={messages[`strat_${strategy.id}_title`]}
            />

            <div
                className="segmented segmented-strong tut-segmented tut-segmented--2"
                role="group"
                aria-label={messages.tutorialStratExampleLabel}
            >
                <button
                    type="button"
                    id="tut-strat-before-btn"
                    className={`button tut-segmented__btn${!applied ? ' button-active tut-segmented__btn--active' : ''}`}
                    aria-pressed={!applied}
                    onClick={() => setApplied(false)}
                >
                    {messages.tutorialStratBefore}
                </button>
                <button
                    type="button"
                    id="tut-strat-after-btn"
                    className={`button tut-segmented__btn${applied ? ' button-active tut-segmented__btn--active' : ''}`}
                    aria-pressed={applied}
                    onClick={() => setApplied(true)}
                >
                    {messages.tutorialStratAfter}
                </button>
            </div>

            <div className="tut-tip-list">
                <div className="tut-tip-card">
                    <div className="tut-tip-card__title">{messages.tutorialStratRuleLabel}</div>
                    <p className="tut-tip-card__body">{messages[`strat_${strategy.id}_body`]}</p>
                </div>
                <div className="tut-tip-card">
                    <div className="tut-tip-card__title">{messages.tutorialStratExampleLabel}</div>
                    <p className="tut-tip-card__body">{messages[`strat_${strategy.id}_example`]}</p>
                </div>
            </div>

            <div className="tut-step-footer">
                <button
                    type="button"
                    className="btn-secondary tut-step-footer__back"
                    disabled={!prevStrategy}
                    onClick={() => prevStrategy && selectAdjacent(prevStrategy)}
                >
                    <IconArrowLeft className="tutorial-icon tutorial-icon--sm" />
                    <span>{messages.tutorialStratPrev}</span>
                </button>
                <button
                    type="button"
                    className="btn-secondary tut-step-footer__back"
                    disabled={!nextStrategy}
                    onClick={() => nextStrategy && selectAdjacent(nextStrategy)}
                >
                    <span>{messages.tutorialStratNext}</span>
                    <IconArrowRight className="tutorial-icon tutorial-icon--sm" />
                </button>
            </div>
        </div>
    );
}

export function TutorialStrategiesView({
    selectedStrategyId = null,
    onSelectStrategy = () => {},
    messages = enMessages,
}) {
    const [activeTier, setActiveTier] = useState('tier1');

    const selectedStrategy = selectedStrategyId
        ? SOLVING_STRATEGIES.find((item) => item.id === selectedStrategyId) || null
        : null;

    if (selectedStrategy) {
        return (
            <StrategyDetail
                key={selectedStrategy.id}
                strategy={selectedStrategy}
                messages={messages}
                onSelectStrategy={onSelectStrategy}
            />
        );
    }

    const visibleStrategies = SOLVING_STRATEGIES.filter((item) => item.tier === activeTier);

    return (
        <div className="tut-strategies">
            <p className="tut-step-copy">{messages.tutorialStratIntro}</p>

            <div
                className="segmented segmented-strong tut-segmented tut-segmented--3"
                role="tablist"
                aria-label={messages.tutorialStratTierFilterLabel}
            >
                {STRATEGY_TIERS.map((tier) => {
                    const active = tier === activeTier;
                    return (
                        <button
                            key={tier}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            tabIndex={active ? 0 : -1}
                            className={`button tut-segmented__btn${active ? ' button-active tut-segmented__btn--active' : ''}`}
                            onClick={() => setActiveTier(tier)}
                            onKeyDown={(e) => handleTierKeyDown(e, activeTier, setActiveTier)}
                        >
                            {messages[TIER_LABEL_KEYS[tier]]}
                        </button>
                    );
                })}
            </div>

            <div className="tut-tip-list" role="tabpanel">
                {visibleStrategies.map((strategy) => (
                    <button
                        key={strategy.id}
                        type="button"
                        className="tut-strategy-card tut-strategy-card--btn"
                        data-strategy-id={strategy.id}
                        onClick={() => onSelectStrategy(strategy.id)}
                    >
                        <div className="tut-strategy-card__head">
                            <span className="tut-tip-card__title">
                                {messages[`strat_${strategy.id}_title`]}
                            </span>
                            <span className="tut-strategy-card__right">
                                <code className="tut-strategy-card__pattern">{strategy.pattern}</code>
                                <IconChevronRight className="tutorial-icon tutorial-icon--sm" />
                            </span>
                        </div>
                        <p className="tut-tip-card__body">
                            {messages[`strat_${strategy.id}_body`]}
                        </p>
                    </button>
                ))}
            </div>
        </div>
    );
}
