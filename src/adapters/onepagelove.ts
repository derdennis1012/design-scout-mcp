import type { Adapter } from '../types.js';

/**
 * One Page Love advertises an API for AI tools, but at the time of writing the API page
 * (https://onepagelove.com/api) is a beta notification form without public endpoint documentation.
 * This adapter reports that status honestly and never sends requests, so no endpoint is guessed.
 */
export const onepagelove: Adapter = {
  id: 'onepagelove',
  name: 'One Page Love',
  kinds: ['websites'],
  access: 'Official API (key, public beta not open yet)',
  env: ['ONEPAGELOVE_API_KEY'],
  docs: 'https://onepagelove.com/api',
  status(ctx) {
    const base = { id: this.id, name: this.name, kinds: this.kinds, access: this.access, env: this.env, docs: this.docs };
    return {
      ...base,
      state: 'unavailable',
      reason: ctx.config.onePageLoveApiKey
        ? 'ONEPAGELOVE_API_KEY is set, but One Page Love has not published API documentation yet (API in beta, key required), so no requests are made.'
        : 'API in beta, key required. The public documentation is not available yet, so this source is not searched.',
      setup: 'Sign up for the beta notification at https://onepagelove.com/api. This adapter will be implemented from the published docs.',
    };
  },
};
