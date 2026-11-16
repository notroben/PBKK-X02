import type { AddonSelection, PaymentChoice } from '../api/orders.ts'
import { isValidWhatsapp, normaliseWhatsapp } from '../lib/phone.ts'

/**
 * Everything the booking wizard has collected so far. It lives in the browser's `sessionStorage`,
 * so a refresh or an accidental close does not lose a half-finished booking (design R19), and it
 * goes away with the tab. Nothing exists on the server until the last step.
 */
export interface BookingDraft {
  /** 1 to 4. */
  step: number
  serviceSlug: string
  packageCode: string
  /** How many of each add-on, by code. A code with 0 is not in the order. */
  addons: Record<string, number>
  citySlug: string
  /** `2026-12-12`, or empty while none is chosen. */
  eventDate: string
  paymentChoice: PaymentChoice
  customerName: string
  customerWhatsapp: string
  eventStartTime: string
  eventAddress: string
  billingName: string
  billingAddress: string
}

export const LAST_STEP = 4

export const EMPTY_DRAFT: BookingDraft = {
  step: 1,
  serviceSlug: '',
  packageCode: '',
  addons: {},
  citySlug: '',
  eventDate: '',
  paymentChoice: 'full',
  customerName: '',
  customerWhatsapp: '',
  eventStartTime: '',
  eventAddress: '',
  billingName: '',
  billingAddress: '',
}

const STORAGE_KEY = 'fm.booking'

/** Reads a saved draft. Anything missing or of the wrong kind falls back to the empty draft's value. */
export function loadDraft(): BookingDraft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<BookingDraft> | null
    if (!saved || typeof saved !== 'object') return EMPTY_DRAFT

    const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback)
    const addons: Record<string, number> = {}
    if (saved.addons && typeof saved.addons === 'object') {
      for (const [code, qty] of Object.entries(saved.addons)) {
        if (typeof qty === 'number' && Number.isInteger(qty) && qty > 0) addons[code] = qty
      }
    }
    const step = typeof saved.step === 'number' && saved.step >= 1 && saved.step <= LAST_STEP ? saved.step : 1
    return {
      step,
      serviceSlug: text(saved.serviceSlug, ''),
      packageCode: text(saved.packageCode, ''),
      addons,
      citySlug: text(saved.citySlug, ''),
      eventDate: text(saved.eventDate, ''),
      paymentChoice: saved.paymentChoice === 'dp' ? 'dp' : 'full',
      customerName: text(saved.customerName, ''),
      customerWhatsapp: text(saved.customerWhatsapp, ''),
      eventStartTime: text(saved.eventStartTime, ''),
      eventAddress: text(saved.eventAddress, ''),
      billingName: text(saved.billingName, ''),
      billingAddress: text(saved.billingAddress, ''),
    }
  } catch {
    // Private windows and blocked storage throw; the wizard works without a saved draft.
    return EMPTY_DRAFT
  }
}

export function saveDraft(draft: BookingDraft): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // Nothing to do: the draft just will not survive a refresh.
  }
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // See saveDraft.
  }
}

/** The add-ons as the API takes them: only those with at least one, in a stable order. */
export function addonList(addons: Record<string, number>): AddonSelection[] {
  return Object.entries(addons)
    .filter(([, qty]) => qty > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, qty]) => ({ code, qty }))
}

export type ContactField = 'customerName' | 'customerWhatsapp' | 'eventStartTime' | 'eventAddress' | 'billingName' | 'billingAddress'

/**
 * The same rules the API applies to the contact fields (the API is the authority and checks again),
 * so a mistake is shown before the button is pressed. Each value is an error code that
 * `messageForField` turns into a sentence. A field with no problem is absent.
 */
export function contactProblems(draft: BookingDraft): Partial<Record<ContactField, string>> {
  const problems: Partial<Record<ContactField, string>> = {}
  const tooShort = (value: string, min: number) => value.trim().length < min

  if (tooShort(draft.customerName, 2)) problems.customerName = 'MIN_LENGTH'
  if (!isValidWhatsapp(normaliseWhatsapp(draft.customerWhatsapp))) problems.customerWhatsapp = 'INVALID_WHATSAPP'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.eventStartTime)) problems.eventStartTime = 'INVALID_TIME'
  if (tooShort(draft.eventAddress, 5)) problems.eventAddress = 'MIN_LENGTH'
  // The billing details are optional, but a half-written one is a mistake and not "nothing".
  if (draft.billingName.trim() !== '' && tooShort(draft.billingName, 2)) problems.billingName = 'MIN_LENGTH'
  if (draft.billingAddress.trim() !== '' && tooShort(draft.billingAddress, 5)) problems.billingAddress = 'MIN_LENGTH'
  return problems
}
