/**
 * Convert CMS text that was stored as plain strings into formatted text, so the fields that now
 * have a formatting toolbar open cleanly in Sanity Studio. The wording doesn't change.
 *
 * Usage:
 *   npx tsx scripts/migrate-rich-text.ts            — show what would change (default)
 *   npx tsx scripts/migrate-rich-text.ts --write    — apply it
 *
 * Run it right AFTER the code that reads both formats is live: older code expects strings.
 * Published documents and drafts are converted separately, so unpublished edits stay unpublished.
 * Safe to run again — converted fields are skipped.
 *
 * Requires SANITY_API_TOKEN in .env.local (Editor or above).
 */

import { config } from 'dotenv'
import { createClient } from '@sanity/client'
import path from 'path'
import { richTextToPlain } from '../lib/rich-text'
import { CONVERTED_FIELDS, richTextPatchFor, type SanityDoc } from '../lib/rich-text-migration'

config({ path: path.join(__dirname, '../.env.local') })

const PROJECT_ID = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || 'itqpjbjj'
const DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production'
const TOKEN = process.env.SANITY_API_TOKEN
const write = process.argv.includes('--write')

if (!TOKEN) {
  console.error('❌  SANITY_API_TOKEN is not set in .env.local')
  process.exit(1)
}

const client = createClient({
  projectId: PROJECT_ID,
  dataset: DATASET,
  apiVersion: '2024-01-01',
  token: TOKEN,
  useCdn: false,
  perspective: 'raw',
})

async function main() {
  const docs = await client.fetch<SanityDoc[]>(`*[_type in $types] | order(_type asc, _id asc)`, {
    types: Object.keys(CONVERTED_FIELDS),
  })

  let transaction = client.transaction()
  let count = 0
  for (const doc of docs) {
    const patch = richTextPatchFor(doc)
    if (!patch) continue
    count++
    console.log(`\n${doc._type}  ${doc._id}`)
    for (const [field, blocks] of Object.entries(patch.set)) {
      const text = richTextToPlain(blocks)
      console.log(`  ${field}: "${text.length > 80 ? `${text.slice(0, 80)}…` : text}"`)
    }
    for (const field of patch.unset) console.log(`  ${field}: empty text, cleared`)
    transaction = transaction.patch(doc._id, (p) =>
      // Fails instead of overwriting if someone saves the document in the meantime.
      p.ifRevisionId(doc._rev as string).set(patch.set).unset(patch.unset)
    )
  }

  if (count === 0) {
    console.log('✅  Nothing to convert.')
    return
  }
  if (!write) {
    console.log(`\n${count} document(s) would change. Run again with --write to apply.`)
    return
  }
  await transaction.commit()
  console.log(`\n✅  Converted ${count} document(s).`)
}

main().catch((err) => {
  console.error('❌ ', err)
  process.exit(1)
})
