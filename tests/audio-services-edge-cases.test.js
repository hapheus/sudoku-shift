import { useLayoutEffect } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAudioPlayers } from '../src/hooks/useAudioPlayers.js';
import {
    createBackgroundMusicPlayer,
    getMusicTracks,
    saveMusicEnabled,
    saveMusicVolume,
    shuffleTracks,
} from '../src/services/background-music.js';
import { createSoundEffectsPlayer, saveSoundEnabled } from '../src/services/sound-effects.js';

const GESTURE_EVENTS = ['pointerdown', 'touchstart', 'keydown', 'click'];

const ONE_TRACK = [{ id: '01.mp3', title: '01', src: '/01.mp3' }];
const THREE_TRACKS = [
    { id: '01.mp3', title: '01', src: '/01.mp3' },
    { id: '02.mp3', title: '02', src: '/02.mp3' },
    { id: '03.mp3', title: '03', src: '/03.mp3' },
];

async function flushPromises() {
    for (let i = 0; i < 5; i += 1) {
        await Promise.resolve();
    }
}

function createMemoryStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return {
        getItem: (key) => (values.has(key) ? values.get(key) : null),
        setItem: (key, value) => {
            values.set(key, String(value));
        },
        removeItem: (key) => {
            values.delete(key);
        },
    };
}

function createGestureWindow(extra = {}) {
    return Object.assign(new EventTarget(), extra);
}

function tap(win) {
    win.dispatchEvent(new Event('pointerdown'));
}

function createMockAudio() {
    const listeners = new Map();

    const audio = {
        src: '',
        preload: '',
        volume: 1,
        muted: false,
        loop: false,
        playsInline: false,
        paused: true,
        currentTime: 0,
        setAttribute: vi.fn(),
        addEventListener: vi.fn((type, fn) => {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        }),
        removeEventListener: vi.fn((type, fn) => {
            listeners.get(type)?.delete(fn);
        }),
        play: vi.fn(() => {
            audio.paused = false;
            return Promise.resolve();
        }),
        pause: vi.fn(() => {
            audio.paused = true;
        }),
        emit(type) {
            for (const fn of listeners.get(type) || []) {
                fn();
            }
        },
        listenerCount(type) {
            return listeners.get(type)?.size ?? 0;
        },
    };
    return audio;
}

function createMockDocument(initialVisibility = 'visible') {
    const listeners = new Map();
    return {
        visibilityState: initialVisibility,
        addEventListener: (type, fn) => {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener: (type, fn) => {
            listeners.get(type)?.delete(fn);
        },
        setVisibility(state) {
            this.visibilityState = state;
            for (const fn of listeners.get('visibilitychange') || []) fn();
        },
        listenerCount(type) {
            return listeners.get(type)?.size ?? 0;
        },
    };
}

function createMockMusicGraph({ state = 'running', gainParam = null } = {}) {
    const gainNode = {
        gain: gainParam || {
            value: 1,
            setTargetAtTime: vi.fn((value) => {
                gainNode.gain.value = value;
            }),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
    };
    const sourceNode = {
        connect: vi.fn(),
        disconnect: vi.fn(),
    };
    const ctx = {
        currentTime: 5,
        state,
        destination: { kind: 'destination' },
        resume: vi.fn(() => {
            ctx.state = 'running';
            return Promise.resolve();
        }),
        close: vi.fn(),
        createMediaElementSource: vi.fn(() => sourceNode),
        createGain: vi.fn(() => gainNode),
    };
    return { ctx, gainNode, sourceNode };
}

function createMockSfxContext({ initialState = 'running' } = {}) {
    const oscillators = [];
    const gains = [];
    const filters = [];
    let state = initialState;

    const ctx = {
        currentTime: 10,
        destination: { kind: 'destination' },
        get state() {
            return state;
        },
        resume: vi.fn(() => {
            state = 'running';
            return Promise.resolve();
        }),
        close: vi.fn(),
        createOscillator: vi.fn(() => {
            const osc = {
                type: 'sine',
                frequency: {
                    setValueAtTime: vi.fn(),
                    exponentialRampToValueAtTime: vi.fn(),
                },
                connect: vi.fn(),
                start: vi.fn(),
                stop: vi.fn(),
            };
            oscillators.push(osc);
            return osc;
        }),
        createGain: vi.fn(() => {
            const gain = {
                gain: {
                    setValueAtTime: vi.fn(),
                    linearRampToValueAtTime: vi.fn(),
                    exponentialRampToValueAtTime: vi.fn(),
                },
                connect: vi.fn(),
            };
            gains.push(gain);
            return gain;
        }),
        createBiquadFilter: vi.fn(() => {
            const filter = {
                type: '',
                frequency: { setValueAtTime: vi.fn() },
                connect: vi.fn(),
            };
            filters.push(filter);
            return filter;
        }),
        __oscillators: oscillators,
        __gains: gains,
        __filters: filters,
    };

    return ctx;
}

function describeTones(ctx, from = 0) {
    return ctx.__oscillators.slice(from).map((osc) => ({
        type: osc.type,
        freq: osc.frequency.setValueAtTime.mock.calls[0][0],
        start: osc.start.mock.calls[0][0],
        stop: osc.stop.mock.calls[0][0],
    }));
}

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
});

describe('background music helpers', () => {
    it('derives readable titles from file names and ignores modules without a usable URL', () => {
        const tracks = getMusicTracks({
            '../assets/music/petals_on-glass.mp3': '/assets/petals.mp3',
            '../assets/music/broken.mp3': '',
            '../assets/music/not-a-url.mp3': { default: '/nope.mp3' },
            '../assets/music/___.ogg': '/assets/underscores.ogg',
        });

        expect(tracks).toEqual([
            { id: '___.ogg', title: '___.ogg', src: '/assets/underscores.ogg' },
            { id: 'petals_on-glass.mp3', title: 'petals on glass', src: '/assets/petals.mp3' },
        ]);
        expect(getMusicTracks(null)).toEqual([]);
    });

    it('shuffles a copy deterministically for a given random source and tolerates bad input', () => {
        const random = vi.fn(() => 0);
        const shuffled = shuffleTracks(THREE_TRACKS, random);

        expect(shuffled.map((track) => track.id)).toEqual(['02.mp3', '03.mp3', '01.mp3']);
        expect(THREE_TRACKS.map((track) => track.id)).toEqual(['01.mp3', '02.mp3', '03.mp3']);
        expect(random).toHaveBeenCalledTimes(2);

        expect(shuffleTracks(THREE_TRACKS, () => 1).map((track) => track.id)).toEqual(['01.mp3', '02.mp3', '03.mp3']);
        expect(shuffleTracks(null)).toEqual([]);
        expect(shuffleTracks('01.mp3')).toEqual([]);
    });

    it('falls back to Math.random when the random source is not callable', () => {
        const mathRandom = vi.spyOn(Math, 'random').mockReturnValue(0);

        expect(shuffleTracks(THREE_TRACKS, null).map((track) => track.id)).toEqual(['02.mp3', '03.mp3', '01.mp3']);
        expect(mathRandom).toHaveBeenCalledTimes(2);
    });
});

describe('BackgroundMusicPlayer edge cases', () => {
    function createPlayer(options = {}) {
        const audio = options.audio || createMockAudio();
        const win = options.win || createGestureWindow();
        const player = createBackgroundMusicPlayer({
            tracks: ONE_TRACK,
            shuffle: false,
            audioFactory: () => audio,
            win,
            doc: null,
            ...options.config,
        });
        return { audio, win, player };
    }

    describe('missing tracks, audio element or storage', () => {
        it('never creates an audio element when there are no tracks', () => {
            saveMusicEnabled(true);
            const audioFactory = vi.fn(() => createMockAudio());
            const player = createBackgroundMusicPlayer({ tracks: [], audioFactory, doc: null, win: createGestureWindow() });

            player.start();
            player.setEnabled(true);
            player.playNext();

            expect(audioFactory).not.toHaveBeenCalled();
            expect(player.getTracks()).toEqual([]);
            expect(player.getCurrentTrack()).toBeNull();
            player.destroy();
        });

        it('keeps tracking preferences when the platform provides no audio element', () => {
            const audioFactory = vi.fn(() => null);
            const player = createBackgroundMusicPlayer({
                tracks: THREE_TRACKS,
                shuffle: false,
                audioFactory,
                doc: null,
                win: createGestureWindow(),
            });

            player.start();
            player.setEnabled(true);
            player.setVolume(0.3);
            player.playNext();

            expect(audioFactory).toHaveBeenCalled();
            expect(player.isEnabled()).toBe(true);
            expect(player.getVolume()).toBe(0.3);
            expect(player.getCurrentTrack()).toEqual(THREE_TRACKS[1]);
            expect(localStorage.getItem('sudoku_music_enabled')).toBe('true');
            expect(localStorage.getItem('sudoku_music_volume')).toBe('0.3');
            player.destroy();
        });

        it('does not treat an element without play() as playable', () => {
            saveMusicEnabled(true);
            const silentElement = { src: '', addEventListener: vi.fn(), removeEventListener: vi.fn() };
            const player = createBackgroundMusicPlayer({
                tracks: ONE_TRACK,
                audioFactory: () => silentElement,
                doc: null,
                win: createGestureWindow(),
            });

            expect(() => player.start()).not.toThrow();
            expect(silentElement.src).toBe('/01.mp3');
            expect(silentElement.loop).toBe(true);

            player.destroy();
            expect(silentElement.src).toBe('');
        });

        it('builds a native inline-playing Audio element when no factory is injected', async () => {
            saveMusicEnabled(true);
            const played = [];
            vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
                played.push(this);
                return Promise.resolve();
            });
            const player = createBackgroundMusicPlayer({ tracks: ONE_TRACK, win: createGestureWindow(), doc: null });

            player.start();
            await flushPromises();

            expect(played).toHaveLength(1);
            expect(played[0]).toBeInstanceOf(window.HTMLAudioElement);
            expect(played[0].getAttribute('src')).toBe('/01.mp3');
            expect(played[0].hasAttribute('playsinline')).toBe(true);
            expect(played[0].loop).toBe(true);
            expect(played[0].volume).toBe(0.45);
            player.destroy();
        });

        it('reads and writes preferences through an injected storage only', () => {
            const storage = createMemoryStorage({ sudoku_music_enabled: 'true', sudoku_music_volume: '0.8' });
            const { player, audio } = createPlayer({ config: { storage } });

            expect(player.isEnabled()).toBe(true);
            expect(player.getVolume()).toBe(0.8);

            player.start();
            expect(audio.volume).toBe(0.8);
            player.setEnabled(false);
            player.setVolume(0.1);

            expect(storage.getItem('sudoku_music_enabled')).toBe('false');
            expect(storage.getItem('sudoku_music_volume')).toBe('0.1');
            expect(localStorage.getItem('sudoku_music_enabled')).toBeNull();
            expect(localStorage.getItem('sudoku_music_volume')).toBeNull();
            player.destroy();
        });

        it('works in memory when storage is unavailable', async () => {
            const { player, audio } = createPlayer({ config: { storage: null } });

            expect(player.isEnabled()).toBe(true);
            expect(player.getVolume()).toBe(0.45);

            player.start();
            await flushPromises();
            expect(audio.play).toHaveBeenCalledTimes(1);

            player.setEnabled(false);
            expect(player.isEnabled()).toBe(false);
            player.setEnabled(true);
            player.setVolume(0.6);
            await flushPromises();

            expect(audio.play).toHaveBeenCalledTimes(2);
            expect(player.getVolume()).toBe(0.6);
            expect(localStorage.getItem('sudoku_music_enabled')).toBeNull();
            player.destroy();
        });
    });

    describe('volume', () => {
        it('clamps out-of-range volumes and keeps the previous level for non-numeric input', () => {
            const { player, audio } = createPlayer();
            player.start();

            player.setVolume(7);
            expect(player.getVolume()).toBe(1);
            expect(audio.volume).toBe(1);
            expect(localStorage.getItem('sudoku_music_volume')).toBe('1');

            player.setVolume('loud');
            expect(player.getVolume()).toBe(1);
            expect(localStorage.getItem('sudoku_music_volume')).toBe('1');

            player.setVolume(-3);
            expect(player.getVolume()).toBe(0);
            expect(audio.muted).toBe(true);
            expect(localStorage.getItem('sudoku_music_volume')).toBe('0');
            player.destroy();
        });

        it('lets a configured default volume override the stored one, clamped to the valid range', () => {
            saveMusicVolume(0.9);
            const quiet = createPlayer({ config: { defaultVolume: 0.25 } });
            quiet.player.start();
            expect(quiet.player.getVolume()).toBe(0.25);
            expect(quiet.audio.volume).toBe(0.25);
            quiet.player.destroy();

            const tooLoud = createPlayer({ config: { defaultVolume: 5 } });
            expect(tooLoud.player.getVolume()).toBe(1);
            tooLoud.player.destroy();

            const muted = createPlayer({ config: { defaultVolume: 0 } });
            muted.player.start();
            expect(muted.audio.muted).toBe(true);
            muted.player.destroy();
        });

        it.each([
            [
                'only supports setValueAtTime',
                () => {
                    const param = { value: 1 };
                    param.setValueAtTime = vi.fn((value) => {
                        param.value = value;
                    });
                    return param;
                },
            ],
            ['only exposes a plain value', () => ({ value: 1 })],
            [
                'throws while scheduling',
                () => ({
                    value: 1,
                    setTargetAtTime: vi.fn(() => {
                        throw new Error('InvalidStateError');
                    }),
                }),
            ],
        ])('still applies the perceptual gain when the gain parameter %s', (_label, createGainParam) => {
            saveMusicEnabled(true);
            const { ctx, gainNode } = createMockMusicGraph({ gainParam: createGainParam() });
            const { player, audio } = createPlayer({ config: { contextFactory: () => ctx } });

            player.start();
            expect(gainNode.gain.value).toBeCloseTo(0.45 * 0.45, 5);

            player.setVolume(0.5);
            expect(gainNode.gain.value).toBeCloseTo(0.25, 5);
            expect(audio.volume).toBe(1);
            player.destroy();
        });
    });

    describe('Web Audio graph', () => {
        it('uses the prefixed webkitAudioContext when it is the only one available', () => {
            saveMusicEnabled(true);
            const { ctx, gainNode, sourceNode } = createMockMusicGraph();
            const win = createGestureWindow({
                webkitAudioContext: function WebkitAudioContext() {
                    return ctx;
                },
            });
            const { player, audio } = createPlayer({ win });

            player.start();

            expect(ctx.createMediaElementSource).toHaveBeenCalledWith(audio);
            expect(sourceNode.connect).toHaveBeenCalledWith(gainNode);
            expect(gainNode.connect).toHaveBeenCalledWith(ctx.destination);
            expect(audio.volume).toBe(1);
            expect(gainNode.gain.value).toBeCloseTo(0.45 * 0.45, 5);
            player.destroy();
        });

        it.each([
            [
                'the AudioContext constructor throws',
                () => ({
                    win: createGestureWindow({
                        AudioContext: function AudioContext() {
                            throw new Error('NotSupportedError');
                        },
                    }),
                }),
            ],
            [
                'the media element cannot be routed',
                () => {
                    const { ctx } = createMockMusicGraph();
                    ctx.createMediaElementSource = vi.fn(() => {
                        throw new Error('InvalidStateError');
                    });
                    return { config: { contextFactory: () => ctx } };
                },
            ],
            [
                'the context cannot create gain nodes',
                () => {
                    const { ctx } = createMockMusicGraph();
                    delete ctx.createGain;
                    return { config: { contextFactory: () => ctx } };
                },
            ],
            ['the context factory yields nothing', () => ({ config: { contextFactory: () => null } })],
        ])('falls back to the element volume and keeps playing when %s', async (_label, createOptions) => {
            saveMusicEnabled(true);
            const { player, audio } = createPlayer(createOptions());

            player.start();
            await flushPromises();
            expect(audio.play).toHaveBeenCalledTimes(1);
            expect(audio.volume).toBe(0.45);

            player.setVolume(0.2);
            expect(audio.volume).toBe(0.2);
            expect(audio.muted).toBe(false);
            player.destroy();
        });

        it('tears the graph down once, even when disconnecting or closing fails', () => {
            saveMusicEnabled(true);
            const { ctx, gainNode, sourceNode } = createMockMusicGraph();
            sourceNode.disconnect.mockImplementation(() => {
                throw new Error('already disconnected');
            });
            gainNode.disconnect.mockImplementation(() => {
                throw new Error('already disconnected');
            });
            ctx.close.mockImplementation(() => {
                throw new Error('already closed');
            });
            const { player, audio } = createPlayer({ config: { contextFactory: () => ctx } });
            player.start();

            expect(() => player.destroy()).not.toThrow();
            player.destroy();

            expect(sourceNode.disconnect).toHaveBeenCalledTimes(1);
            expect(gainNode.disconnect).toHaveBeenCalledTimes(1);
            expect(ctx.close).toHaveBeenCalledTimes(1);
            expect(audio.pause).toHaveBeenCalledTimes(1);
            expect(audio.src).toBe('');
            expect(audio.listenerCount('ended')).toBe(0);
            expect(audio.listenerCount('error')).toBe(0);
        });
    });

    describe('autoplay unlocking', () => {
        it('retries on the next user gesture after the audio context refuses to resume', async () => {
            saveMusicEnabled(true);
            const { ctx } = createMockMusicGraph({ state: 'suspended' });
            ctx.resume = vi.fn()
                .mockImplementationOnce(() => Promise.reject(new Error('NotAllowedError')))
                .mockImplementation(() => {
                    ctx.state = 'running';
                    return Promise.resolve();
                });
            const { player, audio, win } = createPlayer({ config: { contextFactory: () => ctx } });

            player.start();
            await flushPromises();
            expect(ctx.resume).toHaveBeenCalledTimes(1);
            expect(ctx.state).toBe('suspended');
            expect(audio.play).toHaveBeenCalledTimes(1);

            tap(win);
            await flushPromises();
            expect(ctx.resume).toHaveBeenCalledTimes(2);
            expect(ctx.state).toBe('running');
            expect(audio.play).toHaveBeenCalledTimes(2);

            tap(win);
            await flushPromises();
            expect(audio.play).toHaveBeenCalledTimes(2);
            player.destroy();
        });

        it('keeps playing when resuming the audio context throws or returns nothing', async () => {
            saveMusicEnabled(true);
            const throwing = createMockMusicGraph({ state: 'suspended' });
            throwing.ctx.resume = vi.fn(() => {
                throw new Error('InvalidStateError');
            });
            const first = createPlayer({ config: { contextFactory: () => throwing.ctx } });
            first.player.start();
            await flushPromises();
            expect(throwing.ctx.resume).toHaveBeenCalled();
            expect(first.audio.play).toHaveBeenCalledTimes(1);
            first.player.destroy();

            const legacy = createMockMusicGraph({ state: 'suspended' });
            legacy.ctx.resume = vi.fn(() => undefined);
            const second = createPlayer({ config: { contextFactory: () => legacy.ctx } });
            second.player.start();
            await flushPromises();
            expect(legacy.ctx.resume).toHaveBeenCalled();
            expect(second.audio.play).toHaveBeenCalledTimes(1);
            second.player.destroy();
        });

        it('retries on a user gesture after play() throws synchronously', () => {
            saveMusicEnabled(true);
            const audio = createMockAudio();
            audio.play
                .mockImplementationOnce(() => {
                    throw new Error('NotAllowedError');
                })
                .mockImplementation(() => {
                    audio.paused = false;
                });
            const { player, win } = createPlayer({ audio });

            player.start();
            expect(audio.play).toHaveBeenCalledTimes(1);
            expect(audio.paused).toBe(true);

            tap(win);
            expect(audio.play).toHaveBeenCalledTimes(2);
            expect(audio.paused).toBe(false);

            tap(win);
            expect(audio.play).toHaveBeenCalledTimes(2);
            player.destroy();
        });

        it('keeps waiting for a gesture while a legacy play() starts but the audio context stays suspended', () => {
            saveMusicEnabled(true);
            const { ctx } = createMockMusicGraph({ state: 'suspended' });
            ctx.resume = vi.fn(() => undefined);
            const audio = createMockAudio();
            audio.play.mockImplementation(() => {
                audio.paused = false;
            });
            const { player, win } = createPlayer({ audio, config: { contextFactory: () => ctx } });

            player.start();
            expect(audio.play).toHaveBeenCalledTimes(1);

            tap(win);
            expect(audio.play).toHaveBeenCalledTimes(2);

            ctx.state = 'running';
            tap(win);
            expect(audio.play).toHaveBeenCalledTimes(3);

            tap(win);
            expect(audio.play).toHaveBeenCalledTimes(3);
            player.destroy();
        });

        it('does not restart music from a later gesture when it was switched off while playback was starting', async () => {
            saveMusicEnabled(true);
            const { ctx } = createMockMusicGraph({ state: 'suspended' });
            ctx.resume = vi.fn(() => new Promise(() => {}));
            const audio = createMockAudio();
            let resolvePlay;
            audio.play.mockImplementation(() => new Promise((resolve) => {
                resolvePlay = resolve;
            }));
            const { player, win } = createPlayer({ audio, config: { contextFactory: () => ctx } });

            player.start();
            player.setEnabled(false);
            resolvePlay();
            await flushPromises();

            tap(win);
            await flushPromises();
            expect(audio.play).toHaveBeenCalledTimes(1);
            expect(audio.pause).toHaveBeenCalledTimes(1);
            expect(localStorage.getItem('sudoku_music_enabled')).toBe('false');

            const removeListener = vi.spyOn(win, 'removeEventListener');
            tap(win);
            expect(removeListener).not.toHaveBeenCalled();
            player.destroy();
        });

        it('stops listening for gestures once destroyed, even if playback had been blocked', async () => {
            saveMusicEnabled(true);
            const audio = createMockAudio();
            audio.play.mockImplementation(() => Promise.reject(new Error('NotAllowedError')));
            const { player, win } = createPlayer({ audio });

            player.start();
            await flushPromises();
            player.destroy();

            tap(win);
            await flushPromises();
            expect(audio.play).toHaveBeenCalledTimes(1);

            player.start();
            player.setEnabled(true);
            player.playNext();
            expect(audio.play).toHaveBeenCalledTimes(1);
        });
    });

    describe('track rotation and errors', () => {
        it('restarts a single track from the beginning on playNext', async () => {
            saveMusicEnabled(true);
            const { player, audio } = createPlayer();
            player.start();
            await flushPromises();
            audio.currentTime = 30;

            player.playNext();

            expect(audio.currentTime).toBe(0);
            expect(audio.src).toBe('/01.mp3');
            expect(player.getCurrentIndex()).toBe(0);
            expect(audio.play).toHaveBeenCalledTimes(2);
            player.destroy();
        });

        it('cues the next track without playing it while music is disabled', () => {
            saveMusicEnabled(false);
            const { player, audio } = createPlayer({ config: { tracks: THREE_TRACKS } });
            player.start();

            player.playNext();

            expect(player.getCurrentIndex()).toBe(1);
            expect(player.getCurrentTrack()).toEqual(THREE_TRACKS[1]);
            expect(audio.src).toBe('/02.mp3');
            expect(audio.play).not.toHaveBeenCalled();
            player.destroy();
        });

        it('tolerates an element that cannot seek yet when changing tracks', () => {
            saveMusicEnabled(true);
            const audio = createMockAudio();
            Object.defineProperty(audio, 'currentTime', {
                get: () => 12,
                set: () => {
                    throw new Error('InvalidStateError');
                },
            });
            const { player } = createPlayer({ audio, config: { tracks: THREE_TRACKS } });
            player.start();

            expect(() => player.playNext()).not.toThrow();
            expect(audio.src).toBe('/02.mp3');
            expect(audio.play).toHaveBeenCalledTimes(2);
            player.destroy();
        });

        it('skips a track that fails to load and stops once every track has failed in a row', async () => {
            saveMusicEnabled(true);
            const audio = createMockAudio();
            audio.play.mockImplementation(() => Promise.reject(new Error('NotSupportedError')));
            const { player } = createPlayer({ audio, config: { tracks: THREE_TRACKS } });
            player.start();
            await flushPromises();

            audio.emit('error');
            await flushPromises();
            expect(player.getCurrentTrack().id).toBe('02.mp3');
            expect(audio.src).toBe('/02.mp3');

            audio.emit('error');
            await flushPromises();
            expect(player.getCurrentTrack().id).toBe('03.mp3');
            expect(audio.play).toHaveBeenCalledTimes(3);

            audio.emit('error');
            audio.emit('error');
            await flushPromises();
            expect(player.getCurrentTrack().id).toBe('03.mp3');
            expect(audio.play).toHaveBeenCalledTimes(3);
            player.destroy();
        });

        it('forgets earlier failures once a track plays, so isolated errors keep skipping ahead', async () => {
            saveMusicEnabled(true);
            const { player, audio } = createPlayer({ config: { tracks: THREE_TRACKS } });
            player.start();
            await flushPromises();

            for (const expectedId of ['02.mp3', '03.mp3', '01.mp3', '02.mp3']) {
                audio.emit('error');
                await flushPromises();
                expect(player.getCurrentTrack().id).toBe(expectedId);
            }
            expect(audio.play).toHaveBeenCalledTimes(5);
            player.destroy();
        });

        it('ignores load errors for a single track or while disabled, and track ends while disabled', async () => {
            saveMusicEnabled(true);
            const single = createPlayer();
            single.player.start();
            await flushPromises();
            single.audio.emit('error');
            expect(single.audio.play).toHaveBeenCalledTimes(1);
            single.player.destroy();

            const multi = createPlayer({ config: { tracks: THREE_TRACKS } });
            multi.player.start();
            await flushPromises();
            multi.player.setEnabled(false);
            multi.audio.emit('error');
            multi.audio.emit('ended');
            expect(multi.player.getCurrentIndex()).toBe(0);
            expect(multi.audio.src).toBe('/01.mp3');
            expect(multi.audio.play).toHaveBeenCalledTimes(1);
            multi.player.destroy();
        });

        it('reports the playlist position as tracks finish', async () => {
            saveMusicEnabled(true);
            const { player, audio } = createPlayer({ config: { tracks: THREE_TRACKS } });
            player.start();
            await flushPromises();
            expect(player.getCurrentIndex()).toBe(0);
            expect(audio.loop).toBe(false);

            audio.emit('ended');
            expect(player.getCurrentIndex()).toBe(1);
            audio.emit('ended');
            audio.emit('ended');
            expect(player.getCurrentIndex()).toBe(0);
            player.destroy();
        });
    });

    describe('page visibility', () => {
        it('waits until the page becomes visible before starting playback', async () => {
            saveMusicEnabled(true);
            const doc = createMockDocument('hidden');
            const { player, audio } = createPlayer({ config: { doc } });

            player.start();
            await flushPromises();
            expect(audio.play).not.toHaveBeenCalled();

            doc.setVisibility('visible');
            await flushPromises();
            expect(audio.play).toHaveBeenCalledTimes(1);
            expect(audio.paused).toBe(false);
            player.destroy();
        });

        it('does not start music on return to the page while music is disabled', () => {
            saveMusicEnabled(false);
            const doc = createMockDocument('visible');
            const { player, audio } = createPlayer({ config: { doc } });
            player.start();

            doc.setVisibility('hidden');
            doc.setVisibility('visible');

            expect(audio.play).not.toHaveBeenCalled();
            player.destroy();
        });

        it('resumes a suspended audio context on return without restarting audio that is still playing', async () => {
            saveMusicEnabled(true);
            const doc = createMockDocument('visible');
            const { ctx } = createMockMusicGraph();
            const { player, audio } = createPlayer({ config: { doc, contextFactory: () => ctx } });
            player.start();
            await flushPromises();
            expect(ctx.resume).not.toHaveBeenCalled();

            ctx.state = 'suspended';
            doc.setVisibility('visible');
            await flushPromises();

            expect(ctx.resume).toHaveBeenCalledTimes(1);
            expect(audio.play).toHaveBeenCalledTimes(1);
            player.destroy();
        });

        it('stops reacting to visibility changes after being destroyed', async () => {
            saveMusicEnabled(true);
            const doc = createMockDocument('visible');
            const { player, audio } = createPlayer({ config: { doc } });
            player.start();
            await flushPromises();
            expect(doc.listenerCount('visibilitychange')).toBe(1);

            player.destroy();
            expect(doc.listenerCount('visibilitychange')).toBe(0);

            doc.setVisibility('hidden');
            doc.setVisibility('visible');
            expect(audio.pause).toHaveBeenCalledTimes(1);
            expect(audio.play).toHaveBeenCalledTimes(1);
        });
    });
});

describe('SoundEffectsPlayer edge cases', () => {
    function createPlayer({ ctx = createMockSfxContext(), win = createGestureWindow(), ...config } = {}) {
        const player = createSoundEffectsPlayer({ contextFactory: () => ctx, win, ...config });
        return { ctx, win, player };
    }

    function gestureListenerCalls(spy) {
        return spy.mock.calls.map(([type]) => type);
    }

    describe('unavailable Web Audio', () => {
        it('reports effects as not played when the browser has no AudioContext', () => {
            const player = createSoundEffectsPlayer({ win: createGestureWindow() });

            expect(player.playCorrectDigit()).toBe(false);
            expect(player.play('solved')).toBe(false);
            expect(() => player.unlock()).not.toThrow();
            player.destroy();
        });

        it('reports effects as not played when constructing the AudioContext throws, and retries later', () => {
            const AudioContext = vi.fn(function AudioContext() {
                throw new Error('NotSupportedError');
            });
            const player = createSoundEffectsPlayer({ win: createGestureWindow({ AudioContext }) });

            expect(player.playCorrectDigit()).toBe(false);
            expect(player.playWrongDigit()).toBe(false);
            expect(AudioContext).toHaveBeenCalledTimes(2);
            player.destroy();
        });

        it('rejects a context that cannot synthesize tones', () => {
            const incomplete = { createGain: vi.fn() };
            const withoutOscillators = createSoundEffectsPlayer({
                contextFactory: () => incomplete,
                win: createGestureWindow(),
            });
            expect(withoutOscillators.playUnitCompleted()).toBe(false);
            expect(incomplete.createGain).not.toHaveBeenCalled();
            withoutOscillators.destroy();

            const withoutContext = createSoundEffectsPlayer({ contextFactory: () => null, win: createGestureWindow() });
            expect(withoutContext.playUnitCompleted()).toBe(false);
            withoutContext.destroy();
        });

        it('uses the prefixed webkitAudioContext when it is the only one available', () => {
            const ctx = createMockSfxContext();
            const win = createGestureWindow({
                webkitAudioContext: function WebkitAudioContext() {
                    return ctx;
                },
            });
            const player = createSoundEffectsPlayer({ win });

            expect(player.playCorrectDigit()).toBe(true);
            expect(ctx.__oscillators).toHaveLength(2);
            expect(ctx.__gains[0].connect).toHaveBeenCalledWith(ctx.destination);
            player.destroy();
        });

        it('never lets a Web Audio scheduling failure escape into gameplay', () => {
            const ctx = createMockSfxContext();
            ctx.createOscillator.mockImplementation(() => {
                throw new Error('InvalidStateError');
            });
            const { player } = createPlayer({ ctx });

            expect(() => player.playGameSolved()).not.toThrow();
            expect(ctx.createOscillator).toHaveBeenCalledTimes(1);
            player.destroy();
        });
    });

    describe('gesture unlocking', () => {
        it('listens for the first gesture only while sound is enabled', () => {
            saveSoundEnabled(false);
            const win = createGestureWindow();
            const addListener = vi.spyOn(win, 'addEventListener');
            const removeListener = vi.spyOn(win, 'removeEventListener');
            const { player, ctx } = createPlayer({ win });

            expect(addListener).not.toHaveBeenCalled();

            player.setEnabled(true);
            expect(gestureListenerCalls(addListener)).toEqual(GESTURE_EVENTS);

            player.setEnabled(false);
            expect(gestureListenerCalls(removeListener)).toEqual(GESTURE_EVENTS);

            tap(win);
            expect(ctx.createGain).not.toHaveBeenCalled();
            player.destroy();
        });

        it('creates a running context on the first gesture and then stops listening', () => {
            const win = createGestureWindow();
            const removeListener = vi.spyOn(win, 'removeEventListener');
            const contextFactory = vi.fn(() => createMockSfxContext());
            const player = createSoundEffectsPlayer({ contextFactory, win });

            tap(win);
            expect(contextFactory).toHaveBeenCalledTimes(1);
            expect(gestureListenerCalls(removeListener)).toEqual(GESTURE_EVENTS);
            player.destroy();
        });

        it('resumes a suspended context on a gesture and stops listening once it is running', async () => {
            const ctx = createMockSfxContext({ initialState: 'suspended' });
            const win = createGestureWindow();
            const removeListener = vi.spyOn(win, 'removeEventListener');
            const { player } = createPlayer({ ctx, win });

            tap(win);
            expect(ctx.resume).toHaveBeenCalledTimes(1);
            expect(removeListener).not.toHaveBeenCalled();

            await flushPromises();
            expect(gestureListenerCalls(removeListener)).toEqual(GESTURE_EVENTS);
            expect(ctx.__oscillators).toHaveLength(0);
            player.destroy();
        });

        it('keeps listening for another gesture when resuming is rejected', async () => {
            const ctx = createMockSfxContext({ initialState: 'suspended' });
            ctx.resume.mockImplementation(() => Promise.reject(new Error('NotAllowedError')));
            const { player, win } = createPlayer({ ctx });

            tap(win);
            await flushPromises();
            tap(win);
            await flushPromises();

            expect(ctx.resume).toHaveBeenCalledTimes(2);
            player.destroy();
        });

        it('ignores unlock requests after being destroyed', () => {
            const contextFactory = vi.fn(() => createMockSfxContext());
            const win = createGestureWindow();
            const player = createSoundEffectsPlayer({ contextFactory, win });

            player.destroy();
            player.unlock();
            tap(win);

            expect(contextFactory).not.toHaveBeenCalled();
        });
    });

    describe('suspended context while playing', () => {
        it('schedules immediately when a legacy resume() returns nothing', () => {
            const ctx = createMockSfxContext({ initialState: 'suspended' });
            ctx.resume.mockImplementation(() => undefined);
            const { player } = createPlayer({ ctx });

            expect(player.playCorrectDigit()).toBe(true);
            expect(ctx.__oscillators).toHaveLength(2);
            player.destroy();
        });

        it('reports the effect as not played when resume() throws', () => {
            const ctx = createMockSfxContext({ initialState: 'suspended' });
            ctx.resume.mockImplementation(() => {
                throw new Error('InvalidStateError');
            });
            const { player } = createPlayer({ ctx });

            expect(player.playCorrectDigit()).toBe(false);
            expect(ctx.__oscillators).toHaveLength(0);
            player.destroy();
        });

        it('schedules nothing when resuming is rejected', async () => {
            const ctx = createMockSfxContext({ initialState: 'suspended' });
            ctx.resume.mockImplementation(() => Promise.reject(new Error('NotAllowedError')));
            const { player } = createPlayer({ ctx });

            expect(player.playCorrectDigit()).toBe(true);
            await flushPromises();

            expect(ctx.__oscillators).toHaveLength(0);
            player.destroy();
        });

        it.each([
            ['sound is disabled', (player) => player.setEnabled(false)],
            ['the player is destroyed', (player) => player.destroy()],
        ])('drops a pending effect when %s before the context resumes', async (_label, interrupt) => {
            const ctx = createMockSfxContext({ initialState: 'suspended' });
            const { player } = createPlayer({ ctx });

            expect(player.playGameSolved()).toBe(true);
            interrupt(player);
            await flushPromises();

            expect(ctx.__oscillators).toHaveLength(0);
            player.destroy();
        });
    });

    describe('effect variants', () => {
        it.each([
            ['correct', 'playCorrectDigit'],
            ['wrong', 'playWrongDigit'],
            ['unit', 'playUnitCompleted'],
            ['solved', 'playGameSolved'],
            ['cheer', 'playSpectatorCheer'],
            ['shift', 'playShift'],
            ['fist-bump', 'playFistBump'],
            ['retro-activate', 'playRetroActivate'],
            ['retro-exit', 'playRetroExit'],
        ])('play("%s") synthesizes the same tones as %s()', (effect, method) => {
            const { player, ctx } = createPlayer();

            expect(player[method]()).toBe(true);
            const direct = describeTones(ctx);
            expect(direct.length).toBeGreaterThan(0);

            expect(player.play(effect)).toBe(true);
            expect(describeTones(ctx, direct.length)).toEqual(direct);
            player.destroy();
        });

        it('gives every named effect its own sound and rejects unknown effect names', () => {
            const { player, ctx } = createPlayer();
            const effects = ['correct', 'wrong', 'unit', 'solved', 'cheer', 'shift', 'fist-bump', 'retro-activate', 'retro-exit'];

            const signatures = effects.map((effect) => {
                const from = ctx.__oscillators.length;
                player.play(effect);
                return JSON.stringify(describeTones(ctx, from).map(({ type, freq }) => [type, freq]));
            });
            expect(new Set(signatures).size).toBe(effects.length);

            const before = ctx.__oscillators.length;
            expect(player.play('explosion')).toBe(false);
            expect(player.play()).toBe(false);
            expect(ctx.__oscillators).toHaveLength(before);
            player.destroy();
        });

        it.each([
            ['playCorrectDigit', 2],
            ['playUnitCompleted', 4],
            ['playGameSolved', 6],
            ['playSpectatorCheer', 6],
            ['playFistBump', 4],
        ])('turns %s into a filtered square-wave arpeggio of %i notes in retro mode', (method, noteCount) => {
            const { player, ctx } = createPlayer();

            player[method]();
            const modernTones = describeTones(ctx);
            expect(modernTones.some((tone) => tone.type === 'square')).toBe(false);
            const filtersBefore = ctx.__filters.length;

            player.setRetroMode(true);
            expect(player[method]()).toBe(true);
            const retroTones = describeTones(ctx, modernTones.length);

            expect(retroTones).toHaveLength(noteCount);
            expect(retroTones.every((tone) => tone.type === 'square')).toBe(true);
            expect(ctx.__filters.length - filtersBefore).toBe(noteCount);
            retroTones.slice(1).forEach((tone, index) => {
                expect(tone.start).toBeGreaterThan(retroTones[index].start);
            });
            const heldNote = retroTones.at(-1);
            expect(heldNote.stop - heldNote.start).toBeGreaterThan(retroTones[0].stop - retroTones[0].start);

            player.setRetroMode(false);
            const from = ctx.__oscillators.length;
            player[method]();
            expect(describeTones(ctx, from)).toEqual(modernTones);
            player.destroy();
        });

        it('replaces the wrong-digit thud with a single falling sawtooth buzz in retro mode', () => {
            const { player, ctx } = createPlayer();
            player.setRetroMode(true);

            expect(player.playWrongDigit()).toBe(true);

            expect(ctx.__oscillators).toHaveLength(1);
            const [buzz] = ctx.__oscillators;
            expect(buzz.type).toBe('sawtooth');
            const startFreq = buzz.frequency.setValueAtTime.mock.calls[0][0];
            const endFreq = buzz.frequency.exponentialRampToValueAtTime.mock.calls[0][0];
            expect(endFreq).toBeLessThan(startFreq);
            player.destroy();
        });

        it.each([
            ['playNightGhost', 2],
            ['playNightGhostSwap', 3],
        ])('plays %s as %i staggered pitch glides starting now, regardless of retro mode', (method, toneCount) => {
            const { player, ctx } = createPlayer();

            expect(player[method]()).toBe(true);
            const tones = describeTones(ctx);

            expect(tones).toHaveLength(toneCount);
            expect(tones[0].start).toBe(ctx.currentTime);
            tones.slice(1).forEach((tone, index) => {
                expect(tone.start).toBeGreaterThan(tones[index].start);
            });
            tones.forEach((tone) => expect(tone.stop).toBeGreaterThan(tone.start));
            ctx.__oscillators.forEach((osc) => {
                expect(osc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledTimes(1);
                expect(osc.start).toHaveBeenCalledTimes(1);
                expect(osc.stop).toHaveBeenCalledTimes(1);
            });

            player.setRetroMode(true);
            player[method]();
            expect(describeTones(ctx, toneCount)).toEqual(tones);

            player.setEnabled(false);
            expect(player[method]()).toBe(false);
            expect(ctx.__oscillators).toHaveLength(toneCount * 2);
            player.destroy();
        });
    });

    describe('volume, storage and teardown', () => {
        it('treats masterVolume as the output gain at the default volume setting', () => {
            const { player, ctx } = createPlayer({ masterVolume: 0.3 });

            player.playCorrectDigit();
            const masterGain = ctx.__gains[0];
            expect(masterGain.gain.setValueAtTime.mock.calls[0][0]).toBeCloseTo(0.3, 5);

            player.setVolume(1);
            expect(masterGain.gain.setValueAtTime.mock.calls.at(-1)[0]).toBeCloseTo(0.3 / (0.65 * 0.65), 5);
            player.destroy();
        });

        it('applies a volume chosen before the first sound to the new context', () => {
            const { player, ctx } = createPlayer();

            player.setVolume(0.2);
            expect(ctx.createGain).not.toHaveBeenCalled();
            expect(localStorage.getItem('sudoku_sound_volume')).toBe('0.2');

            player.playCorrectDigit();
            expect(ctx.__gains[0].gain.setValueAtTime.mock.calls[0][0]).toBeCloseTo(0.7 * 0.2 * 0.2, 5);
            player.destroy();
        });

        it('keeps the previous volume for non-numeric input and survives gain scheduling errors', () => {
            const { player, ctx } = createPlayer();
            player.playCorrectDigit();

            player.setVolume('loud');
            expect(player.getVolume()).toBe(0.65);

            ctx.__gains[0].gain.setValueAtTime.mockImplementation(() => {
                throw new Error('InvalidStateError');
            });
            expect(() => player.setVolume(0.4)).not.toThrow();
            expect(player.getVolume()).toBe(0.4);
            expect(localStorage.getItem('sudoku_sound_volume')).toBe('0.4');
            player.destroy();
        });

        it('reads and writes preferences through an injected storage, or in memory without one', () => {
            const storage = createMemoryStorage({ sudoku_sound_enabled: 'false', sudoku_sound_volume: '0.9' });
            const stored = createPlayer({ storage });

            expect(stored.player.isEnabled()).toBe(false);
            expect(stored.player.getVolume()).toBe(0.9);
            expect(stored.player.playCorrectDigit()).toBe(false);

            stored.player.setEnabled(true);
            stored.player.setVolume(0.5);
            expect(storage.getItem('sudoku_sound_enabled')).toBe('true');
            expect(storage.getItem('sudoku_sound_volume')).toBe('0.5');
            expect(localStorage.getItem('sudoku_sound_enabled')).toBeNull();
            stored.player.destroy();

            const volatile = createPlayer({ storage: null });
            expect(volatile.player.isEnabled()).toBe(true);
            expect(volatile.player.getVolume()).toBe(0.65);
            volatile.player.setEnabled(false);
            expect(volatile.player.isEnabled()).toBe(false);
            expect(volatile.player.playCorrectDigit()).toBe(false);
            volatile.player.destroy();
        });

        it('closes the context once, stops listening and stays silent after being destroyed', () => {
            const ctx = createMockSfxContext();
            ctx.close.mockImplementation(() => {
                throw new Error('already closed');
            });
            const win = createGestureWindow();
            const removeListener = vi.spyOn(win, 'removeEventListener');
            const { player } = createPlayer({ ctx, win });
            player.playCorrectDigit();

            expect(() => player.destroy()).not.toThrow();
            player.destroy();

            expect(ctx.close).toHaveBeenCalledTimes(1);
            expect(gestureListenerCalls(removeListener)).toEqual(GESTURE_EVENTS);
            expect(player.playCorrectDigit()).toBe(false);
            expect(player.play('solved')).toBe(false);
            expect(ctx.__oscillators).toHaveLength(2);
        });
    });
});

describe('useAudioPlayers', () => {
    function spyOnMediaPlayback() {
        return {
            play: vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve()),
            pause: vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}),
        };
    }

    it('starts from the stored preferences', () => {
        spyOnMediaPlayback();
        localStorage.setItem('sudoku_music_enabled', 'true');
        localStorage.setItem('sudoku_music_volume', '0.2');
        localStorage.setItem('sudoku_sound_enabled', 'false');
        localStorage.setItem('sudoku_sound_volume', '0.9');

        const { result } = renderHook(() => useAudioPlayers());

        expect(result.current.musicEnabled).toBe(true);
        expect(result.current.musicVolume).toBe(0.2);
        expect(result.current.soundEnabled).toBe(false);
        expect(result.current.soundVolume).toBe(0.9);
        expect(result.current.soundEffectsRef.current.isEnabled()).toBe(false);
        expect(result.current.soundEffectsRef.current.getVolume()).toBe(0.9);
    });

    it('starts and pauses the music as it is toggled, persisting the choice', async () => {
        const media = spyOnMediaPlayback();
        const { result } = renderHook(() => useAudioPlayers());
        expect(result.current.musicEnabled).toBe(true);
        expect(media.play).toHaveBeenCalledTimes(1);

        const pausesBefore = media.pause.mock.calls.length;
        await act(async () => {
            result.current.handleMusicEnabledChange(false);
        });
        expect(result.current.musicEnabled).toBe(false);
        expect(localStorage.getItem('sudoku_music_enabled')).toBe('false');
        expect(media.pause).toHaveBeenCalledTimes(pausesBefore + 1);
        expect(media.play).toHaveBeenCalledTimes(1);

        await act(async () => {
            result.current.handleMusicEnabledChange('yes');
        });
        expect(result.current.musicEnabled).toBe(true);
        expect(localStorage.getItem('sudoku_music_enabled')).toBe('true');
        expect(media.play).toHaveBeenCalledTimes(2);
    });

    it('clamps volume changes and mirrors them to state, players and storage', () => {
        spyOnMediaPlayback();
        const { result } = renderHook(() => useAudioPlayers());

        act(() => {
            result.current.handleMusicVolumeChange(1.7);
            result.current.handleSoundVolumeChange(-2);
        });

        expect(result.current.musicVolume).toBe(1);
        expect(result.current.soundVolume).toBe(0);
        expect(localStorage.getItem('sudoku_music_volume')).toBe('1');
        expect(localStorage.getItem('sudoku_sound_volume')).toBe('0');
        expect(result.current.soundEffectsRef.current.getVolume()).toBe(0);

        act(() => {
            result.current.handleMusicVolumeChange(0.3);
            result.current.handleSoundVolumeChange(0.55);
        });
        expect(result.current.musicVolume).toBe(0.3);
        expect(result.current.soundVolume).toBe(0.55);
        expect(result.current.soundEffectsRef.current.getVolume()).toBe(0.55);
    });

    it('toggles sound effects on the shared player and persists the choice', () => {
        spyOnMediaPlayback();
        const { result } = renderHook(() => useAudioPlayers());
        const sfx = result.current.soundEffectsRef.current;
        expect(sfx.isEnabled()).toBe(true);

        act(() => {
            result.current.handleSoundEnabledChange(0);
        });
        expect(result.current.soundEnabled).toBe(false);
        expect(sfx.isEnabled()).toBe(false);
        expect(localStorage.getItem('sudoku_sound_enabled')).toBe('false');

        act(() => {
            result.current.handleSoundEnabledChange(true);
        });
        expect(result.current.soundEnabled).toBe(true);
        expect(result.current.soundEffectsRef.current).toBe(sfx);
        expect(sfx.isEnabled()).toBe(true);
        expect(localStorage.getItem('sudoku_sound_enabled')).toBe('true');
    });

    it('re-applies the rendered settings when stored preferences changed before the players were created', async () => {
        const media = spyOnMediaPlayback();
        let rendered;

        await act(async () => {
            rendered = renderHook(() => {
                useLayoutEffect(() => {
                    localStorage.setItem('sudoku_music_enabled', 'false');
                    localStorage.setItem('sudoku_music_volume', '0.9');
                    localStorage.setItem('sudoku_sound_enabled', 'false');
                    localStorage.setItem('sudoku_sound_volume', '0.1');
                }, []);
                return useAudioPlayers();
            });
        });
        const { result } = rendered;

        expect(result.current.musicEnabled).toBe(true);
        expect(result.current.musicVolume).toBe(0.45);
        expect(result.current.soundEnabled).toBe(true);
        expect(result.current.soundVolume).toBe(0.65);

        expect(media.play).toHaveBeenCalled();
        expect(result.current.soundEffectsRef.current.isEnabled()).toBe(true);
        expect(result.current.soundEffectsRef.current.getVolume()).toBe(0.65);
        expect(localStorage.getItem('sudoku_music_enabled')).toBe('true');
        expect(localStorage.getItem('sudoku_music_volume')).toBe('0.45');
        expect(localStorage.getItem('sudoku_sound_enabled')).toBe('true');
        expect(localStorage.getItem('sudoku_sound_volume')).toBe('0.65');
    });

    it('destroys both players on unmount without leaving gesture listeners on the window', async () => {
        const media = spyOnMediaPlayback();
        const addListener = vi.spyOn(window, 'addEventListener');
        const removeListener = vi.spyOn(window, 'removeEventListener');
        const { result, unmount } = renderHook(() => useAudioPlayers());
        await act(async () => {
            result.current.handleMusicEnabledChange(true);
        });
        const sfx = result.current.soundEffectsRef.current;

        const added = addListener.mock.calls.filter(([type]) => GESTURE_EVENTS.includes(type));
        expect(added.map(([type]) => type)).toEqual(GESTURE_EVENTS);
        const pausesBefore = media.pause.mock.calls.length;

        unmount();

        added.forEach(([type, handler]) => {
            expect(removeListener).toHaveBeenCalledWith(type, handler, true);
        });
        expect(media.pause).toHaveBeenCalledTimes(pausesBefore + 1);
        expect(result.current.soundEffectsRef.current).toBeNull();
        expect(sfx.playCorrectDigit()).toBe(false);
    });
});
