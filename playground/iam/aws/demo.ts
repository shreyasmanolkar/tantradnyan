import assert from 'node:assert/strict'
import { request as http } from 'node:http'
import { once } from 'node:events'
import { Lab, A, B, read, record, reader, rule, timestamp, request } from './service.ts'
import { sign } from './sign.ts'
import { compile, decide, parseRecord } from './policy.ts'
import type { Policy } from './policy.ts'

const iam = new Lab()
assert.throws(() => iam.add('ada', A, 'user'))
assert.throws(() => iam.join('legal', reader))
assert.throws(() => iam.add('unknown', '0', 'role'))
assert.equal(iam.policies('ada').length, 1)
assert.throws(() => iam.policies('legal'))
console.log('1 principal and membership checks passed')

const q = { principal: reader, resource: record, action: read, facts: new Map<string,string>() }
const yes = rule('RECORDS:rEAD', record)
const no = rule('records:*', '*', 'Deny')
const direct = rule(read, record, 'Allow', reader)
const other = rule(read, record, 'Allow', 'ada')
const wrong = rule('records:Write', record)
const prefix = rule(read, record.slice(0,-1) + '*')
const tagged = compile(JSON.stringify({Version:'2012-10-17', Statement:{
  Effect:'Allow', Action:read, Resource:'*',
  Condition:{StringEquals:{'resource:Tenant':'T1'}}
}}), 'identity')
const cases: [Policy[], Policy[], Policy[], boolean, string][] = [
  [[], [], [], false, 'implicit'],
  [[yes], [], [], false, 'allow'],
  [[prefix], [], [], false, 'allow'],
  [[yes,no], [], [], false, 'explicit'],
  [[no,yes], [direct], [], false, 'explicit'],
  [[wrong], [], [], false, 'implicit'],
  [[], [other], [], false, 'implicit'],
  [[], [direct], [], false, 'allow'],
  [[], [direct], [], true, 'implicit'],
  [[yes], [], [], true, 'implicit'],
  [[yes], [direct], [yes], true, 'allow'],
  [[yes], [direct], [yes,wrong], false, 'limit'],
  [[yes], [], [no], false, 'explicit'],
  [[tagged], [], [], false, 'implicit'],
  [[rule(read,record.toLowerCase())], [], [], false, 'implicit']
]
for (const [left,right,limits,cross,result] of cases)
  assert.equal(decide(q,left,right,limits,cross).reason,result)
q.facts.set('resource:Tenant','T1')
assert(decide(q,[tagged],[],[],false).allow)
for (const invalid of ['{}', '{"Version":"2012-10-17","Statement":[]}',
  '{"Version":"2012-10-17","Statement":{"Action":"records:Read","Resource":"*","Effect":"Deny","Effect":"Allow"}}',
  '{"Version":"2012-10-17","Statement":{"NotAction":"records:Read","Resource":"*","Effect":"Allow"}}',
  '{"Version":"2012-10-17","Statement":{"Action":"records:Read","Resource":"*","Effect":"Allow","Condition":{"Null":{}}}}'])
  assert.throws(() => compile(invalid, 'identity'))
console.log('2 policy fixtures passed')

assert.throws(() => iam.enroll('ada', () => false))
const ada = iam.enroll('ada', () => true)
const get = (key: typeof ada) => sign(request(timestamp(iam.now),'R7'), key)
const send = (key: typeof ada) => iam.handle('GET','/records/R7',get(key).headers)
assert.equal(send(ada).status,403)
assert.equal(send({ ...ada, secret:'wrong' }).status,401)
assert.equal(send({ ...ada, token:'wrong' }).status,401)
assert.equal(iam.handle('GET','/records/R8',get(ada).headers).status,401)
const stale = get(ada)
iam.now += 2000
assert.equal(iam.handle('GET',stale.target,stale.headers).status,401)
console.log('3 signed request checks passed')

const key = iam.assumeRole(ada.id)
assert.throws(() => iam.assumeRole(ada.id, [], 5000, 'T2'))
assert.equal(iam.current(iam.assumeRole(ada.id, [], 5000, 'T1').id).tenant, 'T1')
assert.equal(send(key).body, 'synthetic R7')
assert.equal(send(iam.assumeRole(ada.id,[wrong])).status,403)
const short = iam.assumeRole(ada.id,[],100)
iam.now += 100
assert.equal(send(short).status,401)
const trust = iam.trust
iam.trust = []
assert.throws(() => iam.assumeRole(ada.id))
assert.equal(send(key).status,200)
iam.trust = trust
console.log('4 role session checks passed')

const server = iam.server().listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
assert(address && typeof address === 'object')
function fetchRecord() {
  const { target, headers } = get(key)
  return new Promise<number | undefined>((resolve,reject) => {
    const req = http({ host:'127.0.0.1', port:addressPort, path:target, headers }, res => {
      res.resume()
      res.on('end', () => resolve(res.statusCode))
    })
    req.on('error',reject)
    req.end()
  })
}
const addressPort = address.port
try {
  assert.equal(await fetchRecord(),200)
  const role = iam.principals.get(reader)!
  role.policies.push(no)
  iam.changed()
  assert.equal(await fetchRecord(),403)
  for (const v of [...iam.changes].reverse()) iam.consume(v)
  assert.equal(await fetchRecord(),403)
  role.policies.pop()
  iam.changed()
  assert.equal(await fetchRecord(),200)
} finally {
  server.close()
}
console.log('5 HTTP and cache checks passed')

assert.deepEqual(parseRecord(record),{account:B,id:'R7'})
assert.throws(() => parseRecord(record+'/..'))
const user = iam.principals.get('ada')!
user.policies.push(yes)
iam.changed()
assert.equal(send(ada).status,403)
const object = iam.objects.get(record)!
object.policy = [other]
iam.changed()
assert.equal(send(ada).status,200)
object.policy = [rule(read,record,'Deny','ada')]
iam.changed()
assert.equal(send(ada).status,403)
console.log('6 provider consent checks passed')

assert.throws(() => iam.govern('ada','work',wrong))
iam.govern('security','work',wrong)
assert.equal(send(key).status,403)
iam.govern('security','work',rule('records:*','*'))
assert.equal(send(key).status,200)
console.log('7 inherited limit checks passed')

iam.add('exporter',B,'service')
assert.throws(() => iam.workload('exporter',true))
iam.trust = compile(JSON.stringify({Version:'2012-10-17',Statement:{
  Action:'sts:AssumeRole',Principal:'exporter',Effect:'Allow'
}}),'trust')
assert.throws(() => iam.workload('exporter',false))
let worker = iam.workload('exporter',true)
assert.equal(send(worker).status,200)
iam.now += 12000
const previous = worker
worker = iam.workload('exporter',true)
assert.notEqual(previous.id,worker.id)
iam.now += 3000
assert.equal(send(previous).status,401)
assert.equal(send(worker).status,200)
console.log('8 workload rotation checks passed')

const before = iam.audit.length
const permissions = [read, 'records:Write'].filter(action =>
  iam.simulate(iam.current(worker.id), record, action).allow)
assert.deepEqual(permissions,[read])
assert.equal(iam.audit.length,before)
assert(immovable())
function immovable() {
  return iam.audit.every(event => Object.isFrozen(event)) &&
    iam.audit.some(event => event.reason === 'explicit') &&
    !JSON.stringify(iam.audit).includes(worker.secret)
}
const unused = iam.issue('ada','ada',[],5000)
assert.equal(iam.credentials.get(unused.id)!.active,true)
iam.now += 500
assert.equal(send(worker).status,200)
const flagged = iam.unusedBefore(iam.now)
assert(flagged.includes(unused.id))
assert(!flagged.includes(worker.id))
assert.throws(() => iam.unusedBefore(iam.now + 1))
iam.credentials.get(worker.id)!.active = false
assert.equal(send(worker).status,401)
console.log('9 audit, simulation, unused key and revocation checks passed')
