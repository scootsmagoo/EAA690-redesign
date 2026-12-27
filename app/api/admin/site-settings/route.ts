import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@sanity/client'
import { getAuth } from '@/lib/better-auth'
import { urlFor } from '@/lib/sanity'
import type { SanityImageSource } from '@sanity/image-url'
import {
  MAX_PROGRAM_CLOSED_MESSAGE_LENGTH,
  normalizeProgramForms,
  type ProgramFormSlot,
  type ProgramFormSlotKey,
} from '@/lib/program-availability'
import { keepFormattingIfUnchanged, richTextToPlain } from '@/lib/rich-text'
import {
  normalizeFormNotificationsConfig,
  type FormNotificationsConfig,
} from '@/lib/form-notifications'

const PROJECT_ID = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID?.trim() || 'itqpjbjj'
const DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET?.trim() || 'production'
const TOKEN = process.env.SANITY_API_TOKEN
const SITE_SETTINGS_ID = 'siteSettings'

function getSanityReadClient() {
  return createClient({
    projectId: PROJECT_ID,
    dataset: DATASET,
    apiVersion: '2024-01-01',
    useCdn: process.env.NODE_ENV === 'production',
  })
}

function getSanityWriteClient() {
  if (!TOKEN) throw new Error('SANITY_API_TOKEN is not set')
  return createClient({
    projectId: PROJECT_ID,
    dataset: DATASET,
    apiVersion: '2024-01-01',
    token: TOKEN,
    useCdn: false,
  })
}

async function requireAdminOrEditor(request: NextRequest): Promise<true | NextResponse> {
  const session = await getAuth().api.getSession({ headers: request.headers })
  const role = (session?.user as { role?: string })?.role
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (role !== 'admin' && role !== 'editor') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return true
}

type SocialLinks = {
  facebook?: string
  twitter?: string
  instagram?: string
  youtube?: string
}

type SiteSettingsPayload = {
  siteName?: string
  tagline?: string
  contactEmail?: string
  phone?: string
  address?: string
  breakfastPrice?: string
  breakfastTime?: string
  newsletterUrl?: string
  newsletterArchiveFolderUrl?: string
  socialLinks?: SocialLinks
  siteAnnouncement?: {
    enabled?: boolean
    message?: unknown
    linkUrl?: string
    linkText?: string
    style?: string
    startDate?: string
    endDate?: string
  }
  storeSectionVisible?: boolean
  programForms?: unknown
  formNotifications?: unknown
}

/**
 * Convert the normalized `FormNotificationsConfig` (which uses snake_case
 * FormType keys internally) back to the camelCase shape Sanity expects.
 * Empty per-form lists are omitted so Sanity stores `undefined` (cleaner doc).
 */
function buildFormNotificationsForSanity(config: FormNotificationsConfig) {
  const per: Record<string, string[]> = {}
  if (config.perFormEmailRecipients.youth_aviation.length) {
    per.youthAviation = config.perFormEmailRecipients.youth_aviation
  }
  if (config.perFormEmailRecipients.scholarship.length) {
    per.scholarship = config.perFormEmailRecipients.scholarship
  }
  if (config.perFormEmailRecipients.summer_camp.length) {
    per.summerCamp = config.perFormEmailRecipients.summer_camp
  }
  if (config.perFormEmailRecipients.vmc_imc.length) {
    per.vmcImc = config.perFormEmailRecipients.vmc_imc
  }
  if (config.perFormEmailRecipients.outreach.length) {
    per.outreach = config.perFormEmailRecipients.outreach
  }
  return {
    enabled: config.enabled,
    defaultEmailRecipients: config.defaultEmailRecipients,
    perFormEmailRecipients: per,
    smsRecipients: config.smsRecipients,
    adminUserCreatedAlerts: config.adminUserCreatedAlerts,
  }
}

/**
 * `stored` is what Sanity holds now: closed messages can be formatted in the Studio, and this
 * form only edits their words.
 */
function buildProgramFormsForSanity(
  slots: Record<ProgramFormSlotKey, ProgramFormSlot>,
  stored: Partial<Record<ProgramFormSlotKey, { closedMessage?: unknown }>> | null | undefined
) {
  const closedMessage = (key: ProgramFormSlotKey) =>
    keepFormattingIfUnchanged(
      stored?.[key]?.closedMessage,
      slots[key].closedMessage,
      MAX_PROGRAM_CLOSED_MESSAGE_LENGTH
    )
  return {
    youthAviation: {
      registrationOpen: slots.youthAviation.registrationOpen,
      documentsVisible: slots.youthAviation.documentsVisible,
      closedMessage: closedMessage('youthAviation'),
    },
    scholarship: {
      registrationOpen: slots.scholarship.registrationOpen,
      documentsVisible: slots.scholarship.documentsVisible,
      closedMessage: closedMessage('scholarship'),
    },
    summerCamp: {
      registrationOpen: slots.summerCamp.registrationOpen,
      closedMessage: closedMessage('summerCamp'),
    },
    vmcImc: {
      registrationOpen: slots.vmcImc.registrationOpen,
      closedMessage: closedMessage('vmcImc'),
    },
    // Outreach (Heidi / event requests) — schema field exists; previously
    // editable only via Sanity Studio, now also from this admin form.
    outreach: {
      registrationOpen: slots.outreach.registrationOpen,
      closedMessage: closedMessage('outreach'),
    },
  }
}

function trimStr(s: unknown): string {
  return typeof s === 'string' ? s.trim() : ''
}

function trimUrl(s: unknown): string | undefined {
  const t = trimStr(s)
  return t === '' ? undefined : t
}

const ANNOUNCEMENT_STYLES = new Set(['info', 'warning', 'neutral'])

function buildSiteAnnouncementForPatch(raw: unknown): Record<string, unknown> {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const styleRaw = trimStr(o.style)
  const style = ANNOUNCEMENT_STYLES.has(styleRaw) ? styleRaw : 'info'
  const out: Record<string, unknown> = {
    enabled: o.enabled === true,
    message: trimStr(o.message),
    style,
  }
  const linkUrl = trimUrl(o.linkUrl)
  const linkText = trimStr(o.linkText)
  const startDate = trimStr(o.startDate)
  const endDate = trimStr(o.endDate)
  if (linkUrl) out.linkUrl = linkUrl
  if (linkText) out.linkText = linkText
  if (startDate) out.startDate = startDate
  if (endDate) out.endDate = endDate
  return out
}

/** GET — load current site settings (same document as Sanity Studio singleton). */
export async function GET(request: NextRequest) {
  const check = await requireAdminOrEditor(request)
  if (check !== true) return check

  try {
    const client = getSanityReadClient()
    const doc = await client.fetch<
      SiteSettingsPayload & { _id?: string; logo?: SanityImageSource }
    >(
      `*[_id == $id][0] {
        _id,
        siteName,
        tagline,
        logo,
        contactEmail,
        phone,
        address,
        socialLinks,
        breakfastPrice,
        breakfastTime,
        newsletterUrl,
        newsletterArchiveFolderUrl,
        siteAnnouncement,
        storeSectionVisible,
        programForms,
        formNotifications
      }`,
      { id: SITE_SETTINGS_ID }
    )

    let logoPreviewUrl: string | null = null
    if (doc?.logo) {
      try {
        logoPreviewUrl = urlFor(doc.logo as SanityImageSource).width(240).url()
      } catch {
        logoPreviewUrl = null
      }
    }

    const ann = doc?.siteAnnouncement
    const programForms = normalizeProgramForms(doc?.programForms)
    const formNotifications = normalizeFormNotificationsConfig(doc?.formNotifications)

    return NextResponse.json({
      settings: doc
        ? {
            siteName: doc.siteName ?? '',
            tagline: doc.tagline ?? '',
            contactEmail: doc.contactEmail ?? '',
            phone: doc.phone ?? '',
            address: doc.address ?? '',
            breakfastPrice: doc.breakfastPrice ?? '',
            breakfastTime: doc.breakfastTime ?? '',
            newsletterUrl: doc.newsletterUrl ?? '',
            newsletterArchiveFolderUrl: doc.newsletterArchiveFolderUrl ?? '',
            socialLinks: {
              facebook: doc.socialLinks?.facebook ?? '',
              twitter: doc.socialLinks?.twitter ?? '',
              instagram: doc.socialLinks?.instagram ?? '',
              youtube: doc.socialLinks?.youtube ?? '',
            },
            siteAnnouncement: {
              enabled: ann?.enabled === true,
              message: richTextToPlain(ann?.message),
              linkUrl: ann?.linkUrl ?? '',
              linkText: ann?.linkText ?? '',
              style: ANNOUNCEMENT_STYLES.has(String(ann?.style))
                ? (ann?.style as string)
                : 'info',
              startDate: ann?.startDate ?? '',
              endDate: ann?.endDate ?? '',
            },
            storeSectionVisible: doc.storeSectionVisible !== false,
            programForms,
            formNotifications,
            logoPreviewUrl,
          }
        : null,
    })
  } catch (err) {
    console.error('site-settings GET:', err)
    return NextResponse.json({ error: 'Failed to load site settings' }, { status: 500 })
  }
}

/** PATCH — update text/url fields (logo remains editable in Sanity Studio). */
export async function PATCH(request: NextRequest) {
  const check = await requireAdminOrEditor(request)
  if (check !== true) return check

  if (!TOKEN) {
    return NextResponse.json(
      { error: 'SANITY_API_TOKEN is not configured on this server.' },
      { status: 503 }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const b = body as Record<string, unknown>
  const social = (b.socialLinks as Record<string, unknown>) || {}

  const socialLinks: SocialLinks = {}
  const fb = trimUrl(social.facebook)
  const tw = trimUrl(social.twitter)
  const ig = trimUrl(social.instagram)
  const yt = trimUrl(social.youtube)
  if (fb) socialLinks.facebook = fb
  if (tw) socialLinks.twitter = tw
  if (ig) socialLinks.instagram = ig
  if (yt) socialLinks.youtube = yt

  const newsletterUrl = trimUrl(b.newsletterUrl)
  const newsletterArchiveFolderUrl = trimUrl(b.newsletterArchiveFolderUrl)
  const siteAnnouncement = buildSiteAnnouncementForPatch(b.siteAnnouncement)
  const sa = b.siteAnnouncement as Record<string, unknown> | undefined

  const programFormsNormalized = normalizeProgramForms(b.programForms)

  const formNotificationsNormalized = normalizeFormNotificationsConfig(b.formNotifications)
  const formNotifications = buildFormNotificationsForSanity(formNotificationsNormalized)

  const setFields: Record<string, unknown> = {
    siteName: trimStr(b.siteName),
    tagline: trimStr(b.tagline),
    contactEmail: trimStr(b.contactEmail),
    phone: trimStr(b.phone),
    address: trimStr(b.address),
    breakfastPrice: trimStr(b.breakfastPrice),
    breakfastTime: trimStr(b.breakfastTime),
    socialLinks,
    storeSectionVisible: b.storeSectionVisible !== false,
    formNotifications,
  }
  if (newsletterUrl) {
    setFields.newsletterUrl = newsletterUrl
  }
  if (newsletterArchiveFolderUrl) {
    setFields.newsletterArchiveFolderUrl = newsletterArchiveFolderUrl
  }

  try {
    const client = getSanityWriteClient()
    const stored = await client.fetch<Pick<
      SiteSettingsPayload,
      'siteAnnouncement' | 'programForms'
    > | null>(`*[_id == $id][0]{ siteAnnouncement, programForms }`, { id: SITE_SETTINGS_ID })

    // These can carry formatting from the Studio; keep it when the words didn't change here.
    setFields.siteAnnouncement = {
      ...siteAnnouncement,
      message: keepFormattingIfUnchanged(
        stored?.siteAnnouncement?.message,
        trimStr(siteAnnouncement.message)
      ),
    }
    setFields.programForms = buildProgramFormsForSanity(
      programFormsNormalized,
      stored?.programForms as Parameters<typeof buildProgramFormsForSanity>[1]
    )

    if (!stored) {
      /** First save: create the Site Settings singleton (avoids HTTP 404, which looks like a missing API route). */
      const createDoc: Record<string, unknown> = {
        _id: SITE_SETTINGS_ID,
        _type: 'siteSettings',
        ...setFields,
      }
      if (!newsletterUrl) {
        delete createDoc.newsletterUrl
      }
      if (!newsletterArchiveFolderUrl) {
        delete createDoc.newsletterArchiveFolderUrl
      }
      await client.create(
        createDoc as { _id: string; _type: 'siteSettings' } & Record<string, unknown>
      )
      return NextResponse.json({ ok: true, created: true })
    }

    let patch = client.patch(SITE_SETTINGS_ID).set(setFields)
    if (!newsletterUrl) {
      patch = patch.unset(['newsletterUrl'])
    }
    if (!newsletterArchiveFolderUrl) {
      patch = patch.unset(['newsletterArchiveFolderUrl'])
    }
    if (sa && !trimUrl(sa.linkUrl)) {
      patch = patch.unset(['siteAnnouncement.linkUrl'])
    }
    if (sa && !trimStr(sa.linkText)) {
      patch = patch.unset(['siteAnnouncement.linkText'])
    }
    if (sa && !trimStr(sa.startDate)) {
      patch = patch.unset(['siteAnnouncement.startDate'])
    }
    if (sa && !trimStr(sa.endDate)) {
      patch = patch.unset(['siteAnnouncement.endDate'])
    }

    await patch.commit()

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('site-settings PATCH:', err)
    return NextResponse.json({ error: 'Failed to save site settings' }, { status: 500 })
  }
}
