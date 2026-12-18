import { useEffect, useRef } from 'react';

const TOUCH_PULL_RATIO = 0.14;
const WHEEL_OVERSCROLL_THRESHOLD = 280;
const WHEEL_RESET_MS = 650;

function findScrollContainer(node) {
    let el = node;
    while (el && el !== document.body && el !== document.documentElement) {
        const style = window.getComputedStyle(el);
        const overflowY = style.overflowY;
        if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2) {
            return el;
        }
        el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement;
}

function getRemainingScroll(container) {
    if (!container) return 0;
    return Math.max(0, container.scrollHeight - container.clientHeight - container.scrollTop);
}

/**
 * Detects intentional overscroll past the bottom of a scrollable panel
 * (both touch pull-up and mouse wheel at bottom) to trigger the Settings Cat Easter Egg.
 */
export function useOverscrollEasterEgg({ active, containerRef, onTrigger }) {
    const onTriggerRef = useRef(onTrigger);
    onTriggerRef.current = onTrigger;

    useEffect(() => {
        if (!active || !containerRef?.current) return undefined;
        const target = containerRef.current;
        const scrollEl = findScrollContainer(target);

        let touchStart = null;
        let wheelAccum = 0;
        let wheelTimer = null;
        let keyboardPresses = 0;

        const handleTouchStart = (event) => {
            if (event.touches.length !== 1) return;
            const touch = event.touches[0];
            touchStart = {
                x: touch.clientX,
                y: touch.clientY,
                remaining: getRemainingScroll(scrollEl),
            };
        };

        const handleTouchMove = (event) => {
            if (!touchStart || event.touches.length !== 1) return;
            const touch = event.touches[0];
            const vertical = touchStart.y - touch.clientY;
            const horizontal = Math.abs(touch.clientX - touchStart.x);
            const overscroll = vertical - touchStart.remaining;
            const threshold = Math.max(70, (window.innerHeight || 700) * TOUCH_PULL_RATIO);
            if (vertical > horizontal && overscroll > threshold) {
                touchStart = null;
                onTriggerRef.current?.();
            }
        };

        const handleTouchEnd = () => {
            touchStart = null;
        };

        const handleWheel = (event) => {
            if (event.deltaY <= 0) {
                wheelAccum = 0;
                return;
            }
            if (getRemainingScroll(scrollEl) > 4) {
                wheelAccum = 0;
                return;
            }
            wheelAccum += event.deltaY;
            clearTimeout(wheelTimer);
            wheelTimer = setTimeout(() => {
                wheelAccum = 0;
            }, WHEEL_RESET_MS);
            if (wheelAccum >= WHEEL_OVERSCROLL_THRESHOLD) {
                wheelAccum = 0;
                clearTimeout(wheelTimer);
                onTriggerRef.current?.();
            }
        };

        const handleKeyDown = (event) => {
            if (event.key !== 'End' && event.key !== 'PageDown') {
                keyboardPresses = 0;
                return;
            }
            if (getRemainingScroll(scrollEl) > 4) {
                keyboardPresses = 0;
                return;
            }
            keyboardPresses += 1;
            if (keyboardPresses >= 3) {
                keyboardPresses = 0;
                onTriggerRef.current?.();
            }
        };

        target.addEventListener('keydown', handleKeyDown);
        target.addEventListener('touchstart', handleTouchStart, { passive: true });
        target.addEventListener('touchmove', handleTouchMove, { passive: true });
        target.addEventListener('touchend', handleTouchEnd, { passive: true });
        target.addEventListener('wheel', handleWheel, { passive: true });

        return () => {
            clearTimeout(wheelTimer);
            target.removeEventListener('keydown', handleKeyDown);
            target.removeEventListener('touchstart', handleTouchStart);
            target.removeEventListener('touchmove', handleTouchMove);
            target.removeEventListener('touchend', handleTouchEnd);
            target.removeEventListener('wheel', handleWheel);
        };
    }, [active, containerRef]);
}
