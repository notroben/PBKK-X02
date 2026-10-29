import { useState, type ChangeEvent, type FormEvent } from 'react'
import { adminCreatePackage, adminUpdatePackage, type AdminPackage } from '../../api/adminCatalogue.ts'
import { Alert } from '../../components/Alert.tsx'
import { Button } from '../../components/Button.tsx'
import { CheckboxField } from '../../components/CheckboxField.tsx'
import { TextField } from '../../components/TextField.tsx'
import { id } from '../../i18n/id.ts'
import { problemsFrom, withoutField, type FormProblems } from '../../lib/formErrors.ts'
import { formatRupiah } from '../../lib/money.ts'
import { parseWhole } from '../../lib/numbers.ts'

type TextKey = 'code' | 'label' | 'durationHours' | 'price' | 'sortOrder'

interface Draft {
  code: string
  label: string
  durationHours: string
  price: string
  sortOrder: string
  isTopTier: boolean
  isActive: boolean
}

function draftOf(pkg: AdminPackage | null): Draft {
  return {
    code: pkg?.code ?? '',
    label: pkg?.label ?? '',
    durationHours: pkg ? String(pkg.durationHours) : '',
    price: pkg ? String(pkg.price) : '',
    sortOrder: String(pkg?.sortOrder ?? 0),
    isTopTier: pkg?.isTopTier ?? false,
    isActive: pkg?.isActive ?? true,
  }
}

interface PackageFormProps {
  /** The service the package belongs to. */
  serviceId: string
  /** The package being changed, or null to make a new one. */
  pkg: AdminPackage | null
  onSaved: () => void
  onCancel: () => void
}

export function PackageForm({ serviceId, pkg, onSaved, onCancel }: PackageFormProps) {
  const [draft, setDraft] = useState(() => draftOf(pkg))
  const [problems, setProblems] = useState<FormProblems>({ fields: {}, general: null })
  const [busy, setBusy] = useState(false)

  const bind = (field: TextKey) => ({
    name: field,
    value: draft[field],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setDraft((current) => ({ ...current, [field]: event.target.value }))
      setProblems((current) => withoutField(current, field)) // typing answers the complaint
    },
    error: problems.fields[field],
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProblems({ fields: {}, general: null })
    setBusy(true)
    const values = {
      code: draft.code.trim(),
      label: draft.label,
      durationHours: parseWhole(draft.durationHours),
      price: parseWhole(draft.price),
      sortOrder: parseWhole(draft.sortOrder),
      isTopTier: draft.isTopTier,
      isActive: draft.isActive,
    }
    try {
      await (pkg ? adminUpdatePackage(pkg.id, values) : adminCreatePackage(serviceId, values))
      onSaved()
    } catch (error) {
      setProblems(problemsFrom(error, { PACKAGE_CODE_TAKEN: 'code' }))
    } finally {
      setBusy(false)
    }
  }

  const priceNumber = parseWhole(draft.price)

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-4 rounded-xl border border-stone-300 bg-white p-5">
      <h3 className="text-lg font-bold">
        {pkg ? id.admin.packages.formEditTitle(pkg.label) : id.admin.packages.formNewTitle}
      </h3>
      {problems.general && <Alert>{problems.general}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={id.admin.packages.label} autoComplete="off" autoFocus {...bind('label')} />
        <TextField
          label={id.admin.packages.code}
          hint={id.admin.packages.codeHint}
          autoComplete="off"
          {...bind('code')}
        />
        <TextField label={id.admin.packages.duration} inputMode="numeric" autoComplete="off" {...bind('durationHours')} />
        <TextField
          label={id.admin.packages.price}
          // Shows the amount as people read it, so a stray zero is noticed before saving.
          hint={Number.isNaN(priceNumber) ? undefined : formatRupiah(priceNumber)}
          inputMode="numeric"
          autoComplete="off"
          {...bind('price')}
        />
        <TextField label={id.admin.packages.sortOrder} inputMode="numeric" autoComplete="off" {...bind('sortOrder')} />
      </div>
      <div className="space-y-3">
        <CheckboxField
          label={id.admin.packages.topTier}
          hint={id.admin.packages.topTierHint}
          checked={draft.isTopTier}
          onChange={(event) => setDraft((current) => ({ ...current, isTopTier: event.target.checked }))}
        />
        <CheckboxField
          label={id.admin.packages.isActive}
          checked={draft.isActive}
          onChange={(event) => setDraft((current) => ({ ...current, isActive: event.target.checked }))}
        />
      </div>
      <div className="flex gap-3">
        <Button type="submit" busy={busy}>
          {busy ? id.admin.saving : id.admin.save}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {id.admin.cancel}
        </Button>
      </div>
    </form>
  )
}
