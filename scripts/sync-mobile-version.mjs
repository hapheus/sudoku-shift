#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
    getCommitsSinceTag,
    getLatestSemverTag,
    parseSemver,
    resolveCurrentReleaseVersion,
} from './next-release-version.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const IOS_PBXPROJ_REL = path.join('ios', 'App', 'App.xcodeproj', 'project.pbxproj');
export const ANDROID_GRADLE_REL = path.join('android', 'app', 'build.gradle');

const IOS_MARKETING_VERSION_RE = /^([ \t]*MARKETING_VERSION\s*=\s*)([^;\s]+)(;.*)$/gm;
const ANDROID_VERSION_NAME_RE = /^([ \t]*versionName\s+")([^"]+)(".*)$/m;

function formatSemver(version) {
    const parsed = parseSemver(version);
    if (!parsed) {
        throw new Error(`Invalid semantic version: ${version}`);
    }
    return `${parsed.major}.${parsed.minor}.${parsed.patch}`;
}

export function readIosMarketingVersion(pbxprojContent) {
    const matches = [...pbxprojContent.matchAll(IOS_MARKETING_VERSION_RE)];
    if (matches.length === 0) {
        throw new Error(`Could not find MARKETING_VERSION in ${IOS_PBXPROJ_REL}`);
    }
    const versions = new Set(matches.map((match) => match[2]));
    if (versions.size > 1) {
        throw new Error(
            `Mismatched MARKETING_VERSION entries in ${IOS_PBXPROJ_REL}: ${[...versions].join(', ')}`
        );
    }
    return matches[0][2];
}

export function writeIosMarketingVersion(pbxprojContent, version) {
    const normalized = formatSemver(version);
    readIosMarketingVersion(pbxprojContent);
    return pbxprojContent.replace(IOS_MARKETING_VERSION_RE, `$1${normalized}$3`);
}

export function readAndroidVersionName(gradleContent) {
    const match = gradleContent.match(ANDROID_VERSION_NAME_RE);
    if (!match) {
        throw new Error(`Could not find versionName in ${ANDROID_GRADLE_REL}`);
    }
    return match[2];
}

export function writeAndroidVersionName(gradleContent, version) {
    const normalized = formatSemver(version);
    readAndroidVersionName(gradleContent);
    return gradleContent.replace(ANDROID_VERSION_NAME_RE, `$1${normalized}$3`);
}

export function parseCliArgs(args) {
    let check = false;
    let version = null;
    for (const arg of args) {
        if (arg === '--check') {
            check = true;
        } else if (arg.startsWith('--version=')) {
            version = formatSemver(arg.slice('--version='.length));
        } else {
            throw new Error(
                `Unknown argument: ${arg}. Use --check or --version=<major.minor.patch>.`
            );
        }
    }
    if (check && version !== null) {
        throw new Error('Cannot combine --check with --version=<major.minor.patch>.');
    }
    return { check, version };
}

export function resolveTargetVersion({ explicitVersion = null, iosCurrent = null, androidCurrent = null } = {}) {
    if (explicitVersion) {
        return formatSemver(explicitVersion);
    }
    const latestTag = getLatestSemverTag();
    if (!latestTag) {
        const current = iosCurrent || androidCurrent;
        if (current && parseSemver(current) && current !== '1.0.0') {
            throw new Error(
                'No semver git tags found locally. Run "git fetch --tags" or pass --version=<major.minor.patch>.'
            );
        }
    }
    const commits = getCommitsSinceTag(latestTag);
    return resolveCurrentReleaseVersion(latestTag, commits);
}

export function syncMobileVersions({ repoRoot = REPO_ROOT, version = null, check = false } = {}) {
    const iosPath = path.join(repoRoot, IOS_PBXPROJ_REL);
    const androidPath = path.join(repoRoot, ANDROID_GRADLE_REL);

    const iosContent = readFileSync(iosPath, 'utf8');
    const androidContent = readFileSync(androidPath, 'utf8');

    const iosBefore = readIosMarketingVersion(iosContent);
    const androidBefore = readAndroidVersionName(androidContent);

    if (check) {
        if (!parseSemver(iosBefore)) {
            throw new Error(`iOS MARKETING_VERSION is not valid semver: ${iosBefore}`);
        }
        if (!parseSemver(androidBefore)) {
            throw new Error(`Android versionName is not valid semver: ${androidBefore}`);
        }
        if (iosBefore !== androidBefore) {
            throw new Error(
                `Mobile release versions are out of sync: iOS=${iosBefore}, Android=${androidBefore}. Run "npm run version:sync".`
            );
        }
        return { version: iosBefore, iosBefore, androidBefore, changed: false };
    }

    const targetVersion = resolveTargetVersion({
        explicitVersion: version,
        iosCurrent: iosBefore,
        androidCurrent: androidBefore,
    });

    const nextIosContent = writeIosMarketingVersion(iosContent, targetVersion);
    const nextAndroidContent = writeAndroidVersionName(androidContent, targetVersion);

    let changed = false;
    if (nextIosContent !== iosContent) {
        writeFileSync(iosPath, nextIosContent, 'utf8');
        changed = true;
    }
    if (nextAndroidContent !== androidContent) {
        writeFileSync(androidPath, nextAndroidContent, 'utf8');
        changed = true;
    }

    return { version: targetVersion, iosBefore, androidBefore, changed };
}

const isMainModule =
    Boolean(process.argv[1]) &&
    import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
    try {
        const { check, version } = parseCliArgs(process.argv.slice(2));
        const result = syncMobileVersions({ check, version });
        if (check) {
            process.stdout.write(`Mobile release versions are in sync: ${result.version}\n`);
        } else if (result.changed) {
            process.stdout.write(
                `Synced mobile release version to ${result.version} (iOS: ${result.iosBefore} -> ${result.version}, Android: ${result.androidBefore} -> ${result.version})\n`
            );
        } else {
            process.stdout.write(`Mobile release versions already at ${result.version}\n`);
        }
    } catch (error) {
        process.stderr.write(`${error.message}\n`);
        process.exit(1);
    }
}
