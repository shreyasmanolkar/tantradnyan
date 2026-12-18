import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const aad = (parts) => Buffer.from(JSON.stringify(parts));

function seal(key, bytes, context) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(context);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { nonce, ciphertext, tag: cipher.getAuthTag() };
}

function open(key, sealed, context) {
  const cipher = createDecipheriv('aes-256-gcm', key, sealed.nonce);
  cipher.setAAD(context);
  cipher.setAuthTag(sealed.tag);
  return Buffer.concat([cipher.update(sealed.ciphertext), cipher.final()]);
}

export function vault() {
  const kek = randomBytes(32);
  const wraps = new Map();
  const slot = (ref) => JSON.stringify([ref.tenant, ref.compartment, ref.keyVersion]);
  const payloadContext = (ref) => aad([
    'record-v1', ref.tenant, ref.compartment, ref.keyVersion, ref.record, ref.version,
  ]);

  function keyFor(ref) {
    const entry = wraps.get(slot(ref));
    if (!entry) throw new Error('DEK unavailable');
    return open(kek, entry, aad(['wrap-v1', slot(ref)]));
  }

  return {
    create(ref) {
      if (wraps.has(slot(ref))) throw new Error('key already provisioned');
      const dataKey = randomBytes(32);
      try {
        wraps.set(slot(ref), seal(kek, dataKey, aad(['wrap-v1', slot(ref)])));
      } finally {
        dataKey.fill(0);
      }
    },
    encrypt(ref, plaintext) {
      const key = keyFor(ref);
      try {
        return seal(key, plaintext, payloadContext(ref));
      } finally {
        key.fill(0);
      }
    },
    decrypt(ref, ciphertext) {
      const key = keyFor(ref);
      try {
        return open(key, ciphertext, payloadContext(ref));
      } finally {
        key.fill(0);
      }
    },
    destroy(ref) {
      return wraps.delete(slot(ref));
    },
  };
}
