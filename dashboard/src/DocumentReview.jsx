import { useContext, useEffect, useRef, useState } from 'react'
import { Archive, ExternalLink, MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { LocaleContext } from './language'

const emptyReview = { version: null, general: '', comments: [] }
const quoteText = text => text.replace(/\s+/g, ' ').trim().slice(0, 500)
const byPassage = (a, b) => (a.page ?? 1) - (b.page ?? 1) ||
  (a.line ?? Infinity) - (b.line ?? Infinity) || (a.start ?? Infinity) - (b.start ?? Infinity)

function PdfPage({ pdf, rendering, pageNumber, width, onReady }) {
  const { t } = useContext(LocaleContext)
  const canvas = useRef(null)
  const layer = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!width) return
    let cancelled = false
    let draw
    pdf.getPage(pageNumber).then(page => {
      if (cancelled) return
      draw = rendering(page, canvas.current, layer.current, width)
      return draw.ready
    }).then(() => { if (!cancelled) onReady() })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true; draw?.cancel() }
  }, [pdf, rendering, pageNumber, width, onReady])

  return <section className="relative mx-auto bg-white shadow-sm" aria-label={t('Page') + ' ' + pageNumber}>
    <canvas ref={canvas} aria-hidden="true" className="block" />
    <div ref={layer} className="review-pdf-text" data-review-page={pageNumber} />
    {failed && <p role="alert" className="p-3 text-slate-800">{t('Unable to load document.')}</p>}
  </section>
}

export function DocumentPreview({ file, inline = false, onReady }) {
  const { t } = useContext(LocaleContext)
  const [content, setContent] = useState(null)
  const [failed, setFailed] = useState(false)
  const [width, setWidth] = useState(0)
  const viewer = useRef(null)
  const plainText = /\.(?:md|txt)$/i.test(file.name)
  const inlinePdf = inline && /\.pdf$/i.test(file.name)

  useEffect(() => {
    if (!inlinePdf && !plainText) return
    const controller = new AbortController()
    let task
    async function load() {
      if (inlinePdf) {
        const { openReviewPdf, renderReviewPage } = await import('./pdf-review')
        if (controller.signal.aborted) return
        task = openReviewPdf(file.url)
        const pdf = await task.promise
        if (!controller.signal.aborted) setContent({ pdf, rendering: renderReviewPage })
      } else {
        const response = await fetch(file.url, { signal: controller.signal })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('text/')) throw new Error()
        const text = await response.text()
        if (!controller.signal.aborted) setContent({ text })
      }
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => {
      controller.abort()
      task?.destroy().catch(() => {})
    }
  }, [file.url, inlinePdf, plainText])

  useEffect(() => {
    if (!inlinePdf) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.min(820, Math.floor(entry.contentRect.width))))
    observer.observe(viewer.current)
    return () => observer.disconnect()
  }, [inlinePdf])

  useEffect(() => { if (plainText && content) onReady?.() }, [plainText, content, onReady])

  if (!inlinePdf && !plainText) return <iframe src={file.url} title={t(file.label)} className="preview-frame" />
  if (plainText) return <pre className="preview-text select-text" data-review-page="1" tabIndex={0} aria-label={t(file.label)}>
    {failed ? t('Unable to load document.') : content?.text ?? t('Loading document…')}
  </pre>
  return <div ref={viewer} className="grid max-h-[min(72dvh,760px)] min-h-40 content-start gap-2 overflow-auto rounded-md border border-border bg-muted p-2"
    tabIndex={0} aria-label={t(file.label)}>
    {failed ? <p role="alert">{t('Unable to load document.')}</p> : !content ? <p role="status">{t('Loading document…')}</p>
      : Array.from({ length: content.pdf.numPages }, (_, index) => <PdfPage key={index} {...content}
        pageNumber={index + 1} width={width} onReady={onReady} />)}
  </div>
}

function rangeFor(viewer, item) {
  const page = viewer?.querySelector('[data-review-page="' + (item.page ?? 1) + '"]')
  if (!page || item.start == null || item.end == null) return null
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
  let position = 0
  let from
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const after = position + node.length
    if (!from && item.start < after) from = [node, item.start - position]
    if (from && item.end <= after) {
      const range = new Range()
      range.setStart(...from)
      range.setEnd(node, item.end - position)
      return quoteText(range.toString()) === item.anchor ? range : null
    }
    position = after
  }
  return null
}

function popupPosition(viewer, rect, width) {
  const bounds = viewer.getBoundingClientRect()
  return {
    left: Math.max(0, Math.min(rect.left - bounds.left, bounds.width - width)),
    top: rect.bottom - bounds.top < bounds.height / 2
      ? Math.max(0, rect.bottom - bounds.top + 6)
      : Math.max(0, rect.top - bounds.top - 6),
    above: rect.bottom - bounds.top >= bounds.height / 2,
  }
}

export function DocumentReview({ file, onSave }) {
  const { t } = useContext(LocaleContext)
  const [review, setReview] = useState(file.review || emptyReview)
  const [selection, setSelection] = useState(null)
  const [editor, setEditor] = useState(null)
  const [draft, setDraft] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [focused, setFocused] = useState(null)
  const [rendered, setRendered] = useState(0)
  const viewer = useRef(null)
  const editorField = useRef(null)
  const pdf = /\.pdf$/i.test(file.name)
  const sorted = [...review.comments].sort(byPassage)
  const active = sorted.filter(item => !item.archivedAt)
  const archived = sorted.filter(item => item.archivedAt)
  const generalArchived = Boolean(review.generalArchivedAt)
  const archiveCount = archived.length + Number(generalArchived)
  const atLimit = sorted.length >= 100

  const [onReady] = useState(() => () => setRendered(current => current + 1))
  useEffect(() => {
    if (!globalThis.CSS?.highlights || !globalThis.Highlight) return
    const ranges = review.comments.filter(item => !item.archivedAt).map(item => rangeFor(viewer.current, item)).filter(Boolean)
    const current = focused && rangeFor(viewer.current, focused)
    CSS.highlights.set('labuta-review-notes', new Highlight(...ranges))
    if (current) CSS.highlights.set('labuta-review-current', new Highlight(current))
    return () => {
      CSS.highlights.delete('labuta-review-notes')
      CSS.highlights.delete('labuta-review-current')
    }
  }, [review.comments, focused, rendered])

  useEffect(() => {
    if (editor) editorField.current?.focus()
  }, [editor])

  useEffect(() => {
    if (editor || atLimit) return
    let frame
    function capture() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const selected = window.getSelection()
        if (!selected?.rangeCount || selected.isCollapsed) { setSelection(null); return }
        const range = selected.getRangeAt(0)
        const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer : range.startContainer.parentElement
        const page = startElement?.closest('[data-review-page]')
        if (!page || !viewer.current?.contains(page) || !page.contains(range.endContainer)) {
          setSelection(null)
          return
        }
        const anchor = quoteText(range.toString())
        const rect = range.getBoundingClientRect()
        const box = page.getBoundingClientRect()
        if (!anchor || !rect.width || !box.height) { setSelection(null); return }
        const prefix = new Range()
        prefix.selectNodeContents(page)
        prefix.setEnd(range.startContainer, range.startOffset)
        const start = prefix.toString().length
        const line = pdf ? Math.max(0, Math.min(10000, Math.round((rect.top - box.top) / box.height * 10000))) : null
        setSelection({
          note: { anchor, page: pdf ? Number(page.dataset.reviewPage) : null, start, end: start + range.toString().length, line },
          position: popupPosition(viewer.current, rect, 116),
          editorPosition: popupPosition(viewer.current, rect, 325),
        })
      })
    }
    document.addEventListener('selectionchange', capture)
    return () => { document.removeEventListener('selectionchange', capture); cancelAnimationFrame(frame) }
  }, [editor, atLimit, pdf])

  function openEditor(next, text = '') {
    setError('')
    setNotice('')
    setEditor(next)
    setDraft(text)
    setSelection(null)
    setFocused(next.note || null)
  }

  function jump(item) {
    setFocused(item)
    const range = rangeFor(viewer.current, item)
    const page = viewer.current?.querySelector('[data-review-page="' + (item.page ?? 1) + '"]')
    const target = range?.startContainer.parentElement || page
    target?.scrollIntoView({ block: 'nearest' })
  }

  async function save({ general = review.general, generalArchivedAt = review.generalArchivedAt, comments = review.comments }, closeEditor = false) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await onSave({ version: review.version, general, generalArchivedAt, comments })
      setReview(saved)
      if (closeEditor) { setEditor(null); setFocused(null) }
      setConfirmDelete(null)
      setNotice('Review notes saved.')
    } catch (error) {
      setError(error.message)
    } finally {
      setSaving(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (editor.general) return save({ general: draft.trim() }, true)
    if (!draft.trim()) return
    const entry = { ...editor.note, id: editor.note.id || crypto.randomUUID(), text: draft.trim() }
    return save({ comments: entry.id === editor.note.id
      ? review.comments.map(item => item.id === entry.id ? entry : item)
      : [...review.comments, entry] }, true)
  }

  function toggleArchive(item) {
    const { archivedAt, ...note } = item
    const updated = archivedAt ? note : { ...note, archivedAt: new Date().toISOString() }
    setFocused(null)
    return save({ comments: review.comments.map(other => other.id === item.id ? updated : other) })
  }

  function renderNote(item) {
    return <li key={item.id} className="rounded-md border border-border p-3 text-sm [overflow-wrap:anywhere]">
      <button type="button" className="text-left font-medium underline-offset-4 hover:underline"
        onClick={() => jump(item)}>{item.anchor}{item.page && <small> · {t('Page')} {item.page}</small>}</button>
      <p className="mt-1 whitespace-pre-wrap">{item.text}</p>
      {confirmDelete === item.id ? <div className="mt-2 flex flex-wrap items-center gap-1">
        <span>{t('Delete this note?')}</span>
        <Button variant="destructive" size="sm" disabled={saving}
          onClick={() => save({ comments: review.comments.filter(entry => entry.id !== item.id) })}>{t('Delete note')}</Button>
        <Button variant="ghost" size="sm" disabled={saving} onClick={() => setConfirmDelete(null)}>{t('Cancel')}</Button>
      </div> : <div className="mt-2 flex flex-wrap gap-1">
        <Button variant="ghost" size="sm" disabled={saving} onClick={() => {
          jump(item)
          openEditor({ note: item }, item.text)
        }}>{t('Edit note')}</Button>
        <Button variant="ghost" size="sm" disabled={saving} onClick={() => toggleArchive(item)}>
          {t(item.archivedAt ? 'Reopen note' : 'Archive note')}
        </Button>
        <Button variant="ghost" size="sm" disabled={saving} onClick={() => setConfirmDelete(item.id)}>{t('Delete')}</Button>
      </div>}
    </li>
  }

  const editorPosition = editor?.position || { top: 12, left: 8 }
  return <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{t('Select text on the document to add a note.')}</p>
        <Button asChild variant="outline" size="sm"><a href={file.url} target="_blank" rel="noreferrer">
          <ExternalLink size={14} /> {t('Open in new tab')}
        </a></Button>
      </div>
      <div className="relative" ref={viewer} onScrollCapture={() => { if (!editor) setSelection(null) }}>
        <DocumentPreview file={file} inline onReady={onReady} />
        {selection && !editor && <Button type="button" size="sm" className="absolute z-10 shadow-md"
          style={{ top: selection.position.top, left: selection.position.left,
            transform: selection.position.above ? 'translateY(-100%)' : undefined }}
          onPointerDown={event => event.preventDefault()}
          onClick={() => openEditor({ note: selection.note, position: selection.editorPosition })}>
          <MessageSquarePlus size={14} /> {t('Add note')}
        </Button>}
        {editor && <form onSubmit={submit} className="absolute z-20 grid w-[min(325px,100%)] gap-2 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-xl"
          style={{ top: editorPosition.top, left: editorPosition.left, transform: editorPosition.above ? 'translateY(-100%)' : undefined }}>
          <Label htmlFor="document-note-editor">{t(editor.general ? 'General notes' : editor.note.id ? 'Edit note' : 'Add note')}</Label>
          {editor.note && <p className="line-clamp-3 text-xs text-muted-foreground">{editor.note.anchor}</p>}
          <Textarea id="document-note-editor" ref={editorField} rows={3} value={draft}
            maxLength={editor.general ? 6000 : 1200} disabled={saving} onChange={event => setDraft(event.target.value)} />
          {error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={saving || (!editor.general && !draft.trim())}>{t('Save note')}</Button>
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => {
              setEditor(null)
              setFocused(null)
              setError('')
            }}>{t('Cancel')}</Button>
          </div>
        </form>}
      </div>
    </div>
    <section className="grid min-w-0 content-start gap-3" aria-labelledby="document-review-title">
      <h3 id="document-review-title" className="font-semibold">{t('Review notes')}</h3>
      {!generalArchived && <div className="grid gap-2 border-b border-border pb-3">
        <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={saving}
          onClick={() => openEditor({ general: true }, review.general)}>{t('General notes')}</Button>
        {review.general && <>
          <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{review.general}</p>
          <Button type="button" variant="ghost" size="sm" className="justify-self-start" disabled={saving}
            onClick={() => save({ generalArchivedAt: new Date().toISOString() })}>{t('Archive note')}</Button>
        </>}
      </div>}
      {!editor && error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{t(notice)}</p>}
      {!active.length && (!review.general || generalArchived) && <p className="text-sm text-muted-foreground">{t('No open notes.')}</p>}
      {atLimit && <p className="text-sm text-muted-foreground">{t('This document has reached the comment limit.')}</p>}
      {active.length > 0 && <ul aria-label={t('Open notes')} className="grid gap-2">{active.map(renderNote)}</ul>}
      {archiveCount > 0 && <>
        <Button type="button" variant="ghost" size="sm" className="justify-self-start"
          aria-expanded={showArchived} onClick={() => setShowArchived(current => !current)}>
          <Archive size={14} /> {t('Archived notes')} ({archiveCount})
        </Button>
        {showArchived && <ul aria-label={t('Archived notes')} className="grid gap-2">
          {generalArchived && <li className="rounded-md border border-border p-3 text-sm [overflow-wrap:anywhere]">
            <p className="font-medium">{t('General notes')}</p>
            <p className="mt-1 whitespace-pre-wrap">{review.general}</p>
            <Button type="button" variant="ghost" size="sm" className="mt-2" disabled={saving}
              onClick={() => save({ generalArchivedAt: null })}>{t('Reopen note')}</Button>
          </li>}
          {archived.map(renderNote)}
        </ul>}
      </>}
    </section>
  </div>
}
