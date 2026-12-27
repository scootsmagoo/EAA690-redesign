import { pageText } from './richText'

/** Singleton: /privacy — chapter data practices (editable copy). */
export default {
  name: 'privacyPage',
  title: 'Privacy & data use',
  type: 'document',
  fields: [
    {
      name: 'title',
      title: 'Page title',
      type: 'string',
      initialValue: 'Privacy & data use',
      validation: (Rule: any) => Rule.required(),
    },
    {
      name: 'body',
      title: 'Content',
      type: 'array',
      of: [pageText],
      validation: (Rule: any) => Rule.required(),
    },
  ],
  preview: {
    prepare() {
      return { title: 'Privacy (/privacy)' }
    },
  },
}
