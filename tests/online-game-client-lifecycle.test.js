import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineGameClient } from '../src/services/online-game-client.js';

const transport = vi.hoisted(() => ({ instances: [], queued: [] }));

vi.mock('centrifuge', () => ({
    Centrifuge: class {
        constructor(url, options) {
            this.url = url;
            this.options = options;
            this.state = 'disconnected';
            this.handlers = new Map();
            this.connect = vi.fn();
            this.disconnect = vi.fn();
            this.removeSubscription = vi.fn();
            this.newSubscription = vi.fn((channel) => {
                const sub = transport.queued.shift();
                sub.channel = channel;
                return sub;
            });
            transport.instances.push(this);
        }

        on(event, callback) {
            this.handlers.set(event, callback);
        }

        emit(event, ctx) {
            return this.handlers.get(event)?.(ctx);
        }
    },
}));

const WS_CONFIG = { host: 'localhost', port: 8081, scheme: 'http' };
const GAME_ID = 'room-life-1';
const SELF = 'sc-self';

function queueSubscription({ presence = { clients: { [SELF]: {} } }, history = { publications: [] } } = {}) {
    const handlers = new Map();
    const sub = {
        on: (event, callback) => handlers.set(event, callback),
        emit: (event, ctx) => handlers.get(event)?.(ctx),
        subscribe: vi.fn(),
        unsubscribe: vi.fn(),
        presence: vi.fn().mockResolvedValue(presence),
        history: vi.fn().mockResolvedValue(history),
        publish: vi.fn().mockResolvedValue({}),
    };
    transport.queued.push(sub);
    return sub;
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function holdCall(mock) {
    const started = deferred();
    const result = deferred();
    mock.mockImplementation(() => {
        started.resolve();
        return result.promise;
    });
    return { started: started.promise, resolve: result.resolve, reject: result.reject };
}

function gameCallbacks() {
    return {
        onEvent: vi.fn(),
        onPresenceChange: vi.fn(),
        onMemberJoin: vi.fn(),
        onMemberLeave: vi.fn(),
        onIncompatibleClient: vi.fn(),
        onSubscribed: vi.fn(),
    };
}

function lobbyCallbacks() {
    return {
        onLobbyPresenceChange: vi.fn(),
        onLobbyMemberJoin: vi.fn(),
        onLobbyMemberLeave: vi.fn(),
        onLobbyUpdate: vi.fn(),
    };
}

function enterRoom({ subscription = {}, playerName = 'SwiftFox', ...options } = {}) {
    const client = new OnlineGameClient({ wsConfig: WS_CONFIG, playerName });
    const sub = queueSubscription(subscription);
    const callbacks = gameCallbacks();
    client.joinGameChannel(GAME_ID, { role: 'host', joinPolicy: 'auto', ...callbacks, ...options });
    const socket = transport.instances.at(-1);
    socket.emit('connected', { client: SELF });
    return { client, sub, socket, callbacks };
}

async function joinRoom(options) {
    const room = enterRoom(options);
    await room.sub.emit('subscribed');
    return room;
}

function enterLobby({ subscription = {}, playerName = 'SwiftFox', ...options } = {}) {
    const client = new OnlineGameClient({ wsConfig: WS_CONFIG, playerName });
    const sub = queueSubscription(subscription);
    const callbacks = lobbyCallbacks();
    client.joinLobby({ ...callbacks, ...options });
    const socket = transport.instances.at(-1);
    socket.emit('connected', { client: SELF });
    return { client, sub, socket, callbacks };
}

async function joinLobby(options) {
    const lobby = enterLobby(options);
    await lobby.sub.emit('subscribed');
    return lobby;
}

const publication = (connection, type, data) => ({ info: { client: connection }, data: { type, data } });
const announcement = (connection, data) => publication(connection, 'presence-announce', data);
const lobbyUpdate = (connection, data) => publication(connection, 'lobby-update', data);
const publishedTypes = (sub) => sub.publish.mock.calls.map(([packet]) => packet.type);
const emptyBoard = (cells) => ({ board: Array(cells).fill(0), givens: Array(cells).fill(false) });

beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    delete window.__APP_CONFIG__;
    delete window.Capacitor;
    transport.instances.length = 0;
    transport.queued.length = 0;
});

afterEach(() => {
    vi.useRealTimers();
});

describe('transport connection lifecycle', () => {
    it('opens a single authenticated transport and reports its state changes', () => {
        const onConnectionChange = vi.fn();
        const getToken = vi.fn();
        const client = new OnlineGameClient({
            wsConfig: { ...WS_CONFIG, token: 'static-token', getToken },
            onConnectionChange,
        });
        expect(transport.instances).toHaveLength(0);

        queueSubscription();
        queueSubscription();
        client.joinLobby();
        client.joinGameChannel(GAME_ID);

        expect(transport.instances).toHaveLength(1);
        const [socket] = transport.instances;
        expect(socket.url).toBe('ws://localhost:8081/connection/websocket');
        expect(socket.options).toEqual({ token: 'static-token', getToken });
        expect(socket.connect).toHaveBeenCalledTimes(1);
        expect(socket.newSubscription.mock.calls).toEqual([['sudoku:lobby'], [`sudoku:game.${GAME_ID}`]]);
        expect(onConnectionChange.mock.calls).toEqual([['disconnected']]);

        socket.emit('state', { newState: 'connecting' });
        socket.emit('state', { newState: 'connected' });
        expect(onConnectionChange.mock.calls).toEqual([['disconnected'], ['connecting'], ['connected']]);
    });

    it('connects anonymously when no token is configured', () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        queueSubscription();
        client.joinLobby();
        expect(transport.instances[0].options).toEqual({});
    });

    it('stamps hosted room metadata with the broker connection ID while it is known', async () => {
        const { client, sub, socket } = enterLobby({ gameId: GAME_ID });
        const publishedConnection = () => sub.publish.mock.lastCall[0].data.serverClientId;

        await sub.emit('subscribed');
        expect(publishedConnection()).toBe(SELF);

        socket.emit('disconnected');
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 3);
        expect(publishedConnection()).toBe(client.clientId);

        socket.emit('connected', { client: 'sc-reconnected' });
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 4);
        expect(publishedConnection()).toBe('sc-reconnected');

        socket.emit('connected', {});
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 5);
        expect(publishedConnection()).toBe(client.clientId);
    });

    it('ignores suspend and resume before any transport exists', () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        client.suspend();
        client.resume();
        client.disconnect();
        expect(transport.instances).toHaveLength(0);
        expect(client.suspended).toBe(false);
    });

    it('cancels the pending presence settle while suspended and recovers after resuming', async () => {
        vi.useFakeTimers();
        const { client, sub, socket, callbacks } = enterRoom();
        sub.presence
            .mockResolvedValueOnce({ clients: { [SELF]: {}, 'sc-peer': {} } })
            .mockResolvedValue({ clients: { [SELF]: {} } });
        await sub.emit('subscribed');
        expect(vi.getTimerCount()).toBe(1);

        client.suspend();
        client.suspend();
        expect(socket.disconnect).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(1000);
        expect(callbacks.onPresenceChange).not.toHaveBeenCalled();
        expect(sub.unsubscribe).not.toHaveBeenCalled();

        client.resume();
        client.resume();
        expect(socket.connect).toHaveBeenCalledTimes(2);
        await sub.emit('subscribed');
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange.mock.lastCall[0].map((member) => member.id)).toEqual([client.clientId]);
    });

    it('tears down both channels once and opens a fresh transport afterwards', async () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        const lobby = queueSubscription();
        const game = queueSubscription();
        client.joinLobby({ gameId: GAME_ID });
        client.joinGameChannel(GAME_ID, { role: 'host' });
        const [socket] = transport.instances;

        client.disconnect();
        client.disconnect();

        expect(lobby.unsubscribe).toHaveBeenCalledTimes(1);
        expect(game.unsubscribe).toHaveBeenCalledTimes(1);
        expect(socket.removeSubscription.mock.calls).toEqual([[game], [lobby]]);
        expect(socket.disconnect).toHaveBeenCalledTimes(1);
        expect(client.getGameMembers()).toBeNull();

        // Hosted metadata was dropped with the lobby, so a stale subscription publishes nothing.
        await lobby.emit('subscribed');
        lobby.emit('join', { info: { client: 'sc-late' } });
        expect(lobby.publish).not.toHaveBeenCalled();

        queueSubscription();
        client.joinLobby();
        expect(transport.instances).toHaveLength(2);
        expect(transport.instances[1].connect).toHaveBeenCalledTimes(1);
    });

    it('finishes cleanup even when the transport throws while closing', async () => {
        const { client, sub, socket, callbacks } = await joinRoom();
        sub.unsubscribe.mockImplementation(() => {
            throw new Error('already closed');
        });
        socket.disconnect.mockImplementation(() => {
            throw new Error('socket gone');
        });

        expect(() => client.disconnect()).not.toThrow();
        expect(client.getGameMembers()).toBeNull();
        sub.emit('publication', announcement('sc-peer', { id: 'peer-1', role: 'guest' }));
        expect(callbacks.onMemberJoin).not.toHaveBeenCalled();

        queueSubscription();
        client.joinGameChannel(GAME_ID);
        expect(transport.instances).toHaveLength(2);
    });

    it('drops unacknowledged edits on disconnect instead of replaying them into a later session', async () => {
        const { client, sub } = await joinRoom();
        sub.publish.mockRejectedValueOnce(new Error('offline'));
        await client.broadcastGameEvent(GAME_ID, 'cell-update', { index: 3, value: 4 });
        client.disconnect();

        const next = queueSubscription();
        client.joinGameChannel(GAME_ID, { role: 'host' });
        await next.emit('subscribed');
        expect(publishedTypes(next)).toEqual(['presence-announce']);
    });
});

describe('game channel join and presence', () => {
    it('rejects invalid room identifiers before touching the transport', () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        expect(() => client.joinGameChannel('bad')).toThrow('Invalid game room identifier.');
        expect(() => client.joinGameChannel('"><script>alert(1)</script>')).toThrow('Invalid game room identifier.');
        expect(transport.instances).toHaveLength(0);
        expect(client.getGameMembers()).toBeNull();
    });

    it('announces itself, then signals the subscription, then reports the first presence snapshot', async () => {
        const { client, sub, callbacks } = await joinRoom({ playerName: 'HostOne' });

        expect(sub.channel).toBe(`sudoku:game.${GAME_ID}`);
        expect(sub.subscribe).toHaveBeenCalledTimes(1);
        expect(sub.history).toHaveBeenCalledWith({ limit: 25 });
        expect(sub.publish).toHaveBeenCalledTimes(1);
        expect(sub.publish.mock.calls[0][0]).toEqual({
            type: 'presence-announce',
            data: {
                id: client.clientId,
                serverClientId: SELF,
                role: 'host',
                game_mode: 'online',
                join_policy: 'auto',
                name: 'HostOne',
                approvedGuestIds: [],
                ...client.protocolMeta,
            },
        });
        expect(callbacks.onSubscribed).toHaveBeenCalledTimes(1);
        expect(sub.publish.mock.invocationCallOrder[0]).toBeLessThan(callbacks.onSubscribed.mock.invocationCallOrder[0]);
        expect(callbacks.onSubscribed.mock.invocationCallOrder[0])
            .toBeLessThan(callbacks.onPresenceChange.mock.invocationCallOrder[0]);
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange).toHaveBeenCalledWith([{
            id: client.clientId,
            serverClientId: SELF,
            role: 'host',
            game_mode: 'online',
            join_policy: 'auto',
            name: 'HostOne',
            displayName: 'HostOne',
        }]);
    });

    it('falls back to a confirming online spectator for unknown role, mode and join policy', async () => {
        const { sub } = await joinRoom({ role: 'admin', gameMode: 'ranked', joinPolicy: 'open' });
        const announced = sub.publish.mock.calls[0][0].data;
        expect(announced).toMatchObject({ role: 'spectator', game_mode: 'online', join_policy: 'confirm' });
        expect(announced.approvedGuestIds).toBeUndefined();
    });

    it('joins as a spectator and tolerates peers when no options are supplied', async () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        const sub = queueSubscription({ presence: { clients: {} } });
        client.joinGameChannel(GAME_ID);
        await sub.emit('subscribed');
        sub.emit('publication', announcement('sc-host', { id: 'host-1', role: 'host', name: 'Hostess' }));
        sub.emit('leave', { info: { client: 'sc-host' } });

        // Without a known broker connection ID the logical client ID identifies the local member.
        expect(sub.publish.mock.calls[0][0].data).toMatchObject({ role: 'spectator', serverClientId: client.clientId });
        expect(client.getGameMembers().map((member) => member.id)).toEqual([client.clientId]);
    });

    it.each([
        ['the presence lookup fails', (sub) => sub.presence.mockRejectedValue(new Error('presence unavailable'))],
        ['history is unavailable', (sub) => sub.history.mockRejectedValue(new Error('history unavailable'))],
        ['the broker returns an empty presence result', (sub) => sub.presence.mockResolvedValue(undefined)],
    ])('still announces and settles presence when %s', async (_label, breakTransport) => {
        const { client, sub, callbacks } = enterRoom();
        breakTransport(sub);
        await sub.emit('subscribed');

        expect(publishedTypes(sub)).toEqual(['presence-announce']);
        expect(callbacks.onSubscribed).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange.mock.calls[0][0].map((member) => member.id)).toEqual([client.clientId]);
        expect(callbacks.onEvent).not.toHaveBeenCalled();
    });

    it('waits for every present peer to announce before reporting presence', async () => {
        vi.useFakeTimers();
        const { callbacks, sub } = await joinRoom({
            subscription: { presence: { clients: { [SELF]: {}, 'sc-a': {}, 'sc-b': {} } } },
        });
        expect(callbacks.onPresenceChange).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(1);

        sub.emit('publication', announcement('sc-a', { id: 'peer-a', role: 'guest', name: 'Anna' }));
        expect(callbacks.onPresenceChange).not.toHaveBeenCalled();

        sub.emit('publication', announcement('sc-b', { id: 'peer-b', role: 'spectator', name: 'Ben' }));
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange.mock.calls[0][0].map(({ displayName, role }) => [displayName, role]))
            .toEqual([['SwiftFox', 'host'], ['Anna', 'guest'], ['Ben', 'spectator']]);
        expect(callbacks.onMemberJoin).not.toHaveBeenCalled();

        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(1000);
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
    });

    it('reports partial presence after the settle timeout when a peer never announces', async () => {
        vi.useFakeTimers();
        const { client, callbacks, sub } = await joinRoom({
            subscription: { presence: { clients: { [SELF]: {}, 'sc-silent': {} } } },
        });

        vi.advanceTimersByTime(349);
        expect(callbacks.onPresenceChange).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange.mock.calls[0][0].map((member) => member.id)).toEqual([client.clientId]);

        sub.emit('publication', announcement('sc-silent', { id: 'late-peer', role: 'guest', name: 'Late' }));
        expect(callbacks.onMemberJoin).toHaveBeenCalledTimes(1);
        expect(callbacks.onMemberJoin.mock.calls[0][0]).toMatchObject({ id: 'late-peer', serverClientId: 'sc-silent' });
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(1);
    });

    it('re-announces itself whenever another connection joins the channel', async () => {
        const { sub } = await joinRoom();
        expect(sub.publish).toHaveBeenCalledTimes(1);

        sub.emit('join', { info: { client: 'sc-new' } });
        sub.emit('join', {});

        expect(publishedTypes(sub)).toEqual(['presence-announce', 'presence-announce', 'presence-announce']);
        expect(sub.publish.mock.calls[2][0]).toEqual(sub.publish.mock.calls[0][0]);
    });

    it.each([
        ['resolves', (lookup) => lookup.resolve({ clients: { [SELF]: {} } })],
        ['rejects', (lookup) => lookup.reject(new Error('unsubscribed'))],
    ])('stays silent when the presence lookup %s after the room was left', async (_label, finish) => {
        const { client, sub, callbacks } = enterRoom();
        const lookup = holdCall(sub.presence);
        const subscribed = sub.emit('subscribed');
        await lookup.started;

        client.leaveGameChannel();
        finish(lookup);
        await subscribed;

        expect(sub.publish).not.toHaveBeenCalled();
        expect(sub.history).not.toHaveBeenCalled();
        expect(callbacks.onSubscribed).not.toHaveBeenCalled();
        expect(callbacks.onPresenceChange).not.toHaveBeenCalled();
    });

    it('discards history that arrives after the room was left', async () => {
        const { client, sub, callbacks } = enterRoom({ role: 'spectator' });
        const replay = holdCall(sub.history);
        const subscribed = sub.emit('subscribed');
        await replay.started;

        client.leaveGameChannel();
        replay.resolve({ publications: [
            { offset: 1, ...announcement('sc-host', { id: 'host-1', role: 'host' }) },
            { offset: 2, ...publication('sc-host', 'cell-update', { senderId: 'host-1', eventId: 'late-edit', index: 1, value: 2 }) },
        ] });
        await subscribed;

        expect(callbacks.onEvent).not.toHaveBeenCalled();
        expect(callbacks.onPresenceChange).not.toHaveBeenCalled();
    });

    it('unsubscribes on leave and ignores every late event from the abandoned room', async () => {
        const { client, sub, socket, callbacks } = await joinRoom();
        sub.emit('publication', announcement('sc-peer', { id: 'peer-1', role: 'guest', name: 'Peer' }));
        expect(client.getGameMembers()).toHaveLength(2);

        client.leaveGameChannel();
        client.leaveGameChannel();
        expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
        expect(socket.removeSubscription.mock.calls).toEqual([[sub]]);
        expect(client.getGameMembers()).toBeNull();
        expect(client.currentGameId).toBeNull();

        const callsBefore = Object.values(callbacks).map((callback) => callback.mock.calls.length);
        sub.emit('join', { info: { client: 'sc-late' } });
        sub.emit('leave', { info: { client: 'sc-peer' } });
        sub.emit('publication', announcement('sc-late', { id: 'late-peer', role: 'guest' }));
        sub.emit('publication', publication('sc-peer', 'cell-update', { senderId: 'peer-1', eventId: 'late', index: 0, value: 1 }));
        await sub.emit('subscribed');

        expect(Object.values(callbacks).map((callback) => callback.mock.calls.length)).toEqual(callsBefore);
        expect(sub.publish).toHaveBeenCalledTimes(1);
        expect(sub.presence).toHaveBeenCalledTimes(1);
    });

    it('replaces the previous room subscription when joining another room', async () => {
        const { client, sub, socket } = await joinRoom();
        const next = queueSubscription();
        client.joinGameChannel('room-life-2', { role: 'guest' });

        expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
        expect(socket.removeSubscription).toHaveBeenCalledWith(sub);
        expect(next.channel).toBe('sudoku:game.room-life-2');
        expect(client.currentGameId).toBe('room-life-2');
        expect(transport.instances).toHaveLength(1);
    });
});

describe('game channel members', () => {
    it('reports joins, profile updates and departures of announced peers', async () => {
        const { client, sub, callbacks } = await joinRoom();

        sub.emit('publication', announcement('sc-peer', { id: 'peer-1', role: 'guest', name: 'Pe er<b>', clientPlatform: 'ios' }));
        const joined = {
            id: 'peer-1',
            serverClientId: 'sc-peer',
            role: 'guest',
            game_mode: 'online',
            join_policy: 'confirm',
            name: 'Peerb',
            protocolVersion: 1,
            clientPlatform: 'ios',
        };
        expect(callbacks.onMemberJoin.mock.calls).toEqual([[joined]]);

        sub.emit('publication', announcement('sc-peer', { id: 'peer-1', role: 'guest', name: '', protocolVersion: 2 }));
        expect(callbacks.onMemberJoin).toHaveBeenCalledTimes(1);
        expect(callbacks.onPresenceChange).toHaveBeenCalledTimes(2);
        expect(callbacks.onPresenceChange.mock.lastCall[0].find((member) => member.id === 'peer-1'))
            .toMatchObject({ name: 'Player', displayName: 'Player', protocolVersion: 2, clientPlatform: 'web', role: 'guest' });

        sub.emit('leave', {});
        sub.emit('leave', { info: { client: 'sc-unknown' } });
        expect(callbacks.onMemberLeave).not.toHaveBeenCalled();

        sub.emit('leave', { info: { client: 'sc-peer' } });
        expect(callbacks.onMemberLeave).toHaveBeenCalledTimes(1);
        expect(callbacks.onMemberLeave.mock.calls[0][0]).toMatchObject({ id: 'peer-1', serverClientId: 'sc-peer' });
        expect(client.getGameMembers().map((member) => member.id)).toEqual([client.clientId]);
    });

    it('removes a known member that re-announces an incompatible protocol', async () => {
        const { client, sub, callbacks } = await joinRoom();
        sub.emit('publication', announcement('sc-peer', { id: 'peer-1', role: 'guest', name: 'Peer' }));
        const incompatible = { id: 'peer-1', role: 'guest', name: 'Peer', protocolVersion: 99, minProtocolVersion: 99 };
        sub.emit('publication', announcement('sc-peer', incompatible));

        expect(callbacks.onIncompatibleClient).toHaveBeenCalledTimes(1);
        expect(callbacks.onIncompatibleClient.mock.calls[0][0])
            .toMatchObject({ compatible: false, reason: 'local-outdated', requiresUpdate: 'local' });
        expect(callbacks.onIncompatibleClient.mock.calls[0][1]).toEqual(incompatible);
        expect(callbacks.onMemberLeave).toHaveBeenCalledTimes(1);
        expect(callbacks.onMemberLeave.mock.calls[0][0]).toMatchObject({ id: 'peer-1', name: 'Peer' });
        expect(client.getGameMembers().map((member) => member.id)).toEqual([client.clientId]);
    });

    it('ignores its own echoes and malformed broker publications', async () => {
        const { client, sub, callbacks } = await joinRoom();
        sub.emit('publication', publication(SELF, 'cell-update', { senderId: client.clientId, eventId: 'own-echo', index: 0, value: 1 }));
        sub.emit('publication', announcement('sc-second-tab', { id: client.clientId, role: 'host', name: 'Twin' }));
        sub.emit('publication', { info: { client: 'sc-peer' } });
        sub.emit('publication', { info: { client: 'sc-peer' }, data: { type: 42, data: {} } });
        sub.emit('publication', { data: { type: 'presence-announce', data: { id: 'peer-1', role: 'guest' } } });
        sub.emit('publication', announcement('sc-peer', { id: 'x' }));

        expect(callbacks.onEvent).not.toHaveBeenCalled();
        expect(callbacks.onMemberJoin).not.toHaveBeenCalled();
        expect(callbacks.onIncompatibleClient).not.toHaveBeenCalled();
        expect(client.getGameMembers().map((member) => member.id)).toEqual([client.clientId]);
    });

    it('publishes a changed player name to the room and keeps the current name for invalid input', async () => {
        const { client, sub } = await joinRoom({ playerName: 'SwiftFox' });

        expect(client.updatePlayerName('SwiftFox')).toBe('SwiftFox');
        expect(client.updatePlayerName('!!! ???')).toBe('SwiftFox');
        expect(client.updatePlayerName(null)).toBe('SwiftFox');
        expect(sub.publish).toHaveBeenCalledTimes(1);

        expect(client.updatePlayerName('Calm Owl!')).toBe('CalmOwl');
        expect(sub.publish).toHaveBeenCalledTimes(2);
        expect(sub.publish.mock.lastCall[0]).toMatchObject({
            type: 'presence-announce',
            data: { id: client.clientId, serverClientId: SELF, role: 'host', join_policy: 'auto', name: 'CalmOwl' },
        });
        expect(client.getGameMembers()[0]).toMatchObject({ name: 'CalmOwl', displayName: 'CalmOwl' });
    });

    it('renames locally without publishing while no room or lobby is joined', () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG, playerName: 'SwiftFox' });
        expect(client.updatePlayerName('CalmOwl')).toBe('CalmOwl');
        expect(client.playerName).toBe('CalmOwl');
        expect(transport.instances).toHaveLength(0);
    });

    it('publishes join-policy changes to the room and normalizes unknown policies', async () => {
        const { client, sub } = await joinRoom();

        client.updateGameJoinPolicy('disabled');
        expect(publishedTypes(sub)).toEqual(['presence-announce', 'presence-announce', 'join-policy']);
        expect(sub.publish.mock.calls[1][0].data).toMatchObject({ id: client.clientId, role: 'host', join_policy: 'disabled' });
        expect(sub.publish.mock.calls[2][0].data).toMatchObject({ joinPolicy: 'disabled', senderId: client.clientId });
        expect(client.getGameMembers()[0].join_policy).toBe('disabled');

        client.updateGameJoinPolicy('anything-goes');
        expect(sub.publish.mock.lastCall[0].data.joinPolicy).toBe('confirm');
        expect(client.getGameMembers()[0].join_policy).toBe('confirm');
    });

    it('remembers a join-policy change made outside a room without publishing it', () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        client.updateGameJoinPolicy('auto');
        expect(client.gameJoinPolicy).toBe('auto');
        client.updateGameJoinPolicy('bogus');
        expect(client.gameJoinPolicy).toBe('confirm');
        expect(transport.instances).toHaveLength(0);
    });
});

describe('game channel events', () => {
    it('sends nothing for invalid room IDs or while no room is joined', async () => {
        const offline = new OnlineGameClient({ wsConfig: WS_CONFIG });
        offline.sendWhisperEvent('cursor', { index: 1, role: 'host' });
        offline.sendGamePing({ gameState: emptyBoard(81) });
        await offline.broadcastGameEvent(GAME_ID, 'cell-update', { index: 1, value: 2 });
        expect(transport.instances).toHaveLength(0);

        const { client, sub } = await joinRoom();
        await client.broadcastGameEvent('bad', 'cell-update', { index: 1, value: 2, eventId: 'ignored-edit' });
        await client.broadcastGameEvent(null, 'cell-update', { index: 1, value: 2 });
        expect(publishedTypes(sub)).toEqual(['presence-announce']);
        expect(client.rememberEvent('ignored-edit')).toBe(false);
    });

    it('republishes unacknowledged edits before signalling a resubscription, but not transient whispers', async () => {
        const { client, sub, callbacks } = await joinRoom();
        sub.publish.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
        await client.broadcastGameEvent(GAME_ID, 'cell-update', { index: 3, value: 4 });
        client.sendWhisperEvent('cursor', { index: 3, role: 'host' });
        const failedEdit = sub.publish.mock.calls[1][0];
        expect(publishedTypes(sub)).toEqual(['presence-announce', 'cell-update', 'cursor']);

        await sub.emit('subscribed');
        expect(publishedTypes(sub).slice(3)).toEqual(['presence-announce', 'cell-update']);
        expect(sub.publish.mock.calls[4][0]).toEqual(failedEdit);
        expect(sub.publish.mock.invocationCallOrder[4]).toBeLessThan(callbacks.onSubscribed.mock.invocationCallOrder[1]);

        await sub.emit('subscribed');
        expect(publishedTypes(sub).slice(5)).toEqual(['presence-announce']);
    });

    it('rejects a snapshot that misses a local edit and accepts one that includes it', async () => {
        const { client, sub, callbacks } = await joinRoom();
        sub.emit('publication', announcement('sc-guest', { id: 'guest-1', role: 'guest', name: 'Guest' }));
        await client.broadcastGameEvent(GAME_ID, 'cell-update', { index: 3, value: 4 });
        const localEdit = sub.publish.mock.lastCall[0].data;

        const snapshot = (eventId, seq, stateVector) => publication('sc-guest', 'sync', {
            senderId: 'guest-1', seq, eventId, stateVector, gameState: emptyBoard(81),
        });
        sub.emit('publication', snapshot('stale-sync', 1, {}));
        expect(callbacks.onEvent).not.toHaveBeenCalled();

        sub.emit('publication', snapshot('fresh-sync', 2, { [localEdit.stateActor]: localEdit.seq }));
        expect(callbacks.onEvent).toHaveBeenCalledTimes(1);
        expect(callbacks.onEvent).toHaveBeenCalledWith('sync', expect.objectContaining({ eventId: 'fresh-sync' }),
            expect.objectContaining({ replayed: false, role: 'guest' }));
    });

    it('validates live edits against the mini board once a 6x6 snapshot was accepted', async () => {
        const { sub, callbacks } = await joinRoom({ role: 'guest', joinPolicy: 'confirm' });
        sub.emit('publication', announcement('sc-host', { id: 'host-1', role: 'host', join_policy: 'auto' }));
        const fromHost = (type, data) => publication('sc-host', type, { senderId: 'host-1', ...data });

        sub.emit('publication', fromHost('cell-update', { eventId: 'big-board-edit', seq: 1, index: 80, value: 9 }));
        sub.emit('publication', fromHost('init', {
            eventId: 'mini-init', seq: 2, stateVector: { 'host-1': 1 }, gameState: { ...emptyBoard(36), variant: '2x3' },
        }));
        sub.emit('publication', fromHost('cell-update', { eventId: 'out-of-board', seq: 3, index: 36, value: 1 }));
        sub.emit('publication', fromHost('cell-update', { eventId: 'out-of-range', seq: 4, index: 0, value: 7 }));
        sub.emit('publication', fromHost('cell-update', { eventId: 'last-cell', seq: 5, index: 35, value: 6 }));

        expect(callbacks.onEvent.mock.calls.map(([type, data]) => [type, data.eventId]))
            .toEqual([['cell-update', 'big-board-edit'], ['init', 'mini-init'], ['cell-update', 'last-cell']]);
    });

    it('replays only authorized, recoverable history and never repeats an edit across reconnects', async () => {
        const hostEdit = (offset, eventId, index) => ({
            offset, ...publication('sc-host', 'cell-update', { senderId: 'host-1', eventId, index, value: 5 }),
        });
        const firstHistory = [
            hostEdit(2, 'host-edit-1', 1),
            { offset: 1, ...announcement('sc-host', { id: 'host-1', role: 'host' }) },
            { offset: 3, ...publication('sc-host', 'cursor', { senderId: 'host-1', eventId: 'host-cursor', index: 1, role: 'host' }) },
            { offset: 4, ...publication('sc-intruder', 'cell-update', { senderId: 'intruder', eventId: 'unannounced-edit', index: 2, value: 9 }) },
            { offset: 5, ...announcement('sc-viewer', { id: 'viewer-1', role: 'guest' }) },
            { offset: 6, ...publication('sc-viewer', 'cell-update', { senderId: 'viewer-1', eventId: 'unapproved-edit', index: 3, value: 9 }) },
            { offset: 7, ...publication('sc-host', 'cell-update', { senderId: 'host-1', eventId: 'invalid-edit', index: 999, value: 5 }) },
        ];
        const { sub, callbacks } = enterRoom({ role: 'spectator', joinPolicy: 'confirm' });
        sub.history
            .mockResolvedValueOnce({ publications: firstHistory })
            .mockResolvedValueOnce({ publications: [...firstHistory, hostEdit(8, 'host-edit-2', 4)] });

        await sub.emit('subscribed');
        expect(callbacks.onEvent.mock.calls.map(([type, data]) => [type, data.eventId]))
            .toEqual([['cell-update', 'host-edit-1']]);

        await sub.emit('subscribed');
        expect(callbacks.onEvent.mock.calls.map(([, data]) => data.eventId)).toEqual(['host-edit-1', 'host-edit-2']);
    });
});

describe('lobby directory', () => {
    const room = (gameId, overrides = {}) => ({
        id: `host-of-${gameId}`,
        game_id: gameId,
        status: 'in_progress',
        game_mode: 'online',
        difficulty: 'medium',
        variant: '3x3',
        total_cells: 81,
        filled_count: 30,
        ...overrides,
    });

    it('lists watchable rooms from history, filtered by the hosts that are still present', async () => {
        const history = { publications: [
            lobbyUpdate('sc-host-a', room('room-aaaa', { host_name: 'Al ice!' })),
            lobbyUpdate('sc-gone', room('room-gone')),
            lobbyUpdate('sc-host-b', room('room-bbbb')),
            lobbyUpdate('sc-host-b', room('room-bbbb', { status: 'solved' })),
            lobbyUpdate('sc-host-b', room('room-cccc', { status: 'finished' })),
            lobbyUpdate('sc-host-a', room('bad')),
            lobbyUpdate('sc-host-a', room('room-dddd', { total_cells: 50 })),
            publication('sc-host-a', 'presence-announce', room('room-eeee')),
            { data: { type: 'lobby-update', data: room('room-ffff', { serverClientId: 'sc-host-b', host_name: '' }) } },
            null,
        ] };
        const { sub, callbacks } = await joinLobby({
            subscription: { presence: { clients: { [SELF]: {}, 'sc-host-a': {}, 'sc-host-b': {} } }, history },
        });

        expect(sub.channel).toBe('sudoku:lobby');
        expect(sub.subscribe).toHaveBeenCalledTimes(1);
        expect(sub.history).toHaveBeenCalledWith({ limit: 25 });
        expect(sub.publish).not.toHaveBeenCalled();
        expect(callbacks.onLobbyPresenceChange).toHaveBeenCalledTimes(1);
        expect(callbacks.onLobbyPresenceChange).toHaveBeenCalledWith([
            { ...room('room-aaaa'), host_name: 'Alice', serverClientId: 'sc-host-a' },
            { ...room('room-ffff'), host_name: null, serverClientId: 'sc-host-b' },
        ]);
    });

    it('lists every valid history room when lobby presence is unavailable', async () => {
        const lobby = enterLobby({
            subscription: { history: { publications: [
                lobbyUpdate('sc-host-a', room('room-aaaa')),
                { data: { type: 'lobby-update', data: room('room-bbbb') } },
            ] } },
        });
        lobby.sub.presence.mockRejectedValue(new Error('presence unavailable'));
        await lobby.sub.emit('subscribed');

        expect(lobby.callbacks.onLobbyPresenceChange).toHaveBeenCalledWith([
            { ...room('room-aaaa'), host_name: null, serverClientId: 'sc-host-a' },
            { ...room('room-bbbb'), host_name: null, serverClientId: 'host-of-room-bbbb' },
        ]);
    });

    it.each([
        ['is unavailable', (sub) => sub.history.mockRejectedValue(new Error('history unavailable'))],
        ['is empty', (sub) => sub.history.mockResolvedValue(undefined)],
    ])('reports an empty directory when lobby history %s', async (_label, breakHistory) => {
        const lobby = enterLobby();
        breakHistory(lobby.sub);
        lobby.sub.presence.mockResolvedValue(undefined);
        await lobby.sub.emit('subscribed');
        expect(lobby.callbacks.onLobbyPresenceChange.mock.calls).toEqual([[[]]]);
    });

    it('reports new, updated and finished rooms from live lobby publications', async () => {
        const { sub, callbacks } = await joinLobby();

        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa', { host_name: 'Al ice!' })));
        const listed = { ...room('room-aaaa'), host_name: 'Alice', serverClientId: 'sc-host-a' };
        expect(callbacks.onLobbyMemberJoin.mock.calls).toEqual([[listed]]);

        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa', { filled_count: 45 })));
        expect(callbacks.onLobbyMemberJoin).toHaveBeenCalledTimes(1);
        expect(callbacks.onLobbyUpdate.mock.calls).toEqual([[{ ...listed, host_name: null, filled_count: 45 }]]);

        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa', { status: 'solved' })));
        const solved = { ...listed, host_name: null, status: 'solved' };
        expect(callbacks.onLobbyMemberLeave.mock.calls).toEqual([[solved]]);
        expect(callbacks.onLobbyUpdate.mock.lastCall).toEqual([solved]);

        // A finished room was removed, so a later publication lists it as new again.
        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa')));
        expect(callbacks.onLobbyMemberJoin).toHaveBeenCalledTimes(2);
    });

    it('identifies the hosting connection from the payload when the broker omits it', async () => {
        const { sub, callbacks } = await joinLobby();
        sub.emit('publication', { data: { type: 'lobby-update', data: room('room-aaaa', { serverClientId: 'sc-claimed' }) } });
        sub.emit('publication', { data: { type: 'lobby-update', data: room('room-bbbb') } });

        expect(callbacks.onLobbyMemberJoin.mock.calls.map(([listed]) => [listed.game_id, listed.serverClientId]))
            .toEqual([['room-aaaa', 'sc-claimed'], ['room-bbbb', 'host-of-room-bbbb']]);
    });

    it('ignores its own, malformed and unrelated lobby publications', async () => {
        const { sub, callbacks } = await joinLobby();
        sub.emit('publication', lobbyUpdate(SELF, room('room-self')));
        sub.emit('publication', lobbyUpdate('sc-host-a', room('bad')));
        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa', { status: 'paused' })));
        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa', { filled_count: 82 })));
        sub.emit('publication', publication('sc-host-a', 'cell-update', room('room-aaaa')));
        sub.emit('publication', { info: { client: 'sc-host-a' } });
        sub.emit('publication', undefined);

        expect(callbacks.onLobbyMemberJoin).not.toHaveBeenCalled();
        expect(callbacks.onLobbyUpdate).not.toHaveBeenCalled();
        expect(callbacks.onLobbyMemberLeave).not.toHaveBeenCalled();
    });

    it('delists every room of a host connection that leaves the lobby', async () => {
        const { sub, callbacks } = await joinLobby();
        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa')));
        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-bbbb')));
        sub.emit('publication', lobbyUpdate('sc-host-b', room('room-cccc')));

        sub.emit('leave', {});
        sub.emit('leave', { info: { client: 'sc-watcher' } });
        expect(callbacks.onLobbyMemberLeave).not.toHaveBeenCalled();

        sub.emit('leave', { info: { client: 'sc-host-a' } });
        expect(callbacks.onLobbyMemberLeave.mock.calls.map(([left]) => left.game_id)).toEqual(['room-aaaa', 'room-bbbb']);

        // The remaining room is still tracked: its next publication is an update, not a new listing.
        sub.emit('publication', lobbyUpdate('sc-host-b', room('room-cccc', { filled_count: 31 })));
        expect(callbacks.onLobbyUpdate).toHaveBeenCalledTimes(1);
        expect(callbacks.onLobbyMemberJoin).toHaveBeenCalledTimes(3);
    });

    it('treats an invalid hosted room ID as a plain watcher that never publishes', async () => {
        const { sub } = await joinLobby({ gameId: 'bad' });
        sub.emit('join', { info: { client: 'sc-new' } });
        expect(sub.publish).not.toHaveBeenCalled();
        expect(sub.history).toHaveBeenCalledTimes(1);
    });

    it('unsubscribes on leave and ignores late events from the abandoned lobby', async () => {
        const { client, sub, socket, callbacks } = await joinLobby({ gameId: GAME_ID });
        expect(sub.publish).toHaveBeenCalledTimes(1);

        client.leaveLobby();
        client.leaveLobby();
        expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
        expect(socket.removeSubscription.mock.calls).toEqual([[sub]]);

        sub.emit('join', { info: { client: 'sc-new' } });
        sub.emit('leave', { info: { client: 'sc-new' } });
        sub.emit('publication', lobbyUpdate('sc-host-a', room('room-aaaa')));
        await sub.emit('subscribed');
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 9);

        expect(sub.publish).toHaveBeenCalledTimes(1);
        expect(sub.presence).toHaveBeenCalledTimes(1);
        for (const callback of Object.values(callbacks)) expect(callback).not.toHaveBeenCalled();
    });

    it('replaces the previous lobby subscription when joining again', async () => {
        const { client, sub, socket } = await joinLobby();
        const next = queueSubscription();
        client.joinLobby();

        expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
        expect(socket.removeSubscription).toHaveBeenCalledWith(sub);
        expect(next.subscribe).toHaveBeenCalledTimes(1);
        expect(transport.instances).toHaveLength(1);
    });

    it.each([
        ['presence resolves', 'presence', (lookup) => lookup.resolve({ clients: {} })],
        ['presence rejects', 'presence', (lookup) => lookup.reject(new Error('unsubscribed'))],
        ['history resolves', 'history', (lookup) => lookup.resolve({ publications: [lobbyUpdate('sc-host-a', room('room-aaaa'))] })],
        ['history rejects', 'history', (lookup) => lookup.reject(new Error('unsubscribed'))],
    ])('stays silent when %s after the lobby was left', async (_label, method, finish) => {
        const { client, sub, callbacks } = enterLobby();
        const lookup = holdCall(sub[method]);
        const subscribed = sub.emit('subscribed');
        await lookup.started;

        client.leaveLobby();
        finish(lookup);
        await subscribed;

        expect(callbacks.onLobbyPresenceChange).not.toHaveBeenCalled();
        expect(sub.publish).not.toHaveBeenCalled();
        if (method === 'presence') expect(sub.history).not.toHaveBeenCalled();
    });
});

describe('hosted lobby metadata', () => {
    it('publishes the hosted room on subscribe and again for every newcomer, without loading the directory', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
        const { client, sub, callbacks } = await joinLobby({
            gameId: GAME_ID,
            status: 'waiting',
            gameMode: 'online',
            difficulty: 'hard',
            variant: '6x6',
            hasGuest: 1,
            filledCount: 12,
            joinPolicy: 'auto',
            hostName: 'Cap tain!',
            elapsedSeconds: 12.9,
        });

        const expected = {
            type: 'lobby-update',
            data: {
                id: client.clientId,
                game_id: GAME_ID,
                status: 'waiting',
                game_mode: 'online',
                difficulty: 'hard',
                variant: '2x3',
                total_cells: 36,
                has_guest: true,
                filled_count: 12,
                join_policy: 'auto',
                host_name: 'Captain',
                elapsed_seconds: 12,
                ...client.protocolMeta,
                serverClientId: SELF,
                updated_at: Date.now(),
            },
        };
        expect(sub.publish.mock.calls).toEqual([[expected]]);
        expect(sub.history).not.toHaveBeenCalled();
        expect(callbacks.onLobbyPresenceChange).not.toHaveBeenCalled();

        vi.setSystemTime(new Date('2026-01-01T00:01:00Z'));
        sub.emit('join', { info: { client: 'sc-watcher' } });
        sub.emit('join', {});
        expect(sub.publish).toHaveBeenCalledTimes(3);
        expect(sub.publish.mock.lastCall[0]).toEqual({ ...expected, data: { ...expected.data, updated_at: Date.now() } });
    });

    it('falls back to a solo medium 9x9 room for an update without options', async () => {
        const { client, sub } = await joinLobby({ playerName: 'SwiftFox' });
        client.broadcastLobbyUpdate(GAME_ID, 'waiting', 0);

        expect(sub.publish).toHaveBeenCalledTimes(1);
        expect(sub.publish.mock.calls[0][0].data).toMatchObject({
            game_id: GAME_ID,
            status: 'waiting',
            game_mode: 'solo',
            difficulty: 'medium',
            variant: '3x3',
            total_cells: 81,
            has_guest: false,
            filled_count: 0,
            join_policy: 'confirm',
            tic_tac_toe: false,
            host_name: 'SwiftFox',
            elapsed_seconds: 0,
        });
    });

    it.each([
        [{ variant: '6x6' }, { variant: '2x3', total_cells: 36 }],
        [{ variant: '2x3' }, { variant: '2x3', total_cells: 36 }],
        [{ variant: '9x9' }, { variant: '3x3', total_cells: 81 }],
        [{ variant: 'hexagonal' }, { variant: '3x3', total_cells: 81 }],
        [{ elapsedSeconds: 90.7 }, { elapsed_seconds: 90 }],
        [{ elapsedSeconds: '125' }, { elapsed_seconds: 125 }],
        [{ elapsedSeconds: -5 }, { elapsed_seconds: 0 }],
        [{ elapsedSeconds: 'soon' }, { elapsed_seconds: 0 }],
        [{ elapsedSeconds: null }, { elapsed_seconds: 0 }],
        [{ hostName: 'Mr. <b>Host</b>' }, { host_name: 'MrbHostb' }],
        [{ hostName: '!!!' }, { host_name: 'SwiftFox' }],
        [{ hostName: 42 }, { host_name: 'SwiftFox' }],
        [{ joinPolicy: 'disabled' }, { join_policy: 'disabled' }],
        [{ joinPolicy: 'open-door' }, { join_policy: 'confirm' }],
        [{ hasGuest: 'yes', ticTacToe: 1 }, { has_guest: true, tic_tac_toe: true }],
    ])('normalizes lobby options %j to %j', async (options, expected) => {
        const { client, sub } = await joinLobby({ playerName: 'SwiftFox' });
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 10, 'easy', 'online', options);
        expect(sub.publish.mock.lastCall[0].data).toMatchObject({ game_id: GAME_ID, difficulty: 'easy', ...expected });
    });

    it('treats an unknown game mode as an online room', async () => {
        const { client, sub } = await joinLobby();
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 10, 'easy', 'versus');
        expect(sub.publish.mock.lastCall[0].data.game_mode).toBe('online');
    });

    it('ignores updates for invalid room IDs and keeps publishing the last valid room', async () => {
        const { client, sub } = await joinLobby({ gameId: GAME_ID });
        client.broadcastLobbyUpdate('bad', 'solved', 81);
        client.broadcastLobbyUpdate(undefined, 'solved', 81);
        expect(sub.publish).toHaveBeenCalledTimes(1);

        sub.emit('join', { info: { client: 'sc-watcher' } });
        expect(sub.publish.mock.lastCall[0].data).toMatchObject({ game_id: GAME_ID, status: 'waiting' });
    });

    it('does not open a transport for a lobby update outside the lobby', () => {
        const client = new OnlineGameClient({ wsConfig: WS_CONFIG });
        client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 10);
        expect(transport.instances).toHaveLength(0);
    });

    it.each([
        ['rejects', (sub) => sub.publish.mockRejectedValueOnce(new Error('offline'))],
        ['throws', (sub) => sub.publish.mockImplementationOnce(() => {
            throw new Error('not subscribed');
        })],
    ])('keeps the hosted room for the next newcomer when a publication %s', async (_label, breakPublish) => {
        const { client, sub } = await joinLobby({ gameId: GAME_ID });
        breakPublish(sub);

        expect(() => client.broadcastLobbyUpdate(GAME_ID, 'in_progress', 20, 'hard', 'online')).not.toThrow();
        await Promise.resolve();
        sub.emit('join', { info: { client: 'sc-watcher' } });

        expect(sub.publish).toHaveBeenCalledTimes(3);
        expect(sub.publish.mock.lastCall[0].data).toMatchObject({ game_id: GAME_ID, status: 'in_progress', filled_count: 20 });
    });

    it('republishes the hosted room under a changed player name', async () => {
        const { client, sub } = await joinLobby({ gameId: GAME_ID, playerName: 'SwiftFox' });
        expect(sub.publish.mock.lastCall[0].data.host_name).toBe('SwiftFox');

        expect(client.updatePlayerName('Calm Owl')).toBe('CalmOwl');
        expect(sub.publish).toHaveBeenCalledTimes(2);
        expect(sub.publish.mock.lastCall[0]).toMatchObject({
            type: 'lobby-update',
            data: { game_id: GAME_ID, host_name: 'CalmOwl' },
        });

        expect(client.updatePlayerName('CalmOwl')).toBe('CalmOwl');
        expect(sub.publish).toHaveBeenCalledTimes(2);
    });
});
