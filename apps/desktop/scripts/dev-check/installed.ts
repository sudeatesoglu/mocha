/** Where the installed app's program lives; its processes run from inside this bundle. */
const INSTALLED_BUNDLE = '/Applications/Mocha.app/Contents/';

/** Whether the installed Mocha is running, from the output of `ps -axo command`. */
export function installedMochaRunning(commands: string): boolean {
  return commands.split('\n').some((line) => line.trim().startsWith(INSTALLED_BUNDLE));
}

/** Said at start when the installed app is up: a warning only, the run goes ahead. */
export const INSTALLED_WARNING =
  'warning: the installed Mocha is running, so two Mochas will be on screen (the run uses its own data folder).';
