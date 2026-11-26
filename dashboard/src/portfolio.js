import cvUrl from './portfolio-cv.txt?url&no-inline'
import letterUrl from './portfolio-cover-letter.txt?url&no-inline'

const storageKey = 'job-search-portfolio-v1'
const documents = {
  resume: { label: 'CV', name: 'Sample CV.txt', usage: 'Demo document', url: cvUrl },
  cover: { label: 'Cover letter', name: 'Sample cover letter.txt', usage: 'Demo document', url: letterUrl },
}

const records = [
  {
    id: 'demo-pinegate', organization: 'Pinegate Labs · Demo', role: 'Junior Full-Stack Developer',
    status: 'prepared', starred: true, rank: 1, files: documents,
    notes: 'Uses AI coding tools alongside code review and tests. The application accepts a CV and a cover letter.',
    location: 'Remote · Americas', pay: 'Sample range: USD 2,900–3,700/month',
  },
  {
    id: 'demo-cedarbridge', organization: 'Cedarbridge Systems · Demo', role: 'Integration Engineer',
    status: 'submitted', submitted_at: '2026-11-23', files: { resume: documents.resume },
    location: 'Remote · Latin America', pay: 'Sample range: USD 27–34/hour',
    method: 'Employer application form', fields: [['Work arrangement', 'Remote'], ['Document', 'Sample CV']],
    events: [{ id: 'demo-receipt', event_type: 'receipt', event_date: '2026-11-23',
      summary: 'The employer acknowledged receipt of the application.' }],
  },
  {
    id: 'demo-summitline', organization: 'Summitline Studio · Demo', role: 'Automation Specialist',
    status: 'action_required', submitted_at: '2026-11-24',
    location: 'Remote · Brazil', pay: 'Sample range: BRL 5,500–7,200/month',
    events: [{ id: 'demo-request', event_type: 'request', event_date: '2026-11-25', deadline: '2026-12-02',
      summary: 'The hiring team requested a short workflow walkthrough.',
      next_action: 'Prepare a five-minute demo of a lead intake integration.' }],
  },
  {
    id: 'demo-riverlight', organization: 'Riverlight Software · Demo', role: 'Technical Implementation Associate',
    status: 'interview', submitted_at: '2026-11-21',
    location: 'Remote · UTC−3 overlap', pay: 'Sample range: USD 2,100–2,800/month',
    events: [{ id: 'demo-interview', event_type: 'interview', event_date: '2026-11-25',
      summary: 'The hiring team invited the candidate to a technical interview.',
      next_action: 'Prepare an example of debugging an API integration.' }],
  },
  {
    id: 'demo-bluefield', organization: 'Bluefield Apps · Demo', role: 'Backend Developer',
    status: 'rejected', submitted_at: '2026-11-20',
    location: 'Remote · International', pay: 'Sample range: EUR 2,800–3,600/month',
    events: [{ id: 'demo-rejection', event_type: 'rejection', event_date: '2026-11-25',
      summary: 'The hiring team closed the application.' }],
  },
].map(record => ({
  archived: false, starred: false, files: {}, fields: [], events: [], notes: '',
  submitted_info: '', submitted_at: null, ...record,
}))

const eventStatuses = {
  receipt: 'submitted', request: 'action_required', interview: 'interview',
  offer: 'offer', rejection: 'rejected', withdrawal: 'withdrawn',
}

let advertisedRecords

async function loadRecords() {
  advertisedRecords ??= fetch('/api/demo/applications')
    .then(response => response.ok ? response.json() : [])
    .then(remote => Array.isArray(remote) && remote.length
      ? remote.map(record => ({
        ...record,
        files: Object.fromEntries(Object.entries(record.files || {})
          .filter(([kind]) => Object.hasOwn(documents, kind))
          .map(([kind, file]) => [kind, { ...file, url: documents[kind].url }])),
      }))
      : records)
    .catch(() => records)
  const activeRecords = await advertisedRecords
  const saved = localStorage.getItem(storageKey)
  if (!saved) return activeRecords
  const previous = JSON.parse(saved)
  return activeRecords.map(record => ({
    ...record, ...previous.find(item => item.id === record.id),
    location: record.location, pay: record.pay,
  }))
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
