import { ButtonLink, PageHeader } from '../components/ui'

export default function NotFound() {
  return (
    <PageHeader eyebrow="404" title="Nothing here">
      That page doesn’t exist, or the campaign link has changed.
      <div className="mt-6">
        <ButtonLink to="/explore">Explore campaigns</ButtonLink>
      </div>
    </PageHeader>
  )
}
