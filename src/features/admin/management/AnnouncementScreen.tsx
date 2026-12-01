/**
 * Aviso no topo da agenda do aluno (docs/ADMIN-GESTAO.md, 10.4).
 * Guardado em `app_settings` (announcement_text / announcement_until).
 */
import { useState } from 'react'
import { toIsoDate } from '../../../domain/dates'
import { LIMITS, type AppSettings } from '../../../domain/management'
import { useAppSettings, useUpdateSettings } from '../../../queries/managementQueries'
import { useToast } from '../../../shared/ui/toastContext'
import { Field, FormError, MgmtScreen, Note, QueryView, SectionTitle, SheetActions } from './ui'

export function AnnouncementScreen({ onBack }: { onBack: () => void }) {
  const settings = useAppSettings()
  return (
    <MgmtScreen title="Aviso no app" onBack={onBack}>
      <QueryView query={settings}>{(saved) => <AnnouncementForm key={`${saved.announcementText}|${saved.announcementUntil}`} saved={saved} />}</QueryView>
    </MgmtScreen>
  )
}

function AnnouncementForm({ saved }: { saved: AppSettings }) {
  const update = useUpdateSettings()
  const toast = useToast()
  const [text, setText] = useState(saved.announcementText ?? '')
  const [until, setUntil] = useState(saved.announcementUntil ?? '')

  const [today] = useState(() => toIsoDate(new Date()))
  const active = !!saved.announcementText && (!saved.announcementUntil || saved.announcementUntil >= today)

  function publish() {
    update.mutate(
      { announcementText: text.trim(), announcementUntil: until || null },
      { onSuccess: () => toast('Aviso publicado') },
    )
  }

  function remove() {
    update.mutate({ announcementText: null, announcementUntil: null }, { onSuccess: () => toast('Aviso removido') })
  }

  return (
    <>
      <Note>
        {active
          ? 'Há um aviso no ar: todos os alunos veem no topo da agenda.'
          : saved.announcementText
            ? 'O aviso salvo já venceu e não aparece mais.'
            : 'Nenhum aviso no ar.'}
      </Note>

      <div className="mg-list">
        <Field label="Mensagem" htmlFor="ann-text" hint={`${text.length}/${LIMITS.announcementMax} caracteres`}>
          <textarea
            id="ann-text"
            className="adm-input"
            rows={3}
            maxLength={LIMITS.announcementMax}
            placeholder="Ex.: 🎄 Academia fechada dia 25/12. Boas festas!"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <Field label="Mostrar até (opcional)" htmlFor="ann-until" hint="Depois desta data o aviso some sozinho. Vazio = até você remover.">
          <input id="ann-until" className="adm-input" type="date" min={today} value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      </div>

      {text.trim() && (
        <>
          <SectionTitle>Prévia</SectionTitle>
          <Note tone="warn">📢 {text.trim()}</Note>
        </>
      )}

      <div className="mg-list">
        <FormError error={update.error} />
        <SheetActions>
          <button type="button" className="adm-btn primary block" onClick={publish} disabled={update.isPending || !text.trim()} aria-busy={update.isPending}>
            {update.isPending ? 'Salvando…' : 'Publicar aviso'}
          </button>
          {saved.announcementText && (
            <button type="button" className="adm-btn danger block" onClick={remove} disabled={update.isPending}>
              Remover aviso
            </button>
          )}
        </SheetActions>
      </div>
    </>
  )
}
