import Link from 'next/link'
import MissionStatement from '@/components/MissionStatement'
import { getSiteSettings } from '@/lib/sanity'
import { resolveMissionStatement } from '@/lib/site-settings-display'
import type { RichTextBlocks } from '@/lib/rich-text'

export const revalidate = 30

export default async function ChapterPage() {
  let missionFromCms: string | undefined
  let missionRich: RichTextBlocks | undefined
  try {
    const settings = (await getSiteSettings()) as {
      missionStatement?: string
      missionStatementRich?: RichTextBlocks
    } | null
    missionFromCms = settings?.missionStatement
    missionRich = settings?.missionStatementRich
  } catch {
    // fall back to the default wording
  }
  const mission = resolveMissionStatement(missionFromCms)

  const chapterLinks = [
    { name: 'Board', href: '/chapter/board', description: 'Meet the EAA 690 board members' },
    { name: 'General Info', href: '/chapter/general-info', description: 'General information about EAA 690' },
    { name: 'Visit Us', href: '/chapter/visit-us', description: 'Directions and information for visiting' },
  ]

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-eaa-blue mb-8">Chapter Information</h1>

      <MissionStatement mission={mission} missionRich={missionRich} className="mb-8 max-w-4xl" />

      <div className="prose max-w-none mb-8">
        <p className="text-lg text-gray-700">
          EAA 690 is a vibrant chapter of the Experimental Aircraft Association, serving aviation enthusiasts in the
          Lawrenceville, Georgia area. We are proud to be a Gold Chapter, recognized for our commitment to promoting
          aviation and supporting our community.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {chapterLinks.map((link) => (
          <Link
            key={link.name}
            href={link.href}
            className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow border-2 border-transparent hover:border-eaa-yellow"
          >
            <h2 className="text-xl font-bold text-eaa-blue mb-2">{link.name}</h2>
            <p className="text-gray-600">{link.description}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}

