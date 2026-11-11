/** A stable logical-record identity within a Vector namespace. */
export interface QualifiedLogicalRecordRef {
  readonly namespace: string;
  readonly logicalId: string;
}

/** The immutable version identity captured when an operation resolves a record endpoint. */
export interface QualifiedRecordVersionRef extends QualifiedLogicalRecordRef {
  readonly recordId: string;
  readonly version: number;
}

export function sameQualifiedLogicalRecordRef(left: QualifiedLogicalRecordRef, right: QualifiedLogicalRecordRef): boolean {
  return left.namespace === right.namespace && left.logicalId === right.logicalId;
}

export function sameQualifiedRecordVersionRef(left: QualifiedRecordVersionRef, right: QualifiedRecordVersionRef): boolean {
  return sameQualifiedLogicalRecordRef(left, right)
    && left.recordId === right.recordId
    && left.version === right.version;
}
