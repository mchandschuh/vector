import { describe, expect, it } from 'vitest';
import { emergencyCommandName, isExplicitLocalCommand, transportErrorEnvelope } from '../../../src/cli/main.js';
import { VectorServerTransportError } from '../../../src/server/clientTransport.js';

describe('thin CLI routing boundaries', () => {
  it('routes ordinary and authority-labelled commands through the server while retaining explicit local/bootstrap paths', () => {
    expect(isExplicitLocalCommand(['search', 'needle'])).toBe(false);
    expect(isExplicitLocalCommand(['--local', 'search', 'needle'])).toBe(false);
    // scripts/local-instance.mjs installs modules this way while the server is stopped.
    expect(isExplicitLocalCommand(['--local', '--json', 'module', 'install', 'sample', '--namespace', 'default', '--expected-version', '1.0.0', '--json'])).toBe(true);
    expect(isExplicitLocalCommand(['--local', 'module', 'install', 'sample', '--expected-version=1.0.0'])).toBe(true);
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

  it('prints the server error envelope for rejected commands and transport codes otherwise', () => {
    const details = { command: 'custom echo', errors: [] };
    expect(transportErrorEnvelope(new VectorServerTransportError('VECTOR_SERVER_REQUEST_FAILED', 'Command schema validation failed', 400, details, { error: 'COMMAND_SCHEMA_VALIDATION_FAILED', message: 'Command schema validation failed', details })))
      .toEqual({ error: 'COMMAND_SCHEMA_VALIDATION_FAILED', message: 'Command schema validation failed', details });
    expect(transportErrorEnvelope(new VectorServerTransportError('VECTOR_SERVER_UNAVAILABLE', 'The Vector server could not be reached.')))
      .toEqual({ error: 'VECTOR_SERVER_UNAVAILABLE', message: 'The Vector server could not be reached.' });
  });
});