import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { saveOnboardingName } from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import { NAME_MAX } from '../../lib/greeting'
import { Icon } from '../../ui/Icon'
import type { StepProps } from './steps'

/** The name the greeting uses, suggested from Gmail; empty is fine. */
export function NameStep({ state, onAdvance }: StepProps) {
  const [name, setName] = useState(state.suggested_name ?? '')
  const save = useMutation({ mutationFn: () => saveOnboardingName(name), onSuccess: onAdvance })
  return (
    <form
      className="ia-card login__card"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="h-heading" id="name-title">
        Como devo te chamar?
      </h2>
      <label className="ia-input">
        <input
          type="text"
          autoComplete="given-name"
          maxLength={NAME_MAX}
          aria-labelledby="name-title"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {save.error ? (
        <p className="warn-line" role="alert">
          <span className="ia-ico-warning">
            <Icon name="alert" />
          </span>
          {save.error instanceof ApiError ? save.error.detail : 'Algo deu errado. Tente de novo.'}
        </p>
      ) : null}
      <button className="ia-btn ia-btn--primary" type="submit" disabled={save.isPending}>
        Continuar
      </button>
    </form>
  )
}
