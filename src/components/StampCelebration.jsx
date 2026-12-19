import React, { useLayoutEffect, useState } from 'react';
import { useStampDialogFocus } from '../hooks/useStampDialogFocus.js';
import { createPortal } from 'react-dom';
import enMessages from '../locales/en.json';
import { STAMP_BY_ID } from '../domain/stamps.js';
import { StampEmblem } from './StampArtwork.jsx';

const STAMPS_TAB_SELECTOR = '[data-nav-tab="stamps"], #nav-stamps';

/**
 * Compute dynamic CSS custom properties that aim the comet and starburst
 * directly at the center of the rendered Stamps navigation tab.
 * Falls back gracefully when the element is absent or unmeasured.
 */
export function resolveStampTabRevealVars(targetEl, viewport) {
    const vw = Number.isFinite(viewport?.width) && viewport.width > 0 ? viewport.width : 390;
    const vh = Number.isFinite(viewport?.height) && viewport.height > 0 ? viewport.height : 844;
    const rect = targetEl?.getBoundingClientRect?.();
    const hasRect = Boolean(rect && rect.width > 0 && rect.height > 0);

    const targetX = hasRect ? rect.left + rect.width / 2 : vw * 0.625;
    const targetY = hasRect ? rect.top + rect.height / 2 : Math.max(0, vh - 36);
    const deltaX = targetX - vw / 2;
    const deltaY = targetY - vh / 2;
    const midX = deltaX * 0.25;
    const midY = deltaY * 0.25 - 24;

    return {
        '--reveal-target-x': `${targetX}px`,
        '--reveal-target-y': `${targetY}px`,
        '--reveal-delta-x': `${deltaX}px`,
        '--reveal-delta-y': `${deltaY}px`,
        '--reveal-mid-x': `${midX}px`,
        '--reveal-mid-y': `${midY}px`,
    };
}

export function StampCelebration({
    celebration,
    onDismiss,
    messages = enMessages,
}) {
    const closeBtnRef = useStampDialogFocus(celebration, onDismiss);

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
                        {messages.stampBookUnlockedNote || 'You can now find your Stamp Book in the navigation bar.'}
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
    const [targetVars, setTargetVars] = useState(null);

    useLayoutEffect(() => {
        if (!active || typeof document === 'undefined' || typeof window === 'undefined') {
            return undefined;
        }
        const measure = () => {
            const targetEl = document.querySelector(STAMPS_TAB_SELECTOR);
            setTargetVars(resolveStampTabRevealVars(targetEl, {
                width: window.innerWidth,
                height: window.innerHeight,
            }));
        };
        measure();
        window.addEventListener('resize', measure);
        window.addEventListener('orientationchange', measure);
        return () => {
            window.removeEventListener('resize', measure);
            window.removeEventListener('orientationchange', measure);
        };
    }, [active]);

    if (!active) return null;

    const effect = (
        <div
            className="stamp-tab-reveal-stage"
            data-testid="stamps-tab-reveal-effect"
            style={targetVars || undefined}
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
