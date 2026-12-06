#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, webkit } from '@playwright/test';
import { preview } from 'vite';
import { buildCleanXcodeEnv } from './ios-device.mjs';
import { startLocalCentrifugo } from './promo/recorder.mjs';
import { DEVICE_PROFILES, resolveDeviceProfiles } from './screenshots/devices.mjs';
import { getDuoAngle, setDuoOrientation, setDuoPosture, setSimulatorOrientation } from './screenshots/duoPosture.mjs';
import { exportAppStorePng } from './screenshots/exportPng.mjs';
import {
    localScreenshotBroker,
    prepareScreenshotPath,
    screenshotBootstrap,
    screenshotScenes,
} from './screenshots/scenes.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const templates = path.join(root, 'scripts/ios-screenshots');
const bundleId = 'dev.fraha.sudoku.screenshots';
const defaultXcode = '/Applications/Xcode.app/Contents/Developer';
const env = buildCleanXcodeEnv({
    ...process.env,
    DEVELOPER_DIR: process.env.DEVELOPER_DIR || defaultXcode,
});

const FASTLANE_LANG_MAP = {
    en: 'en-US',
    de: 'de-DE',
};

const FASTLANE_SELECTIONS = {
    'iphone-dynamic-island': [
        { orientation: 'portrait', scene: 'game-dark', name: 'iphone-63-01-game-dark.png' },
        { orientation: 'portrait', scene: 'game-light', name: 'iphone-63-02-game-light.png' },
        { orientation: 'portrait', scene: 'setup-dark', name: 'iphone-63-03-setup-dark.png' },
        { orientation: 'portrait', scene: 'setup-light', name: 'iphone-63-04-setup-light.png' },
        { orientation: 'portrait', scene: 'watch-dark', name: 'iphone-63-05-watch-dark.png' },
        { orientation: 'portrait', scene: 'watch-live-dark', name: 'iphone-63-06-watch-live-dark.png' },
        { orientation: 'portrait', scene: 'settings-dark', name: 'iphone-63-07-settings-dark.png' },
        { orientation: 'portrait', scene: 'retro-dark', name: 'iphone-63-08-retro-dark.png' },
    ],
    'iphone-dynamic-island-large': [
        { orientation: 'portrait', scene: 'game-dark', name: 'iphone-69-01-game-dark.png' },
        { orientation: 'portrait', scene: 'game-light', name: 'iphone-69-02-game-light.png' },
        { orientation: 'portrait', scene: 'setup-dark', name: 'iphone-69-03-setup-dark.png' },
        { orientation: 'portrait', scene: 'setup-light', name: 'iphone-69-04-setup-light.png' },
        { orientation: 'portrait', scene: 'watch-dark', name: 'iphone-69-05-watch-dark.png' },
        { orientation: 'portrait', scene: 'watch-live-dark', name: 'iphone-69-06-watch-live-dark.png' },
        { orientation: 'portrait', scene: 'settings-dark', name: 'iphone-69-07-settings-dark.png' },
        { orientation: 'portrait', scene: 'retro-dark', name: 'iphone-69-08-retro-dark.png' },
    ],
    'iphone-duo-outer': [
        { orientation: 'portrait', scene: 'game-dark', name: 'iphone-duo-outer-01-game-dark.png' },
        { orientation: 'portrait', scene: 'setup-light', name: 'iphone-duo-outer-02-setup-light.png' },
        { orientation: 'portrait', scene: 'watch-dark', name: 'iphone-duo-outer-03-watch-dark.png' },
        { orientation: 'portrait', scene: 'watch-live-dark', name: 'iphone-duo-outer-04-watch-live-dark.png' },
    ],
    'iphone-duo-inner': [
        { orientation: 'portrait', scene: 'game-dark', name: 'iphone-duo-inner-01-game-dark.png' },
        { orientation: 'landscape', scene: 'setup-light', name: 'iphone-duo-inner-02-setup-light-landscape.png' },
        { orientation: 'portrait', scene: 'watch-dark', name: 'iphone-duo-inner-03-watch-dark.png' },
        { orientation: 'landscape', scene: 'watch-live-dark', name: 'iphone-duo-inner-04-watch-live-dark-landscape.png' },
    ],
    'ipad-13': [
        { orientation: 'landscape', scene: 'game-dark', name: 'ipad-13-01-game-dark-landscape.png' },
        { orientation: 'landscape', scene: 'game-light', name: 'ipad-13-02-game-light-landscape.png' },
        { orientation: 'landscape', scene: 'setup-light', name: 'ipad-13-03-setup-light-landscape.png' },
        { orientation: 'landscape', scene: 'watch-dark', name: 'ipad-13-04-watch-dark-landscape.png' },
        { orientation: 'landscape', scene: 'watch-live-dark', name: 'ipad-13-05-watch-live-dark-landscape.png' },
        { orientation: 'portrait', scene: 'game-dark', name: 'ipad-13-06-game-dark-portrait.png' },
        { orientation: 'portrait', scene: 'settings-dark', name: 'ipad-13-07-settings-dark-portrait.png' },
        { orientation: 'landscape', scene: 'retro-dark', name: 'ipad-13-08-retro-dark-landscape.png' },
    ],
};

const usage = [
    'Usage: npm run appstore:screenshots -- [options]',
    '  --lang <en|de|all>            App language (default: en)',
    '  --devices <ids|all>           Comma-separated device IDs (default: iphone-dynamic-island,iphone-duo-outer,iphone-duo-inner,ipad-13)',
    '  --orientations <all|portrait|landscape> Orientations to capture (default: all)',
    '  --themes <all|dark|light>     Themes to capture (default: all)',
    '  --out <dir>                   Output root (default: artifacts/app-store/screenshots)',
    '  --sync-fastlane               Copy curated selection into ios/fastlane/screenshots',
    '  --sync-only                   Sync existing screenshots from --out into ios/fastlane/screenshots without capturing',
    '  --ws-url <url>                Optional local loopback WebSocket broker URL for live Watch demo',
    '  --list                        List available devices and scenes and exit',
].join('\n');

function xcrun(args, options = {}) {
    return execFileSync('xcrun', args, { env, encoding: 'utf8', timeout: 60_000, ...options });
}

function listAvailableSimulators() {
    const parsed = JSON.parse(xcrun(['simctl', 'list', 'devices', 'available', '--json']));
    const all = [];
    for (const [runtime, devices] of Object.entries(parsed.devices ?? {})) {
        if (!runtime.includes('.iOS-')) continue;
        for (const device of devices) {
            if (device.isAvailable) {
                all.push({ ...device, runtime });
            }
        }
    }
    return all;
}

function resolveSimulator(deviceProfile, simulators) {
    for (const candidateName of deviceProfile.simulator.deviceNames) {
        const matches = simulators.filter((sim) => sim.name === candidateName);
        if (matches.length > 0) {
            return matches.find((sim) => sim.state === 'Booted') ?? matches[matches.length - 1];
        }
    }
    throw new Error(
        `No available iOS Simulator matching [${deviceProfile.simulator.deviceNames.join(', ')}] for "${deviceProfile.id}".`,
    );
}

function ensureBooted(udid, state) {
    if (state === 'Shutdown') {
        xcrun(['simctl', 'boot', udid]);
    }
    xcrun(['simctl', 'bootstatus', udid, '-b'], { stdio: 'inherit', timeout: 240_000 });
}

function overrideStatusBar(udid) {
    xcrun([
        'simctl', 'status_bar', udid, 'override',
        '--time', '9:41',
        '--dataNetwork', 'wifi',
        '--wifiMode', 'active',
        '--wifiBars', '3',
        '--cellularMode', 'active',
        '--cellularBars', '4',
        '--batteryState', 'charged',
        '--batteryLevel', '100',
    ]);
}

function setAppearance(udid, theme) {
    try {
        xcrun(['simctl', 'ui', udid, 'appearance', theme === 'dark' ? 'dark' : 'light']);
    } catch {
        // Ignore if unsupported
    }
}

function clearStatusBar(udid) {
    try {
        xcrun(['simctl', 'status_bar', udid, 'clear']);
    } catch {
        // Ignore cleanup errors
    }
}

function buildCaptureApp(directory, language, wsUrl) {
    const templateProject = path.join(root, 'ios/App');
    const iosProject = path.join(directory, 'ios/App');
    fs.mkdirSync(iosProject, { recursive: true });
    for (const folder of ['App', 'App.xcodeproj', 'CapApp-SPM']) {
        fs.cpSync(path.join(templateProject, folder), path.join(iosProject, folder), {
            recursive: true,
            filter: (source) => path.basename(source) !== 'public' && path.basename(source) !== 'xcuserdata',
        });
    }
    for (const file of ['package.json', 'capacitor.config.json']) {
        fs.copyFileSync(path.join(root, file), path.join(directory, file));
    }
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(directory, 'node_modules'), 'dir');

    console.log('Building web bundle & syncing Capacitor iOS...');
    execFileSync('npm', ['run', 'build', '--', '--outDir', path.join(directory, 'dist'), '--logLevel', 'warn'], {
        cwd: root,
        stdio: 'inherit',
    });
    execFileSync(process.execPath, [path.join(root, 'node_modules/@capacitor/cli/bin/capacitor'), 'sync', 'ios'], {
        cwd: directory,
        stdio: 'inherit',
    });

    const app = path.join(iosProject, 'App');
    const publicDir = path.join(app, 'public');
    const index = path.join(publicDir, 'index.html');
    const bootstrap = `<script>${screenshotBootstrap(language, wsUrl)}</script>
<script src="/prepare-screenshot.js"></script>
`;
    const html = fs.readFileSync(index, 'utf8');
    fs.writeFileSync(index, html.replace('<script type="module"', `${bootstrap}<script type="module"`));
    fs.copyFileSync(prepareScreenshotPath, path.join(publicDir, 'prepare-screenshot.js'));
    fs.copyFileSync(path.join(templates, 'SceneDelegate.swift'), path.join(app, 'SceneDelegate.swift'));
    const infoPlistPath = path.join(app, 'Info.plist');
    const infoPlist = fs.readFileSync(infoPlistPath, 'utf8');
    fs.writeFileSync(
        infoPlistPath,
        infoPlist.replace(
            /<key>UIRequiresFullScreen<\/key>\s*<false\/>/,
            '<key>UIRequiresFullScreen</key>\n\t<true/>',
        ),
    );

    console.log('Building Debug iOS Simulator capture app (xcodebuild)...');
    xcrun([
        'xcodebuild',
        '-project', path.join(iosProject, 'App.xcodeproj'),
        '-scheme', 'App',
        '-configuration', 'Debug',
        '-destination', 'generic/platform=iOS Simulator',
        '-derivedDataPath', path.join(directory, 'build'),
        'CODE_SIGNING_ALLOWED=NO',
        `PRODUCT_BUNDLE_IDENTIFIER=${bundleId}`,
        '-quiet',
    ], {
        stdio: 'inherit',
        timeout: 600_000,
    });
    return {
        appPath: path.join(directory, 'build/Build/Products/Debug-iphonesimulator/App.app'),
        distDir: path.join(directory, 'dist'),
    };
}

async function captureIpadLandscapeWebkit({
    distDir,
    rawDir,
    outputDir,
    language,
    wsUrl,
    profile,
    scenes,
}) {
    const server = await preview({
        root,
        build: { outDir: distDir },
        preview: { host: '127.0.0.1', port: 0 },
        logLevel: 'warn',
    });
    const { port } = server.httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const browser = await webkit.launch({ headless: true });
    const results = [];

    try {
        const expectedWidth = profile.height;
        const expectedHeight = profile.width;
        const context = await browser.newContext({
            viewport: { width: expectedWidth / 2, height: expectedHeight / 2 },
            deviceScaleFactor: 2,
            locale: language === 'de' ? 'de-DE' : 'en-US',
            hasTouch: true,
            isMobile: false,
        });
        await context.addInitScript({
            content: `${screenshotBootstrap(language, wsUrl)}\n${fs.readFileSync(prepareScreenshotPath, 'utf8')}`,
        });
        const page = await context.newPage();
        await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

        for (const { screen, theme } of scenes) {
            const outcome = await page.evaluate(
                (req) => window.prepareScreenshot(req),
                { screen, theme, orientation: 'landscape' },
            );
            if (outcome !== 'ready') {
                throw new Error(`WebKit capture failed for ${screen} (${theme}): ${outcome}`);
            }
            await setTimeout(150);

            const sceneId = `${screen}-${theme}`;
            const rawPath = path.join(rawDir, `${language}-${profile.id}-landscape-${sceneId}.png`);
            const outPath = path.join(outputDir, language, profile.id, 'landscape', `${sceneId}.png`);
            await page.screenshot({ path: rawPath, fullPage: false });

            const info = exportAppStorePng({
                rawPath,
                outPath,
                expectedWidth,
                expectedHeight,
                allowScale: false,
            });
            results.push({
                lang: language,
                device: profile.id,
                orientation: 'landscape',
                scene: sceneId,
                ...info,
            });
            console.log(`  OK ${language}/${profile.id}/landscape/${sceneId} (${info.width}x${info.height}, ${info.pixFmt}) [webkit]`);
        }
        await context.close();
        return results;
    } finally {
        await browser.close().catch(() => {});
        await server.close().catch(() => {});
    }
}

async function startLiveWatchHost({ distDir, language, wsUrl }) {
    const server = await preview({
        root,
        build: { outDir: distDir },
        preview: { host: '127.0.0.1', port: 0 },
        logLevel: 'warn',
    });
    const { port } = server.httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
    await context.addInitScript({
        content: `${screenshotBootstrap(language, wsUrl).replace('RiverPuzzle', 'HostNova')}\nlocalStorage.setItem('sudoku_joins_allowed', 'true');`,
    });
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('#resume-game-btn').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('#resume-game-btn').click();
    await page.locator('#sudoku-board .sudoku-cell').first().waitFor({ state: 'visible', timeout: 15_000 });
    await setTimeout(1200);
    return {
        async stop() {
            await context.close().catch(() => {});
            await browser.close().catch(() => {});
            await server.close().catch(() => {});
        },
    };
}

async function prepareScene(documents, screen, theme, orientation) {
    const id = randomUUID();
    const requestPath = path.join(documents, 'screenshot-request.json');
    const nextRequest = `${requestPath}.tmp`;
    fs.writeFileSync(nextRequest, JSON.stringify({ id, screen, theme, orientation }));
    fs.renameSync(nextRequest, requestPath);
    const replyPath = path.join(documents, 'screenshot-ready.json');
    for (let attempt = 0; attempt < 160; attempt++) {
        await setTimeout(250);
        if (!fs.existsSync(replyPath)) continue;
        const reply = JSON.parse(fs.readFileSync(replyPath, 'utf8'));
        if (reply.id !== id) continue;
        if (reply.outcome !== 'ready') throw new Error(reply.outcome);
        return reply;
    }
    throw new Error(`The simulator did not render ${screen} (${theme}, ${orientation}).`);
}

function captureDisplay({ udid, display, rawPath }) {
    const args = ['simctl', 'io', udid, 'screenshot'];
    if (display) {
        args.push(`--display=${display}`);
    }
    args.push('--type=png', '--mask=ignored', rawPath);
    xcrun(args);
}

function writeManifest(outputDir, results) {
    const manifestPath = path.join(outputDir, 'manifest.json');
    let existing = [];
    try {
        existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).screenshots ?? [];
    } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
    }

    const merged = new Map();
    for (const item of existing) {
        merged.set(`${item.lang}/${item.device}/${item.orientation ?? 'portrait'}/${item.scene}`, item);
    }
    for (const item of results) {
        merged.set(`${item.lang}/${item.device}/${item.orientation}/${item.scene}`, {
            lang: item.lang,
            device: item.device,
            orientation: item.orientation,
            scene: item.scene,
            width: item.width,
            height: item.height,
            pixFmt: item.pixFmt,
            bytes: item.bytes,
            path: path.relative(root, item.outPath),
        });
    }

    const sorted = [...merged.values()].sort((a, b) =>
        `${a.lang}/${a.device}/${a.orientation ?? 'portrait'}/${a.scene}`.localeCompare(
            `${b.lang}/${b.device}/${b.orientation ?? 'portrait'}/${b.scene}`,
        ),
    );

    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(
        manifestPath,
        `${JSON.stringify({
            generatedAt: new Date().toISOString(),
            count: sorted.length,
            screenshots: sorted,
        }, null, 2)}\n`,
        'utf8',
    );
    return manifestPath;
}

function syncToFastlane(outputDir, languages, devices) {
    let copied = 0;
    for (const lang of languages) {
        const fastlaneLang = FASTLANE_LANG_MAP[lang];
        if (!fastlaneLang) continue;

        const targetDir = path.join(root, 'ios/fastlane/screenshots', fastlaneLang);
        fs.mkdirSync(targetDir, { recursive: true });

        for (const profile of devices) {
            const selections = FASTLANE_SELECTIONS[profile.id];
            if (!selections) continue;

            const prefix = `${selections[0].name.split('-0')[0]}-`;
            for (const file of fs.readdirSync(targetDir)) {
                if (file.startsWith(prefix) && file.endsWith('.png')) {
                    fs.rmSync(path.join(targetDir, file), { force: true });
                }
            }

            for (const item of selections) {
                const src = path.join(outputDir, lang, profile.id, item.orientation, `${item.scene}.png`);
                if (!fs.existsSync(src)) continue;
                fs.copyFileSync(src, path.join(targetDir, item.name));
                copied += 1;
            }
        }
    }
    console.log(`Synced ${copied} screenshot(s) to ios/fastlane/screenshots/*/`);
}

async function main() {
    const { values } = parseArgs({
        options: {
            help: { type: 'boolean', short: 'h' },
            list: { type: 'boolean' },
            lang: { type: 'string', default: 'en' },
            devices: { type: 'string' },
            orientations: { type: 'string', default: 'all' },
            themes: { type: 'string', default: 'all' },
            out: { type: 'string' },
            'sync-fastlane': { type: 'boolean', default: false },
            'sync-only': { type: 'boolean', default: false },
            'ws-url': { type: 'string' },
        },
    });

    if (values.help) {
        console.log(usage);
        return;
    }

    if (values.list) {
        console.log('Devices:');
        for (const dev of Object.values(DEVICE_PROFILES)) {
            const marker = dev.defaultSelected ? '[default]' : '[opt]    ';
            console.log(
                `  ${dev.id.padEnd(28)} ${marker} ${String(dev.width).padStart(4)}x${String(dev.height).padEnd(4)}  ${dev.label}`,
            );
        }
        console.log('\nScenes:');
        for (const scene of screenshotScenes) {
            console.log(`  ${scene.screen}-${scene.theme}`);
        }
        return;
    }

    if (!['en', 'de', 'all'].includes(values.lang)) {
        throw new Error(`Unsupported --lang "${values.lang}". Use "en", "de", or "all".`);
    }
    if (!['all', 'dark', 'light'].includes(values.themes)) {
        throw new Error(`Unsupported --themes "${values.themes}". Use "all", "dark", or "light".`);
    }
    if (!['all', 'portrait', 'landscape'].includes(values.orientations)) {
        throw new Error(`Unsupported --orientations "${values.orientations}". Use "all", "portrait", or "landscape".`);
    }

    let wsUrl = localScreenshotBroker(values['ws-url']);
    const languages = values.lang === 'all' ? ['en', 'de'] : [values.lang];
    const devices = resolveDeviceProfiles(values.devices);
    const orientations = values.orientations === 'all' ? ['portrait', 'landscape'] : [values.orientations];
    const scenes = values.themes === 'all'
        ? screenshotScenes
        : screenshotScenes.filter((scene) => scene.theme === values.themes);
    const outputDir = path.resolve(values.out ?? path.join(root, 'artifacts/app-store/screenshots'));

    if (values['sync-only']) {
        syncToFastlane(outputDir, languages, devices);
        return;
    }

    const needsLiveWatch = scenes.some((scene) => scene.screen === 'watch-live' || scene.screen === 'watch');

    const simulators = listAvailableSimulators();
    const bySim = new Map();
    for (const device of devices) {
        const sim = resolveSimulator(device, simulators);
        const entry = bySim.get(sim.udid) ?? { sim, profiles: [] };
        entry.profiles.push(device);
        bySim.set(sim.udid, entry);
    }
    for (const entry of bySim.values()) {
        entry.profiles.sort((a, b) => {
            if (a.id === 'iphone-duo-outer' && b.id === 'iphone-duo-inner') return -1;
            if (a.id === 'iphone-duo-inner' && b.id === 'iphone-duo-outer') return 1;
            return 0;
        });
    }

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-appstore-shots-'));
    const rawDir = path.join(workDir, 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    const results = [];
    let broker = null;

    try {
        if (!wsUrl && needsLiveWatch) {
            console.log('Starting temporary Centrifugo broker on 127.0.0.1:18082 for live Watch Mode...');
            broker = await startLocalCentrifugo({
                root,
                port: 18082,
                containerName: 'sudoku-appstore-centrifugo',
            });
            wsUrl = broker.wsUrl;
        }

        for (const language of languages) {
            console.log(`\n=== Language: ${language} ===`);
            const langWorkDir = path.join(workDir, language);
            fs.mkdirSync(langWorkDir, { recursive: true });
            let liveHost = null;

            try {
                const { appPath, distDir } = buildCaptureApp(langWorkDir, language, wsUrl);

                if (needsLiveWatch && wsUrl) {
                    console.log(`Starting live Host session (HostNova) for ${language} Watch Mode spectating...`);
                    liveHost = await startLiveWatchHost({ distDir, language, wsUrl });
                }

                for (const { sim, profiles } of bySim.values()) {
                    const isDuo = sim.name.includes('Duo') || profiles.some((p) => p.id.startsWith('iphone-duo'));
                    console.log(`\nSimulator: ${sim.name} (${sim.udid}) -> ${profiles.map((p) => p.id).join(', ')}`);
                    ensureBooted(sim.udid, sim.state);

                    const initialDuoAngle = isDuo ? getDuoAngle(sim.udid) : null;
                    let appInstalled = false;

                    try {
                        xcrun(['simctl', 'install', sim.udid, appPath], { timeout: 240_000 });
                        appInstalled = true;

                        const data = xcrun(['simctl', 'get_app_container', sim.udid, bundleId, 'data']).trim();
                        const documents = path.join(data, 'Documents');
                        fs.mkdirSync(documents, { recursive: true });

                        for (const profile of profiles) {
                            if (isDuo) {
                                try {
                                    xcrun(['simctl', 'terminate', sim.udid, bundleId]);
                                } catch {
                                    // Not running yet
                                }
                                const posture = profile.id === 'iphone-duo-inner' ? 'inner' : 'outer';
                                console.log(`  Setting iPhone Duo posture -> ${posture} (display ${profile.simulator.display})...`);
                                setDuoPosture(sim.udid, posture);
                            }

                            overrideStatusBar(sim.udid);
                            for (const file of ['screenshot-request.json', 'screenshot-ready.json']) {
                                fs.rmSync(path.join(documents, file), { force: true });
                            }
                            xcrun(['simctl', 'launch', '--terminate-running-process', sim.udid, bundleId]);

                            for (const orientation of orientations) {
                                if (profile.id === 'ipad-13' && orientation === 'landscape') {
                                    console.log('  Capturing ipad-13 landscape via Playwright WebKit (2752x2064)...');
                                    const webkitResults = await captureIpadLandscapeWebkit({
                                        distDir,
                                        rawDir,
                                        outputDir,
                                        language,
                                        wsUrl,
                                        profile,
                                        scenes,
                                    });
                                    results.push(...webkitResults);
                                    continue;
                                }
                                if (isDuo) {
                                    const posture = profile.id === 'iphone-duo-inner' ? 'inner' : 'outer';
                                    setDuoOrientation(sim.udid, posture, orientation);
                                } else {
                                    setSimulatorOrientation(sim.udid, orientation);
                                }
                                const expectedWidth = orientation === 'landscape' ? profile.height : profile.width;
                                const expectedHeight = orientation === 'landscape' ? profile.width : profile.height;

                                for (const { screen, theme } of scenes) {
                                    setAppearance(sim.udid, theme);
                                    await prepareScene(documents, screen, theme, orientation);
                                    await setTimeout(150);

                                    const sceneId = `${screen}-${theme}`;
                                    const rawPath = path.join(rawDir, `${language}-${profile.id}-${orientation}-${sceneId}.png`);
                                    const outPath = path.join(outputDir, language, profile.id, orientation, `${sceneId}.png`);

                                    captureDisplay({
                                        udid: sim.udid,
                                        display: profile.simulator.display,
                                        rawPath,
                                    });

                                    const info = exportAppStorePng({
                                        rawPath,
                                        outPath,
                                        expectedWidth,
                                        expectedHeight,
                                        allowScale: false,
                                    });

                                    results.push({
                                        lang: language,
                                        device: profile.id,
                                        orientation,
                                        scene: sceneId,
                                        ...info,
                                    });
                                    console.log(`  OK ${language}/${profile.id}/${orientation}/${sceneId} (${info.width}x${info.height}, ${info.pixFmt})`);
                                }
                            }
                        }
                    } finally {
                        if (appInstalled) {
                            try {
                                xcrun(['simctl', 'terminate', sim.udid, bundleId]);
                            } catch {
                                // Already stopped
                            }
                        }
                        clearStatusBar(sim.udid);
                        if (isDuo && initialDuoAngle !== null) {
                            try {
                                setDuoPosture(sim.udid, initialDuoAngle > 90 ? 'inner' : 'outer');
                            } catch {
                                // Best-effort posture restore
                            }
                        }
                    }
                }
            } finally {
                await liveHost?.stop();
            }
        }

        const manifestPath = writeManifest(outputDir, results);
        console.log(`\nDone! Generated ${results.length} App Store screenshot(s) in ${outputDir}`);
        console.log(`Manifest: ${manifestPath}`);

        if (values['sync-fastlane']) {
            syncToFastlane(outputDir, languages, devices);
        }
    } finally {
        broker?.stop();
        fs.rmSync(workDir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error?.stack || error?.message || error);
    process.exitCode = 1;
});
