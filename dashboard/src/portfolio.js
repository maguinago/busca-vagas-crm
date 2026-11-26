import cvUrl from './portfolio-cv.txt?url&no-inline'
import letterUrl from './portfolio-cover-letter.txt?url&no-inline'
import records from './portfolio-records.json'

const storageKey = 'job-search-portfolio-v1'
const documentUrls = { resume: cvUrl, cover: letterUrl }
const editableFields = ['archived', 'starred', 'status', 'notes', 'submitted_info', 'submitted_at', 'events']

const eventStatuses = {
  receipt: 'submitted', request: 'action_required', interview: 'interview',
  offer: 'offer', rejection: 'rejected', withdrawal: 'withdrawn',
}

let advertisedRecords

async function loadRecords() {
  advertisedRecords ??= fetch('/api/demo/applications')
    .then(response => response.ok ? response.json() : [])
    .then(remote => Array.isArray(remote) && remote.length >= records.length ? remote : records)
    .catch(() => records)
  const activeRecords = await advertisedRecords
  const previous = JSON.parse(localStorage.getItem(storageKey) || '[]')
  return activeRecords.map(record => {
    const saved = previous.find(item => item.id === record.id)
    const edits = saved ? Object.fromEntries(editableFields
      .filter(field => Object.hasOwn(saved, field))
      .map(field => [field, saved[field]])) : {}
    if (edits.events) edits.events = edits.events.map(event =>
      record.events.find(original => original.id === event.id) || event)
    return {
      ...record, ...edits,
      files: Object.fromEntries(Object.entries(record.files)
        .map(([kind, file]) => [kind, { ...file, url: documentUrls[kind] }])),
    }
  })
}

export async function portfolioRequest(url, data) {
  const jobs = await loadRecords()
  if (data === undefined) return jobs

  const [, id, events] = url.match(/^\/api\/applications\/([^/]+)(\/events)?$/) || []
  const job = jobs.find(item => item.id === id)
  if (!job) throw new Error('Opening not found.')

  const changed = events ? {
    ...job,
    status: eventStatuses[data.type] || job.status,
    events: [{
      id: crypto.randomUUID(), event_type: data.type, event_date: data.date,
      summary: data.summary, next_action: data.next_action, deadline: data.deadline,
    }, ...job.events].sort((a, b) => b.event_date.localeCompare(a.event_date)),
  } : { ...job, ...data }
  localStorage.setItem(storageKey, JSON.stringify(jobs.map(item => item.id === id ? changed : item)))
  return changed
}
