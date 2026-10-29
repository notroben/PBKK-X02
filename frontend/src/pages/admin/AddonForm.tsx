import { useState, type ChangeEvent, type FormEvent } from 'react'
import { adminCreateAddon, adminUpdateAddon, type AdminAddon } from '../../api/adminCatalogue.ts'
import { Alert } from '../../components/Alert.tsx'
import { Button } from '../../components/Button.tsx'
import { CheckboxField } from '../../components/CheckboxField.tsx'
import { TextField } from '../../components/TextField.tsx'
import { id } from '../../i18n/id.ts'
import { problemsFrom, withoutField, type FormProblems } from '../../lib/formErrors.ts'
import { parseWhole } from '../../lib/numbers.ts'

type TextKey = 'code' | 'label' | 'price' | 'unit' | 'maxQty'

interface Draft {
  code: string
  label: string
  price: string
  unit: string
  /** Blank means "no cap". */
  maxQty: string
  capByDuration: boolean
  isActive: boolean
}

function draftOf(addon: AdminAddon | null): Draft {
  return {
    code: addon?.code ?? '',
    label: addon?.label ?? '',
    price: addon ? String(addon.price) : '',
    unit: addon?.unit ?? '',
    maxQty: addon === null || addon.maxQty === null ? '' : String(addon.maxQty),
    capByDuration: addon?.capByDuration ?? false,
    isActive: addon?.isActive ?? true,
  }
}

interface AddonFormProps {
  /** The add-on being changed, or null to make a new one. */
  addon: AdminAddon | null
  onSaved: () => void
  onCancel: () => void
}

export function AddonForm({ addon, onSaved, onCancel }: AddonFormProps) {
  const [draft, setDraft] = useState(() => draftOf(addon))
  const [problems, setProblems] = useState<FormProblems>({ fields: {}, general: null })
  const [busy, setBusy] = useState(false)

  /** What a text box needs: its value, how to change it, and what the API said was wrong with it. */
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
      price: parseWhole(draft.price),
      unit: draft.unit,
      maxQty: draft.maxQty.trim() === '' ? null : parseWhole(draft.maxQty),
      capByDuration: draft.capByDuration,
      isActive: draft.isActive,
    }
    try {
      await (addon ? adminUpdateAddon(addon.id, values) : adminCreateAddon(values))
      onSaved()
    } catch (error) {
      setProblems(problemsFrom(error, { ADDON_CODE_TAKEN: 'code' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-4 rounded-xl border border-stone-300 bg-white p-5">
      <h3 className="text-lg font-bold">
        {addon ? id.admin.addon.formEditTitle(addon.label) : id.admin.addon.formNewTitle}
      </h3>
      {problems.general && <Alert>{problems.general}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={id.admin.addon.label} autoComplete="off" autoFocus {...bind('label')} />
        <TextField label={id.admin.addon.code} hint={id.admin.addon.codeHint} autoComplete="off" {...bind('code')} />
        <TextField label={id.admin.addon.price} inputMode="numeric" autoComplete="off" {...bind('price')} />
        <TextField label={id.admin.addon.unit} hint={id.admin.addon.unitHint} autoComplete="off" {...bind('unit')} />
        <TextField
          label={id.admin.addon.maxQty}
          hint={id.admin.addon.maxQtyHint}
          inputMode="numeric"
          autoComplete="off"
          {...bind('maxQty')}
        />
      </div>
      <div className="space-y-3">
        <CheckboxField
          label={id.admin.addon.capByDuration}
          hint={id.admin.addon.capByDurationHint}
          checked={draft.capByDuration}
          onChange={(event) => setDraft((current) => ({ ...current, capByDuration: event.target.checked }))}
        />
        <CheckboxField
          label={id.admin.addon.isActive}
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
