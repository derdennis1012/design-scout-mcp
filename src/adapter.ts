import type { AdapterMeta, SourceStatus } from './types.js';

/** Fields of a status that never change. Adapters add `state` and, when needed, `reason` and `setup`. */
export function baseStatus(a: AdapterMeta): Omit<SourceStatus, 'state'> {
  return {
    id: a.id,
    name: a.name,
    kinds: a.kinds,
    access: a.access,
    access_note: a.accessNote,
    env: a.envVars.map((v) => v.name),
    license: a.license,
    terms: a.terms,
    rate_limits: a.rateLimits,
    docs: a.docs,
    ...(a.experimental ? { experimental: a.experimental } : {}),
  };
}

export function activeStatus(a: AdapterMeta, reason?: string): SourceStatus {
  return { ...baseStatus(a), state: 'active', ...(reason ? { reason } : {}) };
}
