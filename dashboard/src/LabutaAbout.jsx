import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { Card } from '@/components/ui/card'

const copy = {
  en: {
    title: 'How I built Labuta',
    overview: 'I designed Labuta to keep a job search in one place, from a shortlist and tailored documents to recruiter replies and the next action. You can explore the same interface with fictional openings and portfolio documents drawn from my real experience.',
    workflow: 'In the signed-in workspace I shortlist openings, record which application step I reached, and attach tailored CVs and letters. I can filter by process stage, compare fit ranks, and open related recruiter emails without leaving the application record.',
    readMore: 'See how the private workspace works',
    search: 'I keep my search preferences and enabled job boards in Labuta. I use Codex to find openings, then open the employer’s application in Playwright to check eligibility, see which documents and answers it asks for, and confirm it still accepts applications. I save the furthest step reached and any blocker.',
    evidence: 'I keep a career evidence library with what I did, where I did it, which tools I used, and the outcome. I verify new claims before using them. For each opening, I select the evidence that matches the posting, write a one-page CV and a cover letter when the portal accepts one, then review the wording, layout, and ATS readability.',
    sections: ['Finding and verifying openings', 'From career evidence to a tailored CV', 'Tracking applications', 'Frontend and sign-in', 'Data and Gmail', 'GPT and browser automation'],
    frontend: 'I built the React interface with Tailwind and shadcn components. Cloudflare Pages serves the frontend and runs the server-side routes. After sign-in, those routes resolve the workspace and load only the data the signed-in user can access.',
    backend: 'I use Supabase for application records and private documents. PostgreSQL row-level security isolates workspaces. The backend links related Gmail messages to applications, and an agent reviews replies before assigning outcome labels.',
    automation: 'I use GPT through Codex as a collaborator for researching roles, reviewing materials against verified career evidence, and driving Playwright. A scoped gateway lets an agent on an Oracle VM run browser tasks and update its own Labuta workspace. I keep final submission and human verification under the candidate’s control.',
    code: 'View the source on GitHub',
  },
  'pt-BR': {
    title: 'Como eu construí o Labuta',
    overview: 'Criei o Labuta para reunir a busca de emprego em um só lugar, da seleção de vagas e dos documentos personalizados até os retornos de recrutadores e as próximas ações. No modo visitante, você pode explorar a mesma interface com vagas fictícias e documentos de portfólio feitos a partir da minha experiência real.',
    workflow: 'No painel privado, seleciono vagas, registro a etapa de cada candidatura e anexo currículos e cartas personalizados. Posso filtrar por etapa, comparar a aderência das vagas e abrir e-mails de recrutadores pelo registro da candidatura.',
    readMore: 'Veja como funciona o painel privado',
    search: 'Mantenho no Labuta minhas preferências e os portais habilitados para a busca. Uso o Codex para encontrar vagas e abro a candidatura do empregador no Playwright para conferir a elegibilidade, os documentos e as respostas exigidos e se a vaga ainda aceita inscrições. Registro a última etapa alcançada e o que falta para avançar.',
    evidence: 'Mantenho uma base de experiências com o que fiz, onde trabalhei, quais ferramentas usei e qual foi o resultado. Verifico cada informação nova antes de usá-la. Para cada vaga, seleciono as experiências mais relevantes, escrevo um currículo de uma página e uma carta quando o portal aceita, e reviso o texto, o layout e a leitura pelo ATS.',
    sections: ['Busca e verificação de vagas', 'Das experiências ao currículo personalizado', 'Acompanhamento de candidaturas', 'Interface e login', 'Dados e Gmail', 'GPT e automação no navegador'],
    frontend: 'Construí a interface em React com Tailwind e componentes shadcn. O Cloudflare Pages publica o frontend e executa as rotas de servidor. Após o login, essas rotas identificam o espaço de trabalho e carregam apenas os dados que a pessoa pode acessar.',
    backend: 'Uso o Supabase para guardar candidaturas e documentos privados. As políticas de segurança por linha do PostgreSQL isolam os espaços de trabalho. O backend relaciona e-mails do Gmail às candidaturas, e um agente revisa os retornos antes de atribuir etiquetas de resultado.',
    automation: 'Uso GPT pelo Codex para pesquisar vagas, revisar materiais com base em experiências verificadas e operar o Playwright. Um gateway com acesso restrito permite que um agente em uma VM da Oracle execute tarefas no navegador e atualize seu próprio espaço no Labuta. A pessoa candidata mantém o controle sobre o envio e a verificação humana.',
    code: 'Ver o código no GitHub',
  },
}

export default function LabutaAbout({ language, sourceUrl }) {
  const text = copy[language] || copy.en
  return <Card className="mb-5 gap-2 px-5 py-4" aria-labelledby="about-title">
    <h2 id="about-title" className="text-base font-semibold">{text.title}</h2>
    <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">{text.overview}</p>
    <details className="group">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm py-1 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />{text.readMore}
      </summary>
      <dl className="mt-3 grid gap-x-7 gap-y-4 text-sm leading-relaxed sm:grid-cols-2">
        {[text.search, text.evidence, text.workflow, text.frontend, text.backend, text.automation].map((description, index) =>
          <div key={text.sections[index]}>
            <dt className="font-semibold">{text.sections[index]}</dt>
            <dd className="text-muted-foreground">{description}</dd>
          </div>)}
      </dl>
    </details>
    {sourceUrl && <a className="text-link w-fit text-sm" href={sourceUrl} target="_blank" rel="noreferrer">{text.code} <ArrowUpRight className="size-3.5" aria-hidden="true" /></a>}
  </Card>
}
