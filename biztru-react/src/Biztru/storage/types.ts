import type { DatabaseId } from "./statement/worker/DatabaseId";

export interface StorageCapabilities {
  workerAvailable: boolean;
  opfsAvailable: boolean;
  opfsDbAvailable: boolean;
  sharedArrayBufferAvailable: boolean;
  crossOriginIsolated: boolean;
  persistentStorageGranted: boolean;
}

export interface StorageProvider {
  initialize(): Promise<void>;
  openDatabase(id: DatabaseId): Promise<void>;
  closeDatabase(id: DatabaseId): Promise<void>;
  healthCheck(): Promise<boolean>;
}