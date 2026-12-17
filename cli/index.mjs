#!/usr/bin/env node
// nscap — the @nativescript/capacitor CLI.
// Commands: init, build, metadata, typings. All additive: nothing here ever
// edits the Xcode project, Podfile, or AppDelegate.

import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NS_IOS_VERSION = '9.1.1'; // metadata generator source; keep equal to Package.swift's runtime
const NS_ANDROID_VERSION = '9.1.3'; // runtime aar + metadata generator source

const appRoot = process.cwd();
const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(appRoot, 'node_modules', '.cache', 'nscap');

const log = (...args) => console.log('⚡ nscap:', ...args);
const fail = msg => {
  console.error('⚡ nscap error:', msg);
  process.exit(1);
};

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function getWebDir() {
  const jsonConfig = path.join(appRoot, 'capacitor.config.json');
  if (fs.existsSync(jsonConfig)) {
    return readJSON(jsonConfig).webDir || 'www';
  }
  for (const name of ['capacitor.config.ts', 'capacitor.config.js']) {
    const file = path.join(appRoot, name);
    if (fs.existsSync(file)) {
      const match = fs.readFileSync(file, 'utf8').match(/webDir:\s*['"]([^'"]+)['"]/);
      return match ? match[1] : 'www';
    }
  }
  fail('no capacitor.config.(json|ts|js) found — run inside a Capacitor app root');
}

function writeIfMissing(file, content) {
  if (fs.existsSync(file)) {
    log('kept existing', path.relative(appRoot, file));
    return false;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  log('created', path.relative(appRoot, file));
  return true;
}

// ---------------------------------------------------------------- templates

const TEMPLATE_INDEX = `// keep this import first: it boots the NativeScript bridge
import '@nativescript/capacitor/bridge';

declare var native: any, NSString: any, java: any;

// Example A: direct native calls
const hello = \`👋 🎉 ~ NativeScript for Capacitor\`;
if (native.isAndroid) {
  console.log(new java.lang.String(\`Hello Android \${hello}\`));
} else {
  console.log(NSString.alloc().initWithString(\`Hello iOS \${hello}\`));
}

// Example B: your own native helpers, callable from the webview
import './examples/modal';

// 🧠 Learn more: https://capacitor.nativescript.org
`;

const TEMPLATE_MODAL = `import { iosRootViewController } from '@nativescript/capacitor/bridge';

declare var native: any, android: any, UIViewController: any, UIColor: any, UILabel: any;
declare var CGRectMake: any, UIScreen: any, NSTextAlignment: any, UIFont: any;

/**
 * Call from your web code:
 *
 *   import { native } from '@nativescript/capacitor';
 *   native.openNativeModalView();
 *
 * Declare its type in src/native-custom.d.ts for full autocomplete.
 */
native.openNativeModalView = () => {
  if (native.isAndroid) {
    const activity = (<any>global).androidCapacitorActivity;
    const builder = new android.app.AlertDialog.Builder(activity);
    builder.setTitle('Hello from NativeScript 🚀');
    builder.setMessage('A fully native Android dialog, built from TypeScript.');
    builder.setPositiveButton('Close', null);
    builder.show();
    console.log('NSCAP_MODAL presented');
    return;
  }
  const vc = UIViewController.alloc().init();
  vc.view.backgroundColor = UIColor.systemIndigoColor;
  const label = UILabel.alloc().initWithFrame(
    CGRectMake(0, 80, UIScreen.mainScreen.bounds.size.width, 50),
  );
  label.text = 'Hello from NativeScript 🚀';
  label.textColor = UIColor.whiteColor;
  label.textAlignment = NSTextAlignment.Center;
  label.font = UIFont.boldSystemFontOfSize(28);
  vc.view.addSubview(label);
  iosRootViewController().presentViewControllerAnimatedCompletion(vc, true, () => {
    console.log('NSCAP_MODAL presented');
  });
};
`;

const TEMPLATE_CUSTOM_DTS = `declare module '@nativescript/capacitor' {
  export interface customNativeAPI extends nativeCustom {}
}

/**
 * Define your own custom strongly typed native helpers here.
 */
export interface nativeCustom {
  openNativeModalView: () => void;
}
`;

// ----------------------------------------------------------------- commands

function cmdInit() {
  getWebDir(); // validates we are in a Capacitor app

  writeIfMissing(path.join(appRoot, 'src', 'nativescript', 'index.ts'), TEMPLATE_INDEX);
  writeIfMissing(path.join(appRoot, 'src', 'nativescript', 'examples', 'modal.ts'), TEMPLATE_MODAL);
  writeIfMissing(path.join(appRoot, 'src', 'native-custom.d.ts'), TEMPLATE_CUSTOM_DTS);

  const pkgFile = path.join(appRoot, 'package.json');
  const pkg = readJSON(pkgFile);
  pkg.scripts = pkg.scripts || {};
  let changed = false;
  for (const [name, cmd] of [
    ['build:nativescript', 'nscap build'],
    ['capacitor:copy:before', 'nscap build'],
  ]) {
    if (!pkg.scripts[name]) {
      pkg.scripts[name] = cmd;
      changed = true;
      log('added npm script', `"${name}": "${cmd}"`);
    } else if (pkg.scripts[name] !== cmd) {
      log(`kept existing npm script "${name}" (wanted "${cmd}")`);
    }
  }
  if (changed) {
    fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  }

  log('done. `npx cap copy` now builds your NativeScript code automatically.');
}

async function cmdBuild() {
  const webDir = getWebDir();
  const entry = path.join(appRoot, 'src', 'nativescript', 'index.ts');
  if (!fs.existsSync(entry)) {
    fail('src/nativescript/index.ts not found — run `npx nscap init` first');
  }
  const outDir = path.join(appRoot, webDir, 'nativescript');
  fs.mkdirSync(outDir, { recursive: true });

  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'es2020',
    logLevel: 'error',
    logLimit: 0,
    outfile: path.join(outDir, 'index.js'),
  });
  fs.writeFileSync(path.join(outDir, 'package.json'), '{\n  "main": "index.js"\n}\n');

  // custom metadata (from `nscap metadata`) rides along when present;
  // without it the runtime uses NativeScriptDefaultMetadata.framework
  let metadataNote = 'framework-bundled SDK metadata (zero-config)';
  if (fs.existsSync(cacheDir)) {
    for (const file of fs.readdirSync(cacheDir)) {
      if (/^metadata-.*\.bin$/.test(file)) {
        fs.copyFileSync(path.join(cacheDir, file), path.join(outDir, file));
        metadataNote = `custom metadata (${file})`;
      }
    }
  }
  log(`built ${path.relative(appRoot, outDir)}/index.js · ${metadataNote}`);

  if (ensureAndroid()) {
    log('android: plugin module ready (runtime + metadata)');
  }
}

function ensureGenerator() {
  const hostArch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
  const genBin = path.join(cacheDir, `metadata-generator-${hostArch}`, 'bin');
  if (fs.existsSync(path.join(genBin, 'objc-metadata-generator'))) {
    return genBin;
  }

  log(`fetching metadata generator (@nativescript/ios@${NS_IOS_VERSION}, one-time)…`);
  fs.mkdirSync(cacheDir, { recursive: true });
  const tarball = execSync(`npm view @nativescript/ios@${NS_IOS_VERSION} dist.tarball`, {
    encoding: 'utf8',
  }).trim();
  const tgz = path.join(cacheDir, 'ns-ios.tgz');
  execSync(`curl -sL "${tarball}" -o "${tgz}"`);
  execSync(
    `tar xzf "${tgz}" -C "${cacheDir}" "package/framework/internal/metadata-generator-${hostArch}"`,
  );
  fs.renameSync(
    path.join(cacheDir, 'package', 'framework', 'internal', `metadata-generator-${hostArch}`),
    path.join(cacheDir, `metadata-generator-${hostArch}`),
  );
  fs.rmSync(path.join(cacheDir, 'package'), { recursive: true, force: true });
  fs.rmSync(tgz, { force: true });
  return genBin;
}

function runGenerator(outputArgs, sdk) {
  const genBin = ensureGenerator();
  const sdkPath = execSync(`xcrun --sdk ${sdk} --show-sdk-path`, { encoding: 'utf8' }).trim();
  const sdkVersion = execSync(`xcrun --sdk ${sdk} --show-sdk-version`, {
    encoding: 'utf8',
  }).trim();
  const target =
    `arm64-apple-ios${sdkVersion}` + (sdk === 'iphonesimulator' ? '-simulator' : '');

  // optional extra search paths: src/nativescript/metadata.json
  const extras = [];
  const metaConfig = path.join(appRoot, 'src', 'nativescript', 'metadata.json');
  if (fs.existsSync(metaConfig)) {
    const cfg = readJSON(metaConfig);
    for (const p of cfg.frameworkPaths || []) extras.push('-F' + path.resolve(appRoot, p));
    for (const p of cfg.headerPaths || []) extras.push('-I' + path.resolve(appRoot, p));
  }

  const args = [
    ...outputArgs,
    'Xclang',
    '-isysroot',
    sdkPath,
    '-std=gnu11',
    '-target',
    target,
    ...extras,
  ];
  // stderr goes straight to a file: the generator emits megabytes of benign
  // parse noise, which overflows spawnSync's default pipe buffer and kills it
  const errFile = path.join(cacheDir, 'metadata-stderr.txt');
  const errFd = fs.openSync(errFile, 'w');
  const result = spawnSync('./objc-metadata-generator', args, {
    cwd: genBin,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', errFd],
  });
  fs.closeSync(errFd);
  if (result.status !== 0) {
    fail(`metadata generator failed (see ${path.relative(appRoot, errFile)})`);
  }
  return { sdkVersion, stdout: result.stdout || '' };
}

function cmdMetadata() {
  const sdk = process.argv.includes('--simulator') ? 'iphonesimulator' : 'iphoneos';
  fs.mkdirSync(cacheDir, { recursive: true });
  const outBin = path.join(cacheDir, 'metadata-arm64.bin');
  const { sdkVersion, stdout } = runGenerator(
    ['-output-bin', outBin, '-output-umbrella', path.join(cacheDir, 'umbrella-arm64.h')],
    sdk,
  );
  const summary = stdout.split('\n').find(line => line.includes('declarations from')) || '';
  const size = (fs.statSync(outBin).size / (1024 * 1024)).toFixed(1);
  log(`generated metadata-arm64.bin (${size} MB, SDK ${sdkVersion}) ${summary.trim()}`);
  log('it will be bundled into your app on the next `nscap build` / `npx cap copy`');
}

function cmdTypings() {
  const outDir = path.join(appRoot, 'src', 'nativescript', 'typings');
  fs.mkdirSync(cacheDir, { recursive: true });
  const tmpOut = path.join(cacheDir, 'typings');
  fs.rmSync(tmpOut, { recursive: true, force: true });
  const { sdkVersion } = runGenerator(
    [
      '-output-bin',
      path.join(cacheDir, 'typings-metadata.bin'),
      '-output-typescript',
      tmpOut,
    ],
    'iphoneos',
  );
  fs.rmSync(path.join(cacheDir, 'typings-metadata.bin'), { force: true });
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(outDir), { recursive: true });
  fs.cpSync(tmpOut, outDir, { recursive: true });
  const count = fs.readdirSync(outDir).length;
  log(`generated ${count} declaration files for SDK ${sdkVersion} in src/nativescript/typings/`);
}

// ----------------------------------------------------------------- android

function androidSdkRoot() {
  const root =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    path.join(process.env.HOME || '', 'Library', 'Android', 'sdk');
  if (!fs.existsSync(root)) {
    fail('Android SDK not found — set ANDROID_HOME');
  }
  return root;
}

function latestAndroidJar() {
  const platforms = path.join(androidSdkRoot(), 'platforms');
  const versions = fs
    .readdirSync(platforms)
    .map(name => /^android-(\d+)(?:\.(\d+))?$/.exec(name))
    .filter(match => match && fs.existsSync(path.join(platforms, match[0], 'android.jar')))
    .sort((a, b) => b[1] - a[1] || (b[2] ?? 0) - (a[2] ?? 0))
    .map(match => match[0]);
  if (!versions.length) {
    fail('no Android platforms installed in the SDK');
  }
  return path.join(platforms, versions[0], 'android.jar');
}

function ensureAndroidArtifacts() {
  const marker = path.join(cacheDir, `ns-android-${NS_ANDROID_VERSION}`);
  if (fs.existsSync(path.join(marker, 'android-metadata-generator.jar'))) {
    return marker;
  }

  log(`fetching Android runtime (@nativescript/android@${NS_ANDROID_VERSION}, one-time)…`);
  fs.mkdirSync(marker, { recursive: true });
  const tarball = execSync(`npm view @nativescript/android@${NS_ANDROID_VERSION} dist.tarball`, {
    encoding: 'utf8',
  }).trim();
  const tgz = path.join(cacheDir, 'ns-android.tgz');
  execSync(`curl -sL "${tarball}" -o "${tgz}"`);
  execSync(
    `tar xzf "${tgz}" -C "${marker}" ` +
      `"package/framework/app/libs/runtime-libs/nativescript-optimized-with-inspector.aar" ` +
      `"package/framework/build-tools/android-metadata-generator.jar"`,
  );
  const fw = path.join(marker, 'package', 'framework');
  fs.renameSync(
    path.join(fw, 'app', 'libs', 'runtime-libs', 'nativescript-optimized-with-inspector.aar'),
    path.join(marker, 'nativescript-runtime.aar'),
  );
  fs.renameSync(
    path.join(fw, 'build-tools', 'android-metadata-generator.jar'),
    path.join(marker, 'android-metadata-generator.jar'),
  );
  fs.rmSync(path.join(marker, 'package'), { recursive: true, force: true });
  fs.rmSync(tgz, { force: true });
  return marker;
}

// A library module cannot depend on a local .aar, so decompose the runtime:
// classes.jar → android/libs, libNativeScript.so per ABI → src/main/jniLibs
function ensureAndroidRuntime() {
  const moduleDir = path.join(pkgDir, 'android');
  const runtimeJar = path.join(moduleDir, 'libs', 'nativescript-runtime.jar');
  const jniDir = path.join(moduleDir, 'src', 'main', 'jniLibs');
  if (fs.existsSync(runtimeJar) && fs.existsSync(path.join(jniDir, 'arm64-v8a'))) {
    return runtimeJar;
  }

  const artifacts = ensureAndroidArtifacts();
  const unpack = path.join(cacheDir, 'aar-unpack');
  fs.rmSync(unpack, { recursive: true, force: true });
  fs.mkdirSync(unpack, { recursive: true });
  execSync(`unzip -o -q "${path.join(artifacts, 'nativescript-runtime.aar')}" -d "${unpack}"`);

  fs.mkdirSync(path.join(moduleDir, 'libs'), { recursive: true });
  fs.copyFileSync(path.join(unpack, 'classes.jar'), runtimeJar);
  fs.rmSync(jniDir, { recursive: true, force: true });
  fs.cpSync(path.join(unpack, 'jni'), jniDir, { recursive: true });
  fs.rmSync(unpack, { recursive: true, force: true });
  log('android: runtime unpacked into plugin module (classes.jar + jniLibs)');
  return runtimeJar;
}

function listFilesRecursive(dir, suffix, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listFilesRecursive(full, suffix, out);
    } else if (entry.name.endsWith(suffix)) {
      out.push(full);
    }
  }
  return out;
}

function ensureAndroidMetadata() {
  const metadataDir = path.join(pkgDir, 'android', 'src', 'main', 'assets', 'metadata');
  if (fs.existsSync(path.join(metadataDir, 'treeNodeStream.dat'))) {
    return;
  }

  const artifacts = ensureAndroidArtifacts();
  const runtimeJar = ensureAndroidRuntime();
  const androidJar = latestAndroidJar();

  // RuntimeChannel is Capacitor-free by design: android.jar + runtime + channel
  // is the complete metadata input set, no app compilation required
  const channelClasses = path.join(cacheDir, 'channel-classes');
  fs.rmSync(channelClasses, { recursive: true, force: true });
  fs.mkdirSync(channelClasses, { recursive: true });
  execSync(
    `javac --release 11 -nowarn -cp "${androidJar}" -d "${channelClasses}" ` +
      `"${path.join(pkgDir, 'android', 'channel-src', 'org', 'nativescript', 'capacitor', 'RuntimeChannel.java')}"`,
  );

  const workDir = path.join(cacheDir, 'mdg-android');
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });
  const outDir = path.join(workDir, 'out');
  fs.mkdirSync(outDir);
  fs.writeFileSync(path.join(workDir, 'mdg-output-dir.txt'), outDir + '\n');
  fs.writeFileSync(
    path.join(workDir, 'mdg-java-dependencies.txt'),
    [androidJar, runtimeJar, channelClasses].join('\n') + '\n',
  );
  fs.writeFileSync(
    path.join(workDir, 'mdg-java-out.txt'),
    listFilesRecursive(channelClasses, '.class').join('\n') + '\n',
  );

  const result = spawnSync(
    'java',
    ['-jar', path.join(artifacts, 'android-metadata-generator.jar')],
    { cwd: workDir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status !== 0 || !fs.existsSync(path.join(outDir, 'treeNodeStream.dat'))) {
    fs.writeFileSync(path.join(workDir, 'mdg-stderr.txt'), (result.stderr || '') + (result.stdout || ''));
    fail('android metadata generation failed (see node_modules/.cache/nscap/mdg-android/mdg-stderr.txt)');
  }

  fs.mkdirSync(metadataDir, { recursive: true });
  for (const name of ['treeNodeStream.dat', 'treeStringsStream.dat', 'treeValueStream.dat']) {
    fs.copyFileSync(path.join(outDir, name), path.join(metadataDir, name));
  }
  const summary = (result.stdout || '').split('\n').find(line => line.includes('Added   Methods')) || '';
  log(`android: metadata generated into plugin assets (${summary.trim() || 'ok'})`);
}

function ensureAndroid() {
  if (!fs.existsSync(path.join(appRoot, 'android'))) {
    return false;
  }
  ensureAndroidRuntime();
  ensureAndroidMetadata();
  return true;
}

// ------------------------------------------------------------------- main

const command = process.argv[2];
switch (command) {
  case 'init':
    cmdInit();
    break;
  case 'build':
    await cmdBuild();
    break;
  case 'metadata':
    cmdMetadata();
    break;
  case 'typings':
    cmdTypings();
    break;
  default:
    console.log(`nscap — NativeScript for Capacitor (${readJSON(path.join(pkgDir, 'package.json')).version})

  nscap init                scaffold src/nativescript + npm scripts (additive, idempotent)
  nscap build               bundle NativeScript code into <webDir>/nativescript
                            (auto-runs on \`npx cap copy\` via the capacitor:copy:before hook)
  nscap metadata            generate custom platform metadata (--simulator for sim SDK);
                            optional extra paths in src/nativescript/metadata.json
  nscap typings             generate iOS SDK TypeScript declarations for your Xcode SDK
`);
}
