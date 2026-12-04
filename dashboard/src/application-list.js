export const fitLevels = ['ideal', 'strong', 'stretch', 'backup', 'unranked']

const appliedStatuses = ['submitted', 'action_required', 'interview', 'offer', 'rejected', 'withdrawn', 'closed']

export const stageGroups = [
  { id: 'not-applied', label: 'Application pending', statuses: ['shortlisted', 'prepared', 'attempted', 'action_required', 'withdrawn', 'closed'] },
  { id: 'applied', label: 'Applied', statuses: appliedStatuses },
]

const sentStatuses = new Set(['submitted', 'interview', 'offer', 'rejected'])
const sentEvents = new Set(['receipt', 'interview', 'offer', 'rejection'])

export function hasBeenSubmitted(job) {
  return Boolean(job.submitted_at) || sentStatuses.has(job.status) ||
    (job.events || []).some(event => sentEvents.has(event.event_type))
}

export function applicationStage(job) {
  if (!hasBeenSubmitted(job)) return 'not-applied:' + job.status
  return 'applied:' + (appliedStatuses.includes(job.status) ? job.status : 'submitted')
}

export const actionStageLabels = {
  'not-applied:action_required': 'Incomplete',
  'applied:action_required': 'Your turn',
}

export function matchFit(job) {
  return fitLevels.includes(job.fit) ? job.fit : job.starred ? 'ideal' : 'unranked'
}

function normalize(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

const calendarDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })

export function latestActivity(job) {
  return [job.created_at, job.submitted_at, ...(job.events || []).map(event => event.event_date)]
    .filter(value => typeof value === 'string' && Number.isFinite(Date.parse(value)))
    .map(value => value.length === 10 ? value : calendarDay.format(new Date(value)))
    .sort().at(-1) || ''
}

export function visibleApplications(jobs, { stage, fit, scope, sort, query }, stages, language) {
  const search = normalize(query.trim())
  const matches = jobs.filter(job => {
    if (scope.length && !scope.includes(job.archived ? 'archived' : 'active')) return false
    if (stage.length && !stage.includes(applicationStage(job))) return false
    return (!fit || fitLevels.indexOf(matchFit(job)) <= fitLevels.indexOf(fit)) &&
      normalize(job.organization + ' ' + job.role).includes(search)
  })
  const alphabetical = (a, b) => a.organization.localeCompare(b.organization, language) ||
    a.role.localeCompare(b.role, language) || a.id.localeCompare(b.id)
  const dated = matches.map(job => ({ job, date: latestActivity(job) }))
  return dated.sort(({ job: a, date: aDate }, { job: b, date: bDate }) => {
    if (sort === 'company') return alphabetical(a, b)
    if (sort === 'fit') {
      const difference = fitLevels.indexOf(matchFit(a)) - fitLevels.indexOf(matchFit(b))
      if (difference) return difference
    }
    if (sort === 'stage') {
      const difference = stages[a.status][2] - stages[b.status][2]
      if (difference) return difference
    }
    const missing = Number(!aDate) - Number(!bDate)
    return missing || (sort === 'oldest' ? aDate.localeCompare(bDate) : bDate.localeCompare(aDate)) ||
      alphabetical(a, b)
  }).map(({ job }) => job)
}
