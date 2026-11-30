import { desktopCapturer, screen, type BrowserWindow } from 'electron'
import { dirname, join } from 'node:path'
import { createWorker } from 'tesseract.js'
import type { createPipeline } from './pipeline'
import type { createSettingsStore } from './settings'

export function createScreenshotTool(
  pipeline: ReturnType<typeof createPipeline>,
  store: ReturnType<typeof createSettingsStore>,
  getWindow: () => BrowserWindow | undefined,
  reportError: (message: string) => void,
) {
  let busy = false
  return async (): Promise<boolean> => {
    if (busy) return false
    busy = true
    try {
      const strategy = store.get().visionStrategy
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      const overlay = getWindow()
      const hideOverlay = overlay?.isVisible() === true
      let source: Electron.DesktopCapturerSource | undefined
      try {
        if (hideOverlay) {
          overlay?.hide()
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: {
            width: Math.round(display.size.width * display.scaleFactor),
            height: Math.round(display.size.height * display.scaleFactor),
          },
        })
        source = sources.find(item => item.display_id === String(display.id)) ?? sources[0]
      } finally {
        if (hideOverlay && overlay && !overlay.isDestroyed()) overlay.showInactive()
      }
      if (!source || source.thumbnail.isEmpty()) {
        reportError('Could not capture a screenshot. Check OS screen recording permissions.')
        return false
      }
      const question = 'Solve the problem in the screenshot. State the approach, code, and time and space complexity.'
      if (strategy === 'gemini') {
        return await pipeline.ask(question, { mode: 'technical', imageUrl: source.thumbnail.toDataURL() })
      }
      const langPath = join(dirname(require.resolve('@tesseract.js-data/eng')), '4.0.0')
      const worker = await createWorker('eng', 1, { langPath, cacheMethod: 'none', errorHandler: () => {} })
      try {
        const { data } = await worker.recognize(source.thumbnail.toPNG())
        const text = data.text.trim()
        if (!text) {
          reportError('No text was recognized. Try a sharper screenshot or Gemini vision.')
          return false
        }
        return await pipeline.ask(question, { mode: 'technical', ocr: text.slice(0, 12_000) })
      } finally {
        await worker.terminate()
      }
    } catch {
      reportError('Screenshot analysis failed. Check screen permissions and the selected vision strategy.')
      return false
    } finally {
      busy = false
    }
  }
}
