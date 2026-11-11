import { describe, expect, it } from 'vitest';
import { HumanOutputFormatter } from '../../../src/core/contracts/OutputFormatter.js';

describe('HumanOutputFormatter', () => {
  it('formatTable renders headers and rows with cli-table3', () => {
    const formatter = new HumanOutputFormatter();

    const output = formatter.formatTable(
      ['Name', 'Role'],
      [
        ['Alice', 'Engineer'],
        ['Bob', 'Manager'],
      ]
    );

    expect(output).toContain('Name');
    expect(output).toContain('Role');
    expect(output).toContain('Alice');
    expect(output).toContain('Engineer');
    expect(output).toContain('Bob');
    expect(output).toContain('Manager');
  });

  it('formatTable handles empty rows', () => {
    const formatter = new HumanOutputFormatter();

    const output = formatter.formatTable(['Name', 'Role'], []);

    expect(output).toContain('Name');
    expect(output).toContain('Role');
    expect(output.length).toBeGreaterThan(0);
  });
});
