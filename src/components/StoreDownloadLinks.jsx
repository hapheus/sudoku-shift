import React from 'react';
import { APP_STORE_URL, getPlayStoreUrl } from '../utils/app-routing.js';

const APPLE_LOGO_PATH = 'M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z';
const PLAY_STORE_LOGO_PATH = 'M3.609 1.814L13.792 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.34V3.154c0-.517.224-.998.609-1.34zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198l2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658L16.8 8.99l-2.302 2.302-8.634-8.634z';

function openExternalStoreUrl(url) {
    try {
        window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
        // Ignore: never navigate the live game tab away.
    }
}

export function StoreDownloadLinks({
    className = 'store-links',
    linkClassName = '',
    appStoreId = undefined,
    playStoreId = undefined,
    appStoreTestId = undefined,
    playStoreTestId = undefined,
    primaryStore = 'ios',
    messages = {},
}) {
    const playStoreUrl = getPlayStoreUrl();
    const baseClass = 'app-store-link button button-outline button-round';
    const linkClass = (store) => [
        baseClass,
        linkClassName,
        primaryStore === store ? 'app-store-link--primary' : '',
    ].filter(Boolean).join(' ');
    const links = [
        {
            store: 'ios',
            id: appStoreId,
            testId: appStoreTestId,
            href: APP_STORE_URL,
            label: messages.appStoreLinkLabel || 'App Store for iPhone and iPad',
            path: APPLE_LOGO_PATH,
        },
        {
            store: 'android',
            id: playStoreId,
            testId: playStoreTestId,
            href: playStoreUrl,
            label: messages.playStoreLinkLabel || 'Android Play Store',
            path: PLAY_STORE_LOGO_PATH,
        },
    ];
    if (primaryStore === 'android') links.reverse();

    return (
        <div className={className}>
            {links.map((link) => (
                <a
                    key={link.store}
                    id={link.id}
                    data-testid={link.testId}
                    data-store={link.store}
                    className={linkClass(link.store)}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                        event.preventDefault();
                        openExternalStoreUrl(link.href);
                    }}
                >
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d={link.path} />
                    </svg>
                    <span>{link.label}</span>
                </a>
            ))}
        </div>
    );
}
