import { createHash, createHmac } from 'node:crypto'
import assert from 'node:assert/strict'

type Credentials = { id: string, secret: string, token?: string }
type Request = {
  method: 'GET' | 'PUT'
  host: string
  path: string
  range?: string
  query: [string, string][]
  body: Buffer
  date: string
  region: string
  service: string
}

const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const mac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest()
const encode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g,
  c => '%' + c.charCodeAt(0).toString(16).toUpperCase())

// Input paths and pairs contain decoded values. Use the returned target verbatim.
export function sign(req: Request, key: Credentials) {
  if (!req.path.startsWith('/') || !/^[a-z0-9.-]+$/.test(req.host) ||
      !/^\d{8}T\d{6}Z$/.test(req.date) || !/^[a-z0-9-]+$/.test(req.region) ||
      !/^[a-z0-9-]+$/.test(req.service) || !/^[A-Za-z0-9]+$/.test(key.id) ||
      (key.token !== undefined && !/^[!-~]+$/.test(key.token))) throw Error('bad input')
  const path = req.path.split('/').map(encode).join('/')
  const query = req.query.map(([k, v]) => encode(k) + '=' + encode(v)).sort().join('&')
  const payload = hash(req.body)
  const headers: Record<string, string> = {
    host: req.host,
    'x-amz-content-sha256': payload,
    'x-amz-date': req.date
  }
  if (req.range !== undefined) {
    if (!/^bytes=[0-9]+-[0-9]+$/.test(req.range)) throw Error('invalid range')
    headers.range = req.range
  }
  if (key.token) headers['x-amz-security-token'] = key.token
  const names = Object.keys(headers).sort()
  const canonicalHeaders = names.map(n => n + ':' + headers[n] + '\n').join('')
  const signed = names.join(';')
  const canonical = [req.method, path, query, canonicalHeaders, signed, payload].join('\n')
  const day = req.date.slice(0, 8)
  const scope = [day, req.region, req.service, 'aws4_request'].join('/')
  const input = ['AWS4-HMAC-SHA256', req.date, scope, hash(canonical)].join('\n')
  const dateKey = mac('AWS4' + key.secret, day)
  const regionKey = mac(dateKey, req.region)
  const serviceKey = mac(regionKey, req.service)
  const signature = mac(mac(serviceKey, 'aws4_request'), input).toString('hex')
  headers.authorization = 'AWS4-HMAC-SHA256 Credential=' + key.id + '/' + scope +
    ', SignedHeaders=' + signed + ', Signature=' + signature
  return { target: path + (query ? '?' + query : ''), headers, signature }
}

if (import.meta.main) {
  const req: Request = {
    method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt',
    range: 'bytes=0-9', query: [], body: Buffer.alloc(0), date: '20130524T000000Z',
    region: 'us-east-1', service: 's3'
  }
  const key = { id: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' }
  const result = sign(req, key)
  assert.equal(result.signature, 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41')
  console.log(result.signature)
  const varied = { ...req, path: '/a b//é', query: [['z', '+'], ['a', '']] as [string,string][] }
  assert.equal(sign(varied, key).target, '/a%20b//%C3%A9?a=&z=%2B')
  assert.notEqual(sign(req, { ...key, token: 'example' }).signature, result.signature)
  assert.notEqual(sign({ ...req, body: Buffer.from('x') }, key).signature, result.signature)
}
