import { describe, expect, it } from 'vitest';
import { resolvePowerLevelTags } from './usePowerLevelTags';
import { IPowerLevels } from './usePowerLevels';

const powerLevels = {
  users: { '@a:x.org': 100, '@b:x.org': 37 },
  users_default: 0,
} as IPowerLevels;

describe('resolvePowerLevelTags', () => {
  it('keeps what the room stores and fills every other power in use for display', () => {
    const tags = resolvePowerLevelTags({ 37: { name: 'Helpers' } }, powerLevels);
    expect(tags[37]).toEqual({ name: 'Helpers' });
    expect(tags[100]?.name).toBeTruthy();
    expect(tags[0]?.name).toBeTruthy();
  });

  it('does not touch the stored tags it was given', () => {
    const stored = { 37: { name: 'Helpers' } };
    resolvePowerLevelTags(stored, powerLevels);
    expect(stored).toEqual({ 37: { name: 'Helpers' } });
  });
});
