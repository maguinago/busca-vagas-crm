import { lazy, Suspense, useContext, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DropdownMenu } from 'radix-ui'
import {
  Archive, ArchiveRestore, ArrowUpRight, BriefcaseBusiness, CalendarDays, Check,
  ChevronRight, ClipboardList, Clock3, ExternalLink, FileText, History, Inbox,
  LogOut, Mail, MessageSquare, Minus, Plus, RefreshCw, Search, Settings, ShieldCheck, Star,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FilterMenu } from '@/components/ui/filter-menu'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { actionStageLabels, applicationStage, fitLevels, latestActivity, matchFit, stageGroups, visibleApplications } from './application-list'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { portfolioRequest } from './portfolio'
import ProfileEditor from './ProfileEditor'
import LabutaAbout from './LabutaAbout'
import { carolineStatuses } from './caroline'
import { LocaleContext, languageKey, translate } from './language'
import './index.css'

const DocumentPreview = lazy(() => import('./DocumentReview').then(module => ({ default: module.DocumentPreview })))
const DocumentReview = lazy(() => import('./DocumentReview').then(module => ({ default: module.DocumentReview })))

const stages = {
  action_required: ['Action needed', 'amber', 0],
  interview: ['Interview', 'violet', 1],
  offer: ['Offer', 'green', 2],
  submitted: ['Awaiting reply', 'blue', 3],
  attempted: ['Unconfirmed', 'amber', 4],
  rejected: ['Rejected', 'red', 5],
  prepared: ['Prepared', 'neutral', 6],
  withdrawn: ['Withdrawn', 'neutral', 7],
  closed: ['Closed', 'neutral', 8],
  shortlisted: ['Shortlisted', 'neutral', 9],
}
const eventTypes = {
  receipt: 'Receipt', request: 'Information requested', interview: 'Interview',
  offer: 'Offer', rejection: 'Rejection', withdrawal: 'Withdrawal', update: 'Recruiter update',
  note: 'Note',
}
const closed = new Set(['rejected', 'withdrawn', 'closed'])
const fits = {
  ideal: ['Ideal', Star, 'amber'],
  strong: ['Strong fit', Plus, 'green'],
  stretch: ['Stretch', Check, 'blue'],
  backup: ['Backup', Minus, 'neutral'],
  unranked: ['Unranked', null, 'neutral'],
}
const initialFilters = { stage: [], fit: 'unranked', scope: ['active'], sort: 'latest', query: '' }
const sortOptions = [
  ['latest', 'Latest activity'], ['oldest', 'Oldest activity'], ['fit', 'Match strength'],
  ['stage', 'Process stage'], ['company', 'Company A–Z'],
]
const localZone = 'America/Sao_Paulo'
const portfolio = import.meta.env.MODE === 'portfolio'
const shared = import.meta.env.MODE === 'shared'
const privatePortfolio = portfolio && new URLSearchParams(location.search).get('workspace') === 'private'
const demo = (portfolio && !privatePortfolio) || (shared && location.pathname === '/demo')
const themeKey = 'labuta-appearance'
const systemTheme = matchMedia('(prefers-color-scheme: dark)')
const themes = ['system', 'light', 'dark']
const savedTheme = localStorage.getItem(themeKey)
const initialTheme = themes.includes(savedTheme) ? savedTheme : 'system'
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme
}
applyTheme(initialTheme)
if (privatePortfolio) {
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
}

function calendarDate(value, language) {
  if (!value) return ''
  const day = value.length === 10 ? value + 'T12:00:00' : value
  return new Intl.DateTimeFormat(language, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: localZone,
  }).format(new Date(day))
}

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: localZone }).format(new Date())
}

function CompanyMark({ job, large = false }) {
  const words = job.organization.split(/[\s.]+/).filter(Boolean)
  const letters = words.length > 1 ? words.slice(0, 2).map(word => word[0]).join('') : words[0].slice(0, 2)
  const colors = ['cyan', 'midnight', 'purple', 'teal', 'blue', 'sand']
  const color = colors[[...job.organization].reduce((sum, char) => sum + char.charCodeAt(0), 0) % colors.length]
  return <span aria-hidden="true" className={cn('company-mark', color, large && 'company-mark-lg')}>{letters.toUpperCase()}</span>
}

function StatusBadge({ job }) {
  const { t } = useContext(LocaleContext)
  const [label, color] = stages[job.status]
  return <Badge className={cn('status-badge', 'status-' + color)}><i aria-hidden="true" />{t(actionStageLabels[applicationStage(job)] || label)}</Badge>
}

function FitBadge({ job }) {
  const { t } = useContext(LocaleContext)
  const [label, Icon, color] = fits[matchFit(job)]
  if (!Icon) return null
  return <Badge variant="outline" className={cn('status-badge', 'status-' + color)}>
    <Icon size={13} fill={Icon === Star ? 'currentColor' : 'none'} aria-hidden="true" /> {t(label)}
  </Badge>
}

function ListSelect({ id, label, value, onValueChange, options, disabled }) {
  return <div className="grid min-w-0 gap-1">
    <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
    <Select id={id} label={label} value={value} onValueChange={onValueChange} options={options} disabled={disabled} />
  </div>
}

function fitOptions(t) {
  return fitLevels.map(key => [key, t(fits[key][0]), fits[key][1]])
}

async function request(url, data) {
  if (demo) return portfolioRequest(url, data)
  const options = data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }
  const response = await fetch(privatePortfolio ? '/private' + url : url, options)
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || 'The dashboard request failed.')
  if (privatePortfolio) {
    for (const record of Array.isArray(body) ? body : [body]) {
      for (const file of Object.values(record.files)) file.url = '/private' + file.url
    }
  }
  return body
}

function Stats({ jobs, onFilter }) {
  const { t } = useContext(LocaleContext)
  const active = jobs.filter(job => !job.archived)
  const items = [
    ['Openings tracked', active.length, BriefcaseBusiness, [], ['active']],
    ['Awaiting reply', active.filter(job => applicationStage(job) === 'applied:submitted').length, Clock3, ['applied:submitted'], ['active']],
    ...Object.entries(actionStageLabels).map(([stage, label]) => [
      label, active.filter(job => applicationStage(job) === stage).length, Inbox, [stage], ['active'],
    ]),
    ['Archived', jobs.length - active.length, Archive, [], ['archived']],
  ]
  return <section aria-label={t('Application totals')} className="stats-grid">
    {items.map(([label, count, Icon, stage, scope]) => <button key={label} className="metric" onClick={() => onFilter(stage, scope)}>
      <span className="metric-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="metric-detail"><strong>{count}</strong><span>{t(label)}</span></span>
    </button>)}
  </section>
}

function Documents({ job, onPreview }) {
  const { t } = useContext(LocaleContext)
  const docs = Object.values(job.files)
  return <section aria-labelledby="documents-title" className="section-gap">
    <div className="section-heading"><FileText size={17} /><h3 id="documents-title">{t('Documents')}</h3></div>
    {docs.length ? <div className="document-grid">
      {docs.map(doc => {
        const content = <>
          <span className="document-icon"><FileText size={19} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="document-title">{t(doc.label)}</span>
            <span className="document-meta">{doc.usage && t(doc.usage) + ' · '}{doc.name.split('.').pop().toUpperCase()}</span>
          </span>
          {((doc.review?.general && !doc.review.generalArchivedAt) || doc.review?.comments.some(note => !note.archivedAt)) && <MessageSquare size={16}
            className="shrink-0 text-muted-foreground" aria-label={t('Has review notes')} />}
          {doc.ats && <Badge variant="outline" className="shrink-0"
            title={`VeriWorkly ATS Engine · ${t('Parsing')} ${doc.ats.parsing}/100`}>ATS {doc.ats.readiness}/100</Badge>}
          <ChevronRight size={17} className="text-muted-foreground shrink-0" aria-hidden="true" />
        </>
        return doc.external
          ? <a key={doc.url} href={doc.url} target="_blank" rel="noreferrer" className="document-row">{content}</a>
          : <button key={doc.url} onClick={() => onPreview(doc)} className="document-row">{content}</button>
      })}
    </div> : <p className="muted">{t('No local documents on file.')}</p>}
  </section>
}

function SubmittedInfo({ job, onEdit }) {
  const { t, language } = useContext(LocaleContext)
  return <section className="detail-section">
    <div className="section-heading"><ClipboardList size={17} /><h3>{t('Submitted information')}</h3></div>
    {job.fields.length || job.method ? <dl className="data-grid">
      {job.method && <div><dt>{t('Application method')}</dt><dd>{job.method}</dd></div>}
      {job.submitted_at && <div><dt>{t('Submitted')}</dt><dd>{calendarDate(job.submitted_at, language)}</dd></div>}
      {job.fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl> : !job.submitted_info && <p className="muted">{t('No submitted information has been verified for this opening.')}</p>}
    {job.submitted_info && <div className="note-block whitespace-pre-wrap">{job.submitted_info}</div>}
    <Button variant="outline" size="sm" onClick={onEdit}><Plus size={15} />{t(job.submitted_info ? 'Edit submitted notes' : 'Add submitted notes')}</Button>
  </section>
}

function Activity({ job, onAdd }) {
  const { t, language } = useContext(LocaleContext)
  return <section className="detail-section">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="section-heading"><History size={17} /><h3>{t('Activity')}</h3></div>
      <Button variant="outline" size="sm" onClick={onAdd}><Plus size={15} /> {t('Log update')}</Button>
    </div>
    {job.events.length ? <ol className="timeline">
      {job.events.map(event => <li key={event.id}>
        <div className="event-head"><strong>{t(eventTypes[event.event_type])}</strong><time dateTime={event.event_date}>{calendarDate(event.event_date, language)}</time></div>
        <p>{event.summary}</p>
        {event.next_action && <p className="event-action">{event.next_action}{event.deadline && <> · {t('Due')} {calendarDate(event.deadline, language)}</>}</p>}
        {event.source && <a href={event.source} target="_blank" rel="noreferrer" className="text-link">{t('View source')} <ExternalLink size={13} /></a>}
      </li>)}
    </ol> : <p className="muted">{t('No correspondence or status updates logged for this opening.')}</p>}
  </section>
}

function RelatedEmails({ jobId }) {
  const { t } = useContext(LocaleContext)
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/applications/' + encodeURIComponent(jobId) + '/related-emails', { signal: controller.signal })
      .then(async response => {
        if (response.status === 409) return { connect: true }
        if (!response.ok) return { error: true }
        return response.json()
      })
      .then(setResult)
      .catch(error => { if (error.name !== 'AbortError') setResult({ error: true }) })
    return () => controller.abort()
  }, [jobId])

  if (!result) return <p role="status" className="muted">{t('Looking for related emails…')}</p>
  if (result.connect) return <a className="text-link" href="/settings/gmail">{t('Connect or reconnect Gmail in Settings')}</a>
  if (result.error) return <p role="alert" className="muted">{t('Related emails are temporarily unavailable.')}</p>
  if (!result.messages.length) return <p className="muted">{t('No related emails found.')}</p>
  const threads = result.messages.filter((item, index, items) => items.findIndex(other => other.threadId === item.threadId) === index)
  return <ul className="grid gap-2">
    {threads.map(({ threadId, url, fields }) => <li key={threadId}>
      <a className="document-row" href={url} target="_blank" rel="noreferrer">
        <span className="document-icon"><Mail size={17} aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="document-title">{fields.subject || t('Open in Gmail')}</span>
          <span className="document-meta">{fields.from}</span>
        </span>
        <ExternalLink size={15} aria-hidden="true" />
      </a>
    </li>)}
  </ul>
}

function Details({ job, onPreview, onEdit, onAdd, onArchive, onFit, saving, caroline }) {
  const { t, language } = useContext(LocaleContext)
  const latest = job.events[0]
  return <Card className="detail-card" aria-label={t('Application details')}>
    <div className="detail-header">
      <CompanyMark job={job} large />
      <div className="min-w-0 grow">
        <div className="company-label">{job.organization}</div>
        <h2>{job.role}</h2>
        <div className="detail-meta"><StatusBadge job={job} />
          <FitBadge job={job} />
          {job.archived && <Badge variant="outline">{t('Archived')}</Badge>}
          {job.submitted_at && <span><CalendarDays size={14} /> {calendarDate(job.submitted_at, language)}</span>}
        </div>
      </div>
    </div>
    <div className="detail-actions">
      {job.url && <Button asChild><a href={job.url} target="_blank" rel="noreferrer">{t('View posting')} <ArrowUpRight size={15} /></a></Button>}
      <Button variant="outline" onClick={onEdit}>{t('Edit details')}</Button>
      <div className="w-36">
        <Select label={t('Set match rank')} value={matchFit(job)} onValueChange={onFit} options={fitOptions(t)} disabled={saving} />
      </div>
      {(caroline || job.archived || closed.has(job.status)) && <Button variant="outline" onClick={onArchive} disabled={saving}>
        {job.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
        {t(job.archived ? 'Restore' : 'Archive opening')}
      </Button>}
    </div>
    <Tabs defaultValue="overview" className="detail-tabs">
      <TabsList className="tab-nav">
        <TabsTrigger value="overview">{t('Overview')}</TabsTrigger>
        <TabsTrigger value="submitted">{t('Submitted info')}</TabsTrigger>
        {!caroline && <TabsTrigger value="activity">{t('Activity')} {job.events.length > 0 && <span className="tab-count">{job.events.length}</span>}</TabsTrigger>}
        {shared && !demo && <TabsTrigger value="emails">{t('Related emails')}</TabsTrigger>}
      </TabsList>
      <TabsContent value="overview" className="detail-section">
        <Documents job={job} onPreview={onPreview} />
        {job.fit_reason && <dl className="data-grid meta-grid">
          <div><dt>{t('Match rationale')}</dt><dd>{job.fit_reason}</dd></div>
        </dl>}
        {(latest || job.notes) && <section className="section-gap">
            <div className="section-heading"><Mail size={17} /><h3>{t(caroline ? 'Application notes' : 'Latest update')}</h3></div>
          <div className="note-block">
            {!caroline && <div className="update-title">{t(latest ? eventTypes[latest.event_type] : job.rank ? 'Fit and requirements' : 'Application notes')}</div>}
            <p>{latest?.summary || job.notes}</p>
            {latest?.next_action && <p className="event-action">{latest.next_action}{latest.deadline && <> · {t('Due')} {calendarDate(latest.deadline, language)}</>}</p>}
            {(latest?.source || job.evidence_url) && <a className="text-link" href={latest?.source || job.evidence_url} target="_blank" rel="noreferrer">{t('View source')} <ExternalLink size={13} /></a>}
          </div>
        </section>}
        {(job.location || job.pay) && <dl className="data-grid meta-grid">
          {job.location && <div><dt>{t('Location / eligibility')}</dt><dd>{job.location}</dd></div>}
          {job.pay && <div><dt>{t('Advertised compensation')}</dt><dd>{job.pay}</dd></div>}
        </dl>}
      </TabsContent>
      <TabsContent value="submitted"><SubmittedInfo job={job} onEdit={onEdit} /></TabsContent>
      {!caroline && <TabsContent value="activity"><Activity job={job} onAdd={onAdd} /></TabsContent>}
      {shared && !demo && <TabsContent value="emails" className="detail-section"><RelatedEmails key={job.id} jobId={job.id} /></TabsContent>}
    </Tabs>
  </Card>
}

function LegacyFields({ job, t }) {
  const fields = [
    ['organization', 'Company', 'text', 180, true],
    ['role', 'Role', 'text', 200, true],
    ['url', 'Posting link', 'url'],
    ['location', 'Location'],
    ['pay', 'Compensation'],
    ['resumePath', 'CV path'],
    ['letterPath', 'Cover letter path'],
  ]
  return <div className="form-columns">
    {fields.map(([key, label, type, max, required]) => <div key={key}>
      <Label htmlFor={'legacy-' + key}>{t(label)}</Label>
      <Input id={'legacy-' + key} name={key} type={type || 'text'} defaultValue={job?.[key] || ''}
        maxLength={max || 8000} required={required}
        placeholder={key === 'resumePath' || key === 'letterPath' ? t('Path relative to the results folder') : undefined} />
    </div>)}
  </div>
}

function FormModal({ modal, job, saving, error, onClose, onSave, caroline }) {
  const { t } = useContext(LocaleContext)
  const [submissionDate, setSubmissionDate] = useState(() => (job?.submitted_at || '').slice(0, 10))
  if (!modal) return null
  const event = modal === 'event'
  const creating = modal === 'new'
  const statusOptions = caroline ? carolineStatuses : Object.keys(stages)
  const actionLabel = actionStageLabels[applicationStage({
    status: 'action_required', submitted_at: submissionDate, events: job?.events,
  })]
  function submit(e) {
    e.preventDefault()
    onSave(Object.fromEntries(new FormData(e.currentTarget)), event)
  }
  return <Dialog open onOpenChange={open => !open && !saving && onClose()}>
    <DialogContent closeLabel={t('Close')} className="max-h-[92dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t(event ? 'Log an update' : creating ? 'New application' : 'Edit application')}</DialogTitle>
        <DialogDescription>{creating ? t('Add an opening to your tracker.') : job.organization + ' · ' + job.role}</DialogDescription>
      </DialogHeader>
      <form className="field-stack" onSubmit={submit}>
        {error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}
        {caroline && <LegacyFields job={creating ? null : job} t={t} />}
        <div className="form-columns">
          <div>
            <Label htmlFor="update-type">{t(event ? 'Update type' : 'Status')}</Label>
            <select id="update-type" name={event ? 'type' : 'status'} defaultValue={event ? 'update' : creating ? 'shortlisted' : job.status} className="native-select">
              {(event ? Object.keys(eventTypes) : statusOptions).map(key => <option key={key} value={key}>{t(event ? eventTypes[key] : key === 'action_required' ? actionLabel : stages[key][0])}</option>)}
            </select>
          </div>
          {!caroline && <div>
            <Label htmlFor="update-date">{t(event ? 'Date' : 'Submission date')}</Label>
            {event ? <Input id="update-date" name="date" type="date" defaultValue={today()} required />
              : <Input id="update-date" name="submitted_at" type="date" value={submissionDate}
                onChange={event => setSubmissionDate(event.target.value)} />}
          </div>}
        </div>
        {event ? <>
          <div><Label htmlFor="summary">{t('Summary')}</Label><Textarea id="summary" name="summary" required maxLength={4000} /></div>
          <div><Label htmlFor="next-action">{t('Next action')}</Label><Input id="next-action" name="next_action" maxLength={2000} /></div>
          <div className="form-columns">
            <div><Label htmlFor="deadline">{t('Deadline')}</Label><Input id="deadline" name="deadline" type="date" /></div>
            <div><Label htmlFor="source">{t('Source link')}</Label><Input id="source" name="source" type="url" placeholder="https://" /></div>
          </div>
        </> : <>
          <div><Label htmlFor="fit-reason">{t('Match rationale')}</Label><Input id="fit-reason" name="fit_reason" defaultValue={job?.fit_reason || ''} maxLength={500} /></div>
          <div><Label htmlFor="notes">{t('Application notes')}</Label><Textarea id="notes" name="notes" defaultValue={creating ? '' : job.notes} maxLength={caroline ? 8000 : 16000} rows={4} /></div>
          <div><Label htmlFor="submitted-info">{t('Submitted notes')}</Label><Textarea id="submitted-info" name="submitted_info" defaultValue={creating ? '' : job.submitted_info}
            placeholder={t('Record screening answers, submitted materials, or other details.')} maxLength={caroline ? 8000 : 16000} rows={4} /></div>
        </>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t('Cancel')}</Button>
          <Button type="submit" disabled={saving}>{t(saving ? 'Saving…' : 'Save')}</Button></div>
      </form>
    </DialogContent>
  </Dialog>
}

function App() {
  const [theme, setTheme] = useState(initialTheme)
  useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return
    const follow = () => applyTheme('system')
    systemTheme.addEventListener('change', follow)
    return () => systemTheme.removeEventListener('change', follow)
  }, [theme])
  const [language, setLanguage] = useState(() => {
    const cookieLanguage = /(?:^|;\s*)crm-lang=(en|pt-BR)(?:;|$)/.exec(document.cookie)?.[1]
    const saved = cookieLanguage || localStorage.getItem(languageKey)
    return ['en', 'pt-BR'].includes(saved) ? saved : 'en'
  })
  const t = text => translate(language, text)
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  const [workspace, setWorkspace] = useState(null)
  const caroline = workspace === 'caroline'
  const [jobs, setJobs] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [filters, setFilters] = useState(initialFilters)
  const patchFilters = patch => setFilters(current => ({ ...current, ...patch }))
  const [preview, setPreview] = useState(null)
  const [modal, setModal] = useState(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const reviewAvailable = shared && !demo

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const record = await request('/api/applications')
      if (Array.isArray(record)) {
        setJobs(record)
      } else {
        setWorkspace(record.workspace)
        setJobs(record.applications)
      }
    }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }

  const profilePage = shared && location.pathname === '/settings/profile'
  useEffect(() => { if (!profilePage) reload() }, [profilePage])

  const visible = useMemo(() => visibleApplications(jobs || [], filters, stages, language), [jobs, filters, language])
  const translatedOptions = entries => entries.map(([key, label]) => [key, t(label)])
  const stageOptions = stageGroups.map(({ id, label, statuses }) => ({
    id, label: t(label), options: statuses.map(status => {
      const stage = id + ':' + status
      return [stage, t(actionStageLabels[stage] || stages[status][0])]
    }),
  }))
  const hasFilters = filters.stage.length > 0 || filters.fit !== initialFilters.fit ||
    filters.scope.join(',') !== initialFilters.scope.join(',') || Boolean(filters.query)
  const job = visible.find(item => item.id === selectedId) || visible[0]

  async function saveDocumentReview(review) {
    const updated = await request(preview.file.url + '/review', review)
    setJobs(current => current.map(record => record.id === updated.id ? updated : record))
    return Object.values(updated.files).find(file => file.url === preview.file.url).review
  }

  async function save(data, event = false) {
    const creating = modal === 'new'
    if (!job && !creating) return
    setSaving(true)
    setNotice('')
    setError('')
    try {
      const updated = caroline && !creating ? { ...data, revision: job.revision } : data
      const changed = await request(creating ? '/api/applications' : '/api/applications/' + job.id + (event ? '/events' : ''), updated)
      setJobs(current => creating ? [...(current || []), changed] : current.map(item => item.id === changed.id ? changed : item))
      if (creating) {
        setSelectedId(changed.id)
        setFilters(current => ({ ...initialFilters, sort: current.sort }))
      }
      setModal(null)
      let message = creating ? 'Application created.' : 'Application updated.'
      if (data.fit) message = 'Match rank updated.'
      if (typeof data.archived === 'boolean') message = data.archived ? 'Application archived.' : 'Application restored.'
      setNotice(message)
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }

  if (profilePage) return <ProfileEditor language={language} />

  return <LocaleContext.Provider value={{ language, t }}>
    <header className="top-bar">
      <div className="top-content">
        <div className="brand"><img className="brand-mark" src="/favicon.svg?v=2" alt="" /><span>Labuta Job Search</span></div>
        <div className="top-actions"><span className="local-label"><ShieldCheck size={15} /> {t(demo ? 'Portfolio demo' : privatePortfolio || shared ? 'Private workspace' : 'Local workspace')}</span>
          {demo ? <Button asChild variant="outline" size="sm" className="account-action">
            <a href={shared ? '/login' : '/private/enter'}>{t(shared ? 'Sign in' : 'Owner sign-in')}</a>
          </Button> : (privatePortfolio || shared) && <form action={shared ? '/auth/logout' : '/private/logout'} method="post">
            <Button type="submit" variant="outline" size="sm" className="account-action"><LogOut aria-hidden="true" />{t('Sign out')}</Button>
          </form>}
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('Settings')} title={t('Settings')}><Settings size={17} /></Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="end" sideOffset={8} className="z-50 min-w-40 rounded-md border border-border bg-card p-1 text-sm text-foreground shadow-lg">
                {shared && !demo && <DropdownMenu.Item asChild className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 outline-none data-highlighted:bg-accent">
                  <a href="/settings/gmail"><Mail size={16} aria-hidden="true" />{t('Gmail settings')}</a>
                </DropdownMenu.Item>}
                {shared && !demo && <DropdownMenu.Item asChild className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 outline-none data-highlighted:bg-accent">
                  <a href="/settings/profile">{language === 'pt-BR' ? 'Perfil de busca de vagas' : 'Job search profile'}</a>
                </DropdownMenu.Item>}
                <DropdownMenu.Label className="px-3 py-1.5 text-xs font-medium text-muted-foreground">{t('Appearance')}</DropdownMenu.Label>
                <DropdownMenu.RadioGroup value={theme} onValueChange={value => {
                  localStorage.setItem(themeKey, value)
                  if (shared) document.cookie = `crm-theme=${value}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`
                  setTheme(value)
                }}>
                  {themes.map((value, index) => <DropdownMenu.RadioItem key={value} value={value} className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 outline-none data-highlighted:bg-accent">
                    <span className="inline-flex size-4"><DropdownMenu.ItemIndicator><Check size={16} aria-hidden="true" /></DropdownMenu.ItemIndicator></span>
                    {t(['System', 'Light', 'Dark'][index])}
                  </DropdownMenu.RadioItem>)}
                </DropdownMenu.RadioGroup>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <select className="language-select" aria-label={t('Language')} value={language} onChange={event => {
            localStorage.setItem(languageKey, event.target.value)
            if (shared) document.cookie = `crm-lang=${event.target.value}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`
            setLanguage(event.target.value)
          }}>
            <option value="en" lang="en">English</option>
            <option value="pt-BR" lang="pt-BR">Português</option>
          </select>
          <Button variant="ghost" size="icon" onClick={reload} aria-label={t('Refresh applications')} disabled={loading}><RefreshCw className={loading ? 'animate-spin' : ''} size={17} /></Button></div>
      </div>
    </header>
    <main className="workspace">
      <div className="page-title"><h1>{t('Application tracker')}</h1><p>{t(demo ? 'Explore sample applications, documents, and recruiter updates. Changes stay in this browser.' : 'Documents, submissions, and recruiter updates.')}</p></div>
      {demo && <LabutaAbout language={language} sourceUrl="https://github.com/maguinago/busca-vagas-crm" />}
      <Stats jobs={jobs || []} onFilter={(stage, scope) => patchFilters({ stage, scope })} />
      {notice && <p role="status" className="notice"><Check size={15} /> {t(notice)}</p>}
      {error && !modal && <p role="alert" className="error">{t(error)}</p>}
      {privatePortfolio && error && !jobs && <p className="mb-4 flex gap-4">
        <a className="text-link" href="/private/enter">{t('Sign in again')}</a>
        <a className="text-link" href="/?workspace=demo">{t('Open the portfolio demo')}</a>
      </p>}
      <div className="workspace-grid">
        <Card className="list-card">
          <div className="list-tools">
            <div className="list-heading"><h2>{t('Applications')}</h2><span>{visible.length}</span>
              {caroline && <Button className="ml-auto" size="sm" onClick={() => { setError(''); setModal('new') }}><Plus size={15} />{t('New application')}</Button>}
            </div>
            <div className="search-field"><Search size={17} aria-hidden="true" /><Input placeholder={t('Search company or role')} aria-label={t('Search company or role')} value={filters.query} onChange={e => patchFilters({ query: e.target.value })} /></div>
            <div role="group" aria-label={t('Filter applications')} className="mt-3 grid grid-cols-2 gap-2">
              <FilterMenu id="stage-filter" label={t('Process stage')} value={filters.stage} onValueChange={stage => patchFilters({ stage })}
                groups={stageOptions} placeholder={t('All stages')} selectedLabel={t('{count} selected').replace('{count}', filters.stage.length)} />
              <ListSelect id="fit-filter" label={t('Minimum match rank')} value={filters.fit} onValueChange={fit => patchFilters({ fit })}
                options={[['unranked', t('All ranks')], ...fitOptions(t).filter(([key]) => key !== 'unranked')]} />
              <FilterMenu id="scope-filter" label={t('Show')} value={filters.scope} onValueChange={scope => patchFilters({ scope })}
                groups={[{ id: 'scope', options: translatedOptions([['active', 'Active'], ['archived', 'Archived']]) }]}
                placeholder={t('All openings')} />
              <ListSelect id="sort-order" label={t('Sort by')} value={filters.sort} onValueChange={sort => patchFilters({ sort })}
                options={translatedOptions(sortOptions)} />
            </div>
            {hasFilters &&
              <Button variant="ghost" size="sm" className="mt-1 h-7 px-2 text-xs" onClick={() => setFilters({ ...initialFilters, sort: filters.sort })}>{t('Reset filters')}</Button>}
          </div>
          <div className="job-list">
            {visible.map(item => {
              const activityDate = latestActivity(item)
              return <button key={item.id} className={cn('job-row', job?.id === item.id && 'job-selected')}
                aria-current={job?.id === item.id ? 'true' : undefined} onClick={() => {
                  setSelectedId(item.id)
                  if (window.matchMedia('(max-width: 800px)').matches) document.querySelector('.detail-card')?.scrollIntoView({ behavior: 'smooth' })
                }}>
                <CompanyMark job={item} />
                <div className="job-text"><strong>{item.organization}</strong><span className="job-role">{item.role}</span><div className="flex flex-wrap items-center gap-1"><StatusBadge job={item} /><FitBadge job={item} />
                    {activityDate && <time className="whitespace-nowrap text-xs text-muted-foreground" dateTime={activityDate} title={t('Latest activity')}>{calendarDate(activityDate, language)}</time>}
                  </div></div>
                <ChevronRight size={15} className="row-chevron" aria-hidden="true" />
              </button>
            })}
            {!visible.length && <p className="list-empty">{t(loading ? 'Loading applications…' :
              filters.scope.join(',') === 'archived' && !filters.stage.length && filters.fit === initialFilters.fit && !filters.query
                ? 'No archived applications.' : 'No matching applications.')}</p>}
          </div>
        </Card>
        {job ? <Details key={job.id} job={job} saving={saving} caroline={caroline} onPreview={file => setPreview({ file })}
          onEdit={() => { setError(''); setModal('edit') }} onAdd={() => { setError(''); setModal('event') }}
          onArchive={() => save({ archived: !job.archived })} onFit={fit => save({ fit })} />
          : <Card className="empty-detail"><Inbox aria-hidden="true" size={27} /><p>{t('Select an application to view its details.')}</p></Card>}
      </div>
    </main>
    {(job || modal === 'new') && <FormModal modal={modal} job={job} saving={saving} error={error} caroline={caroline} onClose={() => { setError(''); setModal(null) }} onSave={save} />}
    <Dialog open={Boolean(preview)} onOpenChange={open => !open && setPreview(null)}>
      {preview && <DialogContent closeLabel={t('Close')} className={cn('preview-modal max-h-[94dvh] max-w-[calc(100%-1.5rem)] gap-3 overflow-auto',
        reviewAvailable ? 'sm:max-w-[min(1180px,calc(100%-2rem))]' : 'sm:max-w-[min(1020px,calc(100%-2rem))]')}>
        <DialogHeader><DialogTitle>{t(preview.file.label)}</DialogTitle><DialogDescription>{preview.file.name}</DialogDescription></DialogHeader>
        <Suspense fallback={<p role="status">{t('Loading document…')}</p>}>
          {reviewAvailable ? <DocumentReview key={preview.file.url} file={preview.file} onSave={saveDocumentReview} /> : <>
            <DocumentPreview key={preview.file.url} file={preview.file} />
            <div className="flex justify-end"><Button asChild variant="outline" size="sm"><a href={preview.file.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> {t('Open in new tab')}</a></Button></div>
          </>}
        </Suspense>
      </DialogContent>}
    </Dialog>
  </LocaleContext.Provider>
}

createRoot(document.getElementById('root')).render(<App />)
