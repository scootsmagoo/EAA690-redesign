import { describe, expect, it } from 'vitest'
import { AUTH_UNAVAILABLE_MESSAGE, authErrorMessage, isCredentialRejection } from '@/lib/auth-error-message'

describe('authErrorMessage', () => {
  it('blames the server, not the password, on 5xx', () => {
    expect(authErrorMessage({ status: 500 }, 'Invalid email or password')).toBe(AUTH_UNAVAILABLE_MESSAGE)
    expect(authErrorMessage({ status: 503, message: 'x' }, 'fallback')).toBe(AUTH_UNAVAILABLE_MESSAGE)
  })

  it('uses the server message for 4xx rejections', () => {
    expect(authErrorMessage({ status: 401, message: 'Invalid email or password' }, 'fallback')).toBe(
      'Invalid email or password'
    )
  })

  it('falls back when there is no message', () => {
    expect(authErrorMessage({ status: 401 }, 'Invalid email or password')).toBe('Invalid email or password')
    expect(authErrorMessage(undefined, 'fallback')).toBe('fallback')
  })
})

describe('isCredentialRejection', () => {
  it('is true for a wrong email/password', () => {
    expect(isCredentialRejection({ status: 401 })).toBe(true)
    expect(isCredentialRejection({ code: 'INVALID_EMAIL_OR_PASSWORD' })).toBe(true)
  })

  it('is false for outages, rate limits and unverified email', () => {
    expect(isCredentialRejection({ status: 500 })).toBe(false)
    expect(isCredentialRejection({ status: 0 })).toBe(false)
    expect(isCredentialRejection({ status: 429 })).toBe(false)
    expect(isCredentialRejection({ status: 403, code: 'EMAIL_NOT_VERIFIED' })).toBe(false)
    expect(isCredentialRejection(undefined)).toBe(false)
  })
})
