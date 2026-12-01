import { useEffect, useState } from 'react'
import { formatPhone } from '../../../domain/identity'
import { attendanceRate, type StudentSummary } from '../../../domain/management'
import { useStudents } from '../../../queries/managementQueries'
import { AdminHeader } from '../AdminHeader'
import { StudentSheet } from './StudentSheet'
import { initials } from './formUtils'
import { Avatar, Badge, ListRow, Note, QueryView, SectionTitle } from './ui'

/** Espera o admin parar de digitar antes de buscar. */
function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

/** Aba "Alunos" (8.x): lista agrupada por celular, busca e ficha do aluno. */
export function StudentsScreen() {
  const [text, setText] = useState('')
  const search = useDebounced(text.trim(), 300)
  const students = useStudents(search)
  const [selected, setSelected] = useState<string | null>(null)

  return (
    <div className="adm">
      <AdminHeader title="Alunos" />
      <div className="adm-content">
        <div className="adm-inner mg-body">
          <div className="mg-search">
            <input
              className="adm-input"
              type="search"
              placeholder="Buscar por nome ou celular"
              aria-label="Buscar aluno por nome ou celular"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>

          <QueryView query={students}>
            {(list) => (
              <>
                <SectionTitle>
                  {list.length} {list.length === 1 ? 'aluno' : 'alunos'}
                </SectionTitle>
                {list.length === 0 ? (
                  <Note>{search ? 'Nenhum aluno encontrado.' : 'Os alunos aparecem aqui depois da primeira reserva.'}</Note>
                ) : (
                  <div className="mg-list">
                    {list.map((s) => (
                      <StudentRow key={s.phone} student={s} onOpen={() => setSelected(s.phone)} />
                    ))}
                  </div>
                )}
                <Note>% = presença nas aulas reservadas com chamada feita (últimos 30 dias).</Note>
              </>
            )}
          </QueryView>
        </div>
      </div>

      <StudentSheet phone={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

function StudentRow({ student, onOpen }: { student: StudentSummary; onOpen: () => void }) {
  const rate = attendanceRate(student.attended30d, student.absences30d)
  const details = [formatPhone(student.phone), student.planName, student.devices > 1 ? `${student.devices} aparelhos` : null].filter(Boolean).join(' · ')
  return (
    <ListRow
      leading={<Avatar>{initials(student.fullName)}</Avatar>}
      title={student.fullName}
      subtitle={details}
      muted={student.blocked}
      trailing={student.blocked ? <Badge tone="red">Bloqueado</Badge> : rate !== null ? <Badge tone={rate >= 70 ? 'green' : 'off'}>{rate}%</Badge> : undefined}
      onClick={onOpen}
    />
  )
}
