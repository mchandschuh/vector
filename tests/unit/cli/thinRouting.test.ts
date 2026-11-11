import { describe, expect, it } from 'vitest';
import { emergencyCommandName, isExplicitLocalCommand } from '../../../src/cli/main.js';

describe('thin CLI routing boundaries', () => {
  it('routes ordinary commands remotely and only explicit maintenance paths locally', () => {
    expect(isExplicitLocalCommand(['search', 'needle'])).toBe(false);
    expect(isExplicitLocalCommand(['--local', 'search', 'needle'])).toBe(true);
    expect(isExplicitLocalCommand(['storage', 'migrate'])).toBe(true);
    expect(isExplicitLocalCommand(['module', 'diagnose'])).toBe(true);
    expect(isExplicitLocalCommand(['doctor', '--assert-healthy', '--json'])).toBe(true);
  });

  it('recognizes emergency recovery commands without treating normal commands as recovery', () => {
    expect(emergencyCommandName(['module', 'list'])).toBe('module list');
    expect(emergencyCommandName(['--local', 'module', 'list', '--json'])).toBe('module list');
    expect(emergencyCommandName(['search', 'needle'])).toBeUndefined();
  });
});