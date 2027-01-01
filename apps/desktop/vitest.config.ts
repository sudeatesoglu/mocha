import { defineProject, mergeConfig } from 'vitest/config';
import { sharedProjectConfig } from '../../vitest.shared.ts';

export default mergeConfig(
  sharedProjectConfig,
  defineProject({
    test: {
      name: 'desktop',
      include: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'scripts/dev-check/**/*.test.ts',
        'scripts/check-fuses/**/*.test.ts',
        'scripts/chat-eval/**/*.test.ts',
        'scripts/playback-signals/**/*.test.ts',
      ],
    },
  }),
);
