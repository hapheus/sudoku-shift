import { useEffect, useRef } from 'react';

export function useStampDialogFocus(active, onClose) {
    const closeRef = useRef(null);
    useEffect(() => {
        if (!active) return undefined;
        const opener = document.activeElement;
        closeRef.current?.focus();
        const handleKey = (event) => {
            if (event.key === 'Escape' || event.key === 'Tab') {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (event.key === 'Escape') onClose();
                else closeRef.current?.focus();
            }
        };
        document.addEventListener('keydown', handleKey, true);
        return () => {
            document.removeEventListener('keydown', handleKey, true);
            if (opener?.isConnected) opener.focus();
        };
    }, [active, onClose]);
    return closeRef;
}
