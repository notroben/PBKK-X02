import { useEffect, useState } from 'react'
import { fetchProof } from '../api/payments.ts'
import { id } from '../i18n/id.ts'
import { Button } from './Button.tsx'

type ProofState =
  | { status: 'closed' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'open'; url: string; isImage: boolean }

/**
 * Shows a payment's proof on demand. The file is private: the API gives it only to the order's
 * owner and to staff, and asks for the access token, which a plain `<img src>` or link cannot send.
 * So it is fetched here with the token and shown from the bytes it returns (an object URL).
 * An image is drawn in place; a PDF opens in a new tab, from the same bytes.
 */
export function ProofViewer({ paymentId }: { paymentId: string }) {
  const [state, setState] = useState<ProofState>({ status: 'closed' })

  // An object URL holds the file in memory until it is released: do that when it is closed or the page goes.
  useEffect(() => {
    if (state.status !== 'open') return
    const { url } = state
    return () => URL.revokeObjectURL(url)
  }, [state])

  async function open() {
    setState({ status: 'loading' })
    try {
      const blob = await fetchProof(paymentId)
      setState({ status: 'open', url: URL.createObjectURL(blob), isImage: blob.type.startsWith('image/') })
    } catch {
      setState({ status: 'error' })
    }
  }

  return (
    <div>
      {state.status === 'open' ? (
        <Button variant="secondary" size="sm" onClick={() => setState({ status: 'closed' })}>
          {id.payments.hideProof}
        </Button>
      ) : (
        <Button variant="secondary" size="sm" busy={state.status === 'loading'} onClick={() => void open()}>
          {state.status === 'loading' ? id.payments.loadingProof : id.payments.viewProof}
        </Button>
      )}
      {state.status === 'error' && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {id.payments.proofError}
        </p>
      )}
      {state.status === 'open' && (
        <div className="mt-3">
          {state.isImage && (
            <img src={state.url} alt={id.payments.proofAlt} className="max-h-96 max-w-full rounded-lg border border-stone-200" />
          )}
          <p className="mt-2 text-sm">
            <a href={state.url} target="_blank" rel="noreferrer" className="font-medium text-accent underline underline-offset-4">
              {id.payments.openFile}
            </a>
          </p>
        </div>
      )}
    </div>
  )
}
