import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HINT_USED_EVENT } from '../src/domain/game-contributions.js';
import { hydrateGameState } from '../src/domain/sudoku-engine.js';
import {
    createSenderIdentityGuard,
    validateIncomingGameMessage,
    validateLobbyUpdateMessage,
    validatePresenceAnnounce,
} from '../src/services/message-security.js';
import {
    buildProtocolMetadata,
    checkProtocolCompatibility,
    detectClientPlatform,
    negotiateFeatures,
} from '../src/services/multiplayer-protocol.js';
import {
    clearOnlineGameSnapshot,
    clearParticipantSession,
    clearSoloGameSnapshot,
    loadOnlineGameSnapshot,
    loadParticipantSession,
    loadSoloGameSnapshot,
    saveOnlineGameSnapshot,
    saveParticipantSession,
    saveSoloGameSnapshot,
} from '../src/services/online-state-storage.js';
import {
    buildWsUrl,
    enforceSecureWsUrl,
    generateEventId,
    generateGameId,
    getOrCreateClientId,
    isValidGameId,
} from '../src/services/ws-config.js';

const board = (cells) => ({ board: Array(cells).fill(0), givens: Array(cells).fill(false) });

beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    delete window.__APP_CONFIG__;
    delete window.Capacitor;
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('online state storage', () => {
    const miniGame = () => hydrateGameState({
        variant: '2x3',
        board: [1, 2, ...Array(34).fill(0)],
        givens: [true, ...Array(35).fill(false)],
        elapsedSeconds: 42,
    });

    it('remembers the participant role per room for the current tab only', () => {
        saveParticipantSession('room-aaaa', 'host');
        saveParticipantSession('room-bbbb', 'guest');

        expect(loadParticipantSession('room-aaaa')).toEqual({ role: 'host' });
        expect(loadParticipantSession('room-bbbb')).toEqual({ role: 'guest' });
        expect(loadParticipantSession('room-cccc')).toBeNull();
        expect(localStorage).toHaveLength(0);

        clearParticipantSession('room-aaaa');
        expect(loadParticipantSession('room-aaaa')).toBeNull();
        expect(loadParticipantSession('room-bbbb')).toEqual({ role: 'guest' });
    });

    it.each(['spectator', 'admin', ''])('does not restore the non-player role %j', (role) => {
        saveParticipantSession('room-aaaa', role);
        expect(loadParticipantSession('room-aaaa')).toBeNull();
    });

    it('ignores participant and snapshot operations without a room ID', () => {
        saveParticipantSession('', 'host');
        saveOnlineGameSnapshot(null, miniGame());
        saveOnlineGameSnapshot('room-aaaa', null);
        expect(sessionStorage).toHaveLength(0);

        saveParticipantSession('room-aaaa', 'host');
        saveOnlineGameSnapshot('room-aaaa', miniGame());
        clearParticipantSession(undefined);
        clearOnlineGameSnapshot('');
        expect(loadParticipantSession(null)).toBeNull();
        expect(loadOnlineGameSnapshot(undefined)).toBeNull();
        expect(loadParticipantSession('room-aaaa')).toEqual({ role: 'host' });
        expect(loadOnlineGameSnapshot('room-aaaa')).not.toBeNull();
    });

    it('round-trips an online snapshot with its rematch request and board background', () => {
        saveOnlineGameSnapshot('room-aaaa', miniGame(), 'guest', 'forest-01');
        saveOnlineGameSnapshot('room-bbbb', miniGame(), null, 17);

        const restored = loadOnlineGameSnapshot('room-aaaa');
        expect(restored.rematchRequestedBy).toBe('guest');
        expect(restored.boardBackgroundId).toBe('forest-01');
        expect(restored.gameState).toMatchObject({
            variant: '2x3', totalCells: 36, filledCount: 2, elapsedSeconds: 42, status: 'in_progress',
        });
        expect(restored.gameState.board.slice(0, 3)).toEqual([1, 2, 0]);
        expect(restored.gameState.givens.slice(0, 2)).toEqual([true, false]);

        expect(loadOnlineGameSnapshot('room-bbbb')).toMatchObject({ rematchRequestedBy: null, boardBackgroundId: null });
        expect(loadOnlineGameSnapshot('room-cccc')).toBeNull();
        expect(localStorage).toHaveLength(0);

        clearOnlineGameSnapshot('room-aaaa');
        expect(loadOnlineGameSnapshot('room-aaaa')).toBeNull();
        expect(loadOnlineGameSnapshot('room-bbbb')).not.toBeNull();
    });

    it('returns no snapshot when the stored online state is corrupted', () => {
        saveOnlineGameSnapshot('room-aaaa', miniGame());
        for (const key of Object.keys(sessionStorage)) sessionStorage.setItem(key, '{"gameState":{"board":[1,2,3]');
        expect(loadOnlineGameSnapshot('room-aaaa')).toBeNull();

        for (const key of Object.keys(sessionStorage)) sessionStorage.setItem(key, '{"gameState":{"board":[1,2,3],"givens":[]}}');
        expect(loadOnlineGameSnapshot('room-aaaa')).toBeNull();
    });

    it('round-trips the solo snapshot across tabs and drops malformed room or background IDs', () => {
        expect(loadSoloGameSnapshot()).toBeNull();
        saveSoloGameSnapshot(null, 'room-aaaa');
        expect(localStorage).toHaveLength(0);

        saveSoloGameSnapshot(miniGame(), 'room-aaaa', 'forest-01');
        expect(sessionStorage).toHaveLength(0);
        expect(loadSoloGameSnapshot()).toMatchObject({
            roomId: 'room-aaaa',
            boardBackgroundId: 'forest-01',
            gameState: { variant: '2x3', filledCount: 2, elapsedSeconds: 42 },
        });

        saveSoloGameSnapshot(miniGame(), 12, { id: 'forest-01' });
        expect(loadSoloGameSnapshot()).toMatchObject({ roomId: null, boardBackgroundId: null });
        saveSoloGameSnapshot(miniGame());
        expect(loadSoloGameSnapshot()).toMatchObject({ roomId: null, boardBackgroundId: null });

        clearSoloGameSnapshot();
        expect(loadSoloGameSnapshot()).toBeNull();
    });
});

describe('WebSocket configuration fallbacks', () => {
    it('still generates valid room, event and client IDs without Web Crypto', () => {
        vi.stubGlobal('crypto', undefined);
        vi.spyOn(Math, 'random').mockReturnValue(0.123456789);

        const gameId = generateGameId();
        expect(gameId).toMatch(/^game_[0-9a-z]+$/);
        expect(isValidGameId(gameId)).toBe(true);
        expect(generateEventId()).toMatch(/^evt_[0-9a-z]+_[0-9a-z]+$/);

        const clientId = getOrCreateClientId(sessionStorage);
        expect(clientId).toMatch(/^client_[0-9a-z]+$/);
        expect(getOrCreateClientId(sessionStorage)).toBe(clientId);
    });

    it('derives IDs from random bytes when randomUUID is missing', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        vi.stubGlobal('crypto', { getRandomValues: (bytes) => bytes.fill(0xab) });

        expect(generateGameId()).toBe(`game_${'ab'.repeat(12)}`);
        expect(generateEventId()).toBe(`evt_${Date.now().toString(36)}_${'ab'.repeat(6)}`);
        expect(getOrCreateClientId(sessionStorage)).toBe(`client_${'ab'.repeat(8)}`);
    });

    it('replaces a tampered stored client ID with a fresh persistent one', () => {
        sessionStorage.setItem('ttt_client_id', '<script>alert(1)</script>');
        const clientId = getOrCreateClientId(sessionStorage);
        expect(clientId).toMatch(/^client_[0-9a-f]{16}$/);
        expect(sessionStorage.getItem('ttt_client_id')).toBe(clientId);
        expect(getOrCreateClientId(sessionStorage)).toBe(clientId);
    });

    it.each([
        [undefined, ''],
        [42, ''],
        ['   ', ''],
        ['not a url', 'not a url'],
        ['  wss://ws.example.org/connection/websocket  ', 'wss://ws.example.org/connection/websocket'],
        ['ws://[::1]:8081/connection/websocket', 'ws://[::1]:8081/connection/websocket'],
        ['ws://ws.example.org:8000/connection/websocket', 'wss://ws.example.org:8000/connection/websocket'],
    ])('secures the explicit URL %j as %j', (input, expected) => {
        expect(enforceSecureWsUrl(input)).toBe(expected);
        expect(buildWsUrl({ wsUrl: input, host: 'localhost', port: 8081, scheme: 'http' }))
            .toBe(expected || 'ws://localhost:8081/connection/websocket');
    });

    it.each([
        ['sudoku.fraha.dev', {}, 'wss://sudoku-ws.fraha.dev/connection/websocket'],
        ['sudoku.fraha.dev', { host: 'localhost' }, 'wss://sudoku-ws.fraha.dev/connection/websocket'],
        ['sudoku.staging.example.org', {}, 'wss://sudoku-ws.staging.example.org/connection/websocket'],
        ['play.example.org', {}, 'wss://play.example.org/connection/websocket'],
        ['play.example.org', { host: 'ws.example.org', port: '9443' }, 'wss://ws.example.org:9443/connection/websocket'],
        ['play.example.org', { host: 'ws.example.org', port: 'default' }, 'wss://ws.example.org/connection/websocket'],
    ])('derives the broker for a page served from %s with config %j', (hostname, config, expected) => {
        vi.stubGlobal('window', { location: { protocol: 'https:', hostname } });
        expect(buildWsUrl(config)).toBe(expected);
    });

    it.each([
        [{}, 'ws://localhost:8081/connection/websocket'],
        [{ scheme: 'https' }, 'wss://localhost:8081/connection/websocket'],
        [{ host: '127.0.0.1', port: 80 }, 'ws://localhost/connection/websocket'],
        [{ scheme: 'https', port: 443 }, 'wss://localhost/connection/websocket'],
    ])('targets the local development broker for config %j', (config, expected) => {
        expect(buildWsUrl(config)).toBe(expected);
    });
});

describe('protocol metadata edge cases', () => {
    it.each([
        ['ios', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'ios'],
        ['ios', 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 'ipad'],
        ['android', 'Mozilla/5.0 (Linux; Android 14)', 'android'],
        ['web', 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 'web'],
    ])('reports Capacitor platform %s with user agent %j as %s', (capacitorPlatform, userAgent, expected) => {
        window.Capacitor = { getPlatform: () => capacitorPlatform };
        vi.stubGlobal('navigator', { userAgent });
        expect(detectClientPlatform()).toBe(expected);
        expect(buildProtocolMetadata().clientPlatform).toBe(expected);
    });

    it('reports the web platform outside a Capacitor shell', () => {
        expect(detectClientPlatform()).toBe('web');
        window.Capacitor = {};
        expect(buildProtocolMetadata().clientPlatform).toBe('web');
    });

    it.each([1.5, -1, '2', null, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
        'rejects the malformed remote protocol version %j', (protocolVersion) => {
            expect(checkProtocolCompatibility({ protocolVersion, features: ['coop'] })).toEqual({
                compatible: false,
                reason: 'invalid-version',
                requiresUpdate: 'remote',
                remoteVersion: null,
                negotiatedFeatures: [],
            });
        },
    );

    it.each([0, 3, 1.5, '1'])('rejects the malformed minimum protocol version %j', (minProtocolVersion) => {
        expect(checkProtocolCompatibility({ protocolVersion: 2, minProtocolVersion }))
            .toMatchObject({ compatible: false, reason: 'invalid-min-version', remoteVersion: 2, negotiatedFeatures: [] });
    });

    it('negotiates against the supported feature set when the local list is malformed', () => {
        expect(negotiateFeatures('shift', ['shift', 'teleport', 7, 'coop'])).toEqual(['shift', 'coop']);
        expect(negotiateFeatures(['coop'], ['shift', 'coop'])).toEqual(['coop']);
    });
});

describe('incoming message validation edge cases', () => {
    const accepts = (type, data, cells = 81) => validateIncomingGameMessage(type, data, cells, cells === 36 ? 6 : 9);

    it.each([
        [{}, 81, true],
        [{ index: null, value: null }, 81, true],
        [{ index: 80, value: 9 }, 81, true],
        [{ index: 81 }, 81, false],
        [{ index: -1 }, 81, false],
        [{ index: 1.5 }, 81, false],
        [{ index: 0, value: 0 }, 81, false],
        [{ index: 0, value: 10 }, 81, false],
        [{ index: 0, value: '5' }, 81, false],
        [{ index: 35, value: 6 }, 36, true],
        [{ index: 36, value: 6 }, 36, false],
        [{ index: 35, value: 7 }, 36, false],
    ])('bounds the spectator hint %j on a %i-cell board: %s', (data, cells, expected) => {
        expect(accepts('hint', data, cells)).toBe(expected);
    });

    it.each([
        [{ senderId: 'guest-1', hintsUsed: 2, playerName: 'Guest_1' }, true],
        [{ senderId: 'guest-1', hintsUsed: 0 }, true],
        [{ hintsUsed: 2 }, false],
        [{ senderId: 'guest-1' }, false],
        [{ senderId: 'guest-1', hintsUsed: -1 }, false],
        [{ senderId: 'guest-1', hintsUsed: 1.5 }, false],
        [{ senderId: 'guest-1', hintsUsed: 2, playerName: 'bad name!' }, false],
    ])('validates the hint usage report %j: %s', (data, expected) => {
        expect(accepts(HINT_USED_EVENT, data)).toBe(expected);
    });

    it.each([
        [{}, 81, true],
        [{ digit: null }, 81, true],
        [{ digit: 9 }, 81, true],
        [{ digit: 0 }, 81, false],
        [{ digit: 10 }, 81, false],
        [{ digit: '3' }, 81, false],
        [{ digit: 6 }, 36, true],
        [{ digit: 7 }, 36, false],
    ])('bounds the active digit %j on a %i-cell board: %s', (data, cells, expected) => {
        expect(accepts('active-digit', data, cells)).toBe(expected);
    });

    it.each([
        [{ requestId: 'request-1', requesterId: 'guest-1' }, true],
        [{ requestId: 'request-1' }, false],
        [{ requesterId: 'guest-1' }, false],
        [{ requestId: '', requesterId: 'guest-1' }, false],
        [{ requestId: 'request-1', requesterId: 'g'.repeat(65) }, false],
    ])('validates the join cancellation %j: %s', (data, expected) => {
        expect(accepts('join-cancel', data)).toBe(expected);
    });

    it.each([
        ['puzzleRevision', null, true],
        ['puzzleRevision', [1, 'actor-a'], true],
        ['puzzleRevision', [0, 'actor-a'], false],
        ['puzzleRevision', [1], false],
        ['puzzleRevision', [1, ''], false],
        ['puzzleRevision', [1, 'a'.repeat(65)], false],
        ['puzzleRevision', 'latest', false],
        ['puzzleGeneration', null, true],
        ['puzzleGeneration', 'generation-1', true],
        ['puzzleGeneration', '', false],
        ['puzzleGeneration', 5, false],
        ['stateActor', 'actor-a', true],
        ['stateActor', '', false],
        ['stateActor', 'a'.repeat(65), false],
        ['stateActor', 7, false],
    ])('validates envelope field %s = %j on every event: %s', (field, value, expected) => {
        expect(accepts('cell-update', { index: 0, value: 1, [field]: value })).toBe(expected);
        expect(accepts('retro-mode', { enabled: true, [field]: value })).toBe(expected);
        expect(validatePresenceAnnounce({ id: 'peer-1', [field]: value })).toBe(expected);
    });

    describe('snapshot payloads', () => {
        const snapshot = (extra, cells = 81) => accepts('sync', { gameState: board(cells), ...extra }, cells);
        const preview = { index: 0, digit: 9, mode: 'preview', technique: 'naked-single', unitType: 'row', unitIndex: 8, contextEntries: [[1, 100]] };
        const revisions = (control) => ({ replacement: null, latest: [3, 'actor-a'], cells: [[35, { value: [2, 'actor-a'] }]], control });

        it.each([
            [[{ id: 'p1', name: 'Anna', hintsUsed: 1 }, { id: 'p2', name: null, hintsUsed: 0 }], true],
            [[], true],
            [[{ id: 'p1', name: 'bad name!', hintsUsed: 1 }], false],
            [[{ id: 'p1', name: 'Anna', hintsUsed: -1 }], false],
            [[{ id: '', name: 'Anna', hintsUsed: 1 }], false],
            [[{ id: 'p1', hintsUsed: 1 }], false],
            [['p1'], false],
            [{ p1: 1 }, false],
        ])('validates player contributions %j: %s', (playerContributions, expected) => {
            expect(snapshot({ gameState: { ...board(81), playerContributions } })).toBe(expected);
        });

        it.each([
            [null, 81, true],
            [preview, 81, true],
            [{ index: 0, unitType: null, unitIndex: null }, 81, true],
            [{ ...preview, index: 81 }, 81, false],
            [{ ...preview, digit: 10 }, 81, false],
            [{ ...preview, mode: 'explode' }, 81, false],
            [{ ...preview, technique: '' }, 81, false],
            [{ ...preview, unitType: 'diagonal' }, 81, false],
            [{ ...preview, unitIndex: 9 }, 81, false],
            [{ ...preview, contextEntries: [[81, 100]] }, 81, false],
            [{ ...preview, contextEntries: [[1, 60_001]] }, 81, false],
            [[0, 9], 81, false],
            [{ ...preview, digit: 6, unitIndex: 5 }, 36, true],
            [{ ...preview, digit: 7, unitIndex: 5 }, 36, false],
            [{ ...preview, digit: 6, unitIndex: 6 }, 36, false],
        ])('validates the host hint preview %j on a %i-cell board: %s', (hintPreview, cells, expected) => {
            expect(snapshot({ hintPreview }, cells)).toBe(expected);
        });

        it.each([
            [[['hint-1', { index: 3, senderId: 'viewer-1', value: 4 }], ['hint-2', { index: 80, value: null }]], true],
            [[['hint-1', { index: 3, senderId: '' }]], false],
            [[['hint-1', { index: 3, senderId: 'v'.repeat(65) }]], false],
            [[['hint-1', { index: 81 }]], false],
            [[['hint-1', { index: 3, value: 0 }]], false],
            [[['', { index: 3 }]], false],
            [[['hint-1', { index: 3 }, 'extra']], false],
            [[['hint-1', null]], false],
            [{ 'hint-1': { index: 3 } }, false],
        ])('validates stored spectator hints %j: %s', (hints, expected) => {
            expect(snapshot({ hints })).toBe(expected);
        });

        it.each([
            [undefined, true],
            [null, true],
            [{ revision: [4, 'actor-a'], pending: 'guest' }, true],
            [{ revision: [4, 'actor-a'], pending: null }, true],
            [{ revision: [4, 'actor-a'], pending: 'spectator' }, false],
            [{ revision: [0, 'actor-a'], pending: null }, false],
            [{ pending: null }, false],
            ['guest', false],
        ])('validates the rematch control revision %j: %s', (control, expected) => {
            expect(snapshot({ stateRevisions: revisions(control) })).toBe(expected);
        });

        it('rejects cell revisions that point outside a 6x6 snapshot', () => {
            expect(snapshot({ stateRevisions: revisions(null) }, 36)).toBe(true);
            expect(snapshot({ stateRevisions: { ...revisions(null), cells: [[36, { value: [2, 'actor-a'] }]] } }, 36)).toBe(false);
            expect(snapshot({ stateRevisions: { ...revisions(null), cells: [[36, { value: [2, 'actor-a'] }]] } }, 81)).toBe(true);
        });
    });

    it.each([
        [{}, true],
        [{ role: 'spectator', game_mode: 'solo', join_policy: 'disabled', name: null, clientPlatform: 'ipad' }, true],
        [{ approvedGuestIds: ['guest-1', 'guest-2'], features: ['coop', 'shift'], minProtocolVersion: 1 }, true],
        [{ approvedGuestIds: 'guest-1' }, false],
        [{ approvedGuestIds: ['guest-1', 7] }, false],
        [{ approvedGuestIds: ['g'.repeat(65)] }, false],
        [{ features: 'coop' }, false],
        [{ features: ['coop', ''] }, false],
        [{ minProtocolVersion: 0 }, false],
        [{ minProtocolVersion: 1.5 }, false],
        [{ senderId: 'someone-else' }, false],
        [{ role: 'owner' }, false],
        [{ game_mode: 'ranked' }, false],
        [{ join_policy: 'open' }, false],
        [{ name: 42 }, false],
        [{ clientPlatform: '' }, false],
        [{ id: 'abc' }, false],
        [{ id: 'i'.repeat(65) }, false],
    ])('validates the presence announcement fields %j: %s', (fields, expected) => {
        expect(validatePresenceAnnounce({ id: 'peer-1', ...fields })).toBe(expected);
    });

    it.each([null, undefined, 'peer-1', ['peer-1']])('rejects the non-object presence announcement %j', (data) => {
        expect(validatePresenceAnnounce(data)).toBe(false);
    });

    it('rejects oversized lists and strings that stay within bounds one element earlier', () => {
        const announce = (fields) => validatePresenceAnnounce({ id: 'peer-1', ...fields });
        expect(announce({ approvedGuestIds: Array(256).fill('guest-1') })).toBe(true);
        expect(announce({ approvedGuestIds: Array(257).fill('guest-1') })).toBe(false);
        expect(announce({ features: Array(64).fill('coop') })).toBe(true);
        expect(announce({ features: Array(65).fill('coop') })).toBe(false);
        expect(announce({ name: 'n'.repeat(256) })).toBe(true);
        expect(announce({ name: 'n'.repeat(257) })).toBe(false);
        expect(announce({ puzzleGeneration: 'g'.repeat(256) })).toBe(true);
        expect(announce({ puzzleGeneration: 'g'.repeat(257) })).toBe(false);

        const contributions = (count) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: null, hintsUsed: 0 }));
        const snapshot = (count) => accepts('sync', { gameState: { ...board(81), playerContributions: contributions(count) } });
        expect(snapshot(256)).toBe(true);
        expect(snapshot(257)).toBe(false);
    });

    it.each([
        [{}, true],
        [{ status: 'finished', game_mode: 'solo', difficulty: 'expert', variant: '6x6', join_policy: 'auto', host_name: null }, true],
        [{ elapsed_seconds: 0, filled_count: 81, total_cells: 36 }, true],
        [{ elapsed_seconds: 12.5 }, true],
        [{ elapsed_seconds: -1 }, false],
        [{ elapsed_seconds: Number.POSITIVE_INFINITY }, false],
        [{ elapsed_seconds: '12' }, false],
        [{ filled_count: 1.5 }, false],
        [{ filled_count: -1 }, false],
        [{ total_cells: 49 }, false],
        [{ status: 'paused' }, false],
        [{ game_mode: 'ranked' }, false],
        [{ difficulty: 'impossible' }, false],
        [{ variant: '4x4' }, false],
        [{ join_policy: 'open' }, false],
        [{ host_name: 42 }, false],
        [{ game_id: 'abc' }, false],
    ])('validates the lobby room fields %j: %s', (fields, expected) => {
        expect(validateLobbyUpdateMessage({ game_id: 'room-aaaa', ...fields })).toBe(expected);
    });

    it('does not bind a sender identity when the broker supplies no connection ID', () => {
        const guard = createSenderIdentityGuard();
        expect(guard.verify({ senderId: 'peer-1' })).toBe(true);
        expect(guard.verify()).toBe(true);
        expect(guard.verify({ serverClientId: 'sc-1', senderId: 'peer-1' })).toBe(true);
        expect(guard.verify({ serverClientId: 'sc-2', senderId: 'peer-1' })).toBe(false);

        guard.releaseServerClient(undefined);
        expect(guard.verify({ serverClientId: 'sc-2', senderId: 'peer-1' })).toBe(false);
        guard.releaseServerClient('sc-1');
        expect(guard.verify({ serverClientId: 'sc-2', senderId: 'peer-1' })).toBe(true);
    });
});
