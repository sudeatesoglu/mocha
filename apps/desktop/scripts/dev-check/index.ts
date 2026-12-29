// The command line of the dev-check harness (Node 24): pnpm dev-check <start|stop|clean> ...
// Development only; it never ships. It wires the real machine into the modules next to it,
// which hold the rules and are unit-tested; keep logic out of this file.
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { parseArgs, USAGE } from './args.ts';
import { settingsFixture } from './fixture.ts';
import { INSTALLED_WARNING, installedMochaRunning } from './installed.ts';
import { type LaunchDeps, pidFileFor, startDev, stopDev } from './launch.ts';
import { parsePidRecord, parsePs, stillOurs } from './pids.ts';
import {
  assertRunFolder,
  makeRunFolder,
  type RunFolderFs,
  removeRunFolder,
  seedSettings,
} from './run-folder.ts';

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
  out({ folder, ...(await startDev(deps, { folder })) });
} else if (command.kind === 'stop') {
  out(await stopDev(deps, assertRunFolder(folderFs, command.folder, tmpdir())));
} else if (command.kind === 'clean') {
  const folder = assertRunFolder(folderFs, command.folder, tmpdir());
  const record = parsePidRecord(readFileSync(pidFileFor(folder), 'utf8'));
  if (stillOurs(record, parsePs(deps.ps())).length > 0) {
    throw new Error('the run is still going; stop it first');
  }
  removeRunFolder(folderFs, folder, tmpdir());
  rmSync(pidFileFor(folder), { force: true });
} else {
  process.stderr.write(`${command.message}\n${USAGE}\n`);
  process.exitCode = 1;
}
