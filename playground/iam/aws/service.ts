import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { sign } from './sign.ts'
import { compile, decide, parseRecord } from './policy.ts'
import type { Policy, Check } from './policy.ts'

export const A = '111111111111'
export const B = '222222222222'
export const reader = 'arn:lab:iam::' + B + ':role/Reader'
export const record = 'arn:lab:records:local:' + B + ':record/R7'
export const read = 'records:Read'
export const assume = 'sts:AssumeRole'

export function rule(action: string, resource: string, effect = 'Allow', subject?: string) {
  const statement: Record<string, string> = { Action: action, Resource: resource, Effect: effect }
  if (subject) statement.Principal = subject
  return compile(JSON.stringify({ Version: '2012-10-17', Statement: statement }),
    subject ? 'resource' : 'identity')
}

type Session = {
  issued: number
  lastUsed?: number
  principal: string
  token: string
  secret: string
  actor: string
  tenant: string
  expires: number
  scope: Policy[]
  active: boolean
}

export function timestamp(time: number) {
  return new Date(time).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
}

export function request(date: string, id: string) {
  return { method: 'GET' as const, path: '/records/' + id, host: 'records.local',
    region: 'local', service: 'records', date, query: [], body: Buffer.alloc(0) }
}

const random = () => randomBytes(32).toString('hex')
const deny = () => { throw Error('denied') }

export class Lab {
  now = Date.UTC(2026, 0, 1)
  organization = { root: 'org', units: new Map([['work', 'org'], ['prod', 'work']]) }
  accounts = new Map([[A, 'work'], [B, 'prod']])
  principals = new Map<string, { account: string, kind: string, policies: Policy[] }>()
  groups = new Map<string, Set<string>>()
  credentials = new Map<string, Session>()
  objects = new Map([[record, { tenant: 'T1', value: 'synthetic R7', policy: [] as Policy[] }]])
  guards = new Map<string, Policy[]>()
  admins = new Map([['work', 'security']])
  trust = compile(JSON.stringify({ Version: '2012-10-17', Statement:
    { Effect: 'Allow', Principal: 'ada', Action: assume } }), 'trust')
  revision = 1
  compiled = new Map<string, Policy[]>()
  changes: number[] = []
  audit: Readonly<{ at: number, who: string, action: string, reason: string, revision: number }>[] = []

  constructor() {
    this.add('ada', A, 'user')
    this.add('legal', A, 'group').policies.push(rule(assume, reader))
    this.groups.set('legal', new Set(['ada']))
    this.add(reader, B, 'role').policies.push(rule(read, record))
    this.add('security', A, 'user')
  }

  add(id: string, account: string, kind: 'user' | 'group' | 'role' | 'service') {
    if (!this.accounts.has(account) || this.principals.has(id)) return deny()
    const entry = { account, kind, policies: [] as Policy[] }
    this.principals.set(id, entry)
    return entry
  }

  join(group: string, user: string) {
    const g = this.principals.get(group)
    const u = this.principals.get(user)
    if (!g || !u || g.kind !== 'group' || u.kind !== 'user' || g.account !== u.account) return deny()
    this.groups.get(group)!.add(user)
    this.changed()
  }

  changed() {
    this.changes.push(++this.revision)
  }

  consume(revision: number) {
    if (revision > this.revision) return deny()
    for (const k of this.compiled.keys()) {
      if (Number(k.split(':')[0]) < revision) this.compiled.delete(k)
    }
  }

  policies(id: string) {
    const key = this.revision + ':' + id
    const cached = this.compiled.get(key)
    if (cached) return cached
    const p = this.principals.get(id)
    if (!p || p.kind === 'group') return deny()
    const list = [...p.policies]
    for (const [group, users] of this.groups) {
      if (users.has(id)) list.push(...this.principals.get(group)!.policies)
    }
    this.compiled.set(key, list)
    return list
  }

  limits(account: string) {
    const list: Policy[] = []
    let unit: string | undefined = account
    const seen = new Set<string>()
    while (unit) {
      if (seen.has(unit)) return deny()
      seen.add(unit)
      list.push(...(this.guards.get(unit) ?? []))
      if (unit === this.organization.root) return list
      unit = this.accounts.get(unit) ?? this.organization.units.get(unit)
    }
    return deny()
  }

  govern(actor: string, unit: string, limit: Policy) {
    if (this.admins.get(unit) !== actor) return deny()
    this.guards.set(unit, [limit])
    this.changed()
  }

  // In-process trusted adapters. Keep these entry points inaccessible to clients.
  enroll(user: string, verifyMfa: (user: string) => boolean) {
    if (this.principals.get(user)?.kind !== 'user' || !verifyMfa(user)) return deny()
    return this.issue(user, user, [], 60000)
  }

  issue(principal: string, actor: string, scope: Policy[], lifetime: number, tenant = 'T1') {
    if (!['user', 'role'].includes(this.principals.get(principal)?.kind ?? '') ||
        !Number.isInteger(lifetime) || lifetime <= 0 || lifetime > 60000) return deny()
    const id = random()
    const session = { issued: this.now, principal, actor, tenant, secret: random(), token: random(),
      active: true, expires: this.now + lifetime, scope }
    this.credentials.set(id, session)
    return { id, token: session.token, secret: session.secret, expires: session.expires }
  }

  current(id: string) {
    const s = this.credentials.get(id)
    if (!s?.active || this.now >= s.expires) return deny()
    return s
  }

  assumeRole(verifiedId: string, scope: Policy[] = [], lifetime = 30000, requestedTenant?: string) {
    const session = this.current(verifiedId)
    session.lastUsed = this.now
    const from = this.principals.get(session.principal)!
    // The directory owns Tenant. A request can ask to retain only that binding.
    if (requestedTenant !== undefined && requestedTenant !== session.tenant) return deny()
    const q = { principal: session.principal, action: assume, resource: reader,
      facts: new Map([['principal:Tenant', session.tenant]]) }
    const d = decide(q, this.policies(q.principal), [this.trust],
      [...this.limits(from.account), ...session.scope], true)
    this.log(session.actor, assume, d.reason)
    if (!d.allow) return deny()
    return this.issue(reader, session.actor, scope, lifetime, session.tenant)
  }

  workload(service: string, verifiedByHost: boolean) {
    if (!verifiedByHost || this.principals.get(service)?.kind !== 'service') return deny()
    const check = { principal: service, action: assume, resource: reader, facts: new Map<string,string>() }
    if (!decide(check, [], [this.trust], [], false).allow) return deny()
    return this.issue(reader, service, [], 15000)
  }

  simulate(session: Session, arn: string, action: string) {
    if (!session.active || this.now >= session.expires) return deny()
    const { account } = parseRecord(arn)
    const obj = this.objects.get(arn)
    if (!obj || !this.accounts.has(account)) return deny()
    const p = this.principals.get(session.principal)!
    const q: Check = { principal: session.principal, action, resource: arn,
      facts: new Map([['resource:Tenant', obj.tenant], ['principal:Tenant', session.tenant]]) }
    return decide(q, this.policies(q.principal), obj.policy,
      [...this.limits(p.account), ...session.scope], p.account !== account)
  }

  log(who: string, action: string, reason: string) {
    this.audit.push(Object.freeze({ at: this.now, who, action, reason, revision: this.revision }))
  }

  handle(method: string, target: string, h: Record<string,string>, empty = true) {
    const fail = (status: number, reason: string) => {
      this.log('unknown', read, reason)
      return { status, body: 'blocked' }
    }
    const route = /^\/records\/([A-Za-z0-9_-]{1,64})$/.exec(target)
    if (!route || method !== 'GET' || !empty || h.host !== 'records.local' || h.range !== undefined)
      return fail(400, 'profile')
    const auth = h.authorization ?? ''
    const id = /^AWS4-HMAC-SHA256 Credential=([a-f0-9]{64})\//.exec(auth)?.[1]
    const session = id && this.credentials.get(id)
    const date = h['x-amz-date']
    if (!session || !session.active || session.expires <= this.now || session.token !== h['x-amz-security-token'] ||
        ![0, -1, 1].some(delta => date === timestamp(this.now + delta * 1000)))
      return fail(401, 'credential')
    const expected = sign(request(date, route[1]), { id, ...session }).headers
    const supplied = Buffer.from(auth)
    const required = Buffer.from(expected.authorization)
    if (supplied.length !== required.length || !timingSafeEqual(supplied, required) ||
        h['x-amz-content-sha256'] !== expected['x-amz-content-sha256']) return fail(401, 'signature')
    session.lastUsed = this.now
    const arn = 'arn:lab:records:local:' + B + ':record/' + route[1]
    const obj = this.objects.get(arn)
    if (!obj) return fail(403, 'absent')
    const decision = this.simulate(session, arn, read)
    this.log(session.actor, read, decision.reason)
    if (!decision.allow) return { status: 403, body: 'blocked' }
    return { status: 200, body: obj.value }
  }

  unusedBefore(cutoff: number) {
    if (!Number.isSafeInteger(cutoff) || cutoff > this.now) return deny()
    const keys: string[] = []
    for (const [id, state] of this.credentials) {
      if (state.active && state.expires > this.now &&
          (state.lastUsed ?? state.issued) < cutoff) keys.push(id)
    }
    return keys
  }

  server() {
    return createServer((req, res) => {
      const seen = new Set<string>()
      let valid = true
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const name = req.rawHeaders[i].toLowerCase()
        if (seen.has(name)) valid = false
        seen.add(name)
      }
      req.on('data', () => { valid = false })
      req.on('end', () => {
        try {
          const result = this.handle(req.method!, req.url!, req.headers as Record<string,string>, valid)
          res.writeHead(result.status).end(result.body)
        } catch {
          res.writeHead(503).end('blocked')
        }
      })
    })
  }
}
