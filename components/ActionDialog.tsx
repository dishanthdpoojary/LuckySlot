import { useLayoutEffect, useRef, useState } from "react"

export type DialogOptions = {
  title: string
  description: string
  tokens?: number[]
  action?: string
  danger?: boolean
  field?: "reason" | "move"
  copyText?: string
  onConfirm?: (value: string) => void
}

export function ActionDialog({
  options,
  close,
  busy,
  statuses,
}: {
  options: DialogOptions
  close: () => void
  busy: boolean
  statuses: string[]
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState("")
  const { title, description, tokens, action, danger, field, copyText } =
    options
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLTextAreaElement>("textarea[readonly]")?.select()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      className="action-dialog panel"
      ref={ref}
      aria-labelledby="action-title"
      aria-describedby="action-description"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (action && busy) return
          const input = event.currentTarget.querySelector("input")
          const value = String(
            new FormData(event.currentTarget).get("value") ?? "",
          ).trim()
          if (field === "reason" && value.length < 3) {
            setError("Enter at least 3 characters.")
            input?.focus()
            return
          }
          if (
            field === "move" &&
            (!/^\d+$/.test(value) ||
              statuses[Number(value) - 1] !== "Available")
          ) {
            setError(
              "Choose an available number from 1 to " + statuses.length + ".",
            )
            input?.focus()
            return
          }
          close()
          options.onConfirm?.(value)
        }}
        onInput={() => setError("")}
      >
        <div>
          <h2 id="action-title">{title}</h2>
          <p id="action-description">{description}</p>
        </div>
        {tokens && (
          <div className="dialog-tokens">
            {tokens.map((number) => "#" + number).join(", ")}
          </div>
        )}
        {field && (
          <div>
            <label htmlFor="action-value">
              {field === "reason" ? "Reason for reversal" : "New token number"}
            </label>
            <input
              id="action-value"
              name="value"
              required
              maxLength={field === "reason" ? 240 : 4}
              inputMode={field === "move" ? "numeric" : "text"}
              autoComplete="off"
              aria-invalid={!!error}
              aria-describedby="action-help"
              className="mt-2"
            />
            <small id="action-help" role="alert">
              {error ||
                (field === "reason"
                  ? "At least 3 characters."
                  : "Enter an available token number.")}
            </small>
          </div>
        )}
        {copyText && (
          <textarea
            aria-label="Text to copy"
            rows={5}
            readOnly
            value={copyText}
          />
        )}
        <div className="row justify-end">
          <button type="button" className="secondary" onClick={close}>
            {action ? "Go back" : "Done"}
          </button>
          {action && (
            <button disabled={busy} className={danger ? "danger" : undefined}>
              {action}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
