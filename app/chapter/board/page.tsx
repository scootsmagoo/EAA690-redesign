import Image from 'next/image'
import RichText from '@/components/RichText'
import type { RichTextBlocks } from '@/lib/rich-text'
import { getBoardMembers, urlFor } from '@/lib/sanity'

interface NormalizedMember {
  key: string
  name: string
  title: string
  imageSrc: string | null
  bio: string
  bioRich?: RichTextBlocks
}

// Static fallback — used when Sanity has no boardMember documents yet
const STATIC_MEMBERS: NormalizedMember[] = [
  {
    key: 'billy-stewart',
    name: 'Billy Stewart',
    title: 'Vice President',
    imageSrc: '/images/board/billy-stewart.webp',
    bio: 'Billy is an active member of the chapter, including leading the Youth Aviation Program and teaching the sheet metal classes in Summer Camp. He built a Zenith 601XLB which he flies regularly.',
  },
  {
    key: 'pam-sidhi',
    name: 'Pam Sidhi',
    title: 'Secretary',
    imageSrc: '/images/board/pam-sidhi.webp',
    bio: 'A proud mom, she blends strategy with heart to engage and strengthen the community and chapter.',
  },
  {
    key: 'john-murtaugh',
    name: 'John Murtaugh',
    title: 'Treasurer',
    imageSrc: '/images/board/john-murtaugh.webp',
    bio: 'An IT guy who likes to fly. Originally from upstate NY, he moved to Florida in 1998 where he learned to fly, then to Atlanta where he built a Vans RV-9A that he continues to enjoy today. Currently retired and active in the youth build program.',
  },
  {
    key: 'brian-falony',
    name: 'Brian Falony',
    title: 'At Large Member',
    imageSrc: '/images/board/brian-falony.webp',
    bio: 'Brian is a retired marketing executive with a life-long interest in aviation. He currently serves as Young Eagles Coordinator for the chapter.',
  },
  {
    key: 'jim-madeley',
    name: 'Jim Madeley',
    title: 'At Large Member',
    imageSrc: '/images/board/jim-madeley.webp',
    bio: 'Jim is a retired orthopedic surgeon, flies an RV-12, and participates regularly in chapter fly-outs to various southeastern venues.',
  },
  {
    key: 'mike-child',
    name: 'Mike Child',
    title: 'At Large Member',
    imageSrc: null,
    bio: '',
  },
  {
    key: 'gwen-delaine',
    name: 'Gwen Delaine',
    title: 'At Large Member',
    imageSrc: null,
    bio: '',
  },
]

export default async function BoardPage() {
  // Try Sanity first; fall back to static data if no documents exist yet
  let members: NormalizedMember[] = STATIC_MEMBERS
  try {
    const sanityMembers = await getBoardMembers()
    if (sanityMembers && sanityMembers.length > 0) {
      members = sanityMembers.map((m: any) => ({
        key: m._id,
        name: m.name,
        title: m.role,
        imageSrc: m.image ? urlFor(m.image).width(600).auto('format').url() : null,
        bio: m.bio ?? '',
        bioRich: m.bioRich,
      }))
    }
  } catch {
    // Sanity not configured or unreachable — static fallback already set
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-4xl font-bold text-eaa-blue mb-10 text-center">Chapter Leaders</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12 mb-16 max-w-5xl mx-auto">
        {members.map((member, index) => (
          <article key={member.key} className="text-center">
            {member.imageSrc && (
              <div className="relative rounded-xl overflow-hidden shadow-md mb-4 mx-auto w-full max-w-xs aspect-3/4 bg-gray-100">
                <Image
                  src={member.imageSrc}
                  alt={`Portrait of ${member.name}, ${member.title}`}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
                  className="object-contain"
                  {...(index === 0 ? { priority: true } : {})}
                />
              </div>
            )}
            <h2 className="text-xl font-bold text-eaa-blue">{member.name}</h2>
            <p className="text-eaa-light-blue font-semibold mb-3">{member.title}</p>
            <RichText
              rich={member.bioRich}
              text={member.bio}
              className="text-gray-700 leading-relaxed text-sm"
            />
          </article>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        <section aria-label="Board of Trustees" className="bg-gray-50 rounded-lg p-6">
          <h2 className="text-xl font-bold text-eaa-blue mb-4">Board of Trustees</h2>
          <ul className="space-y-2 text-gray-700">
            <li>Bill Miller</li>
            <li>Roberd Macon</li>
            <li>Ralph Kirkland</li>
            <li>John Patchin</li>
            <li>John Kimmons</li>
            <li>James Knight</li>
          </ul>
          <p className="text-sm text-gray-600 mt-3">Two trustees are elected annually for 3-year terms.</p>
        </section>

        <section aria-label="Members of the Year" className="bg-gray-50 rounded-lg p-6">
          <h2 className="text-xl font-bold text-eaa-blue mb-4">Members of the Year</h2>
          <ul className="space-y-2 text-gray-700">
            <li><span className="font-semibold">2025</span> — Brian Falony</li>
            <li><span className="font-semibold">2024</span> — Billy Stewart</li>
            <li><span className="font-semibold">2023</span> — Randy Woolery</li>
            <li><span className="font-semibold">2022</span> — Louis Pucci</li>
            <li><span className="font-semibold">2021</span> — Terry Hurst</li>
            <li><span className="font-semibold">2020</span> — John Post</li>
          </ul>
        </section>

        <section aria-label="Food Service" className="bg-gray-50 rounded-lg p-6">
          <h2 className="text-xl font-bold text-eaa-blue mb-4">Food Service</h2>
          <ul className="space-y-2 text-gray-700">
            <li><span className="font-semibold">Pancake Breakfast:</span> Mark Ferguson (Co-Chair)</li>
            <li><span className="font-semibold">Special Events:</span> John Patchin (Co-Chair)</li>
          </ul>
        </section>
      </div>
    </div>
  )
}
