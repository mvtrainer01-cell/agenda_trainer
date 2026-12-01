/**
 * Histórico de ações do painel (docs/ADMIN-GESTAO.md, 11.2): quem alterou o
 * quê e quando (tabela `audit_log`, gravada pelas funções do banco).
 */
import { formatDayMonthNumeric, toIsoDate } from '../../../domain/dates'
import { auditLabel, type AuditEntry } from '../../../domain/management'
import { useAudit } from '../../../queries/managementQueries'
import { initials } from './formUtils'
import { Avatar, ListRow, MgmtScreen, Note, QueryView, SectionTitle } from './ui'

const pad = (n: number) => String(n).padStart(2, '0')

/** "31/12 14:05" */
function formatWhen(date: Date): string {
  return `${formatDayMonthNumeric(toIsoDate(date))} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Campos de `details` que ajudam a entender a ação, em ordem de interesse. */
const USEFUL_DETAILS = ['name', 'email', 'reason', 'day', 'date', 'phone'] as const

function detailSummary(details: Record<string, unknown>): string {
  return USEFUL_DETAILS.map((key) => details[key])
    .filter((value): value is string | number => typeof value === 'string' || typeof value === 'number')
    .map(String)
    .filter((value) => value.trim().length > 0)
    .slice(0, 2)
    .join(' · ')
}

export function AuditScreen({ onBack }: { onBack: () => void }) {
  const audit = useAudit()
  return (
    <MgmtScreen title="Histórico" onBack={onBack}>
      <QueryView query={audit}>
        {(entries) => (
          <>
            <SectionTitle>Últimas {entries.length} ações</SectionTitle>
            <div className="mg-list">
              {entries.length === 0 ? <Note>Nenhuma alteração registrada ainda.</Note> : entries.map((e, i) => <AuditRow key={`${e.at.getTime()}-${i}`} entry={e} />)}
            </div>
          </>
        )}
      </QueryView>
    </MgmtScreen>
  )
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const who = entry.actorName ?? 'Sistema'
  const summary = detailSummary(entry.details)
  return (
    <ListRow
      leading={<Avatar dark={!entry.actorName}>{entry.actorName ? initials(entry.actorName) : '⚙'}</Avatar>}
      title={auditLabel(entry.action)}
      subtitle={[`${who} · ${formatWhen(entry.at)}`, summary].filter(Boolean).join(' · ')}
    />
  )
}
