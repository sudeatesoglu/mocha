// The command line of the dev-check harness (Node 24):
// pnpm dev-check <start|stop|clean|inject|capture> ...
// Development only; it never ships. It wires the real machine into the modules next to it,
// which hold the rules and are unit-tested; keep logic out of this file.
import { execFileSync, spawn } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { parseArgs, USAGE } from './args.ts';
import { readAsarFile } from './asar.ts';
import { capture } from './capture.ts';
import { checkPackaged } from './check.ts';
import { collect } from './collect.ts';
import { settingsFixture } from './fixture.ts';
import { checkFuses } from './fuses.ts';
import { injectScript } from './inject.ts';
import { connectVerified, type DebugDeps, type SocketLike } from './inspector.ts';
import { INSTALLED_WARNING, installedMochaRunning } from './installed.ts';
import {
  assertOwnPorts,
  type LaunchDeps,
  removeRecords,
  startVerified,
  stillRunning,
  stopDev,
} from './launch.ts';
import {
  assertNotPackaged,
  assertSmokeBundle,
  awaitAppProtocol,
  capturePort,
  listTargets,
  type PackagedDeps,
  startPackagedVerified,
} from './packaged.ts';
import {
  assertRunFolder,
  makeRunFolder,
  type RunFolderFs,
  removeRunFolder,
  removeShotsFolder,
  seedSettings,
  shotsFolderOf,
} from './run-folder.ts';
import { scanFiles } from './scan.ts';

const run = (command: string, args: string[]): string => {
  try {
    return execFileSync(command, args, { encoding: 'utf8' });
  } catch {
    return ''; // lsof exits 1 when nothing listens
  }
};

const folderFs: RunFolderFs = {
  mkdtemp: (prefix) => mkdtempSync(prefix),
  writeFile: (path, data) => writeFileSync(path, data),
  removeFolder: (path) => rmSync(path, { recursive: true, force: true }),
  realpath: (path) => realpathSync(path),
};

const deps: LaunchDeps = {
  spawn: (args, env) => {
    const child = spawn('pnpm', args, {
      env: { ...process.env, ...env },
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
    return child.pid ?? 0;
  },
  ps: () => run('ps', ['-axo', 'pid,ppid,lstart']),
  lsof: (port) => run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN']),
  kill: (pid) => process.kill(pid),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  readFile: (path) => readFileSync(path, 'utf8'),
  writeFile: (path, data) => writeFileSync(path, data),
  exists: (path) => existsSync(path),
};

const packagedDeps: PackagedDeps = {
  ...deps,
  spawn: (executable, args) => {
    // The program is started itself, never through `open`, which would reuse a running app.
    const child = spawn(executable, args, { stdio: 'ignore', detached: true });
    child.unref();
    return child.pid ?? 0;
  },
  realpath: (path) => realpathSync(path),
  readAsarFile: (asar, file) => {
    const fd = openSync(asar, 'r');
    try {
      return readAsarFile((offset, length) => {
        const bytes = Buffer.alloc(length);
        if (readSync(fd, bytes, 0, length, offset) !== length) throw new Error('short read');
        return bytes;
      }, file);
    } finally {
      closeSync(fd);
    }
  },
};

const debug: DebugDeps = {
  fetchText: async (url) => (await fetch(url, { redirect: 'error' })).text(),
  open: (url) =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      // The global WebSocket has the send, close, onmessage and onclose that SocketLike needs.
      socket.onopen = () => resolve(socket as unknown as SocketLike);
      socket.onerror = () => reject(new Error(`could not open ${url}`));
    }),
  realpath: (path) => realpathSync(path),
};
const clock = { now: () => Date.now(), sleep: deps.sleep };
const checked = async (folder: string) => {
  assertOwnPorts(deps, folder);
  const rpc = await connectVerified(debug, folder);
  rpc.close();
};

const out = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`);
const command = parseArgs(process.argv.slice(2));

if (command.kind === 'start') {
  if (installedMochaRunning(run('ps', ['-axo', 'command']))) {
    process.stderr.write(`${INSTALLED_WARNING}\n`);
  }
  const folder = makeRunFolder(folderFs, tmpdir());
  seedSettings(
    folderFs,
    folder,
    settingsFixture({
      ...(command.look === undefined ? {} : { look: command.look }),
      perch: command.perch,
      sounds: command.sounds,
    }),
  );
  out({ folder, ...(await startVerified(deps, { folder }, () => checked(folder))) });
} else if (command.kind === 'start-packaged') {
  if (installedMochaRunning(run('ps', ['-axo', 'command']))) {
    process.stderr.write(`${INSTALLED_WARNING}\n`);
  }
  // Refused before any folder is made, so a wrong bundle leaves nothing behind.
  assertSmokeBundle(packagedDeps, command.app, tmpdir());
  const folder = makeRunFolder(folderFs, tmpdir());
  seedSettings(
    folderFs,
    folder,
    settingsFixture({
      ...(command.look === undefined ? {} : { look: command.look }),
      perch: command.perch,
      sounds: command.sounds,
    }),
  );
  const options = { bundle: command.app, folder, tmpdir: tmpdir(), origin: command.origin };
  const record = await startPackagedVerified(packagedDeps, options, async () => {
    await awaitAppProtocol(
      { targets: () => listTargets(debug), sleep: deps.sleep },
      command.origin,
    );
  });
  out({ folder, ...record });
} else if (command.kind === 'stop') {
  const result = await stopDev(deps, assertRunFolder(folderFs, command.folder, tmpdir()));
  out(result);
  // Exits with an error only when something of the run is still alive.
  if (result.stillAlive.length > 0) process.exitCode = 1;
} else if (command.kind === 'clean') {
  const folder = assertRunFolder(folderFs, command.folder, tmpdir());
  if (stillRunning(deps, folder).length > 0) {
    throw new Error('the run is still going (or a part of it is); stop it first');
  }
  removeShotsFolder(folderFs, folder, tmpdir());
  removeRunFolder(folderFs, folder, tmpdir());
  removeRecords({ removeFile: (path) => rmSync(path, { force: true }) }, folder);
} else if (command.kind === 'inject') {
  const folder = assertRunFolder(folderFs, command.folder, tmpdir());
  assertNotPackaged(deps, folder);
  assertOwnPorts(deps, folder);
  const rpc = await connectVerified(debug, folder);
  try {
    out({ ms: await injectScript(rpc, readFileSync(command.script, 'utf8'), clock) });
  } finally {
    rpc.close();
  }
} else if (command.kind === 'capture') {
  const folder = assertRunFolder(folderFs, command.folder, tmpdir());
  const port = await capturePort({ ...deps, targets: () => listTargets(debug) }, folder, () =>
    checked(folder),
  );
  const outDir = shotsFolderOf(folder);
  mkdirSync(outDir, { recursive: true });
  out({
    outDir,
    files: await capture(
      { ...debug, ...clock, writeFile: (path, data) => writeFileSync(path, data) },
      { port, outDir, seconds: command.seconds, everyMs: command.everyMs },
    ),
  });
} else if (command.kind === 'check-packaged') {
  const folder = assertRunFolder(folderFs, command.folder, tmpdir());
  const summary = await checkPackaged(
    { ...deps, ...debug, targets: () => listTargets(debug) },
    folder,
    command.seconds,
  );
  out(summary);
  if (!summary.ok) process.exitCode = 1;
} else if (command.kind === 'check-fuses') {
  // Only a smoke build in the temporary folder is read. The fuses library is a dependency of
  // electron-builder, so it is found through it, and no new dependency is added.
  const { bundle } = assertSmokeBundle(packagedDeps, command.app, tmpdir());
  const viaBuilder = createRequire(createRequire(import.meta.url).resolve('electron-builder'));
  const fuses = createRequire(viaBuilder.resolve('app-builder-lib'))('@electron/fuses') as {
    getCurrentFuseWire(app: string): Promise<Record<string, unknown>>;
    FuseV1Options: Record<string, string | number>;
  };
  const config = parseYaml(
    readFileSync(join(import.meta.dirname, '../../electron-builder.yml'), 'utf8'),
  );
  for (const line of checkFuses(
    await fuses.getCurrentFuseWire(bundle),
    config?.electronFuses,
    fuses.FuseV1Options,
  )) {
    process.stdout.write(`${line}\n`);
  }
} else if (command.kind === 'scan') {
  const names = readdirSync(command.dir, { recursive: true, encoding: 'utf8' }).filter((name) =>
    statSync(`${command.dir}/${name}`).isFile(),
  );
  const problems = scanFiles(
    names.map((name) =>
      name.endsWith('.png')
        ? { name }
        : { name, text: readFileSync(`${command.dir}/${name}`, 'utf8') },
    ),
  );
  if (problems.length > 0) {
    process.stderr.write(`${problems.join('\n')}\n`);
    process.exitCode = 1;
  } else {
    out({ scanned: names.length });
  }
} else if (command.kind === 'collect') {
  const folder = assertRunFolder(folderFs, command.folder, tmpdir());
  mkdirSync(command.outDir, { recursive: true });
  out({
    files: collect(
      {
        readFile: (path) => readFileSync(path, 'utf8'),
        appendFile: (path, data) => appendFileSync(path, data),
        listDir: (path) => readdirSync(path),
        copyFile: (from, to) => copyFileSync(from, to),
      },
      {
        folder,
        outDir: command.outDir,
        label: command.label,
        checkFile: command.check,
        redactions: {
          runFolder: [...new Set([command.folder, folder])],
          bundle: [...new Set([command.bundle, realpathSync(command.bundle)])],
          home: process.env['HOME'],
        },
      },
    ),
  });
} else {
  process.stderr.write(`${command.message}\n${USAGE}\n`);
  process.exitCode = 1;
}
