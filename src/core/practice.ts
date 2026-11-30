import { z } from 'zod'

const feedback = z.array(z.string().trim().min(1).max(1000)).max(10)
export const practiceScoreSchema = z.strictObject({
  score: z.number().min(1).max(10),
  strengths: feedback,
  improvements: feedback,
  betterAnswer: z.string().trim().min(1).max(6000),
})
export type PracticeScore = z.infer<typeof practiceScoreSchema>

export function parsePracticeScore(text: string): PracticeScore {
  if (text.length > 24_000) throw new Error('Practice feedback is too long')
  const trimmed = text.trim()
  const candidate = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1] ?? trimmed
  let parsed: unknown
  try {
    parsed = JSON.parse(candidate)
  } catch {
    throw new Error('Practice feedback was not valid JSON')
  }
  const result = practiceScoreSchema.safeParse(parsed)
  if (!result.success) throw new Error('Practice feedback did not match the expected format')
  return result.data
}
