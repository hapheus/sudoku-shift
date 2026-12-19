import { describe, expect, it, vi } from 'vitest';
import { parseGameDeepLink } from '../src/utils/app-routing.js';
import { registerAppDeepLinkListener } from '../src/services/deep-links.js';

describe('Deep-link URL parsing and Capacitor App routing', () => {
    it('parses valid Universal Link / App Link URLs with and without query params', () => {
        expect(parseGameDeepLink('https://sudoku.fraha.dev/games/abc12345')).toEqual({
            gameId: 'abc12345',
            watch: false,
        });
        expect(parseGameDeepLink('https://sudoku.fraha.dev/games/abc_123-45/?watch=1&utm_source=whatsapp')).toEqual({
            gameId: 'abc_123-45',
            watch: true,
        });
        expect(parseGameDeepLink('https://sudoku.fraha.dev/games/room-987654?ref=sms')).toEqual({
            gameId: 'room-987654',
            watch: false,
        });
        expect(parseGameDeepLink('https://sudoku.fraha.dev/?game=room-987654')).toEqual({
            gameId: 'room-987654',
            watch: false,
        });
        expect(parseGameDeepLink('http://localhost:8000/games/local-room-1')).toEqual({
            gameId: 'local-room-1',
            watch: false,
        });
        expect(parseGameDeepLink('sudoku://games/sim-room-123')).toEqual({
            gameId: 'sim-room-123',
            watch: false,
        });
    });

    it('flags malformed /games/* deep links as invalidGameLink and ignores unrelated hosts/paths', () => {
        expect(parseGameDeepLink('https://sudoku.fraha.dev/games/!bad!')).toEqual({
            gameId: null,
            watch: false,
            invalidGameLink: true,
        });
        expect(parseGameDeepLink('https://sudoku.fraha.dev/')).toBeNull();
        expect(parseGameDeepLink('https://evil.example/games/abc12345')).toBeNull();
        expect(parseGameDeepLink('not-a-url')).toBeNull();
    });

    it('handles cold-start getLaunchUrl and warm-start appUrlOpen events and cleans up listener', async () => {
        const listeners = [];
        const remove = vi.fn();
        const mockAppPlugin = {
            getLaunchUrl: vi.fn(async () => ({ url: 'https://sudoku.fraha.dev/games/cold-start-1' })),
            addListener: vi.fn(async (eventName, cb) => {
                listeners.push({ eventName, cb });
                return { remove };
            }),
        };

        const received = [];
        const cleanup = registerAppDeepLinkListener((url) => received.push(url), {
            appPlugin: mockAppPlugin,
            forceNative: true,
        });

        await Promise.resolve();
        await Promise.resolve();

        expect(received).toEqual(['https://sudoku.fraha.dev/games/cold-start-1']);
        expect(listeners).toHaveLength(1);
        expect(listeners[0].eventName).toBe('appUrlOpen');

        listeners[0].cb({ url: 'https://sudoku.fraha.dev/games/warm-start-2?watch=1' });
        expect(received).toEqual([
            'https://sudoku.fraha.dev/games/cold-start-1',
            'https://sudoku.fraha.dev/games/warm-start-2?watch=1',
        ]);

        cleanup();
        await Promise.resolve();
        expect(remove).toHaveBeenCalledTimes(1);
    });
});
