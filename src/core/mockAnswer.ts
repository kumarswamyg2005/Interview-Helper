import { answerStyles, getSystemPrompt, interviewModes, type InterviewMode } from '../prompts'
import type { ChatMessage } from './types'

const lookup = interviewModes.flatMap(mode => answerStyles.map(style => ({
  prompt: getSystemPrompt(mode, style), mode, style,
})))

const sampleCode = [
  '```js',
  'function hasDuplicate(values) {',
  '  const seen = new Set()',
  '  for (const value of values) {',
  '    if (seen.has(value)) return true',
  '    seen.add(value)',
  '  }',
  '  return false',
  '}',
  '```',
].join('\n')

const answers: Record<InterviewMode, { bullets: string; spoken: string }> = {
  behavioral: {
    bullets: '- **Situation:** A release was held up by flaky tests.\n- **Task:** I needed to identify which failures were real regressions.\n- **Action:** I isolated the flaky tests and fixed their shared state.\n- **Result:** The team could trust the release checks again.',
    spoken: 'On a release that was held up by flaky tests, my job was to separate real regressions from false alarms. I isolated the unstable tests and found that they were sharing state, so I changed them to run independently. Once the tests were reliable again, the team could trust the release checks.',
  },
  technical: {
    bullets: `- **Approach:** To find duplicates, track values in a set and stop at the first repeat. An empty array has no duplicates.\n\n${sampleCode}\n\n- **Complexity:** O(n) time and O(n) space.`,
    spoken: `I’d use a set to track the values I’ve already seen. As soon as I see a value twice, I can return true; if I finish the loop, including for an empty array, there are no duplicates. Here’s how I’d write it:\n\n${sampleCode}\n\nI visit each value at most once, so I’d expect O(n) time and use O(n) extra space.`,
  },
  'system-design': {
    bullets: '- **Requirements:** Confirm expected traffic and what delivery guarantees are needed.\n- **Design:** Put a queue between the API and workers; store job status in a database.\n- **Scaling and trade-offs:** Scale workers with queue depth, and use idempotency keys to make retries safe.',
    spoken: 'I’d first ask how much traffic we expect and whether it is acceptable to deliver a job more than once. I’d put a queue between the API and the workers and store job status in a database. Then I could scale workers with queue depth. I’d use idempotency keys so that retrying a job does not repeat its side effects.',
  },
  general: {
    bullets: '- Define what reliability means for the system and measure the baseline.\n- Add timeouts, bounded retries, and a fallback where it helps.\n- Simulate an outage and compare the result to the baseline.',
    spoken: 'I’d start by defining what reliability means for this system and measuring where we are today. Then I’d tackle the most common failures with timeouts and bounded retries. I’d test a dependency outage to see whether the service recovers faster than it did before.',
  },
}

export function getMockAnswer(messages: readonly ChatMessage[]): string {
  const content = messages.find(message => message.role === 'system')?.content
  const selection = typeof content === 'string'
    ? lookup.find(({ prompt }) => content === prompt || content.startsWith(prompt + '\n\n'))
    : undefined
  const answer = answers[selection?.mode ?? 'general']
  return selection?.style === 'spoken' ? answer.spoken : answer.bullets
}
