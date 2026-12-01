/**
 * Gestão → Locais (docs/ADMIN-GESTAO.md, 2.x).
 * Trocar o nome de um local vale em todas as aulas (elas apontam para o local).
 */
import { useState } from 'react'
import type { Location } from '../../../domain/management'
import { useLocations, useSaveLocation } from '../../../queries/managementQueries'
import { BottomSheet } from '../../../shared/ui/BottomSheet'
import { useToast } from '../../../shared/ui/toastContext'
import { parseOptionalInt } from './formUtils'
import { Avatar, Badge, Field, FormError, ListRow, MgmtScreen, Note, QueryView, SectionTitle, SettingRow, SheetActions, Switch } from './ui'

/** `'new'` = criando; `Location` = editando; `null` = fechado. */
type Editing = Location | 'new' | null

export function LocationsScreen({ onBack }: { onBack: () => void }) {
  const locations = useLocations()
  const [editing, setEditing] = useState<Editing>(null)

  return (
    <MgmtScreen title="Locais" onBack={onBack}>
      <QueryView query={locations}>
        {(list) => (
          <>
            <SectionTitle
              action={
                <button type="button" className="adm-btn primary sm" onClick={() => setEditing('new')}>
                  + Adicionar
                </button>
              }
            >
              Locais cadastrados
            </SectionTitle>
            <div className="mg-list">
              {list.length === 0 && <Note>Nenhum local cadastrado ainda.</Note>}
              {list.map((l) => (
                <ListRow
                  key={l.id}
                  leading={<Avatar>📍</Avatar>}
                  title={l.name}
                  subtitle={[
                    `${l.modalityCount} ${l.modalityCount === 1 ? 'modalidade' : 'modalidades'}`,
                    l.maxCapacity ? `até ${l.maxCapacity} pessoas` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  muted={!l.active}
                  trailing={l.active ? undefined : <Badge tone="off">Inativo</Badge>}
                  onClick={() => setEditing(l)}
                />
              ))}
            </div>
            <Note>Trocar o nome de um local atualiza todas as aulas de uma vez.</Note>
          </>
        )}
      </QueryView>

      <BottomSheet open={editing !== null} onClose={() => setEditing(null)} label="Local">
        {editing !== null && (
          <LocationForm key={editing === 'new' ? 'new' : editing.id} location={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
        )}
      </BottomSheet>
    </MgmtScreen>
  )
}

/** 2.1 e 2.3: nome, capacidade máxima (opcional) e ativo. */
function LocationForm({ location, onClose }: { location: Location | null; onClose: () => void }) {
  const save = useSaveLocation()
  const toast = useToast()
  const [name, setName] = useState(location?.name ?? '')
  const [maxCapacity, setMaxCapacity] = useState(location?.maxCapacity ? String(location.maxCapacity) : '')
  const [active, setActive] = useState(location?.active ?? true)

  function submit() {
    save.mutate(
      { id: location?.id ?? null, name, maxCapacity: parseOptionalInt(maxCapacity), active },
      {
        onSuccess: () => {
          toast('Local salvo')
          onClose()
        },
      },
    )
  }

  return (
    <div className="mg-sheet">
      <h3>{location ? 'Editar local' : 'Novo local'}</h3>
      <Field label="Nome" htmlFor="loc-name">
        <input id="loc-name" className="adm-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: MV Trainer" />
      </Field>
      <Field label="Capacidade máxima (opcional)" htmlFor="loc-cap" hint="Avisa quando uma modalidade tem mais vagas que o local comporta.">
        <input
          id="loc-cap"
          className="adm-input"
          type="number"
          inputMode="numeric"
          min={1}
          value={maxCapacity}
          onChange={(e) => setMaxCapacity(e.target.value)}
          placeholder="Sem limite"
        />
      </Field>
      <div style={{ marginTop: 14 }}>
        <SettingRow title="Ativo" description="Inativo não aparece para novas aulas.">
          <Switch checked={active} onChange={setActive} label="Local ativo" />
        </SettingRow>
      </div>
      <FormError error={save.error} />
      <SheetActions>
        <button type="button" className="adm-btn primary block" onClick={submit} disabled={name.trim().length < 2 || save.isPending} aria-busy={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onClose}>
          Cancelar
        </button>
      </SheetActions>
    </div>
  )
}
