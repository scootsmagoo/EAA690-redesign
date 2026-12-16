import { betterAuth } from "better-auth"
import { admin } from "better-auth/plugins"
import { APIError, createAuthMiddleware } from "better-auth/api"
import type { Pool } from "pg"
import { getPgPool } from "./pg-pool"
import { getEffectiveDatabaseUrl, isPostgresUrl, resolveSqliteFilePath } from "./db-resolver"
import { getSiteBaseURL } from "./site-url"
import { sendPasswordResetEmail } from "./password-reset-email"
import { sendVerificationEmail } from "./verification-email"
import { ensureUserApprovalSchema } from "./account-approval-db"
import { ensureMemberRosterSchema } from "./member-roster-db"
import { autoApproveFromRoster } from "./roster-auto-approval"
import { ensureStripeCustomerIdColumn } from "./stripe-customer-db"
import { relaxAccountIssuerColumn } from "./account-issuer-migration"
import { checkEmailDomain, noMailServerMessage } from "./email-domain-check"

// Postgres: shared process-wide pool (see lib/pg-pool.ts)
function getPool(): Pool | null {
  const url = getEffectiveDatabaseUrl()
  if (!url || !isPostgresUrl(url)) return null
  try {
    return getPgPool()
  } catch (error) {
    console.error("Failed to create database pool:", {
      message: error instanceof Error ? error.message : "Unknown error",
    })
    return null
  }
}

// Lazy SQLite — require() only when needed so Vercel (Postgres-only) never loads the native addon.
let _sqlite: import("better-sqlite3").Database | null = null

function getSqlite(): import("better-sqlite3").Database | null {
  if (_sqlite) return _sqlite

  const url = getEffectiveDatabaseUrl()
  if (!url || isPostgresUrl(url)) return null

  try {
    const Database = require("better-sqlite3") as typeof import("better-sqlite3")
    const filePath = resolveSqliteFilePath(url)
    console.log("Opening SQLite for Better Auth:", { path: filePath })
    _sqlite = new Database(filePath)
    return _sqlite
  } catch (error) {
    console.error("Failed to open SQLite database:", error)
    return null
  }
}

function getAuthDatabase(): Pool | import("better-sqlite3").Database | undefined {
  const url = getEffectiveDatabaseUrl()
  if (!url) {
    console.warn(
      "DATABASE_URL is not set (production). Better Auth will run without a database."
    )
    return undefined
  }
  if (isPostgresUrl(url)) {
    return getPool() || undefined
  }
  return getSqlite() || undefined
}

/**
 * Development-only fallback when `BETTER_AUTH_SECRET` is unset.
 * Better Auth requires the secret to be at least 32 characters (the old
 * `dev-secret-change-in-production` string was too short and broke login).
 */
export const DEV_SECRET_FALLBACK =
  "eaa690-local-development-only-not-for-production-use"

function getSecret(): string {
  const fromEnv = process.env.BETTER_AUTH_SECRET?.trim()
  if (fromEnv) {
    if (fromEnv.length < 32) {
      throw new Error(
        "Invalid BETTER_AUTH_SECRET: must be at least 32 characters long for adequate security. " +
          "Generate one with `npx @better-auth/cli secret` or `openssl rand -base64 32`."
      )
    }
    return fromEnv
  }

  if (process.env.NODE_ENV === "development") {
    console.warn(
      "⚠️  BETTER_AUTH_SECRET not set. Using DEV_SECRET_FALLBACK for development only."
    )
  }

  return DEV_SECRET_FALLBACK
}

/**
 * Lazy singleton — must be created at request time (not at module load).
 * During `next build` / static analysis, `DATABASE_URL` is often unset; initializing
 * `betterAuth` at import time would bind `database: undefined` forever on Vercel.
 */
let _auth: ReturnType<typeof betterAuth> | null = null

/**
 * Production origins — shared with the CORS allowlist in app/api/auth/[...all]/route.ts.
 * `new.eaa690.org` is the member-preview address used until the main domain moves
 * over; it can be dropped after launch.
 */
export const PRODUCTION_TRUSTED_ORIGINS = [
  "https://eaa690.org",
  "https://www.eaa690.org",
  "https://new.eaa690.org",
  "https://eaa-960-redesign.vercel.app",
] as const

function isLanHttpOrigin(origin: string): boolean {
  try {
    const u = new URL(origin)
    if (u.protocol !== "http:" && u.protocol !== "https:") return false
    if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return true
    const p = u.hostname.split(".")
    if (p.length === 4 && p[0] === "192" && p[1] === "168") return true
    if (p.length === 4 && p[0] === "10") return true
    if (p.length === 4 && p[0] === "172" && Number(p[1]) >= 16 && Number(p[1]) <= 31) return true
    return false
  } catch {
    return false
  }
}

export function getAuth(): NonNullable<typeof _auth> {
  if (!_auth) {
    _auth = betterAuth({
      database: getAuthDatabase(),
      baseURL: getSiteBaseURL(),
      basePath: "/api/auth",
      secret: getSecret(),
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: false,
        /**
         * Triggered by `authClient.requestPasswordReset({ email, redirectTo })`. Better Auth has
         * already generated the one-time token and built `url` to point at our `/reset-password`
         * page; we just hand it to Resend. We log+swallow delivery errors so we never leak whether
         * the email exists in our DB (Better Auth itself always returns success to the client for
         * the same enumeration-resistance reason — see request-password-reset.mjs).
         */
        sendResetPassword: async ({ user, url }) => {
          try {
            await sendPasswordResetEmail({
              to: user.email,
              name: (user as { name?: string | null }).name ?? null,
              resetUrl: url,
            })
          } catch (err) {
            console.error("sendResetPassword failed:", {
              email: user.email,
              error: err instanceof Error ? err.message : String(err),
            })
          }
        },
        resetPasswordTokenExpiresIn: 60 * 60,
        /**
         * OWASP A07 (Auth Failures): kill every active session for the user the moment their
         * password is reset. Without this, a stolen session cookie survives a "reset my password"
         * action — defeating the whole point of the reset for the lost-device / phished scenario.
         */
        revokeSessionsOnPasswordReset: true,
      },
      /**
       * Verification is optional for signing in (requireEmailVerification stays false), but it's
       * what unlocks automatic approval: once a member proves they own an address that's on the
       * chapter roster, their account is approved without waiting for an admin. Delivery errors
       * are logged and swallowed so a mail outage never blocks sign-up; the member can resend
       * from the "pending approval" screen, and admins can still approve by hand.
       */
      emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: true,
        expiresIn: 60 * 60 * 24,
        sendVerificationEmail: async ({ user, url }) => {
          try {
            await sendVerificationEmail({
              to: user.email,
              name: (user as { name?: string | null }).name ?? null,
              verifyUrl: url,
            })
          } catch (err) {
            console.error("sendVerificationEmail failed:", {
              email: user.email,
              error: err instanceof Error ? err.message : String(err),
            })
          }
        },
        afterEmailVerification: async (user) => {
          try {
            await autoApproveFromRoster(String(user.id))
          } catch (err) {
            // The account simply stays pending for manual review.
            console.error("Roster auto-approval failed:", {
              userId: user.id,
              error: err instanceof Error ? err.message : String(err),
            })
          }
        },
      },
      /**
       * Per-route rate limiting. Defaults are 100 req / 10s per IP per path which is far too lax
       * for the password-reset request endpoint — an attacker could email-bomb arbitrary inboxes
       * or our own SMTP quota. 5 requests / 60s is the OWASP cheat-sheet recommendation for this
       * kind of unauthenticated trigger-an-email endpoint. Rate limiting is auto-enabled in
       * production and disabled in development.
       */
      rateLimit: {
        customRules: {
          "/request-password-reset": { window: 60, max: 5 },
          "/reset-password": { window: 60, max: 10 },
        },
      },
      /**
       * Refuse sign-ups whose email domain has no mail servers (a typo like "midspring.com"
       * for "mindspring.com"). Without this the confirmation email silently goes nowhere
       * and the member creates a second account with the right address.
       */
      hooks: {
        before: createAuthMiddleware(async (ctx) => {
          if (ctx.path !== "/sign-up/email") return
          const email = (ctx.body as { email?: unknown } | undefined)?.email
          if (typeof email !== "string") return
          if ((await checkEmailDomain(email)) === "no-mail") {
            throw new APIError("BAD_REQUEST", {
              message: noMailServerMessage(email),
              code: "EMAIL_DOMAIN_HAS_NO_MAIL_SERVER",
            })
          }
        }),
      },
      plugins: [admin()],
      session: {
        expiresIn: 60 * 60 * 24 * 7,
        updateAge: 60 * 60 * 24,
      },
      /**
       * Default trusted origin is only `new URL(baseURL).origin`. If you open the dev server via a
       * LAN IP (e.g. http://192.168.1.5:3000) while baseURL is localhost, sign-in POSTs fail CSRF.
       * In development, allow the request Origin when it looks like a local/private network URL.
       */
      trustedOrigins: async (request) => {
        const extra: string[] = [...PRODUCTION_TRUSTED_ORIGINS]
        if (process.env.NODE_ENV === "development") {
          const o = request?.headers.get("origin")
          if (o && isLanHttpOrigin(o)) extra.push(o)
        }
        return extra
      },
    }) as NonNullable<typeof _auth>
  }
  return _auth
}

let schemaReady: Promise<void> | null = null

/**
 * Creates Better Auth tables (user, session, etc.) if missing.
 * Required for fresh SQLite/Postgres databases — without this, sign-up returns "no such table: user".
 */
export async function ensureBetterAuthSchema(): Promise<void> {
  if (!getAuthDatabase()) return
  if (!schemaReady) {
    schemaReady = (async () => {
      // Better Auth 1.7.3+ rejects every request while the account.issuer column
      // left behind by 1.7.0–1.7.2 is still NOT NULL; relax it first.
      await relaxAccountIssuerColumn()
      const ctx = await getAuth().$context
      await ctx.runMigrations()
      await ensureUserApprovalSchema()
      await ensureMemberRosterSchema()
      await ensureStripeCustomerIdColumn()
    })().catch((err) => {
      // "already exists" (42P07) means tables are already set up — safe to ignore
      const msg: string = err?.message ?? ""
      if (msg.includes("already exists")) {
        return
      }
      schemaReady = null
      throw err
    })
  }
  await schemaReady
}

/**
 * Schema problems that make Better Auth reject EVERY request at runtime (1.7.3+
 * validates the live schema in `onRequest`): required columns it never writes,
 * plus any table/column a migration failed to create. Empty array = healthy.
 *
 * Used by `scripts/migrate.ts` so a bad schema fails the deploy rather than the
 * users. Computed from `getMigrations()` because Better Auth's own runtime check
 * only registers inside the bundled Next server, not under tsx.
 */
export async function findAuthSchemaProblems(): Promise<string[]> {
  if (!getAuthDatabase()) return []
  const { getMigrations } = await import("better-auth/db/migration")
  const { schemaProblems, toBeCreated, toBeAdded } = await getMigrations(getAuth().options)
  return [
    ...schemaProblems,
    ...toBeCreated.map((t) => `Table "${t.table}" is still missing after migrations ran.`),
    ...toBeAdded.flatMap((t) =>
      Object.keys(t.fields).map(
        (f) => `Column "${t.table}.${f}" is still missing after migrations ran.`
      )
    ),
  ]
}
