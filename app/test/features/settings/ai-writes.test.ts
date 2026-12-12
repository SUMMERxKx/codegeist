import { describe, expect, test } from 'vitest'
import { aiWritesGate } from '../../../src/features/ai/ai-writes-gate'
import {
  chooseAiWrites,
  readAiWrites,
  readAiWritesChoice,
} from '../../../src/features/settings/ai-writes'
import { fakeSettings } from '../../fakes/fake-settings'

describe('whether AI may help prepare handovers', () => {
  test('is off until a Jira admin turns it on', async () => {
    await expect(readAiWrites(fakeSettings())).resolves.toEqual({ allowed: false })
  })

  test('is on only when the stored value is exactly true', async () => {
    const settings = fakeSettings()

    settings.state['setting:ai-writes'] = 'true'
    await expect(readAiWrites(settings)).resolves.toEqual({ allowed: false })
    settings.state['setting:ai-writes'] = 1
    await expect(readAiWrites(settings)).resolves.toEqual({ allowed: false })
  })

  test('a choice is saved and read back, on and then off', async () => {
    const settings = fakeSettings()

    await expect(chooseAiWrites(settings, { allowed: true })).resolves.toEqual({ allowed: true })
    await expect(readAiWrites(settings)).resolves.toEqual({ allowed: true })
    await chooseAiWrites(settings, { allowed: false })
    await expect(readAiWrites(settings)).resolves.toEqual({ allowed: false })
  })

  test.each([
    [{ allowed: 'true' }, { allowed: true }],
    [{ allowed: 'false' }, { allowed: false }],
  ])('the screen’s choice %j is read as %j', (payload, choice) => {
    expect(readAiWritesChoice(payload)).toEqual(choice)
  })

  test.each([undefined, null, {}, { allowed: true }, { allowed: 'yes' }])(
    'a choice of %j is refused',
    (payload) => {
      expect(() => readAiWritesChoice(payload)).toThrow('INVALID_INPUT')
    },
  )

  test('the gate stays shut while it is off, and opens once it is on', async () => {
    const settings = fakeSettings()
    const gate = aiWritesGate(settings)

    await expect(gate()).rejects.toThrow('AI_WRITES_OFF')
    await chooseAiWrites(settings, { allowed: true })
    await expect(gate()).resolves.toBeUndefined()
  })
})
