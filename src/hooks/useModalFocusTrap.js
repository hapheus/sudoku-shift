import { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not(:disabled)',
    'input:not(:disabled)',
    'select:not(:disabled)',
    'textarea:not(:disabled)',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Shared Escape-to-close, Tab/Shift+Tab focus trap, and focus-restoration hook for modal dialogs.
 */
export function useModalFocusTrap({
    isOpen,
    containerRef,
    initialFocusRef = null,
    returnFocusRef = null,
    selectInitialFocus = false,
    trapTab = true,
    onClose,
}) {
    useEffect(() => {
        if (!isOpen) return undefined;

        const target = returnFocusRef?.current;
        const opener = target?.isConnected ? target : document.activeElement;
        initialFocusRef?.current?.focus?.();
        if (selectInitialFocus) {
            initialFocusRef?.current?.select?.();
        }

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose?.();
                return;
            }
            if (!trapTab || event.key !== 'Tab') return;
            const focusables = containerRef.current?.querySelectorAll(FOCUSABLE_SELECTOR);
            if (!focusables?.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const boundary = event.shiftKey ? first : last;
            if (document.activeElement === boundary || !containerRef.current.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            if (opener?.isConnected && typeof opener.focus === 'function') {
                opener.focus();
            }
        };
    }, [containerRef, initialFocusRef, isOpen, onClose, returnFocusRef, selectInitialFocus, trapTab]);
}
