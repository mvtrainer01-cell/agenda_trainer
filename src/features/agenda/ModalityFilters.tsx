import type { Modality } from '../../domain/types'
import type { ModalityFilter } from './useAgendaView'
import './ModalityFilters.css'

interface ModalityFiltersProps {
  modalities: readonly Modality[]
  value: ModalityFilter
  onChange: (filter: ModalityFilter) => void
}

/** Filtros por modalidade. Mostra só as modalidades que existem no dia. */
export function ModalityFilters({ modalities, value, onChange }: ModalityFiltersProps) {
  return (
    <div className="filters" role="group" aria-label="Filtrar por modalidade">
      <button type="button" className={`chip ${value === 'all' ? 'on' : ''}`} aria-pressed={value === 'all'} onClick={() => onChange('all')}>
        Todas
      </button>
      {modalities.map((m) => (
        <button key={m.id} type="button" className={`chip ${value === m.id ? 'on' : ''}`} aria-pressed={value === m.id} onClick={() => onChange(m.id)}>
          <i style={{ background: m.color }} aria-hidden="true" />
          {m.name}
        </button>
      ))}
    </div>
  )
}
