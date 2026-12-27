import type { Metadata } from 'next'
import Link from 'next/link'
import { PortableText } from '@portabletext/react'
import { richTextComponents } from '@/components/rich-text-components'
import { getPrivacyPage } from '@/lib/sanity'

export const revalidate = 0

export const metadata: Metadata = {
  title: 'Privacy & data use | EAA 690',
  description: 'How EAA Chapter 690 handles information collected through our website and forms.',
}

const components = richTextComponents({
  link: 'text-eaa-light-blue underline',
})

export default async function PrivacyPage() {
  const doc = await getPrivacyPage()
  const title =
    doc && typeof doc.title === 'string' && doc.title.trim() ? doc.title.trim() : 'Privacy & data use'
  const body = doc?.body

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-eaa-blue mb-8">{title}</h1>

      {body && Array.isArray(body) && body.length > 0 ? (
        <div className="prose max-w-none">
          <PortableText value={body} components={components} />
        </div>
      ) : (
        <div className="prose text-gray-700 space-y-4">
          <p>
            Chapter volunteers are preparing a short privacy summary for this page. In the meantime, if you have
            questions about information submitted through our website or program forms, please{' '}
            <Link href="/contact" className="text-eaa-light-blue font-semibold hover:underline">
              contact the chapter
            </Link>
            .
          </p>
        </div>
      )}

      <p className="mt-10 text-sm text-gray-500">
        <Link href="/programs" className="text-eaa-light-blue font-semibold hover:underline">
          ← Programs
        </Link>
      </p>
    </div>
  )
}
