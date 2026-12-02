import type { Config } from './types.js';

function clean(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    unsplashAccessKey: clean(env.UNSPLASH_ACCESS_KEY),
    referoToken: clean(env.REFERO_TOKEN),
    siteinspireToken: clean(env.SITEINSPIRE_TOKEN),
    onePageLoveApiKey: clean(env.ONEPAGELOVE_API_KEY),
    arenaToken: clean(env.ARENA_TOKEN),
    dribbbleAccessToken: clean(env.DRIBBBLE_ACCESS_TOKEN),
    enableLandbook: clean(env.DESIGN_SCOUT_ENABLE_LANDBOOK) === '1',
  };
}
