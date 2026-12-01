/**
 * Gestão → Modalidades (docs/ADMIN-GESTAO.md, 4.x).
 * Mudanças refazem as aulas futuras SEM reserva; as com reserva ficam como estavam.
 */
import { useState } from 'react'
import { LIMITS, MODALITY_COLORS, type Location, type ModalityConfig, type StaffMember } from '../../../domain/management'
import { useLocations, useModalityConfigs, useSaveModality, useStaff } from '../../../queries/managementQueries'
import { BottomSheet } from '../../../shared/ui/BottomSheet'
import { useToast } from '../../../shared/ui/toastContext'
import { parseOptionalInt } from './formUtils'
import { Badge, ColorDot, Field, FormError, ListRow, MgmtScreen, Note, QueryView, SectionTitle, SettingRow, SheetActions, Switch } from './ui'

type Editing = ModalityConfig | 'new' | null

export function ModalitiesScreen({ onBack }: { onBack: () => void }) {
  const modalities = useModalityConfigs()
  const locations = useLocations()
  const staff = useStaff()
  const [editing, setEditing] = useState<Editing>(null)

  const locationList = locations.data ?? []
  const members = staff.data?.members ?? []
  const locationName = (id: string | null) => locationList.find((l) => l.id === id)?.name ?? 'Sem local'

  return (
    <MgmtScreen title="Modalidades" onBack={onBack}>
      <QueryView query={modalities}>
        {(list) => (
          <>
            <SectionTitle
              action={
                <button type="button" className="adm-btn primary sm" onClick={() => setEditing('new')}>
                  + Nova
                </button>
              }
            >
              {list.length} {list.length === 1 ? 'modalidade' : 'modalidades'}
            </SectionTitle>
            <div className="mg-list">
              {list.map((m) => (
                <ListRow
                  key={m.id}
                  accent={m.color}
                  leading={<ColorDot color={m.color} />}
                  title={m.name}
                  subtitle={`${m.capacity} vagas · ${m.durationMin} min · ${locationName(m.locationId)} · ${m.templateCount} ${m.templateCount === 1 ? 'horário' : 'horários'}`}
                  muted={!m.active}
                  trailing={m.active ? undefined : <Badge tone="off">Inativa</Badge>}
                  onClick={() => setEditing(m)}
                />
              ))}
            </div>
            <Note>Mudanças valem para as aulas futuras ainda sem reserva. As que já têm reserva continuam como estão.</Note>
          </>
        )}
      </QueryView>

      <BottomSheet open={editing !== null} onClose={() => setEditing(null)} label="Modalidade">
        {editing !== null && (
          <ModalityForm
            key={editing === 'new' ? 'new' : editing.id}
            modality={editing === 'new' ? null : editing}
            locations={locationList}
            members={members}
            onClose={() => setEditing(null)}
          />
        )}
      </BottomSheet>
    </MgmtScreen>
  )
}

/** 4.1 a 4.3: dados da modalidade. */
function ModalityForm({ modality, locations, members, onClose }: {
  modality: ModalityConfig | null
  locations: Location[]
  members: StaffMember[]
  onClose: () => void
}) {
  const save = useSaveModality()
  const toast = useToast()
  const [name, setName] = useState(modality?.name ?? '')
  const [color, setColor] = useState<string>(modality?.color ?? MODALITY_COLORS[0])
  const [capacity, setCapacity] = useState(String(modality?.capacity ?? 15))
  const [duration, setDuration] = useState(String(modality?.durationMin ?? 60))
  const [locationId, setLocationId] = useState(modality?.locationId ?? '')
  const [coachId, setCoachId] = useState(modality?.coachId ?? '')
  const [sortOrder, setSortOrder] = useState(modality ? String(modality.sortOrder) : '')
  const [active, setActive] = useState(modality?.active ?? true)

  const capacityNum = parseOptionalInt(capacity)
  const durationNum = parseOptionalInt(duration)
  // Mostra locais ativos e o atual (mesmo se inativo), para não perder a seleção.
  const locationOptions = locations.filter((l) => l.active || l.id === modality?.locationId)
  const coachOptions = members.filter((m) => m.active || m.userId === modality?.coachId)
  const selectedLocation = locations.find((l) => l.id === locationId)
  const overLocation = selectedLocation?.maxCapacity != null && capacityNum !== null && capacityNum > selectedLocation.maxCapacity

  const valid =
    name.trim().length >= 2 &&
    capacityNum !== null && capacityNum >= 1 && capacityNum <= LIMITS.capacityMax &&
    durationNum !== null && durationNum >= LIMITS.durationMin && durationNum <= LIMITS.durationMax

  function submit() {
    if (!valid || capacityNum === null || durationNum === null) return
    save.mutate(
      {
        id: modality?.id ?? null,
        name,
        color,
        capacity: capacityNum,
        durationMin: durationNum,
        locationId: locationId || null,
        coachId: coachId || null,
        sortOrder: parseOptionalInt(sortOrder) ?? modality?.sortOrder ?? 0,
        active,
      },
      {
        onSuccess: (result) => {
          toast(
            result.kept > 0
              ? `Modalidade salva. ${result.kept} ${result.kept === 1 ? 'aula futura com reserva manteve' : 'aulas futuras com reserva mantiveram'} os dados antigos.`
              : 'Modalidade salva',
          )
          onClose()
        },
      },
    )
  }

  return (
    <div className="mg-sheet">
      <h3>{modality ? 'Editar modalidade' : 'Nova modalidade'}</h3>
      <Field label="Nome" htmlFor="mod-name">
        <input id="mod-name" className="adm-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Funcional" />
      </Field>
      <Field label="Cor">
        <div className="mg-colors" role="radiogroup" aria-label="Cor">
          {MODALITY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === color}
              aria-label={`Cor ${c}`}
              className={c === color ? 'on' : ''}
              style={{ background: c }}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
      </Field>
      <div className="mg-two">
        <Field label="Vagas" htmlFor="mod-cap">
          <input id="mod-cap" className="adm-input" type="number" inputMode="numeric" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </Field>
        <Field label="Duração (min)" htmlFor="mod-dur">
          <input id="mod-dur" className="adm-input" type="number" inputMode="numeric" min={LIMITS.durationMin} max={LIMITS.durationMax} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </Field>
      </div>
      <Field label="Local padrão" htmlFor="mod-loc">
        <select id="mod-loc" className="adm-input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
          <option value="">Sem local</option>
          {locationOptions.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Field>
      {overLocation && selectedLocation && (
        <Note tone="warn">
          ⚠️ {selectedLocation.name} comporta até {selectedLocation.maxCapacity} pessoas, e a modalidade tem {capacityNum} vagas.
        </Note>
      )}
      <Field label="Professor padrão (opcional)" htmlFor="mod-coach">
        <select id="mod-coach" className="adm-input" value={coachId} onChange={(e) => setCoachId(e.target.value)}>
          <option value="">Nenhum</option>
          {coachOptions.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.fullName}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Ordem nos filtros" htmlFor="mod-order" hint="Menor aparece primeiro. Vazio = no fim.">
        <input id="mod-order" className="adm-input" type="number" inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
      </Field>
      <div style={{ marginTop: 14 }}>
        <SettingRow title="Ativa" description="Desativar tira da agenda e mantém o histórico.">
          <Switch checked={active} onChange={setActive} label="Modalidade ativa" />
        </SettingRow>
      </div>
      <FormError error={save.error} />
      <SheetActions>
        <button type="button" className="adm-btn primary block" onClick={submit} disabled={!valid || save.isPending} aria-busy={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onClose}>
          Cancelar
        </button>
      </SheetActions>
    </div>
  )
}
