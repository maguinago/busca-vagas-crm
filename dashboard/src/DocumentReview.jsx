import { useContext, useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { LocaleContext } from './language'

const emptyReview = { version: null, general: '', comments: [] }
const emptyComment = { id: '', anchor: '', text: '', page: null }

export function DocumentPreview({ file, reviewText = false, onQuote }) {
  const { t } = useContext(LocaleContext)
  const [pages, setPages] = useState(null)
  const [failed, setFailed] = useState(false)
  const textView = useRef(null)
  const plainText = /\.(?:md|txt)$/i.test(file.name)
  const loadText = plainText || reviewText

  useEffect(() => {
    if (!loadText || pages || failed) return
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const response = await fetch(file.url, { signal })
      if (!response.ok) throw new Error()
      if (plainText) {
        if (!response.headers.get('content-type')?.startsWith('text/')) throw new Error()
        return [await response.text()]
      }
      const { readPdfText } = await import('./document-text')
      return readPdfText(await response.arrayBuffer())
    }
    load().then(result => { if (!signal.aborted) setPages(result) })
      .catch(() => { if (!signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [file.url, plainText, loadText, pages, failed])

  function captureSelection() {
    const selection = window.getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    const element = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer : range.startContainer.parentElement
    const page = element?.closest('[data-review-page]')
    if (!textView.current?.contains(page) || !page.contains(range.endContainer)) return
    const anchor = selection.toString().replace(/\s+/g, ' ').trim().slice(0, 500)
    if (!anchor) return
    return { anchor, page: plainText ? null : Number(page.dataset.reviewPage) }
  }

  if (!loadText) return <iframe src={file.url} title={t(file.label)} className="preview-frame" />
  return <div className="min-w-0">
    {onQuote && <>
      <p className="mb-2 text-xs text-muted-foreground">{t('Select a passage to attach it to a comment.')}</p>
      <Button type="button" size="sm" variant="outline" className="mb-2"
        onPointerDown={event => event.preventDefault()}
        onClick={() => onQuote(captureSelection())} disabled={!pages?.some(page => page.trim())}>
        {t('Comment on selected text')}
      </Button>
    </>}
    <div ref={textView} className="preview-text" aria-label={t(file.label)} tabIndex={0}>
      {failed ? t('Unable to load document.') : !pages ? t('Loading document…')
        : !pages.some(page => page.trim()) ? t('No selectable text. Enter a section name to comment.')
        : pages.map((text, index) => <section key={index} data-review-page={index + 1} className="mb-4 last:mb-0">
          {!plainText && <h4 className="mb-2 text-xs font-semibold text-muted-foreground">{t('Page')} {index + 1}</h4>}
          <p className="select-text whitespace-pre-wrap">{text}</p>
        </section>)}
    </div>
  </div>
}

export function DocumentReview({ file, onSave }) {
  const { t } = useContext(LocaleContext)
  const [review, setReview] = useState(file.review || emptyReview)
  const [general, setGeneral] = useState(review.general)
  const [comment, setComment] = useState(emptyComment)
  const [reviewText, setReviewText] = useState(!/\.pdf$/i.test(file.name))
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const commentInput = useRef(null)
  const pdf = /\.pdf$/i.test(file.name)
  const editing = Boolean(comment.id)
  const dirty = general !== review.general

  function selectQuote(quote) {
    if (!quote) {
      setError('Select text in the document first.')
      return
    }
    setError('')
    setComment(current => ({ ...current, ...quote }))
    commentInput.current?.focus()
  }

  async function save(comments, clearComment = false) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await onSave({ version: review.version, general, comments })
      setReview(saved)
      setGeneral(saved.general)
      if (clearComment) setComment(emptyComment)
      setNotice('Review notes saved.')
    } catch (error) {
      setError(error.message)
    } finally {
      setSaving(false)
    }
  }

  function saveComment(event) {
    event.preventDefault()
    const entry = { ...comment, id: comment.id || crypto.randomUUID(), anchor: comment.anchor.trim(), text: comment.text.trim() }
    if (!entry.anchor || !entry.text) return
    save(editing ? review.comments.map(item => item.id === entry.id ? entry : item) : [...review.comments, entry], true)
  }

  return <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap gap-2">
        {pdf && <Button type="button" size="sm" variant="outline" onClick={() => setReviewText(current => !current)}>
          {t(reviewText ? 'View original PDF' : 'View selectable text')}
        </Button>}
        <Button asChild variant="outline" size="sm"><a href={file.url} target="_blank" rel="noreferrer">
          <ExternalLink size={14} /> {t('Open in new tab')}
        </a></Button>
      </div>
      <DocumentPreview file={file} reviewText={reviewText && pdf} onQuote={reviewText ? selectQuote : undefined} />
    </div>
    <section className="grid min-w-0 content-start gap-4" aria-labelledby="document-review-title">
      <h3 id="document-review-title" className="font-semibold">{t('Review notes')}</h3>
      <div className="grid gap-2">
        <Label htmlFor="document-general-note">{t('General notes')}</Label>
        <Textarea id="document-general-note" rows={3} value={general} maxLength={6000} disabled={saving}
          onChange={event => setGeneral(event.target.value)} />
        <Button type="button" size="sm" className="justify-self-start" disabled={saving || !dirty}
          onClick={() => save(review.comments)}>{t('Save general notes')}</Button>
      </div>
      <form onSubmit={saveComment} className="grid gap-2 border-t border-border pt-4">
        <Label htmlFor="document-section">{t('Section or passage')}</Label>
        <Input id="document-section" value={comment.anchor} maxLength={500} required disabled={saving}
          placeholder={t('Example: Professional experience')}
          onChange={event => setComment({ ...comment, anchor: event.target.value, page: null })} />
        {comment.page && <p className="text-xs text-muted-foreground">{t('Page')} {comment.page}</p>}
        <Label htmlFor="document-comment">{t('Comment')}</Label>
        <Textarea id="document-comment" ref={commentInput} rows={3} value={comment.text} maxLength={1200}
          required disabled={saving} onChange={event => setComment({ ...comment, text: event.target.value })} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={saving || (!editing && review.comments.length >= 24)}>
            {t(editing ? 'Save comment' : 'Add comment')}
          </Button>
          {editing && <Button type="button" size="sm" variant="outline" onClick={() => setComment(emptyComment)} disabled={saving}>{t('Cancel')}</Button>}
        </div>
        {review.comments.length >= 24 && <p className="text-xs text-muted-foreground">{t('This document has reached the comment limit.')}</p>}
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{t(error)}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{t(notice)}</p>}
      {review.comments.length > 0 && <ul className="grid gap-2">
        {review.comments.map(item => <li key={item.id} className="rounded-md border border-border p-3 text-sm [overflow-wrap:anywhere]">
          <p className="font-medium">{item.anchor}{item.page && <small> · {t('Page')} {item.page}</small>}</p>
          <p className="mt-1 whitespace-pre-wrap">{item.text}</p>
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => {
              setComment(item)
              commentInput.current?.focus()
            }}>{t('Edit comment')}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={saving}
              onClick={() => save(review.comments.filter(entry => entry.id !== item.id), comment.id === item.id)}>{t('Remove comment')}</Button>
          </div>
        </li>)}
      </ul>}
    </section>
  </div>
}
