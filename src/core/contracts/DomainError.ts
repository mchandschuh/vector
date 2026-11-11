/** Base class for anticipated, structured domain failures. */
export abstract class DomainError<TDetails extends object> extends Error {
  abstract readonly kind: string;
  readonly details: TDetails;

  protected constructor(message: string, details: TDetails, options?: ErrorOptions) {
    super(message, options);
    this.details = Object.freeze({ ...details }) as TDetails;
  }
}