import { afterEach, describe, expect, it, vi } from 'vitest'
import { editDistance, suggestEmail } from '@/lib/email-suggest'
import { checkEmailDomain, emailDomain, noMailServerMessage } from '@/lib/email-domain-check'

describe('suggestEmail', () => {
  it.each([
    ['pilot@midspring.com', 'pilot@mindspring.com'],
    ['pilot@gmial.com', 'pilot@gmail.com'],
    ['pilot@gmail.con', 'pilot@gmail.com'],
    ['pilot@gmail.co', 'pilot@gmail.com'],
    ['pilot@yahooo.com', 'pilot@yahoo.com'],
    ['pilot@hotmial.com', 'pilot@hotmail.com'],
    ['pilot@bellsouht.net', 'pilot@bellsouth.net'],
    ['Pilot.Name@Comcast.nte', 'Pilot.Name@comcast.net'],
  ])('suggests a fix for %s', (typed, expected) => {
    expect(suggestEmail(typed)).toBe(expected)
  })

  it.each([
    'pilot@gmail.com',
    'pilot@mindspring.com',
    'pilot@acme.com',
    'pilot@eaa690.org',
    'pilot@company.com',
    'pilot@gmail',
    'not-an-email',
    '@gmail.com',
    '',
  ])('leaves %s alone', (typed) => {
    expect(suggestEmail(typed)).toBeNull()
  })
})

describe('editDistance', () => {
  it('counts a swapped pair of letters as one edit', () => {
    expect(editDistance('gmial', 'gmail')).toBe(1)
    expect(editDistance('midspring', 'mindspring')).toBe(1)
    expect(editDistance('abc', 'abc')).toBe(0)
  })
})

describe('checkEmailDomain', () => {
  afterEach(() => vi.restoreAllMocks())

  const dnsError = (code: string) => Object.assign(new Error(code), { code })

  it('accepts a domain with mail servers', async () => {
    const resolver = vi.fn().mockResolvedValue([{ exchange: 'mx01.example.net', priority: 5 }])
    expect(await checkEmailDomain('pilot@Mindspring.com', resolver)).toBe('ok')
    expect(resolver).toHaveBeenCalledWith('mindspring.com')
  })

  it('rejects a domain that exists but has no mail servers', async () => {
    const resolver = vi.fn().mockRejectedValue(dnsError('ENODATA'))
    expect(await checkEmailDomain('pilot@midspring.com', resolver)).toBe('no-mail')
  })

  it('rejects a domain that does not exist', async () => {
    const resolver = vi.fn().mockRejectedValue(dnsError('ENOTFOUND'))
    expect(await checkEmailDomain('pilot@gmail.con', resolver)).toBe('no-mail')
  })

  it('rejects a "null MX" domain that declares it accepts no mail', async () => {
    const resolver = vi.fn().mockResolvedValue([{ exchange: '.', priority: 0 }])
    expect(await checkEmailDomain('pilot@example.com', resolver)).toBe('no-mail')
  })

  it('lets the signup through when DNS itself fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const code of ['ETIMEOUT', 'ESERVFAIL', 'ECONNREFUSED']) {
      const resolver = vi.fn().mockRejectedValue(dnsError(code))
      expect(await checkEmailDomain('pilot@example.com', resolver)).toBe('unknown')
    }
  })

  it('gives up after a few seconds rather than hanging the signup', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const pending = checkEmailDomain('pilot@example.com', () => new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(3000)
    expect(await pending).toBe('unknown')
    vi.useRealTimers()
  })
})

describe('emailDomain / noMailServerMessage', () => {
  it('extracts the lowercased domain', () => {
    expect(emailDomain('Pilot@MidSpring.COM')).toBe('midspring.com')
    expect(emailDomain('no-at-sign')).toBeNull()
  })

  it('names the domain in the error', () => {
    expect(noMailServerMessage('pilot@midspring.com')).toContain('"midspring.com"')
  })
})
