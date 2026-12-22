import { createHash, randomBytes, randomInt } from 'node:crypto'

const id = () => randomBytes(16).toString('hex')
const digest = (code) => createHash('sha256').update(code).digest('hex')
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const taskFields = ['title', 'notes', 'span', 'date', 'end', 'slot', 'priority', 'assignee']
const spans = ['inbox', 'day', 'week', 'month', 'quarter', 'year', 'range']
const slots = ['any', 'morning', 'afternoon', 'evening']
const manager = (role) => role === 'owner' || role === 'admin'
const basic = (role) => role === 'editor' || role === 'viewer'
const member = (team, actor) => team.members.find((m) => m.id === actor)
const active = (invite, now) => invite.remaining > 0 && invite.expires > now
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function ensure(condition, message = 'INVALID') {
  if (!condition) throw Error(message)
}

function text(value, limit) {
  ensure(
    typeof value === 'string' &&
      value.length <= limit &&
      value.trim() &&
      !/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/u.test(value),
  )
  return value.trim()
}

function validDay(s) {
  if (typeof s !== 'string' || !/^(?!0000)\d{4}-\d\d-\d\d$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s
}

function taskInput(task, team) {
  ensure(
    object(task) &&
      Object.keys(task).length === taskFields.length &&
      taskFields.every((key) => Object.hasOwn(task, key)),
  )
  const { title, notes, span, date, end, slot, priority, assignee } = task
  ensure(typeof notes === 'string' && notes.length <= 2000)
  ensure(spans.includes(span) && slots.includes(slot) && (span === 'day' || slot === 'any'))
  ensure(span === 'inbox' ? date === '' : validDay(date))
  ensure(span === 'range' ? validDay(end) && end >= date : end === '')
  ensure([0, 1, 2, 3].includes(priority) && (assignee === '' || member(team, assignee)))
  return { title: text(title, 120), notes, span, date, end, slot, priority, assignee }
}

function taskOperation(team, actor, role, body, now) {
  ensure(manager(role) || role === 'editor', 'FORBIDDEN')
  const stamp = { updated: now, updatedBy: actor }
  if (body.op === 'add') {
    ensure(team.tasks.length < 500, 'LIMIT')
    const input = taskInput(body.task, team)
    team.tasks.unshift({
      ...input,
      id: id(),
      version: 1,
      createdBy: actor,
      done: 0,
      doneBy: '',
      ...stamp,
    })
    return
  }
  const task = team.tasks.find((t) => t.id === body.id)
  ensure(task, 'NOT_FOUND')
  ensure(body.op !== 'delete' || manager(role) || task.createdBy === actor, 'FORBIDDEN')
  ensure(Number.isSafeInteger(body.version) && body.version > 0)
  ensure(task.version === body.version, 'CONFLICT')
  if (body.op === 'delete') {
    team.tasks = team.tasks.filter((t) => t !== task)
    return
  }
  if (body.op === 'edit') {
    Object.assign(task, taskInput(body.task, team))
  } else {
    ensure(body.op === 'check' && typeof body.done === 'boolean')
    Object.assign(task, { done: body.done ? now : 0, doneBy: body.done ? actor : '' })
  }
  Object.assign(task, stamp, { version: task.version + 1 })
}

// Membership is scoped to a team. The site's primary account has no implicit
// privileges in another member's team.
function manageMember(team, actor, role, body, now) {
  const leaving = body.op === 'leave'
  ensure(leaving || manager(role), 'FORBIDDEN')
  const target = member(team, leaving ? actor : body.id)
  ensure(target, 'NOT_FOUND')
  ensure(target.role !== 'owner', 'FORBIDDEN')
  if (!leaving) {
    ensure(actor !== target.id && (role === 'owner' || basic(target.role)), 'FORBIDDEN')
  }
  if (body.op === 'role') {
    ensure(basic(body.role) || body.role === 'admin', 'INVALID')
    ensure(role === 'owner' || basic(body.role), 'FORBIDDEN')
    target.role = body.role
    if (manager(target.role)) return
  } else {
    team.members = team.members.filter((m) => m !== target)
    for (const task of team.tasks) {
      if (task.assignee === target.id) {
        Object.assign(task, { assignee: '', updated: now, updatedBy: actor, version: task.version + 1 })
      }
    }
  }
  // A removed or demoted administrator cannot keep issuing access via old links.
  team.invites = team.invites.filter((invite) => invite.createdBy !== target.id)
}

function join(teams, actor, body, now) {
  ensure(typeof body.code === 'string' && body.code.length <= 100, 'INVITE_INVALID')
  const code = body.code.replace(/[\s-]/g, '').toUpperCase()
  ensure(/^[A-HJ-NP-Z2-9]{20}$/.test(code), 'INVITE_INVALID')
  const hash = digest(code)
  for (const team of teams) {
    const invite = team.invites.find((i) => i.digest === hash && active(i, now))
    if (!invite) continue
    ensure(!member(team, actor), 'ALREADY_MEMBER')
    ensure(team.members.length < 50, 'LIMIT')
    const name = text(body.nickname, 20)
    const key = (n) => n.normalize('NFKC').toLowerCase()
    ensure(!team.members.some((m) => key(m.name) === key(name)), 'DUPLICATE')
    team.members.push({ id: actor, name, role: invite.role })
    invite.remaining--
    return team
  }
  throw Error('INVITE_INVALID')
}

function summaries(teams, actor) {
  return teams.flatMap((team) => {
    const m = member(team, actor)
    return m ? [{ id: team.id, name: team.name, rev: team.rev, role: m.role }] : []
  })
}

// Never serialize internal invitation records (in particular their digests).
function view(team, actor, now) {
  return {
    id: team.id,
    name: team.name,
    rev: team.rev,
    members: team.members.map((m) => ({ ...m })),
    tasks: team.tasks.map((t) => ({ ...t })),
    invites: manager(member(team, actor).role)
      ? team.invites
          .filter((i) => active(i, now))
          .map(({ id, role, expires, remaining }) => ({ id, role, expires, remaining }))
      : [],
  }
}

// The route authenticates actor and stores the changed snapshot with an ETag
// condition. On a failed condition it must re-read and re-check permissions.
export function operate(state, actor, body, now = Date.now()) {
  ensure(typeof actor === 'string' && (actor === 'owner' || /^[a-f0-9]{32}$/.test(actor)), 'FORBIDDEN')
  ensure(object(body) && typeof body.op === 'string')
  const { op } = body
  const { teams } = state
  const changed = op !== 'list'
  let team, code
  if (op === 'create' || op === 'join') {
    ensure(summaries(teams, actor).length < 10, 'LIMIT')
    if (op === 'create') {
      team = {
        id: id(),
        name: text(body.name, 32),
        rev: 0,
        members: [{ id: actor, name: text(body.nickname, 20), role: 'owner' }],
        tasks: [],
        invites: [],
      }
      teams.push(team)
    } else {
      team = join(teams, actor, body, now)
    }
  } else if (op !== 'list' || body.teamId) {
    ensure(typeof body.teamId === 'string' && body.teamId)
    team = teams.find((t) => t.id === body.teamId)
    const role = team && member(team, actor)?.role
    ensure(role, 'FORBIDDEN')
    switch (op) {
      case 'list':
        break
      case 'invite':
        ensure(manager(role), 'FORBIDDEN')
        ensure(basic(body.role) && [1, 10, 30].includes(body.uses) && [1, 7].includes(body.days))
        ensure(team.invites.filter((i) => active(i, now)).length < 20, 'LIMIT')
        code = Array.from({ length: 20 }, () => alphabet[randomInt(alphabet.length)]).join('')
        team.invites.unshift({
          id: id(),
          createdBy: actor,
          digest: digest(code),
          role: body.role,
          remaining: body.uses,
          expires: now + body.days * 86400000,
        })
        break
      case 'cancel':
        ensure(manager(role), 'FORBIDDEN')
        ensure(
          team.invites.some((i) => i.id === body.id),
          'NOT_FOUND',
        )
        team.invites = team.invites.filter((i) => i.id !== body.id)
        break
      case 'rename':
        ensure(role === 'owner', 'FORBIDDEN')
        team.name = text(body.name, 32)
        break
      case 'disband':
        ensure(role === 'owner', 'FORBIDDEN')
        ensure(team.name === body.name)
        teams.splice(teams.indexOf(team), 1)
        team = undefined
        break
      case 'role':
      case 'leave':
      case 'remove':
        manageMember(team, actor, role, body, now)
        break
      case 'add':
      case 'edit':
      case 'check':
      case 'delete':
        taskOperation(team, actor, role, body, now)
        break
      default:
        throw Error('INVALID')
    }
  }
  if (changed && team) {
    team.rev++
    team.invites = team.invites.filter((i) => active(i, now))
  }
  const result = { teams: summaries(teams, actor) }
  if (team && op !== 'leave') result.team = view(team, actor, now)
  if (code) result.code = code
  return { changed, result }
}
