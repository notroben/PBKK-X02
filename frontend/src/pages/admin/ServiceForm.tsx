import { useState, type ChangeEvent, type FormEvent } from 'react'
import {
  adminCreateService,
  adminUpdateService,
  type AdminService,
} from '../../api/adminCatalogue.ts'
import { Alert } from '../../components/Alert.tsx'
import { Button } from '../../components/Button.tsx'
import { CheckboxField } from '../../components/CheckboxField.tsx'
import { TextAreaField } from '../../components/TextAreaField.tsx'
import { TextField } from '../../components/TextField.tsx'
import { id } from '../../i18n/id.ts'
import { problemsFrom, withoutField, type FormProblems } from '../../lib/formErrors.ts'
import { parseWhole } from '../../lib/numbers.ts'
import { slugify } from '../../lib/slug.ts'

type TextKey = 'slug' | 'name' | 'tagline' | 'sortOrder'

interface Draft {
  slug: string
  name: string
  tagline: string
  description: string
  sortOrder: string
  isActive: boolean
}

function draftOf(service: AdminService | null): Draft {
  return {
    slug: service?.slug ?? '',
    name: service?.name ?? '',
    tagline: service?.tagline ?? '',
    description: service?.description ?? '',
    sortOrder: String(service?.sortOrder ?? 0),
    isActive: service?.isActive ?? true,
  }
}

interface ServiceFormProps {
  /** The service being changed, or null to make a new one. */
  service: AdminService | null
  onSaved: (saved: AdminService) => void
}

export function ServiceForm({ service, onSaved }: ServiceFormProps) {
  const [draft, setDraft] = useState(() => draftOf(service))
  // For a new service the slug follows the name until the admin types one of their own.
  const [slugEdited, setSlugEdited] = useState(false)
  const [problems, setProblems] = useState<FormProblems>({ fields: {}, general: null })
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  const edit = (changes: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changes }))
    setSaved(false)
  }

  const bind = (field: TextKey) => ({
    name: field,
    value: draft[field],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (field === 'slug') setSlugEdited(true)
      const changes: Partial<Draft> = { [field]: event.target.value }
      if (field === 'name' && !service && !slugEdited) changes.slug = slugify(event.target.value)
      edit(changes)
      setProblems((current) => withoutField(current, field)) // typing answers the complaint
    },
    error: problems.fields[field],
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProblems({ fields: {}, general: null })
    setSaved(false)
    setBusy(true)
    const values = {
      slug: draft.slug.trim(),
      name: draft.name,
      tagline: draft.tagline,
      description: draft.description,
      sortOrder: parseWhole(draft.sortOrder),
      isActive: draft.isActive,
    }
    try {
      const result = await (service ? adminUpdateService(service.id, values) : adminCreateService(values))
      setSaved(true)
      onSaved(result)
    } catch (error) {
      setProblems(problemsFrom(error, { SLUG_TAKEN: 'slug' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="text-xl font-bold">{id.admin.service.detailsTitle}</h2>
      {problems.general && <Alert>{problems.general}</Alert>}
      {saved && service && <Alert tone="success">{id.admin.saved}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={id.admin.service.name} autoComplete="off" {...bind('name')} />
        <TextField
          label={id.admin.service.slug}
          hint={id.admin.service.slugHint}
          autoComplete="off"
          {...bind('slug')}
        />
        <div className="sm:col-span-2">
          <TextField
            label={id.admin.service.tagline}
            hint={id.admin.service.taglineHint}
            autoComplete="off"
            {...bind('tagline')}
          />
        </div>
        <div className="sm:col-span-2">
          <TextAreaField
            label={id.admin.service.description}
            hint={id.admin.service.descriptionHint}
            name="description"
            value={draft.description}
            onChange={(event) => {
              edit({ description: event.target.value })
              setProblems((current) => withoutField(current, 'description'))
            }}
            error={problems.fields.description}
          />
        </div>
        <TextField
          label={id.admin.service.sortOrder}
          hint={id.admin.service.sortOrderHint}
          inputMode="numeric"
          autoComplete="off"
          {...bind('sortOrder')}
        />
      </div>
      <CheckboxField
        label={id.admin.service.isActive}
        hint={id.admin.service.isActiveHint}
        checked={draft.isActive}
        onChange={(event) => edit({ isActive: event.target.checked })}
      />
      <Button type="submit" busy={busy}>
        {busy ? id.admin.saving : service ? id.admin.save : id.admin.service.create}
      </Button>
    </form>
  )
}
