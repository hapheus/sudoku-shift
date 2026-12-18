#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const MAPPING_PATH = path.join(ROOT, 'android/app/build/outputs/mapping/release/mapping.txt');
const DEX_ENTRY = /^(?:[\w-]+\/dex\/)?classes\d*\.dex$/;

function formatMiB(bytes) {
    return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function readDexFiles(artifact, env) {
    // The device helper can run without a JDK when it only installs an existing APK.
    if (!env.JAVA_HOME && process.platform !== 'win32') {
        try {
            const entries = execFileSync('unzip', ['-Z1', artifact], { encoding: 'utf8', env })
                .split(/\r?\n/).filter((entry) => DEX_ENTRY.test(entry));
            return entries.map((entry) => ({ entry, dex: execFileSync('unzip', ['-p', artifact, entry], { env, maxBuffer: 128 * 1024 * 1024 }) }));
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
    }
    const jar = env.JAVA_HOME ? path.join(env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar') : 'jar';
    const entries = execFileSync(jar, ['tf', artifact], { encoding: 'utf8', env })
        .split(/\r?\n/).filter((entry) => DEX_ENTRY.test(entry));
    if (!entries.length) return [];
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-dex-report-'));
    try {
        execFileSync(jar, ['xf', artifact, ...entries], { cwd: tempDir, env });
        return entries.map((entry) => ({ entry, dex: fs.readFileSync(path.join(tempDir, entry)) }));
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

export function reportAndroidArtifact(artifactPath, { release = false, env = process.env } = {}) {
    const artifact = path.resolve(artifactPath);
    const files = readDexFiles(artifact, env).sort((a, b) => a.entry.localeCompare(b.entry, 'en', { numeric: true }));
    if (!files.length) throw new Error(`No DEX files found in ${artifact}`);
    let totalBytes = 0;
    let methodRefs = 0;
    let classCount = 0;
    console.log(`\nAndroid artifact: ${path.basename(artifact)} (${formatMiB(fs.statSync(artifact).size)})`);
    for (const {entry, dex} of files) {
        // DEX header: method_ids_size at 0x58, class_defs_size at 0x60.
        if (dex.length < 112 || dex.toString('ascii', 0, 4) !== 'dex\n') {
            throw new Error(`Invalid DEX header: ${entry}`);
        }
        const methods = dex.readUInt32LE(0x58);
        const classes = dex.readUInt32LE(0x60);
        totalBytes += dex.length;
        methodRefs += methods;
        classCount += classes;
        console.log(`  ${entry}: ${formatMiB(dex.length)}, ${methods} method references, ${classes} classes`);
    }
    console.log(`DEX total: ${files.length} files, ${formatMiB(totalBytes)}, ${methodRefs} method references, ${classCount} classes`);
    if (release) {
        const mapping = fs.readFileSync(MAPPING_PATH, 'utf8');
        if (!/^# compiler: R8\s*$/m.test(mapping)) {
            throw new Error('Release mapping.txt does not identify R8 as the compiler.');
        }
        const version = mapping.match(/^# compiler_version: (.+)$/m)?.[1]?.trim() || 'unknown';
        console.log(`R8 ${version}: mapping generated (${formatMiB(fs.statSync(MAPPING_PATH).size)})`);
    } else {
        console.log('Debug build: R8 is disabled; release builds check R8 and its mapping.');
    }
    return { dexCount: files.length, totalBytes, methodRefs, classCount };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    const artifact = process.argv[2];
    if (!artifact) throw new Error('Usage: node scripts/android-dex-report.mjs <APK or AAB> [--release]');
    reportAndroidArtifact(artifact, { release: process.argv.includes('--release') });
}
