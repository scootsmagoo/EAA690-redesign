import { pageText } from './richText'

/** Singleton: /programs index intro and title */
export default {
  name: 'programsPage',
  title: 'Programs index',
  type: 'document',
  fields: [
    {
      name: 'pageTitle',
      title: 'Page title',
      type: 'string',
      initialValue: 'Programs',
      validation: (Rule: any) => Rule.required(),
    },
    {
      name: 'intro',
      title: 'Introduction',
      type: 'array',
      of: [pageText],
      description: 'Shown below the main heading on /programs.',
    },
  ],
  preview: {
    prepare() {
      return { title: 'Programs index (/programs)' }
    },
  },
}
