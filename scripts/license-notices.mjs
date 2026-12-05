import { readFile, readdir, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const noticesDir = new URL('docs/third-party-code/', root);
const noticeFile = new URL('THIRD_PARTY_NOTICES.txt', noticesDir);
const embeddedLicensesDir = new URL('upstream/', noticesDir);
const embeddedVersions = {
  'node_modules/@jitl/quickjs-singlefile-cjs-release-sync': '0.32.0',
  'node_modules/phaser': '3.90.0'
};

const mode = process.argv[2];
if (process.argv.length > 3 || ![undefined, '--stdout', '--check'].includes(mode)) {
  throw new Error('Usage: node scripts/license-notices.mjs [--stdout | --check]');
}

async function readText(file) {
  return (await readFile(file, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function section(title, body) {
  return `${title}\n${'='.repeat(title.length)}\n\n${body.trimEnd()}`;
}

const { packages } = JSON.parse(await readText(new URL('package-lock.json', root)));
for (const [location, version] of Object.entries(embeddedVersions)) {
  if (packages[location]?.version !== version) {
    throw new Error(`Review the bundled licenses in docs/third-party-code/upstream before updating ${location}.`);
  }
}

const dependencyNotices = [];
for (const location of Object.keys(packages).filter(Boolean).sort()) {
  const entry = packages[location];
  // Platform binaries are downloaded by npm. They are absent from the release archives.
  if (entry.optional) continue;
  const dir = new URL(`${location}/`, root);
  const { name, version, license } = JSON.parse(await readText(new URL('package.json', dir)));
  if (version !== entry.version || license !== entry.license) {
    throw new Error(`${location} differs from package-lock.json. Run npm ci --include=dev.`);
  }
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter(file => file.isFile() && /^(?:licen[cs]e|notice|copying|copyright|third[-_ ]?party.*notice)(?:\W|text|s|$)/i.test(file.name))
    .map(file => file.name)
    .sort();
  if (names.length === 0) throw new Error(`Missing license files for ${name}@${version}.`);
  for (const file of names) {
    dependencyNotices.push(section(`${name}@${version} (${license}) / ${file}`, await readText(new URL(file, dir))));
  }
}

const embeddedNotices = [];
const embeddedFiles = (await readdir(embeddedLicensesDir)).filter(file => file.endsWith('.txt')).sort();
if (embeddedFiles.length === 0) throw new Error('Missing notices for embedded dependencies.');
for (const file of embeddedFiles) {
  embeddedNotices.push(await readText(new URL(file, embeddedLicensesDir)));
}

const introduction = [
  'Riverside Journal — Third-party code notices',
  '',
  'Licenses and notices from locked npm dependencies, including development tools,',
  'followed by additional notices for libraries embedded in the compiled client.',
  'The release archives do not include node_modules or its platform-specific binaries.',
  'Run npm ci --include=dev and node scripts/license-notices.mjs to regenerate this file.'
].join('\n');
const output = [introduction, ...dependencyNotices, ...embeddedNotices]
  .map(notice => notice.replace(/[ \t]+$/gm, '').trimEnd()).join('\n\n') + '\n';

if (mode === '--stdout') process.stdout.write(output);
else if (mode === '--check') {
  if (await readText(noticeFile) !== output) {
    throw new Error('THIRD_PARTY_NOTICES.txt is out of date. Run node scripts/license-notices.mjs.');
  }
} else await writeFile(noticeFile, output);
