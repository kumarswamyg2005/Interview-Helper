import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { defaults, settingsPatch, settingsSchema, type Settings } from '../shared/settings'

const boundsSchema = z.strictObject({
  x: z.number().int(), y: z.number().int(),
  width: z.number().int().min(300).max(8000), height: z.number().int().min(240).max(8000),
})
export type WindowBounds = z.infer<typeof boundsSchema>

const fileSchema = z.strictObject({ settings: settingsPatch, bounds: boundsSchema.optional() })

export function createSettingsStore(path: string) {
  let settings = defaults
  let bounds: WindowBounds | undefined
  try {
    const stored = fileSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
    settings = settingsSchema.parse({ ...defaults, ...stored.settings })
    bounds = stored.bounds
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Could not read saved settings; using defaults.')
  }

  function save(nextSettings: Settings, nextBounds: WindowBounds | undefined): void {
    const tempPath = path + '.tmp'
    writeFileSync(tempPath, JSON.stringify({ settings: nextSettings, bounds: nextBounds }, null, 2), { mode: 0o600 })
    renameSync(tempPath, path)
    settings = nextSettings
    bounds = nextBounds
  }

  return {
    get: () => settings,
    getBounds: () => bounds,
    update(patch: Partial<Settings>): Settings {
      const next = settingsSchema.parse({ ...settings, ...patch })
      save(next, bounds)
      return next
    },
    setBounds(nextBounds: WindowBounds): void {
      const next = boundsSchema.safeParse(nextBounds)
      if (next.success) save(settings, next.data)
    },
  }
}
