export const fitLevels = ['ideal', 'strong', 'stretch', 'backup', 'unranked']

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
    if (scope !== 'all' && Boolean(job.archived) !== (scope === 'archived')) return false
    if (stage === 'needs-action' && !['action_required', 'interview'].includes(job.status)) return false
    if (!['all', 'needs-action'].includes(stage) && job.status !== stage) return false
    return (fit === 'all' || matchFit(job) === fit) && normalize(job.organization + ' ' + job.role).includes(search)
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
