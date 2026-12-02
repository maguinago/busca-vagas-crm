import { matchFit } from './application-list'
import records from './portfolio-records.json'

const storageKey = 'job-search-portfolio-v1'
const pdfUrls = import.meta.glob('./portfolio-documents/*.pdf', {
  eager: true, query: '?url&no-inline', import: 'default',
})
const documentTracks = {
  'Junior Full-Stack Developer': 'full-stack',
  'Product Engineer': 'full-stack',
  'Backend Developer': 'backend',
  'Backend Python Developer': 'backend',
  'Data Integration Developer': 'backend',
  'Junior Frontend Developer': 'frontend',
  'AI Application Developer': 'ai-applications',
  'Software QA Analyst': 'qa',
  'Developer Support Engineer': 'implementation',
  'Technical Implementation Associate': 'implementation',
  'Integration Engineer': 'implementation',
}
const sentStatuses = new Set(['submitted', 'action_required', 'interview', 'offer', 'rejected', 'withdrawn'])
const demoFits = {
  'demo-pinegate': 'ideal',
  'demo-cedarbridge': 'strong',
  'demo-copperfern-works': 'strong',
  'demo-northflint-data': 'stretch',
  'demo-ternwick-cloud': 'backup',
}
const editableFields = ['archived', 'starred', 'fit', 'fit_reason', 'status', 'notes', 'submitted_info', 'submitted_at', 'events']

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
    const fit = edits.fit ?? (Object.hasOwn(edits, 'starred') && edits.starred !== record.starred
      ? (edits.starred ? 'ideal' : 'unranked')
      : demoFits[record.id] || matchFit(record))
    const job = { ...record, ...edits, fit, starred: fit === 'ideal' }
    const sent = Boolean(job.submitted_at) || sentStatuses.has(job.status)
    const files = sent && !record.files.resume
      ? { ...record.files, resume: { name: 'CV.pdf', label: 'CV', usage: 'Attached' } }
      : record.files
    const track = documentTracks[job.role] || 'automation'
    return {
      ...job,
      files: Object.fromEntries(Object.entries(files)
        .filter(([kind]) => ['resume', 'cover'].includes(kind))
        .map(([kind, file]) => {
          const suffix = kind === 'resume' ? 'cv' : 'cover'
          return [kind, { ...file, name: file.name.replace(/\.[^.]+$/, '.pdf'),
            url: pdfUrls['./portfolio-documents/' + track + '-' + suffix + '.pdf'] }]
        })),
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
  } : { ...job, ...data, starred: data.fit ? data.fit === 'ideal' : job.starred }
  localStorage.setItem(storageKey, JSON.stringify(jobs.map(item => item.id === id ? changed : item)))
  return (await loadRecords()).find(item => item.id === id)
}
