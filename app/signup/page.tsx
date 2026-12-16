'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import PasswordField from '@/components/PasswordField'
import { signUp } from '@/lib/better-auth-client'
import { authErrorMessage } from '@/lib/auth-error-message'
import { suggestEmail } from '@/lib/email-suggest'

export default function SignupPage() {
  const router = useRouter()
  
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  // Only suggest a fix once they've left the field, not while they're still typing.
  const [emailTouched, setEmailTouched] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const emailSuggestion = emailTouched ? suggestEmail(email) : null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    // Client-side validation
    if (password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long')
      return
    }

    setIsLoading(true)

    try {
      const result = await signUp.email({
        email,
        password,
        name,
        // Where the link in the confirmation email lands after verifying.
        callbackURL: '/members',
      })

      if ('error' in result && result.error) {
        setError(authErrorMessage(result.error, 'Failed to create account'))
      } else {
        router.push(
          '/sign-in?message=' +
            encodeURIComponent(
              'Account created. Check your email for a link to confirm your address. If it matches the chapter membership roster, member access turns on as soon as you confirm; otherwise an admin will review your request.'
            )
        )
      }
    } catch (err) {
      setError('An error occurred. Please try again.')
      console.error('Signup error:', err)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-eaa-blue">
            Request member account access
          </h2>
          <p className="mt-3 text-center text-sm text-gray-600">
            Website accounts are limited to current EAA 690 members. Use the email address the chapter
            has on file for you: once you confirm it, member access turns on automatically. Otherwise an
            admin will review your request.
          </p>
          <div className="mt-6 flex rounded-lg border border-gray-200 overflow-hidden">
            <Link
              href="/sign-in"
              className="flex-1 py-2 px-4 text-sm font-semibold text-center bg-white text-eaa-blue hover:bg-gray-50 transition-colors"
            >
              Login
            </Link>
            <span className="flex-1 py-2 px-4 text-sm font-semibold text-center bg-eaa-blue text-white">
              Register
            </span>
          </div>
        </div>
        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="rounded-md bg-red-50 p-4" role="alert" aria-live="assertive">
              <div className="text-sm text-red-800">{error}</div>
            </div>
          )}
          <div className="space-y-4">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700">
                Full Name
              </label>
              <input
                id="name"
                name="name"
                type="text"
                required
                className="mt-1 appearance-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-md focus:outline-hidden focus:ring-eaa-blue focus:border-eaa-blue sm:text-sm"
                placeholder="John Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className="mt-1 appearance-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-md focus:outline-hidden focus:ring-eaa-blue focus:border-eaa-blue sm:text-sm"
                placeholder="email@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setEmailTouched(true)}
                aria-describedby="email-suggestion"
              />
              <div id="email-suggestion" aria-live="polite">
                {emailSuggestion && (
                  <p className="mt-2 text-sm text-amber-900">
                    Did you mean{' '}
                    <button
                      type="button"
                      onClick={() => setEmail(emailSuggestion)}
                      className="font-semibold underline hover:text-eaa-blue"
                    >
                      {emailSuggestion}
                    </button>
                    ?
                  </p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Password
              </label>
              <PasswordField
                id="password"
                name="password"
                autoComplete="new-password"
                required
                placeholder="At least 8 characters"
                value={password}
                onChange={setPassword}
                className="mt-1 appearance-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-md focus:outline-hidden focus:ring-eaa-blue focus:border-eaa-blue sm:text-sm"
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700">
                Confirm Password
              </label>
              <PasswordField
                id="confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                required
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                className="mt-1 appearance-none relative block w-full px-3 py-2 border border-gray-300 placeholder-gray-500 text-gray-900 rounded-md focus:outline-hidden focus:ring-eaa-blue focus:border-eaa-blue sm:text-sm"
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={isLoading}
              aria-busy={isLoading}
              className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-eaa-blue hover:bg-eaa-light-blue focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-eaa-blue disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Creating account…' : 'Create account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

