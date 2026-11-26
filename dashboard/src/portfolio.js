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
    location: 'Remote · Americas', pay: 'Sample range: USD 3,000–4,000/month',
  },
  {
    id: 'demo-cedarbridge', organization: 'Cedarbridge Systems · Demo', role: 'Integration Engineer',
    status: 'submitted', submitted_at: '2026-11-23', files: { resume: documents.resume },
    method: 'Employer application form', fields: [['Work arrangement', 'Remote'], ['Document', 'Sample CV']],
    events: [{ id: 'demo-receipt', event_type: 'receipt', event_date: '2026-11-23',
      summary: 'The employer acknowledged receipt of the application.' }],
  },
  {
    id: 'demo-summitline', organization: 'Summitline Studio · Demo', role: 'Automation Specialist',
    status: 'action_required', submitted_at: '2026-11-24',
    events: [{ id: 'demo-request', event_type: 'request', event_date: '2026-11-25', deadline: '2026-12-02',
      summary: 'The hiring team requested a short workflow walkthrough.',
      next_action: 'Prepare a five-minute demo of a lead intake integration.' }],
  },
  {
    id: 'demo-riverlight', organization: 'Riverlight Software · Demo', role: 'Technical Implementation Associate',
    status: 'interview', submitted_at: '2026-11-21',
    events: [{ id: 'demo-interview', event_type: 'interview', event_date: '2026-11-25',
      summary: 'The hiring team invited the candidate to a technical interview.',
      next_action: 'Prepare an example of debugging an API integration.' }],
  },
  {
    id: 'demo-bluefield', organization: 'Bluefield Apps · Demo', role: 'Backend Developer',
    status: 'rejected', submitted_at: '2026-11-20',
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

function loadRecords() {
  const saved = localStorage.getItem(storageKey)
  return saved ? JSON.parse(saved) : records
}

export function portfolioRequest(url, data) {
  const jobs = loadRecords()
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
