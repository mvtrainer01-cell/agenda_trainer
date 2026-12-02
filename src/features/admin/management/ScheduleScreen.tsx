/**
 * Gestão → Grade semanal (docs/ADMIN-GESTAO.md, 5.x).
 * Cada horário repete toda semana. Mudanças refazem as aulas futuras SEM
 * reserva; as que já têm reserva ficam como estão.
 */
import { useState } from 'react'
import {
  weekdayLabel,
  WEEKDAYS,
  type Location,
  type ModalityConfig,
  type ScheduleTemplate,
  type StaffMember,
  type Weekday,
} from '../../../domain/management'
import { errorMessage } from '../../../domain/messages'
import { useDeleteTemplate, useLocations, useModalityConfigs, useSaveTemplate, useStaff, useTemplates } from '../../../queries/managementQueries'
import { BottomSheet } from '../../../shared/ui/BottomSheet'
import { useToast } from '../../../shared/ui/toastContext'
import { parseOptionalInt } from './formUtils'
import { Badge, Field, FormError, ListRow, MgmtScreen, Note, QueryView, Segmented, SettingRow, SheetActions, Switch } from './ui'

/** "2026-12-15" → "15/12" */
const shortDate = (iso: string) => {
  const [, month, day] = iso.split('-')
  return `${day}/${month}`
}

/** Segunda a sábado de hoje, ou segunda se for domingo. */
function todayWeekday(): Weekday {
  const day = new Date().getDay() // 0 = domingo
  return (day === 0 ? 1 : day) as Weekday
}

type Editing = ScheduleTemplate | 'new' | null

/** Valor do filtro "todas as modalidades". */
const ALL = 'all'

export function ScheduleScreen({ onBack }: { onBack: () => void }) {
  const templates = useTemplates()
  const modalities = useModalityConfigs()
  const locations = useLocations()
  const staff = useStaff()
  const [weekday, setWeekday] = useState<Weekday>(todayWeekday)
  // Filtro por modalidade: continua ao trocar de dia (ex.: ver só Musculação na semana).
  const [modalityFilter, setModalityFilter] = useState<string>(ALL)
  const [editing, setEditing] = useState<Editing>(null)

  const modalityList = modalities.data ?? []
  const locationList = locations.data ?? []
  const members = staff.data?.members ?? []

  return (
    <MgmtScreen title="Grade semanal" onBack={onBack}>
      <QueryView query={templates}>
        {(list) => {
          const matches = (t: ScheduleTemplate) => modalityFilter === ALL || t.modalityId === modalityFilter
          const count = (d: Weekday) => list.filter((t) => t.weekday === d && matches(t)).length
          const ofDay = list.filter((t) => t.weekday === weekday && matches(t)).sort((a, b) => a.startTime.localeCompare(b.startTime))
          const filterOptions = [
            { value: ALL, label: 'Todas' },
            ...modalityList.filter((m) => list.some((t) => t.modalityId === m.id)).map((m) => ({ value: m.id, label: m.name, color: m.color })),
          ]
          return (
            <>
              <div className="mg-list" style={{ marginTop: 14 }}>
                <Segmented
                  label="Dia da semana"
                  options={WEEKDAYS.map((d) => ({ value: d.value, label: `${d.short} (${count(d.value)})` }))}
                  value={weekday}
                  onChange={setWeekday}
                />
                {filterOptions.length > 2 && (
                  <Segmented label="Filtrar por modalidade" options={filterOptions} value={modalityFilter} onChange={setModalityFilter} />
                )}
              </div>
              <div className="mg-sec">
                <span>
                  {weekdayLabel(weekday)} · {ofDay.length} {ofDay.length === 1 ? 'horário' : 'horários'}
                </span>
                <button type="button" className="adm-btn primary sm" onClick={() => setEditing('new')} disabled={modalityList.length === 0}>
                  + Horário
                </button>
              </div>
              <div className="mg-list">
                {ofDay.length === 0 && <Note>{modalityFilter === ALL ? 'Nenhum horário neste dia.' : 'Nenhum horário desta modalidade neste dia.'}</Note>}
                {ofDay.map((t) => (
                  <TemplateRow key={t.id} template={t} modalities={modalityList} locations={locationList} members={members} onOpen={() => setEditing(t)} />
                ))}
              </div>
              <Note>
                Mudanças valem para as aulas <b>ainda sem reserva</b>. Aulas futuras que já têm reserva continuam como estão.
              </Note>
            </>
          )
        }}
      </QueryView>

      <BottomSheet open={editing !== null} onClose={() => setEditing(null)} label="Horário da grade">
        {editing !== null && (
          <TemplateForm
            key={editing === 'new' ? `new-${weekday}` : editing.id}
            template={editing === 'new' ? null : editing}
            defaultWeekday={weekday}
            modalities={modalityList}
            locations={locationList}
            members={members}
            onClose={() => setEditing(null)}
          />
        )}
      </BottomSheet>
    </MgmtScreen>
  )
}

function TemplateRow({ template: t, modalities, locations, members, onOpen }: {
  template: ScheduleTemplate
  modalities: ModalityConfig[]
  locations: Location[]
  members: StaffMember[]
  onOpen: () => void
}) {
  const modality = modalities.find((m) => m.id === t.modalityId)
  // Valores efetivos: o do horário, senão o da modalidade.
  const capacity = t.capacity ?? modality?.capacity
  const locationId = t.locationId ?? modality?.locationId ?? null
  const coachId = t.coachId ?? modality?.coachId ?? null
  const details = [
    capacity !== undefined ? `${capacity} vagas` : null,
    locations.find((l) => l.id === locationId)?.name ?? null,
    members.find((m) => m.userId === coachId)?.fullName ?? null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <ListRow
      accent={modality?.color ?? '#c0c4cc'}
      leading={
        <div className="mg-time">
          <b>{t.startTime}</b>
          <small>{modality ? `${modality.durationMin} min` : ''}</small>
        </div>
      }
      title={modality?.name ?? t.modalityId}
      subtitle={details}
      muted={!t.active}
      trailing={
        !t.active ? (
          <Badge tone="off">Pausado</Badge>
        ) : t.validFrom ? (
          <Badge tone="green">A partir de {shortDate(t.validFrom)}</Badge>
        ) : undefined
      }
      onClick={onOpen}
    />
  )
}

/** 5.2 a 5.5: criar, editar, pausar e remover horário. */
function TemplateForm({ template, defaultWeekday, modalities, locations, members, onClose }: {
  template: ScheduleTemplate | null
  defaultWeekday: Weekday
  modalities: ModalityConfig[]
  locations: Location[]
  members: StaffMember[]
  onClose: () => void
}) {
  const save = useSaveTemplate()
  const remove = useDeleteTemplate()
  const toast = useToast()
  const activeModalities = modalities.filter((m) => m.active || m.id === template?.modalityId)
  const [weekday, setWeekday] = useState<Weekday>(template?.weekday ?? defaultWeekday)
  const [startTime, setStartTime] = useState(template?.startTime ?? '07:00')
  const [modalityId, setModalityId] = useState(template?.modalityId ?? activeModalities[0]?.id ?? '')
  const [capacity, setCapacity] = useState(template?.capacity ? String(template.capacity) : '')
  const [locationId, setLocationId] = useState(template?.locationId ?? '')
  const [coachId, setCoachId] = useState(template?.coachId ?? '')
  const [active, setActive] = useState(template?.active ?? true)
  const [validFrom, setValidFrom] = useState(template?.validFrom ?? '')

  const modality = modalities.find((m) => m.id === modalityId)
  const capacityNum = parseOptionalInt(capacity)
  const valid = /^\d{2}:\d{2}$/.test(startTime) && modalityId !== '' && (capacity.trim() === '' || (capacityNum !== null && capacityNum >= 1))

  const keptMessage = (kept: number) =>
    kept > 0 ? ` ${kept} ${kept === 1 ? 'aula futura com reserva ficou' : 'aulas futuras com reserva ficaram'} como estava${kept === 1 ? '' : 'm'}.` : ''

  function submit() {
    if (!valid) return
    save.mutate(
      {
        id: template?.id ?? null,
        weekday,
        startTime,
        modalityId,
        capacity: capacityNum,
        locationId: locationId || null,
        coachId: coachId || null,
        active,
        validFrom: validFrom || null,
      },
      {
        onSuccess: (result) => {
          toast(`Horário salvo.${keptMessage(result.kept)}`)
          onClose()
        },
      },
    )
  }

  function handleRemove() {
    if (!template || !window.confirm('Remover este horário da grade? Aulas futuras sem reserva somem; as com reserva continuam.')) return
    remove.mutate(template.id, {
      onSuccess: (kept) => {
        toast(`Horário removido.${keptMessage(kept)}`)
        onClose()
      },
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <div className="mg-sheet">
      <h3>{template ? 'Editar horário' : 'Novo horário'}</h3>
      <p className="mg-sub">Repete toda semana. Para mudar uma aula só, abra a aula em Aulas → Gerenciar aula.</p>
      <Field label="Dia da semana">
        <Segmented label="Dia da semana" options={WEEKDAYS.map((d) => ({ value: d.value, label: d.short }))} value={weekday} onChange={setWeekday} />
      </Field>
      <div className="mg-two">
        <Field label="Início" htmlFor="tpl-time">
          <input id="tpl-time" className="adm-input" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
        </Field>
        <Field label="Vagas" htmlFor="tpl-cap">
          <input
            id="tpl-cap"
            className="adm-input"
            type="number"
            inputMode="numeric"
            min={1}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder={modality ? `Padrão: ${modality.capacity}` : 'Padrão'}
          />
        </Field>
      </div>
      <Field label="Modalidade">
        <Segmented
          label="Modalidade"
          options={activeModalities.map((m) => ({ value: m.id, label: m.name, color: m.color }))}
          value={modalityId}
          onChange={setModalityId}
        />
      </Field>
      <Field label="Local" htmlFor="tpl-loc">
        <select id="tpl-loc" className="adm-input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
          <option value="">Padrão da modalidade</option>
          {locations
            .filter((l) => l.active || l.id === template?.locationId)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Professor (opcional)" htmlFor="tpl-coach">
        <select id="tpl-coach" className="adm-input" value={coachId} onChange={(e) => setCoachId(e.target.value)}>
          <option value="">Padrão da modalidade</option>
          {members
            .filter((m) => m.active || m.userId === template?.coachId)
            .map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Vale a partir de (opcional)" htmlFor="tpl-from" hint="Vazio = já vale nesta semana.">
        <input id="tpl-from" className="adm-input" type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
      </Field>
      <div style={{ marginTop: 14 }}>
        <SettingRow title="Ativo" description="Pausado não gera aulas (ex.: férias do professor).">
          <Switch checked={active} onChange={setActive} label="Horário ativo" />
        </SettingRow>
      </div>
      <FormError error={save.error} />
      <SheetActions>
        <button type="button" className="adm-btn primary block" onClick={submit} disabled={!valid || save.isPending} aria-busy={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar horário'}
        </button>
        {template && (
          <button type="button" className="adm-btn danger block" onClick={handleRemove} disabled={remove.isPending} aria-busy={remove.isPending}>
            Remover horário
          </button>
        )}
        <button type="button" className="adm-btn ghost block" onClick={onClose}>
          Cancelar
        </button>
      </SheetActions>
    </div>
  )
}
