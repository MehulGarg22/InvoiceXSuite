import { randomUUID, webcrypto } from 'crypto';
import { deserialize, serialize } from 'v8';
import { TextDecoder, TextEncoder } from 'util';

Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID, subtle: webcrypto.subtle } });
Object.assign(globalThis, { TextEncoder, TextDecoder, structuredClone: (value: unknown) => deserialize(serialize(value)) });
