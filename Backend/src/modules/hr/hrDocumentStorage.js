import crypto from 'node:crypto';
import { ApiError } from '../../utils/apiResponse.js';

// Private storage for confidential HR documents.
//
// This is deliberately NOT the media storage path (media/mediaStorage.js,
// s3.adapter.js): those write to the public media bucket and produce public
// URLs. HR documents are stored only through an adapter registered here,
// addressed by an opaque key that carries no employee, file or department
// information, and are only ever read back through the authorised, audited
// download endpoint. No adapter produces or stores a URL.
//
// Adapter interface (all methods async):
//   put({ key, buffer, contentType }) -> void
//   get(key)                          -> Buffer | null
//   delete(key)                       -> void
//
// No production adapter exists. Nothing in the application registers one,
// so on every real server the storage is NOT CONFIGURED and every upload or
// download fails closed with 503 HR_STORAGE_NOT_CONFIGURED before any file
// is buffered or read. Choosing and configuring a real private store
// (provider, bucket/container, encryption, region, credentials) is a
// management decision; it must be added here as a reviewed change, never
// through an environment variable that silently points somewhere.

const REQUIRED_METHODS = Object.freeze(['put', 'get', 'delete']);

let adapter = null;

export function storageNotConfiguredError() {
  return new ApiError(503, 'HR_STORAGE_NOT_CONFIGURED', 'Private HR document storage is not configured on this server. No file was stored or read.');
}

function isTestProcess() {
  return Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';
}

// Registers (or, with null, removes) the private storage adapter. A
// volatile (in-memory) adapter is refused outside the test runner, so the
// test double can never become a real server's document store by accident.
export function setHrDocumentStorageAdapter(candidate) {
  if (candidate === null) {
    adapter = null;
    return;
  }
  if (!candidate || typeof candidate !== 'object' || REQUIRED_METHODS.some((m) => typeof candidate[m] !== 'function')) {
    throw new Error(`An HR document storage adapter must implement ${REQUIRED_METHODS.join(', ')}.`);
  }
  if (candidate.volatile === true && !isTestProcess()) {
    throw new Error('The in-memory HR document storage adapter may only be used by automated tests.');
  }
  adapter = candidate;
}

export function isHrDocumentStorageConfigured() {
  return adapter !== null;
}

// Opaque storage key: random, never derived from the employee, the
// filename or any other personal data.
export function newHrDocumentStorageKey() {
  return `hr-documents/${crypto.randomUUID()}`;
}

function current() {
  if (!adapter) throw storageNotConfiguredError();
  return adapter;
}

export const hrDocumentStorage = Object.freeze({
  async put({ key, buffer, contentType }) {
    await current().put({ key, buffer, contentType });
  },
  async get(key) {
    const bytes = await current().get(key);
    return bytes == null ? null : Buffer.from(bytes);
  },
  async delete(key) {
    await current().delete(key);
  },
});

// Test double: keeps bytes in a Map inside this process only. Marked
// volatile so setHrDocumentStorageAdapter() refuses it outside tests.
export function createInMemoryHrDocumentStorage() {
  const objects = new Map();
  return {
    volatile: true,
    objects,
    async put({ key, buffer, contentType }) {
      objects.set(key, { buffer: Buffer.from(buffer), contentType });
    },
    async get(key) {
      const entry = objects.get(key);
      return entry ? Buffer.from(entry.buffer) : null;
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}
