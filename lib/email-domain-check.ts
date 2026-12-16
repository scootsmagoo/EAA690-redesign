import { resolveMx } from 'node:dns/promises'

/**
 * Server-side check that an email address's domain can receive mail at all.
 *
 * Catches typos that are still valid-looking addresses, e.g. "midspring.com" for
 * "mindspring.com": that domain exists (it's a parked web page) but has no mail
 * servers, so the confirmation email would vanish and the member ends up making a
 * second account. Real providers always publish MX records.
 *
 * Fails open: a DNS timeout or server error never blocks a signup. Only a definite
 * "this domain has no mail servers" answer does.
 */
export type EmailDomainCheck = 'ok' | 'no-mail' | 'unknown'

type MxRecord = { exchange: string; priority: number }
export type MxResolver = (domain: string) => Promise<MxRecord[]>

const LOOKUP_TIMEOUT_MS = 3000

/** DNS answers meaning the domain definitely has no mail servers. */
const NO_MAIL_CODES = new Set(['ENOTFOUND', 'ENODATA'])

export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf('@')
  if (at < 1 || at === email.length - 1) return null
  return email.slice(at + 1).trim().toLowerCase().replace(/\.$/, '') || null
}

export async function checkEmailDomain(
  email: string,
  resolver: MxResolver = resolveMx
): Promise<EmailDomainCheck> {
  const domain = emailDomain(email)
  if (!domain) return 'unknown'
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const records = await Promise.race([
      resolver(domain),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('MX lookup timed out'), { code: 'ETIMEOUT' })), LOOKUP_TIMEOUT_MS)
      }),
    ])
    // RFC 7505 "null MX" (a single record pointing at ".") means "this domain accepts no mail".
    const usable = records.filter((r) => r.exchange && r.exchange !== '.')
    return usable.length > 0 ? 'ok' : 'no-mail'
  } catch (err) {
    const code = (err as { code?: string })?.code
    if (code && NO_MAIL_CODES.has(code)) return 'no-mail'
    console.warn('email-domain-check: MX lookup inconclusive', { domain, code })
    return 'unknown'
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function noMailServerMessage(email: string): string {
  const domain = emailDomain(email) ?? 'that domain'
  return `We couldn't find a mail server for "${domain}", so we couldn't send you a confirmation email. Please check the spelling of your email address.`
}
