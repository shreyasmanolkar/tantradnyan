// Closed teaching profile. Provisioning supplies policy kind and ownership.
export type Kind = 'identity' | 'trust' | 'resource' | 'limit'
type Statement = {
  effect: 'Allow' | 'Deny'
  actions: string[]
  resource: string
  principal?: string
  equals: [string, string][]
}
export type Policy = ReadonlyArray<Statement>
export type Check = {
  principal: string
  action: string
  resource: string
  facts: Map<string, string>
}
function requireValue(ok: unknown): asserts ok {
  if (!ok) throw Error('invalid local policy')
}
function object(value: unknown, allowed: string[]) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value))
  requireValue(Object.keys(value).every(k => allowed.includes(k)))
  return value as Record<string, unknown>
}

// JSON.parse checks syntax. Scan the original token stream before using its values.
// The statement and condition vocabularies below admit only simple keys.
function uniqueKeys(raw: string) {
  const stack: Set<string>[] = []
  const tokens = /"(?:[^"\\]|\\.)*"|[{}]/g
  for (const match of raw.matchAll(tokens)) {
    const word = match[0]
    if (word === '{') stack.push(new Set())
    else if (word === '}') stack.pop()
    else if (/^\s*:/.test(raw.slice(match.index + word.length))) {
      const key = JSON.parse(word)
      const keys = stack.at(-1)
      requireValue(keys && !keys.has(key))
      keys.add(key)
    }
    requireValue(stack.length <= 10)
  }
}

export function compile(raw: string, kind: Kind): Policy {
  requireValue(Buffer.byteLength(raw) <= 16384)
  const doc = object(JSON.parse(raw), ['Version', 'Statement'])
  uniqueKeys(raw)
  requireValue(doc.Version === '2012-10-17')
  const statements = Array.isArray(doc.Statement) ? doc.Statement : [doc.Statement]
  requireValue(statements.length > 0 && statements.length <= 64)
  return statements.map(item => {
    const fields = ['Effect', 'Action', 'Condition']
    if (kind === 'resource' || kind === 'trust') fields.push('Principal')
    if (kind !== 'trust') fields.push('Resource')
    const s = object(item, fields)
    const effect = s.Effect
    requireValue(effect === 'Allow' || effect === 'Deny')
    const values = Array.isArray(s.Action) ? s.Action : [s.Action]
    const actions = values.map(a => {
      requireValue(typeof a === 'string')
      const action = a.toLowerCase()
      const valid = kind === 'trust' ? ['sts:assumerole'] :
        ['records:read', 'records:write', 'records:*', 'sts:assumerole']
      requireValue(valid.includes(action))
      return action
    })
    requireValue(actions.length > 0)
    const resource = kind === 'trust' ? '*' : s.Resource
    requireValue(typeof resource === 'string' && (resource === '*' ||
      /^arn:lab:(records:local:\d{12}:record\/[A-Za-z0-9_-]+|iam::\d{12}:role\/[A-Za-z0-9_-]+)\*?$/.test(resource)))
    let principal: string | undefined
    if (fields.includes('Principal')) {
      requireValue(typeof s.Principal === 'string' && /^([A-Za-z0-9_-]+|arn:lab:iam::\d{12}:role\/[A-Za-z0-9_-]+)$/.test(s.Principal))
      principal = s.Principal
    }
    let equals: [string,string][] = []
    if (s.Condition !== undefined) {
      const ops = object(s.Condition, ['StringEquals'])
      const tests = object(ops.StringEquals, ['principal:Tenant','resource:Tenant','env:Transport'])
      equals = Object.entries(tests).map(([name, value]) => {
        requireValue(typeof value === 'string' && value.length > 0)
        return [name, value]
      })
      requireValue(equals.length)
    }
    return { effect, actions, resource, principal, equals }
  })
}

export function parseRecord(arn: string) {
  const match = /^arn:lab:records:local:(\d{12}):record\/([A-Za-z0-9_-]+)$/.exec(arn)
  if (!match) throw Error('bad record ARN')
  return { account: match[1], id: match[2] }
}

export function matches(pattern: string, value: string) {
  return pattern.endsWith('*') ? value.startsWith(pattern.slice(0, -1)) : pattern === value
}

export function decide(q: Check, identity: Policy[], resource: Policy[],
                       limits: Policy[], cross: boolean) {
  const trace: string[] = []
  function grants(list: Policy[], source: string) {
    return list.map((doc, i) => {
      let allow = false
      doc.forEach((s, j) => {
        if (s.principal && s.principal !== q.principal) return
        if (!s.actions.some(a => matches(a, q.action.toLowerCase()))) return
        if (!matches(s.resource, q.resource)) return
        if (!s.equals.every(([k,v]) => q.facts.get(k) === v)) return
        trace.push(s.effect + ' ' + source + '/' + i + '/' + j)
        if (s.effect === 'Allow') allow = true
      })
      return allow
    })
  }
  const left = grants(identity, 'identity').some(Boolean)
  const right = grants(resource, 'resource').some(Boolean)
  const within = grants(limits, 'limit').every(Boolean)
  const grant = cross ? left && right : left || right
  const veto = trace.some(entry => entry.startsWith('Deny '))
  const reason = veto ? 'explicit' : !within ? 'limit' : !grant ? 'implicit' : 'allow'
  return { allow: reason === 'allow', reason, trace }
}
