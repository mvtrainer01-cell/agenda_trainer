/**
 * Regras configuráveis (docs/ADMIN-GESTAO.md, 9.x). O admin edita um rascunho
 * local; "Salvar regras" envia só o que mudou. O banco aplica as mesmas regras
 * (book_class, cancel_booking) e recusa valores fora das faixas.
 */
import { useState } from 'react'
import { SETTINGS_RANGES, type AppSettings } from '../../../domain/management'
import { useAppSettings, useUpdateSettings } from '../../../queries/managementQueries'
import { useToast } from '../../../shared/ui/toastContext'
import { FormError, MgmtScreen, Note, QueryView, SectionTitle, SettingRow, SheetActions, Stepper, Switch } from './ui'

/** Campos desta tela (o aviso fica em "Aviso no app"). */
const RULE_KEYS = [
  'cancelDeadlineHours',
  'bookingWindowWeeks',
  'bookingCutoffMinutes',
  'maxBookingsPerDay',
  'showCoach',
  'waitlistEnabled',
  'penaltyEnabled',
  'penaltyAbsences',
  'penaltyWindowDays',
  'penaltyBlockDays',
] as const satisfies readonly (keyof AppSettings)[]
type RuleKey = (typeof RULE_KEYS)[number]

/** Reservas fecham de 5 em 5 minutos. */
const CUTOFF_STEP = 5

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const settings = useAppSettings()
  return (
    <MgmtScreen title="Regras" onBack={onBack}>
      {/* `key`: depois de salvar, o rascunho recomeça dos valores novos. */}
      <QueryView query={settings}>{(saved) => <SettingsForm key={JSON.stringify(saved)} saved={saved} />}</QueryView>
    </MgmtScreen>
  )
}

const hours = (v: number) => (v === 0 ? 'Início' : `${v}h`)
const weeks = (v: number) => `${v} sem`
const minutes = (v: number) => (v === 0 ? 'Início' : `${v} min`)
const perDay = (v: number) => (v === 0 ? 'Livre' : String(v))
const days = (v: number) => `${v} d`

function SettingsForm({ saved }: { saved: AppSettings }) {
  const update = useUpdateSettings()
  const toast = useToast()
  const [draft, setDraft] = useState<AppSettings>(saved)

  const set = <K extends RuleKey>(key: K, value: AppSettings[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const changed = RULE_KEYS.filter((k) => draft[k] !== saved[k])

  function save() {
    const changes: Partial<AppSettings> = {}
    for (const key of changed) Object.assign(changes, { [key]: draft[key] })
    update.mutate(changes, { onSuccess: () => toast('Regras salvas') })
  }

  /** Stepper com os limites do banco (SETTINGS_RANGES). */
  const stepper = (key: keyof typeof SETTINGS_RANGES, label: string, format: (v: number) => string) => (
    <Stepper label={label} value={draft[key]} min={SETTINGS_RANGES[key].min} max={SETTINGS_RANGES[key].max} format={format} onChange={(v) => set(key, v)} />
  )

  const cutoff = SETTINGS_RANGES.bookingCutoffMinutes

  return (
    <>
      <SectionTitle>Reservas (9.1 a 9.4)</SectionTitle>
      <div className="mg-list">
        <SettingRow title="Prazo para cancelar" description="O aluno só cancela até este tempo antes da aula. Depois disso, a vaga fica presa.">
          {stepper('cancelDeadlineHours', 'prazo para cancelar', hours)}
        </SettingRow>
        <SettingRow title="Semanas na agenda" description="Quantas semanas o aluno enxerga e pode reservar, contando a atual.">
          {stepper('bookingWindowWeeks', 'semanas visíveis', weeks)}
        </SettingRow>
        <SettingRow title="Reservas fecham antes" description="Minutos antes do início em que a aula para de aceitar reservas. 'Início' = até começar.">
          <Stepper
            label="minutos antes do início"
            value={draft.bookingCutoffMinutes}
            min={cutoff.min}
            max={cutoff.max}
            format={minutes}
            onChange={(v) => {
              const step = v > draft.bookingCutoffMinutes ? CUTOFF_STEP : -CUTOFF_STEP
              set('bookingCutoffMinutes', Math.min(cutoff.max, Math.max(cutoff.min, draft.bookingCutoffMinutes + step)))
            }}
          />
        </SettingRow>
        <SettingRow title="Limite de reservas por dia" description="Quantas aulas o mesmo aluno pode reservar no mesmo dia. 'Livre' = sem limite.">
          {stepper('maxBookingsPerDay', 'limite por dia', perDay)}
        </SettingRow>
      </div>

      <SectionTitle>Agenda do aluno</SectionTitle>
      <div className="mg-list">
        <SettingRow title="Mostrar professor ao aluno" description="Exibe o nome do professor no card da aula.">
          <Switch label="Mostrar professor ao aluno" checked={draft.showCoach} onChange={(v) => set('showCoach', v)} />
        </SettingRow>
        <SettingRow title="Lista de espera (9.6)" description="Quando a aula lota, o aluno entra na fila. Se abrir vaga, o primeiro da fila é reservado sozinho.">
          <Switch label="Lista de espera" checked={draft.waitlistEnabled} onChange={(v) => set('waitlistEnabled', v)} />
        </SettingRow>
      </div>

      <SectionTitle>Faltas (9.5)</SectionTitle>
      <div className="mg-list">
        <SettingRow title="Penalidade por falta" description="Quem falta demais fica um tempo sem poder reservar. Só contam aulas com chamada feita.">
          <Switch label="Penalidade por falta" checked={draft.penaltyEnabled} onChange={(v) => set('penaltyEnabled', v)} />
        </SettingRow>
        {draft.penaltyEnabled && (
          <>
            <SettingRow title="Faltas para bloquear" description="Número de faltas dentro do período abaixo.">
              {stepper('penaltyAbsences', 'faltas para bloquear', String)}
            </SettingRow>
            <SettingRow title="Período contado" description="Olha as faltas destes últimos dias.">
              {stepper('penaltyWindowDays', 'dias contados', days)}
            </SettingRow>
            <SettingRow title="Tempo de bloqueio" description="Dias sem reservar, contados a partir da última falta.">
              {stepper('penaltyBlockDays', 'dias de bloqueio', days)}
            </SettingRow>
            <Note>
              Hoje: {draft.penaltyAbsences} {draft.penaltyAbsences === 1 ? 'falta' : 'faltas'} em {draft.penaltyWindowDays} dias bloqueiam as reservas por{' '}
              {draft.penaltyBlockDays} dias.
            </Note>
          </>
        )}
      </div>

      <div className="mg-list">
        <FormError error={update.error} />
        <SheetActions>
          <button type="button" className="adm-btn primary block" onClick={save} disabled={update.isPending || changed.length === 0} aria-busy={update.isPending}>
            {update.isPending ? 'Salvando…' : changed.length ? 'Salvar regras' : 'Nada alterado'}
          </button>
          {changed.length > 0 && (
            <button type="button" className="adm-btn ghost block" onClick={() => setDraft(saved)} disabled={update.isPending}>
              Desfazer alterações
            </button>
          )}
        </SheetActions>
      </div>
    </>
  )
}
