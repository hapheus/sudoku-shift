import { isNativeCapacitorApp } from '../utils/app-routing.js';

/**
 * Subscribes to Capacitor App Universal Links / App Links (cold start via getLaunchUrl
 * and warm start via appUrlOpen). Returns a cleanup function.
 */
export function registerAppDeepLinkListener(
    onDeepLink,
    { appPlugin = null, forceNative = false } = {},
) {
    if (typeof onDeepLink !== 'function') return () => {};
    if (!forceNative && !isNativeCapacitorApp()) return () => {};

    let disposed = false;
    let listenerHandle = null;

    const attach = async () => {
        let plugin = appPlugin;
        if (!plugin) {
            try {
                const mod = await import('@capacitor/app');
                plugin = mod.App;
            } catch {
                return;
            }
        }
        if (disposed || !plugin) return;

        try {
            const launch = await plugin.getLaunchUrl?.();
            if (!disposed && launch?.url) {
                onDeepLink(launch.url);
            }
        } catch {
            // Ignore launch URL lookup errors on unsupported runtimes
        }

        if (disposed) return;

        try {
            const handle = await plugin.addListener?.('appUrlOpen', (event) => {
                if (!disposed && event?.url) {
                    onDeepLink(event.url);
                }
            });
            if (disposed) {
                handle?.remove?.();
            } else {
                listenerHandle = handle || null;
            }
        } catch {
            // Ignore listener errors on unsupported runtimes
        }
    };

    attach();

    return () => {
        disposed = true;
        if (listenerHandle) {
            listenerHandle.remove?.();
            listenerHandle = null;
        }
    };
}
