/**
 * Output formatter for CLI results.
 * Supports both human-readable and JSON output formats.
 */
import Table from 'cli-table3';

export interface OutputFormatter {
  /**
   * Format a success result.
   * @param data The data to format
   * @returns Formatted output string
   */
  format(data: unknown): string;

  /**
   * Format an error result.
   * @param error The error to format
   * @returns Formatted error string
   */
  formatError(error: unknown): string;

  /**
   * Format a list of items.
   * @param items The items to format
   * @returns Formatted list string
   */
  formatList(items: unknown[]): string;

  /**
   * Format a table of data.
   * @param headers Column headers
   * @param rows Table rows
   * @returns Formatted table string
   */
  formatTable(headers: string[], rows: string[][]): string;
}

/**
 * JSON output formatter.
 */
export class JsonOutputFormatter implements OutputFormatter {
  format(data: unknown): string {
    return JSON.stringify(data, null, 2);
  }

  formatError(error: unknown): string {
    // Handle MappedError type with code, message, details
    if (error && typeof error === 'object') {
      const e = error as { code?: string; message?: string; details?: unknown; cause?: unknown };
      if (e.code || e.message) {
        return JSON.stringify({
          error: e.code || 'UNKNOWN',
          message: e.message || 'An error occurred',
          details: e.details,
        }, null, 2);
      }
    }
    // Fallback for other errors
    if (error instanceof Error) {
      return JSON.stringify({ error: 'ERROR', message: error.message }, null, 2);
    }
    return JSON.stringify({ error: 'UNKNOWN', message: String(error) }, null, 2);
  }

  formatList(items: unknown[]): string {
    return JSON.stringify(items, null, 2);
  }

  formatTable(headers: string[], rows: string[][]): string {
    return JSON.stringify({ headers, rows }, null, 2);
  }
}

/**
 * Human-readable output formatter.
 */
export class HumanOutputFormatter implements OutputFormatter {
  format(data: unknown): string {
    if (data === null || data === undefined) {
      return '';
    }
    if (typeof data === 'object') {
      return JSON.stringify(data, null, 2);
    }
    return String(data);
  }

  formatError(error: unknown): string {
    // Handle MappedError type with code, message
    if (error && typeof error === 'object') {
      const e = error as { code?: string; message?: string };
      if (e.code || e.message) {
        return `Error [${e.code || 'ERROR'}]: ${e.message || 'An error occurred'}`;
      }
    }
    if (error instanceof Error) {
      return `Error: ${error.message}`;
    }
    return `Error: ${String(error)}`;
  }

  formatList(items: unknown[]): string {
    if (items.length === 0) {
      return '(empty)';
    }
    return items.map((item, i) => `${i + 1}. ${JSON.stringify(item)}`).join('\n');
  }

  formatTable(headers: string[], rows: string[][]): string {
    const table = new Table({
      head: headers,
      style: { head: [], border: [] },
    });

    for (const row of rows) {
      table.push(row);
    }

    return table.toString();
  }
}