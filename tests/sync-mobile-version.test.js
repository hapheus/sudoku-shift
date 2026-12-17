import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ANDROID_GRADLE_REL,
    IOS_PBXPROJ_REL,
    parseCliArgs,
    readAndroidVersionName,
    readIosMarketingVersion,
    syncMobileVersions,
    writeAndroidVersionName,
    writeIosMarketingVersion,
} from '../scripts/sync-mobile-version.mjs';

const SAMPLE_PBXPROJ = `
\t\t\tbuildSettings = {
\t\t\t\tCURRENT_PROJECT_VERSION = 23;
\t\t\t\tMARKETING_VERSION = 1.19.1;
\t\t\t};
\t\t\tbuildSettings = {
\t\t\t\tCURRENT_PROJECT_VERSION = 23;
\t\t\t\tMARKETING_VERSION = 1.19.1;
\t\t\t};
`;

const SAMPLE_GRADLE = `
android {
    defaultConfig {
        applicationId "dev.fraha.sudoku"
        versionCode 4
        versionName "1.0"
    }
}
`;

function createTempRepo(pbxproj = SAMPLE_PBXPROJ, gradle = SAMPLE_GRADLE) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'sudoku-mobile-version-'));
    const iosPath = path.join(dir, IOS_PBXPROJ_REL);
    const androidPath = path.join(dir, ANDROID_GRADLE_REL);
    mkdirSync(path.dirname(iosPath), { recursive: true });
    mkdirSync(path.dirname(androidPath), { recursive: true });
    writeFileSync(iosPath, pbxproj, 'utf8');
    writeFileSync(androidPath, gradle, 'utf8');
    return { dir, iosPath, androidPath };
}

describe('sync-mobile-version', () => {
    it('reads and updates iOS MARKETING_VERSION without touching CURRENT_PROJECT_VERSION', () => {
        expect(readIosMarketingVersion(SAMPLE_PBXPROJ)).toBe('1.19.1');
        const updated = writeIosMarketingVersion(SAMPLE_PBXPROJ, 'v1.20.4');
        expect(readIosMarketingVersion(updated)).toBe('1.20.4');
        expect(updated).toContain('CURRENT_PROJECT_VERSION = 23;');
        expect(updated).not.toContain('1.19.1');
    });

    it('rejects missing or mismatched iOS MARKETING_VERSION entries', () => {
        expect(() => readIosMarketingVersion('buildSettings = {};')).toThrow(/MARKETING_VERSION/);
        const mismatched = SAMPLE_PBXPROJ.replace('1.19.1', '1.19.2');
        expect(() => readIosMarketingVersion(mismatched)).toThrow(/Mismatched/);
    });

    it('reads and updates Android versionName without touching versionCode', () => {
        expect(readAndroidVersionName(SAMPLE_GRADLE)).toBe('1.0');
        const updated = writeAndroidVersionName(SAMPLE_GRADLE, '1.20.4');
        expect(readAndroidVersionName(updated)).toBe('1.20.4');
        expect(updated).toContain('versionCode 4');
    });

    it('rejects missing Android versionName', () => {
        expect(() => readAndroidVersionName('defaultConfig { versionCode 4 }')).toThrow(/versionName/);
    });

    it('parses CLI arguments and rejects invalid flags', () => {
        expect(parseCliArgs([])).toEqual({ check: false, version: null });
        expect(parseCliArgs(['--check'])).toEqual({ check: true, version: null });
        expect(parseCliArgs(['--version=v1.20.4'])).toEqual({ check: false, version: '1.20.4' });
        expect(() => parseCliArgs(['--version=1.20'])).toThrow(/Invalid semantic version/);
        expect(() => parseCliArgs(['--check', '--version=1.20.4'])).toThrow(/Cannot combine/);
        expect(() => parseCliArgs(['--unknown'])).toThrow(/Unknown argument/);
    });

    it('syncs and checks iOS and Android versions in a temporary repo', () => {
        const { dir, iosPath, androidPath } = createTempRepo();
        try {
            expect(() => syncMobileVersions({ repoRoot: dir, check: true })).toThrow(/not valid semver|out of sync/);

            const first = syncMobileVersions({ repoRoot: dir, version: '1.20.4' });
            expect(first).toEqual({
                version: '1.20.4',
                iosBefore: '1.19.1',
                androidBefore: '1.0',
                changed: true,
            });
            expect(readIosMarketingVersion(readFileSync(iosPath, 'utf8'))).toBe('1.20.4');
            expect(readAndroidVersionName(readFileSync(androidPath, 'utf8'))).toBe('1.20.4');

            const second = syncMobileVersions({ repoRoot: dir, version: '1.20.4' });
            expect(second.changed).toBe(false);

            const checked = syncMobileVersions({ repoRoot: dir, check: true });
            expect(checked.version).toBe('1.20.4');
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('keeps repository iOS MARKETING_VERSION and Android versionName in sync', () => {
        const result = syncMobileVersions({ check: true });
        expect(result.iosBefore).toBe(result.androidBefore);
        expect(result.version).toMatch(/^\d+\.\d+\.\d+$/);
    });
});
