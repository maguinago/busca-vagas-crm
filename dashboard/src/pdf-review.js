import { AnnotationMode, getDocument, GlobalWorkerOptions, TextLayer } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export function openReviewPdf(url) {
  return getDocument({ url, isEvalSupported: false })
}

export function renderReviewPage(page, canvas, layer, width) {
  const scale = width / page.getViewport({ scale: 1 }).width
  const viewport = page.getViewport({ scale })
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.ceil(viewport.width * pixelRatio)
  canvas.height = Math.ceil(viewport.height * pixelRatio)
  canvas.style.width = viewport.width + 'px'
  canvas.style.height = viewport.height + 'px'
  layer.style.setProperty('--total-scale-factor', scale * viewport.userUnit)
  layer.replaceChildren()

  const text = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport })
  const drawing = page.render({
    canvas, viewport, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
    annotationMode: AnnotationMode.DISABLE,
  })
  return {
    ready: Promise.all([drawing.promise, text.render()]),
    cancel() {
      drawing.cancel()
      text.cancel()
    },
  }
}
