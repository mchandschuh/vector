import { describe, expect, it } from 'vitest';
import { emergencyCommandName, isExplicitLocalCommand } from '../../../src/cli/main.js';

describe('thin CLI routing boundaries', () => {
  it('routes ordinary and authority-labelled commands through the server while retaining explicit local/bootstrap paths', () => {
    expect(isExplicitLocalCommand(['search', 'needle'])).toBe(false);
    expect(isExplicitLocalCommand(['--local', 'search', 'needle'])).toBe(false);
    expect(isExplicitLocalCommand(['storage', 'migrate'])).toBe(false);
    expect(isExplicitLocalCommand(['--local', 'storage', 'migrate'])).toBe(true);
    expect(isExplicitLocalCommand(['module', 'diagnose'])).toBe(false);
    expect(isExplicitLocalCommand(['doctor', '--assert-healthy', '--json'])).toBe(false);
    expect(isExplicitLocalCommand(['--local', 'doctor', '--json'])).toBe(true);
    expect(isExplicitLocalCommand(['--local', 'module', 'install', 'fixture'])).toBe(true);
    expect(isExplicitLocalCommand(['--local', 'init'])).toBe(true);
    expect(isExplicitLocalCommand(['--local', 'namespace', 'create', 'default', '--json'])).toBe(true);
  });

  it('recognizes emergency recovery commands without treating normal commands as recovery', () => {
    expect(emergencyCommandName(['module', 'list'])).toBe('module list');
    expect(emergencyCommandName(['--local', 'module', 'list', '--json'])).toBe('module list');
    expect(emergencyCommandName(['search', 'needle'])).toBeUndefined();
  });
});