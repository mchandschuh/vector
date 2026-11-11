/**
 * ID generator abstraction for creating unique identifiers.
 * Allows for testable ID generation and different ID schemes.
 */
export interface IdGenerator {
  /**
   * Generate a unique ID.
   * @param prefix Optional prefix for the ID (e.g., 'rec_', 'log_', 'rel_')
   */
  generate(prefix?: string): string;

  /**
   * Generate a logical record ID.
   */
  generateLogicalId(): string;

  /**
   * Generate a record version ID.
   */
  generateRecordId(): string;

  /**
   * Generate a relationship ID.
   */
  generateRelationshipId(): string;

  /** Generate a stable conceptual relationship ID spanning immutable versions. */
  generateLogicalRelationshipId(): string;

  /**
   * Generate a namespace ID.
   */
  generateNamespaceId(): string;
}