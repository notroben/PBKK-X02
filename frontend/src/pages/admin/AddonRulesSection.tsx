import { useState } from 'react'
import { adminReplaceAddonRules, type AdminService } from '../../api/adminCatalogue.ts'
import { Alert } from '../../components/Alert.tsx'
import { Button } from '../../components/Button.tsx'
import { Cell, Table } from '../../components/Table.tsx'
import { messageForError } from '../../i18n/errors.ts'
import { id } from '../../i18n/id.ts'
import { formatRupiah } from '../../lib/money.ts'

interface AddonRulesSectionProps {
  service: AdminService
  onSaved: () => void
}

/**
 * Which add-ons this service offers, and which of those only come with the top tier. Every add-on
 * there is is listed; ticking and saving sends the whole table, and the API replaces the old set.
 */
export function AddonRulesSection({ service, onSaved }: AddonRulesSectionProps) {
  // Edits are kept here until saved; a reload from the server replaces them.
  const [rules, setRules] = useState(service.addonRules)
  // When the page loads the service again, start over from what the server now has. React's
  // documented way to follow a changed prop is to adjust state while rendering, not in an effect.
  const [seenRules, setSeenRules] = useState(service.addonRules)
  if (service.addonRules !== seenRules) {
    setSeenRules(service.addonRules)
    setRules(service.addonRules)
  }
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  function change(addonId: string, changes: { isEnabled?: boolean; requiresTopTier?: boolean }) {
    setRules((current) => current.map((rule) => (rule.addonId === addonId ? { ...rule, ...changes } : rule)))
    setSaved(false)
  }

  async function save() {
    setProblem(null)
    setSaved(false)
    setBusy(true)
    try {
      await adminReplaceAddonRules(
        service.id,
        rules.map(({ addonId, isEnabled, requiresTopTier }) => ({ addonId, isEnabled, requiresTopTier })),
      )
      setSaved(true)
      onSaved()
    } catch (error) {
      setProblem(messageForError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="rules-heading">
      <h2 id="rules-heading" className="text-xl font-bold">
        {id.admin.rules.title}
      </h2>
      <p className="mt-1 max-w-2xl text-stone-600">{id.admin.rules.lead}</p>

      <div className="mt-4 space-y-4">
        {rules.length === 0 ? (
          <p className="text-stone-600">{id.admin.rules.none}</p>
        ) : (
          <Table
            caption={id.admin.rules.title}
            columns={[
              { label: id.admin.columns.name },
              { label: id.admin.columns.price },
              { label: id.admin.rules.offered },
              { label: id.admin.rules.topTierOnly },
            ]}
          >
            {rules.map((rule) => (
              <tr key={rule.addonId}>
                <Cell>
                  <span className="font-medium">{rule.label}</span>{' '}
                  {!rule.isActive && <span className="text-stone-500">{id.admin.rules.addonOff}</span>}
                </Cell>
                <Cell>
                  {formatRupiah(rule.price)} / {rule.unit}
                </Cell>
                <Cell>
                  <input
                    type="checkbox"
                    aria-label={`${id.admin.rules.offered}: ${rule.label}`}
                    className="size-4 accent-accent"
                    checked={rule.isEnabled}
                    onChange={(event) => change(rule.addonId, { isEnabled: event.target.checked })}
                  />
                </Cell>
                <Cell>
                  <input
                    type="checkbox"
                    aria-label={`${id.admin.rules.topTierOnly}: ${rule.label}`}
                    className="size-4 accent-accent disabled:opacity-40"
                    checked={rule.requiresTopTier}
                    disabled={!rule.isEnabled}
                    onChange={(event) => change(rule.addonId, { requiresTopTier: event.target.checked })}
                  />
                </Cell>
              </tr>
            ))}
          </Table>
        )}
        {problem && <Alert>{problem}</Alert>}
        {saved && <Alert tone="success">{id.admin.saved}</Alert>}
        {rules.length > 0 && (
          <Button busy={busy} onClick={() => void save()}>
            {busy ? id.admin.saving : id.admin.rules.save}
          </Button>
        )}
      </div>
    </section>
  )
}
