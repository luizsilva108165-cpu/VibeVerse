#!/usr/bin/env node
/**
 * Generates factual build-manifest.json and BUILD_REPORT.md from completed
 * platform status JSON files without fabricating binaries, signatures, or URLs.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const reportDir = path.join(root, 'build-artifacts', 'reports');
fs.mkdirSync(reportDir, { recursive: true });

function readJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const prep = readJson(path.join(reportDir, 'shared-prep.json')) || {};
const pkg = readJson(path.join(root, 'package.json')) || {};

const platformFiles = ['android', 'ios', 'harmonyos'];
const platforms = {};
for (const name of platformFiles) {
  const data = readJson(path.join(reportDir, `status-${name}.json`));
  platforms[name] = data || {
    platform: name,
    status: 'WAITING',
    packageType: name === 'android' ? 'APK/AAB' : name === 'ios' ? 'IPA' : 'HAP',
    signatureStatus: 'pending',
    fileName: null,
    sizeBytes: null,
    sha256: null,
    downloadUrl: null,
    blocker: 'Not executed in this run',
  };
}

const nowIso = new Date().toISOString();
const manifest = {
  schemaVersion: 1,
  appName: 'VibeVerse',
  appId: 'com.vibeverse.camera',
  versionName: process.env.APP_VERSION || prep.versionName || pkg.version || '1.0.0',
  buildNumber: process.env.BUILD_NUMBER || prep.buildNumber || '1',
  buildType: process.env.BUILD_TYPE || prep.buildType || 'debug',
  gitBranch: process.env.GITHUB_REF_NAME || prep.gitBranch || 'unavailable-no-git',
  gitCommit: process.env.GITHUB_SHA || prep.gitCommit || 'unavailable-no-git',
  generatedAt: nowIso,
  environment: {
    os: `${process.platform} ${process.arch}`,
    nodeVersion: prep.nodeVersion || process.version,
    npmVersion: prep.npmVersion || 'unknown',
    runUrl:
      process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
        ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : null,
  },
  sharedPreparation: {
    typeCheck: prep.typeCheck || 'not-run',
    tests: prep.tests || 'not-run',
    webBuild: prep.webBuild || 'not-run',
    distFileCount: prep.distFileCount || 0,
    distSizeBytes: prep.distSizeBytes || 0,
    harmonyAssetsSynced: Boolean(prep.harmonyAssetsSynced),
  },
  platforms,
};

fs.writeFileSync(
  path.join(reportDir, 'build-manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
  'utf8'
);

const lines = [
  '# VibeVerse — Build & Distribution Report',
  '',
  `- **App ID:** \`${manifest.appId}\``,
  `- **Version:** \`${manifest.versionName}\` (Build \`${manifest.buildNumber}\`)`,
  `- **Build Type:** \`${manifest.buildType}\``,
  `- **Branch:** \`${manifest.gitBranch}\``,
  `- **Commit:** \`${manifest.gitCommit}\``,
  `- **Generated At:** \`${manifest.generatedAt}\``,
  `- **Node.js:** \`${manifest.environment.nodeVersion}\``,
  manifest.environment.runUrl ? `- **Workflow Run:** ${manifest.environment.runUrl}` : '- **Workflow Run:** Local environment execution',
  '',
  '## Shared Preparation',
  '',
  '| Step | Status | Details |',
  '| :--- | :--- | :--- |',
  `| TypeScript (\`tsc --noEmit\`) | \`${manifest.sharedPreparation.typeCheck}\` | Strict project validation |`,
  `| Automated Tests | \`${manifest.sharedPreparation.tests}\` | Node unit test suites |`,
  `| Vite Production Build | \`${manifest.sharedPreparation.webBuild}\` | ${manifest.sharedPreparation.distFileCount} files (${formatBytes(manifest.sharedPreparation.distSizeBytes)}) |`,
  `| HarmonyOS Asset Sync | \`${manifest.sharedPreparation.harmonyAssetsSynced ? 'synced' : 'not-run'}\` | \`harmonyos/entry/src/main/rawfile/dist/\` |`,
  '',
  '## Platform Build Results',
  '',
  '| Platform | Status | Package | Size | Signature | Download | Blocker / Notes |',
  '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
];

for (const key of platformFiles) {
  const p = platforms[key];
  const link = p.downloadUrl ? `[Download](${p.downloadUrl})` : '—';
  const notes = (p.blocker || p.notes || '—').replace(/\|/g, '/');
  const sha = p.sha256 ? ` (SHA256: \`${p.sha256.slice(0, 12)}…\`)` : '';
  lines.push(
    `| **${key.toUpperCase()}** | \`${p.status}\` | \`${p.fileName || p.packageType}\`${sha} | ${formatBytes(p.sizeBytes)} | \`${p.signatureStatus || 'pending'}\` | ${link} | ${notes} |`
  );
}

lines.push('');
lines.push('> No fabricated binaries, signatures, or download links are ever produced. Links appear only for verified artifacts uploaded from completed CI runs.');
lines.push('');

const reportMd = lines.join('\n');
fs.writeFileSync(path.join(reportDir, 'build-report.md'), reportMd, 'utf8');
if (process.env.WRITE_ROOT_REPORT === 'true') {
  fs.writeFileSync(path.join(root, 'BUILD_REPORT.md'), reportMd, 'utf8');
}
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, reportMd + '\n', 'utf8');
}

console.log('✓ Generated build-manifest.json and build-report.md');
