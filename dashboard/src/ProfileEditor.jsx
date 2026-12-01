import { useEffect, useState } from 'react'
import { Button } from './components/ui/button'
import { Textarea } from './components/ui/textarea'
import { searchSites } from './searchSites'

const sections = [
  ['Search preferences', 'Preferências de busca', [
    ['targetRoles', 'Target roles', 'Cargos desejados'],
    ['preferredLevels', 'Seniority', 'Senioridade'],
    ['starCriteria', 'When to star a job', 'Quando favoritar uma vaga'],
    ['workLocations', 'Locations and work arrangements', 'Locais e modelos de trabalho'],
    ['compensation', 'Compensation preferences', 'Preferências de remuneração'],
    ['employmentTypes', 'Employment and contract types', 'Tipos de contratação'],
    ['availability', 'Availability and working hours', 'Disponibilidade e horário'],
  ]],
  ['Application facts', 'Dados para candidaturas', [
    ['identity', 'Contact and personal details', 'Contato e dados pessoais'],
    ['nationality', 'Nationalities and citizenship', 'Nacionalidades e cidadania'],
    ['workAuthorization', 'Visas and work authorization', 'Vistos e autorização de trabalho'],
    ['education', 'Education', 'Formação'],
    ['languages', 'Languages', 'Idiomas'],
    ['screeningAnswers', 'Saved screening answers and role-specific pay', 'Respostas salvas e remuneração por vaga', 12],
    ['masterNotes', 'Master profile reference', 'Referência do perfil completo', 20],
  ]],
  ['Career evidence', 'Evidências profissionais', [
    ['careerEvidence', 'Career evidence library', 'Biblioteca de evidências', 20],
    ['reviewQueue', 'Claims to review', 'Alegações para revisão', 15],
  ]],
]

export default function ProfileEditor({ language }) {
  const pt = language === 'pt-BR'
  const str = (english, portuguese) => pt ? portuguese : english
  const [profile, setProfile] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/profile', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error()
        setProfile(await response.json())
      }).catch(error => {
        if (error.name !== 'AbortError') setError('load')
      })
    return () => controller.abort()
  }, [])

  async function save(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)
    try {
      const response = await fetch('/api/profile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile),
      })
      if (!response.ok) {
        setError(response.status === 409 ? 'conflict' : 'save')
        return
      }
      setProfile(await response.json())
      setMessage(str('Profile saved.', 'Perfil salvo.'))
    } catch {
      setError('save')
    } finally {
      setSaving(false)
    }
  }

  const errors = {
    load: str('The profile could not be loaded.', 'Não foi possível carregar o perfil.'),
    save: str('The profile could not be saved.', 'Não foi possível salvar o perfil.'),
    conflict: str('The profile was updated elsewhere. Reload to get the latest version.', 'O perfil foi alterado em outro lugar. Recarregue para obter a versão mais recente.'),
  }
  return <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
    <a href="/" className="text-link">{str('← Back to applications', '← Voltar às candidaturas')}</a>
    <h1 className="mt-4 text-3xl font-semibold">{str('Job search profile', 'Perfil de busca de vagas')}</h1>
    <p className="mt-2 text-muted-foreground">{str('Your private preferences, reusable answers, and career evidence.', 'Suas preferências privadas, respostas reutilizáveis e evidências profissionais.')}</p>
    {error && <p role="alert" className="mt-3 text-destructive">{errors[error]}</p>}
    {message && <p role="status" className="mt-3">{message}</p>}
    {!profile && !error && <p role="status" className="mt-3">{str('Loading profile…', 'Carregando perfil…')}</p>}
    {profile && <form onSubmit={save} className="mt-6">
      <nav aria-label={str('Profile sections', 'Seções do perfil')} className="mb-5 flex flex-wrap gap-2">
        {sections.map(([en, br], index) => <Button key={en} type="button"
          variant={index === active ? 'default' : 'outline'} aria-pressed={index === active}
          onClick={() => setActive(index)}>{str(en, br)}</Button>)}
      </nav>
      <fieldset disabled={saving} className="grid gap-4 rounded-lg border border-border bg-card p-5">
        {sections[active][2].map(([key, en, br, rows = 3]) => <label key={key} className="grid gap-1.5 text-sm font-medium">
          {str(en, br)}
          <Textarea name={key} rows={rows} value={profile.record[key] ?? ''}
            onChange={event => {
              const value = event.target.value
              setMessage('')
              setProfile(previous => ({ ...previous, record: { ...previous.record, [key]: value } }))
            }} />
        </label>)}
        {active === 0 && <fieldset className="grid gap-2 rounded-md border border-border p-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{str('Sites to search', 'Sites para pesquisar')}</legend>
          {searchSites.map(([key, en, br]) => <label key={key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={(profile.record.searchSites ?? searchSites.map(([id]) => id)).includes(key)}
              onChange={event => {
                const checked = event.target.checked
                setMessage('')
                setProfile(previous => {
                  const selected = new Set(previous.record.searchSites ?? searchSites.map(([id]) => id))
                  if (checked) selected.add(key)
                  else selected.delete(key)
                  return { ...previous, record: { ...previous.record, searchSites: Array.from(selected) } }
                })
              }} />
            {str(en, br)}
          </label>)}
        </fieldset>}
      </fieldset>
      <Button type="submit" disabled={saving} className="mt-5">{saving ? str('Saving…', 'Salvando…') : str('Save profile', 'Salvar perfil')}</Button>
    </form>}
  </main>
}
