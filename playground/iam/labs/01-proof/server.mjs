import { createServer } from 'node:http';
import { createHash, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';

const origin = 'https://records.example';
const rp = 'records.example';
const issuer = 'https://issuer.example';
const audience = 'records-api';
const random = () => randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(value).digest('base64url');
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const proofBytes = (id, nonce) =>
  Buffer.from(JSON.stringify(['iam-lab-proof-v1', origin, rp, id, nonce]));

export function service(publicKey, clock = () => Math.floor(Date.now() / 1000)) {
  const signing = generateKeyPairSync('ed25519');
  const challenges = new Map();
  const sessions = new Map();
  const codes = new Map();

  function remember(store, key, data) {
    for (const [id, row] of store) if (row.exp <= clock()) store.delete(id);
    if (store.size >= 256) return false;
    store.set(key, data);
    return true;
  }

  function issue(session) {
    const header = encode({ alg: 'EdDSA', typ: 'lab-internal+jwt' });
    const claims = encode({ iss: issuer, aud: audience, sub: 'ada', sid: session,
      iat: clock(), exp: clock() + 30 });
    const message = header + '.' + claims;
    return message + '.' + sign(null, Buffer.from(message), signing.privateKey).toString('base64url');
  }

  function check(jwt) {
    if (typeof jwt !== 'string' || jwt.length > 4096) return false;
    const parts = jwt.split('.');
    if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
    const [header, claims, signature] = parts;
    // This closed profile emits exactly one protected header encoding.
    if (header !== encode({ alg: 'EdDSA', typ: 'lab-internal+jwt' })) return false;
    if (!verify(null, Buffer.from(header + '.' + claims), signing.publicKey,
      Buffer.from(signature, 'base64url'))) return false;
    const token = JSON.parse(Buffer.from(claims, 'base64url').toString());
    return token.iss === issuer && token.aud === audience && token.sub === 'ada'
      && Number.isSafeInteger(token.iat) && Number.isSafeInteger(token.exp)
      && token.iat <= clock() && token.exp > clock() && token.exp - token.iat === 30
      && sessions.get(token.sid)?.exp > clock();
  }

  return createServer(async (req, res) => {
    function send(status, body) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    }
    try {
      if (req.method !== 'POST') return send(404, {});
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 4096) return send(413, {});
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString());
      if (!data || typeof data !== 'object') return send(400, {});
      if (req.url === '/challenge') {
        const id = random();
        const nonce = random();
        if (!remember(challenges, id, { nonce, exp: clock() + 30 })) return send(503, {});
        return send(200, { id, nonce, origin, rp });
      }
      if (req.url === '/finish') {
        const row = challenges.get(data.id);
        if (!row || row.exp <= clock() || typeof data.signature !== 'string'
          || !verify(null, proofBytes(data.id, row.nonce), publicKey,
            Buffer.from(data.signature, 'base64url'))) return send(401, {});
        challenges.delete(data.id);
        const edge = random();
        if (!remember(sessions, hash(edge), { exp: clock() + 120 })) return send(503, {});
        return send(200, { edge });
      }
      if (req.url === '/code') {
        if (typeof data.edge !== 'string' || !(sessions.get(hash(data.edge))?.exp > clock())
          || !/^[A-Za-z0-9_-]{43}$/.test(data.challenge ?? '')
          || data.client !== 'lab-bff' || data.redirect !== origin + '/callback') return send(401, {});
        const code = random();
        if (!remember(codes, hash(code), { sid: hash(data.edge), challenge: data.challenge,
          exp: clock() + 20 })) return send(503, {});
        return send(200, { code });
      }
      if (req.url === '/redeem') {
        if (typeof data.code !== 'string' || typeof data.verifier !== 'string'
          || !/^[A-Za-z0-9._~-]{43,128}$/.test(data.verifier)
          || data.client !== 'lab-bff' || data.redirect !== origin + '/callback') return send(401, {});
        const row = codes.get(hash(data.code));
        if (!row || row.exp <= clock() || hash(data.verifier) !== row.challenge
          || !(sessions.get(row.sid)?.exp > clock())) return send(401, {});
        codes.delete(hash(data.code));
        return send(200, { token: issue(row.sid) });
      }
      if (req.url === '/resource') return send(check(data.token) ? 200 : 401, {});
      if (req.url === '/logout' && typeof data.edge === 'string') {
        sessions.delete(hash(data.edge));
        return send(200, {});
      }
      return send(404, {});
    } catch {
      return send(400, {});
    }
  });
}

export function fixture() {
  return generateKeyPairSync('ed25519');
}
