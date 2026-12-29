import { type Clock, compile, needsWindow, parseScript, play } from './cursor-script.ts';
import { installFake, type Rpc, setFake, windowBounds } from './inspector.ts';

/**
 * Plays a cursor script on the running app through its inspector: installs the fake cursor and
 * idle source, then applies each step on time. Returns how long the script ran, in ms.
 */
export async function injectScript(rpc: Rpc, text: string, clock: Clock): Promise<number> {
  const commands = parseScript(text);
  await installFake(rpc);
  const origin = needsWindow(commands) ? await windowBounds(rpc) : { x: 0, y: 0 };
  const plan = compile(commands, origin);
  await play(plan, (step) => setFake(rpc, step), clock);
  return plan.durationMs;
}
