import { shotsFolderOf } from './run-folder.ts';

/** The exact strings to hide in what gets uploaded, and what replaces each. */
export interface Redactions {
  /** The run folder, in every spelling it was seen in (as given and resolved). */
  readonly runFolder: readonly string[];
  readonly bundle: readonly string[];
  readonly home: string | undefined;
}

/**
 * Replaces only the exact run folder, the exact bundle path and the home folder, with `<run>`,
 * `<bundle>` and `~`. Nothing else is touched, so a path or an address that belongs to none of
 * them stays in the text, where the scan finds it. Longer strings go first.
 */
export function redact(text: string, redactions: Redactions): string {
  // A path also appears as a file URL (`file:///…/Mocha%20Smoke.app/…`), so its encoded spelling
  // is hidden too.
  const spellings = (values: readonly string[]): string[] => [
    ...new Set(values.flatMap((value) => [value, encodeURI(value)])),
  ];
  const pairs: Array<[string, string]> = [
    ...spellings(redactions.bundle).map((value): [string, string] => [value, '<bundle>']),
    ...spellings(redactions.runFolder).map((value): [string, string] => [value, '<run>']),
    ...(redactions.home === undefined ? [] : [[redactions.home, '~'] as [string, string]]),
  ];
  return pairs
    .filter(([value]) => value.length > 1)
    .sort((a, b) => b[0].length - a[0].length)
    .reduce((result, [value, name]) => result.split(value).join(name), text);
}

/** What `collect` reads and writes. */
export interface CollectDeps {
  readFile(path: string): string;
  appendFile(path: string, data: string): void;
  /** The file names in a folder. */
  listDir(path: string): string[];
  copyFile(from: string, to: string): void;
}

export interface CollectOptions {
  readonly folder: string;
  readonly outDir: string;
  readonly label: string;
  /** The JSON `check-packaged` printed. */
  readonly checkFile: string;
  readonly redactions: Redactions;
}

/** The name of screenshot `index` of a look in the artifact. */
export const artifactName = (label: string, index: number): string =>
  `${label}-${String(index).padStart(3, '0')}.png`;

/**
 * Adds one look to the artifact folder: its check summary, redacted, to `summary.log`, and its
 * screenshots, renamed `<look>-NNN.png`. Returns the names it wrote.
 */
export function collect(deps: CollectDeps, options: CollectOptions): string[] {
  const summary = redact(deps.readFile(options.checkFile), options.redactions);
  deps.appendFile(
    `${options.outDir}/summary.log`,
    `== ${options.label} ==\n${summary.trimEnd()}\n\n`,
  );
  const shots = shotsFolderOf(options.folder);
  const names = deps
    .listDir(shots)
    .filter((name) => name.endsWith('.png'))
    .sort();
  return names.map((name, index) => {
    const target = artifactName(options.label, index);
    deps.copyFile(`${shots}/${name}`, `${options.outDir}/${target}`);
    return target;
  });
}
