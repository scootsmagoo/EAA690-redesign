/**
 * "Did you mean …?" suggestions for mistyped email domains (gmial.com → gmail.com,
 * midspring.com → mindspring.com). Runs in the browser as a hint only: it never
 * blocks submitting, since plenty of real addresses use domains not on this list.
 * The server separately rejects domains with no mail servers (lib/email-domain-check.ts).
 */

/** Providers chapter members commonly use, including older ISP addresses. */
export const COMMON_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'rocketmail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'comcast.net',
  'att.net',
  'sbcglobal.net',
  'bellsouth.net',
  'charter.net',
  'verizon.net',
  'cox.net',
  'windstream.net',
  'earthlink.net',
  'mindspring.com',
  'protonmail.com',
  'proton.me',
] as const

/** Edit distance counting a swap of two neighbouring letters as one edit. */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  )
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

/**
 * Returns the corrected address when the domain is one or two typos away from a
 * common provider, otherwise null. Short domains only allow one typo, so small
 * real domains (acme.com) aren't "corrected" to a provider (me.com).
 */
export function suggestEmail(email: string): string | null {
  const trimmed = email.trim()
  const at = trimmed.lastIndexOf('@')
  if (at < 1 || at === trimmed.length - 1) return null
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1).toLowerCase()
  if (!domain.includes('.') || (COMMON_EMAIL_DOMAINS as readonly string[]).includes(domain)) return null

  const maxDistance = domain.length >= 10 ? 2 : 1
  let best: { domain: string; distance: number } | null = null
  for (const candidate of COMMON_EMAIL_DOMAINS) {
    const distance = editDistance(domain, candidate)
    if (distance <= maxDistance && (!best || distance < best.distance)) {
      best = { domain: candidate, distance }
    }
  }
  return best ? `${local}@${best.domain}` : null
}
