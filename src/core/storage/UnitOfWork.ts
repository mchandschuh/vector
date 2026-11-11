import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';

/**
 * The one transaction capability shared by a compound core mutation.
 *
 * It intentionally exposes only the transaction-scoped query capability. Core
 * services compose their `*InTransaction` methods through this object; commands
 * and domain modules continue to use public service façades and never receive it.
 *
 * @internal
 */
export interface CoreUnitOfWork {
  readonly tx: StorageProviderTx;
}

/**
 * Opens exactly one storage transaction for a compound core mutation.
 *
 * The runner is deliberately small: lifecycle services and repositories remain
 * responsible for their domain work, while this boundary prevents a coordinator
 * from passing the root storage provider into nested public service façades.
 *
 * @internal
 */
export class StorageUnitOfWork {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction'>) {}

  async run<T>(work: (unitOfWork: CoreUnitOfWork) => Promise<T>): Promise<T> {
    return this.storage.withTransaction((tx) => work(Object.freeze({ tx })));
  }
}