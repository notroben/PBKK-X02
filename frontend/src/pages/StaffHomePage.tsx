import { useAuth } from '../auth/useAuth.ts'
import { id } from '../i18n/id.ts'

/**
 * Placeholder for the staff area, so the role guard has something to guard. The order list and
 * the payment verification queue replace it in Phases 4 and 5.
 */
export function StaffHomePage() {
  const { user } = useAuth()

  return (
    <section className="max-w-2xl">
      <h1 className="text-2xl font-bold">{id.staff.title}</h1>
      <p className="mt-2 text-stone-600">{id.staff.lead}</p>
      {user && (
        <p className="mt-4 text-sm text-stone-500">
          {id.staff.signedInAs(user.fullName, id.roles[user.role])}
        </p>
      )}
    </section>
  )
}
