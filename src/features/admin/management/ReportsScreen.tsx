/**
 * Relatórios (docs/ADMIN-GESTAO.md, 10.1 a 10.3): ocupação por modalidade,
 * horários mais cheios, presença, alunos com mais faltas e planilha (CSV).
 * Só contam aulas que já aconteceram e não foram canceladas.
 */
import { useState } from 'react'
import { addDays, toIsoDate } from '../../../domain/dates'
import { formatPhone } from '../../../domain/identity'
import { occupancy, toCsv, weekdayLabel } from '../../../domain/management'
import { errorMessage } from '../../../domain/messages'
import { useExportBookings, useModalityConfigs, useReport } from '../../../queries/managementQueries'
import { useToast } from '../../../shared/ui/toastContext'
import { Badge, FormError, ListRow, MgmtScreen, Note, QueryView, SectionTitle, Segmented } from './ui'

const PERIODS = [
  { value: 7, label: '7 dias' },
  { value: 30, label: '30 dias' },
  { value: 90, label: '90 dias' },
] as const
type PeriodDays = (typeof PERIODS)[number]['value']

/** Baixa um texto como arquivo (BOM para o Excel abrir os acentos certo). */
function downloadCsv(content: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob(['﻿', content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function ReportsScreen({ onBack }: { onBack: () => void }) {
  const [days, setDays] = useState<PeriodDays>(30)
  const [today] = useState(() => new Date())
  const to = toIsoDate(today)
  const from = toIsoDate(addDays(today, -(days - 1)))

  const report = useReport(from, to)
  const modalities = useModalityConfigs()
  const exportBookings = useExportBookings()
  const toast = useToast()
  const modalityById = new Map((modalities.data ?? []).map((m) => [m.id, m]))

  function handleExport() {
    exportBookings.mutate(
      { from, to },
      {
        onSuccess: (rows) => {
          if (rows.length === 0) {
            toast('Nenhuma reserva no período')
            return
          }
          downloadCsv(toCsv(rows), `reservas-${to}.csv`)
          toast(`Planilha com ${rows.length} reservas`)
        },
        onError: (error) => toast(errorMessage(error)),
      },
    )
  }

  return (
    <MgmtScreen title="Relatórios" onBack={onBack}>
      <div className="mg-list" style={{ marginTop: 14 }}>
        <Segmented label="Período" value={days} onChange={setDays} options={PERIODS} />
      </div>

      <QueryView query={report}>
        {(r) => {
          const presence = r.attendanceRate
          return (
            <>
              {/* 10.1/10.2: números do período */}
              <div className="mg-kpis">
                <div className="mg-kpi">
                  <b>{occupancy(r.booked, r.capacity)}%</b>
                  <small>Ocupação</small>
                </div>
                <div className="mg-kpi">
                  <b>{presence === null ? '—' : `${presence}%`}</b>
                  <small>Presença</small>
                </div>
                <div className="mg-kpi">
                  <b>{r.activeStudents}</b>
                  <small>Alunos ativos</small>
                </div>
              </div>
              <Note>
                {r.sessions} aulas no período, {r.booked} reservas para {r.capacity} vagas. Presença conta só aulas com chamada feita.
              </Note>

              <SectionTitle>Ocupação por modalidade</SectionTitle>
              <div className="mg-list">
                {r.byModality.length === 0 ? (
                  <Note>Nenhuma aula realizada no período.</Note>
                ) : (
                  r.byModality.map((m) => {
                    const modality = modalityById.get(m.modalityId)
                    const pct = occupancy(m.booked, m.capacity)
                    return (
                      <div key={m.modalityId} className="mg-hbar" style={{ '--c': modality?.color ?? '#16a34a' } as React.CSSProperties}>
                        <div className="mg-hbar-top">
                          {modality?.name ?? m.modalityId}
                          <span>
                            {pct}% · {m.sessions} aulas
                          </span>
                        </div>
                        <div className="mg-track">
                          <i style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              <SectionTitle>Horários mais cheios</SectionTitle>
              <div className="mg-list">
                {r.topSlots.length === 0 ? (
                  <Note>Sem dados no período.</Note>
                ) : (
                  r.topSlots.map((s) => {
                    const modality = modalityById.get(s.modalityId)
                    return (
                      <ListRow
                        key={`${s.weekday}-${s.startTime}-${s.modalityId}`}
                        accent={modality?.color}
                        leading={
                          <div className="mg-time">
                            <b>{s.startTime}</b>
                            <small>{weekdayLabel(s.weekday, 'short')}</small>
                          </div>
                        }
                        title={modality?.name ?? s.modalityId}
                        subtitle={s.fullCount > 0 ? `Lotou em ${s.fullCount} de ${s.sessions} aulas` : `${s.sessions} aulas no período`}
                        trailing={<Badge tone={s.occupancy !== null && s.occupancy >= 100 ? 'red' : 'green'}>{s.occupancy ?? 0}%</Badge>}
                      />
                    )
                  })
                )}
              </div>

              <SectionTitle>Alunos com mais faltas</SectionTitle>
              <div className="mg-list">
                {r.topAbsences.length === 0 ? (
                  <Note>Nenhuma falta registrada no período.</Note>
                ) : (
                  r.topAbsences.map((a) => (
                    <ListRow
                      key={a.phone}
                      title={a.fullName}
                      subtitle={formatPhone(a.phone)}
                      trailing={<Badge tone="red">{a.absences} {a.absences === 1 ? 'falta' : 'faltas'}</Badge>}
                    />
                  ))
                )}
              </div>
            </>
          )
        }}
      </QueryView>

      {/* 10.3: planilha com todas as reservas do período */}
      <div className="mg-list" style={{ marginTop: 16 }}>
        <FormError error={exportBookings.error} />
        <button type="button" className="adm-btn ghost block" onClick={handleExport} disabled={exportBookings.isPending} aria-busy={exportBookings.isPending}>
          {exportBookings.isPending ? 'Gerando planilha…' : '⬇ Exportar planilha (CSV)'}
        </button>
      </div>
    </MgmtScreen>
  )
}
