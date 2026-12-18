import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import enMessages from '../locales/en.json';
import { STAMP_BY_ID } from '../domain/stamps.js';
import { StampEmblem } from './StampArtwork.jsx';

export function StampCelebration({
    celebration,
    onDismiss,
    messages = enMessages,
}) {
    const closeBtnRef = useRef(null);

    useEffect(() => {
        if (!celebration) return undefined;
        closeBtnRef.current?.focus();
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onDismiss();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [celebration, onDismiss]);

    if (!celebration) return null;
    const def = STAMP_BY_ID[celebration.id];
    if (!def) return null;

    const copy = messages.stampsItems?.[def.id] || enMessages.stampsItems?.[def.id] || {};
    const title = copy.title || def.id;
    const desc = copy.desc || '';
    const eyebrow = celebration.isReplay
        ? (messages.stampReplayEyebrow || 'From Your Stamp Book')
        : (messages.stampUnlockedEyebrow || 'New Stamp Pressed');

    return (
        <div
            className="stamp-celebration-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onDismiss();
            }}
        >
            <div
                className={`stamp-celebration-card stamp-celebration-card--${def.inkTone}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="stamp-celebration-title"
                data-testid="stamp-celebration-dialog"
            >
                <p className="stamp-celebration-eyebrow">{eyebrow}</p>

                <div className="stamp-celebration-stage" aria-hidden="true">
                    <span className="stamp-celebration-ink-ring" />
                    <div className="stamp-celebration-press">
                        <StampEmblem
                            icon={def.icon}
                            shape={def.shape}
                            inkTone={def.inkTone}
                            size="lg"
                        />
                    </div>
                </div>

                <h2 id="stamp-celebration-title" className="stamp-celebration-title">
                    {title}
                </h2>
                {desc && <p className="stamp-celebration-desc">{desc}</p>}

                {celebration.unlocksTab && (
                    <p className="stamp-celebration-unlock-note" data-testid="stamp-tab-unlock-note">
                        {messages.stampBookUnlockedNote || 'Your Stamp Book is now open in the bottom bar.'}
                    </p>
                )}

                <button
                    ref={closeBtnRef}
                    type="button"
                    className="button button-fill stamp-celebration-btn"
                    onClick={onDismiss}
                >
                    {celebration.unlocksTab
                        ? (messages.stampOpenBookCta || 'Wonderful')
                        : (messages.stampContinueCta || 'Continue')}
                </button>
            </div>
        </div>
    );
}

/**
 * Dramatic ink-comet swoop and starburst impact arcing from screen center
 * into the newly unlocked Stamps navigation tab.
 */
export function StampTabRevealEffect({ active }) {
    if (!active) return null;

    const effect = (
        <div
            className="stamp-tab-reveal-stage"
            data-testid="stamps-tab-reveal-effect"
            aria-hidden="true"
        >
            <div className="stamp-tab-reveal-comet" />
            <div className="stamp-tab-reveal-burst">
                <span className="stamp-tab-reveal-ray is-r1" />
                <span className="stamp-tab-reveal-ray is-r2" />
                <span className="stamp-tab-reveal-ray is-r3" />
                <span className="stamp-tab-reveal-ray is-r4" />
                <span className="stamp-tab-reveal-ray is-r5" />
                <span className="stamp-tab-reveal-ray is-r6" />
            </div>
        </div>
    );

    if (typeof document === 'undefined') return effect;
    return createPortal(effect, document.body);
}
