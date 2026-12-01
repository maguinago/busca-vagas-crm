const copy = {
  en: {
    title: 'How I built Labuta',
    overview: 'I designed Labuta to keep a job search in one place, from a shortlist and tailored documents to recruiter replies and the next action. You can explore the same interface with fictional applications in the guest view.',
    frontend: 'I built the React interface with Tailwind and shadcn components. Cloudflare Pages serves the frontend and runs the server-side routes. After sign-in, those routes resolve the workspace and load only the data the signed-in user can access.',
    backend: 'I use Supabase for application records and private documents. PostgreSQL row-level security isolates workspaces. The backend links related Gmail messages to applications, and an agent reviews replies before assigning outcome labels.',
    automation: 'I use GPT through Codex as a collaborator for researching roles, reviewing materials against verified career evidence, and driving Playwright. A scoped gateway lets an agent on an Oracle VM run browser tasks and update its own Labuta workspace. I keep final submission and human verification under the candidate’s control.',
    code: 'View the source on GitHub',
  },
  'pt-BR': {
    title: 'Como eu construí o Labuta',
    overview: 'Criei o Labuta para reunir a busca de emprego em um só lugar, da seleção de vagas e dos documentos personalizados até os retornos de recrutadores e as próximas ações. No modo visitante, você pode explorar a mesma interface com candidaturas fictícias.',
    frontend: 'Construí a interface em React com Tailwind e componentes shadcn. O Cloudflare Pages publica o frontend e executa as rotas de servidor. Após o login, essas rotas identificam o espaço de trabalho e carregam apenas os dados que a pessoa pode acessar.',
    backend: 'Uso o Supabase para guardar candidaturas e documentos privados. As políticas de segurança por linha do PostgreSQL isolam os espaços de trabalho. O backend relaciona e-mails do Gmail às candidaturas, e um agente revisa os retornos antes de atribuir etiquetas de resultado.',
    automation: 'Uso GPT pelo Codex para pesquisar vagas, revisar materiais com base em experiências verificadas e operar o Playwright. Um gateway com acesso restrito permite que um agente em uma VM da Oracle execute tarefas no navegador e atualize seu próprio espaço no Labuta. A pessoa candidata mantém o controle sobre o envio e a verificação humana.',
    code: 'Ver o código no GitHub',
  },
}

export default function LabutaAbout({ language, sourceUrl }) {
  const text = copy[language] || copy.en
  return <details className="mb-5 rounded-lg border border-border bg-card px-5 py-4">
    <summary className="cursor-pointer font-semibold">{text.title}</summary>
    <div className="mt-4 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
      <p>{text.overview}</p>
      <p>{text.frontend}</p>
      <p>{text.backend}</p>
      <p>{text.automation}</p>
      {sourceUrl && <p><a className="text-link" href={sourceUrl}>{text.code}</a></p>}
    </div>
  </details>
}
