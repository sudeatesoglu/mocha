// Records what the music apps announce, as field names and types only (#352). Development
// only; it never ships. It has no window and no Dock icon, keeps its data in a new folder
// under /tmp, and never controls or opens another app. Keep logic in describe.ts, which is
// unit-tested.
//   pnpm exec electron scripts/playback-signals/listen.ts              listens to Spotify and Music
//   pnpm exec electron scripts/playback-signals/listen.ts --self-test  listens to a made-up name only
import { appendFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { app, systemPreferences } from 'electron';
import { describeEvent } from './describe.ts';

const SELF_TEST_NAME = 'dev.mocha.playback-signals.self-test';
const selfTest = process.argv.includes('--self-test');
const names = selfTest
  ? [SELF_TEST_NAME]
  : ['com.spotify.client.PlaybackStateChanged', 'com.apple.Music.playerInfo'];

app.setActivationPolicy('prohibited');
const folder = mkdtempSync('/tmp/mocha-playback-');
app.setPath('userData', folder);
const logFile = join(folder, 'events.log');
const log = (line: string) => appendFileSync(logFile, `${line}\n`);

// An error's own message could quote a value, so only this fixed line is written.
process.on('uncaughtException', () => {
  log('{"error":"stopped on an unexpected error"}');
  app.exit(1);
});

app.whenReady().then(() => {
  for (const name of names) {
    systemPreferences.subscribeNotification(name, (_event, userInfo) => {
      log(describeEvent(name, userInfo, new Date()));
      if (selfTest) app.quit();
    });
  }
  process.stdout.write(`listening; pid ${process.pid}; log ${logFile}\n`);
  if (selfTest) {
    setTimeout(() => {
      systemPreferences.postNotification(SELF_TEST_NAME, {
        'Player State': 'Playing',
        Name: 'A Made Up Song',
        Genre: 'Made Up Polka',
      });
    }, 1_000);
    setTimeout(() => app.exit(1), 10_000);
  }
});
