import { describe, expect, it } from 'vitest';
import { childProcessEnvironment } from '../../../modules/sdlc/src/processEnvironment.js';

describe('childProcessEnvironment', () => {
  it('preserves explicit overrides and the host environment', () => {
    const environment = childProcessEnvironment({ PATH: '/custom/bin', HOME: '/tmp/vector-home' });

    expect(environment.PATH).toBe('/custom/bin');
    expect(environment.HOME).toBe('/tmp/vector-home');
    expect(environment).toHaveProperty('NODE_ENV', process.env.NODE_ENV);
  });

  it('provides an executable fallback when the host omits PATH', () => {
    const originalPath = process.env.PATH;
    try {
      delete process.env.PATH;
      const environment = childProcessEnvironment();
      expect(environment.PATH).toMatch(/(?:\/usr\/bin|System32)/);
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });
});