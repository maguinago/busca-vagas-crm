# Registrar candidaturas pelo agente em zapson

O CRM hospedado é a fonte de consulta e gravação das candidaturas. O agente chama um programa local. O gateway autentica a solicitação no Worker com uma credencial disponível apenas no próprio gateway. O Worker restringe essa rota à área de trabalho da pessoa candidata.

Os currículos e anexos podem ser gerados primeiro em `Resultados`. Envie ao CRM somente a versão destinada à candidatura. O navegador e o Playwright continuam no ambiente isolado da VM.

## Consultar e salvar

```sh
node /projeto/Referencias/Ferramentas/vm-crm-client.mjs listar
node /projeto/Referencias/Ferramentas/vm-crm-client.mjs salvar /tmp/registro.json
node /projeto/Referencias/Ferramentas/vm-crm-client.mjs documento ID resume Empresa/Curriculo.pdf
```

Consulte o CRM antes de registrar uma vaga para evitar duplicatas. Para atualizar, reutilize o `id` existente e o registro completo mais recente. Preserve o histórico, documentos e informações enviadas. Para arquivar, altere `archived` para `true` e salve. Para restaurar, altere para `false`.

Um registro novo usa este formato inicial. Confirme as informações com a pessoa candidata e inclua só fatos sustentados por uma fonte.

```json
{
  "id": "id-estavel-da-vaga",
  "organization": "Empresa",
  "role": "Cargo",
  "status": "shortlisted",
  "url": "https://example.org/vaga",
  "location": "Remoto",
  "pay": "",
  "notes": "",
  "submitted_info": "",
  "starred": false,
  "archived": false,
  "events": [],
  "fields": [],
  "files": {}
}
```

Os principais estados são `shortlisted`, `prepared`, `submitted`, `action_required`, `interview`, `offer`, `rejected` e `closed`. Após confirmar um envio, registre o status e os detalhes apresentados.

O comando `documento` aceita `resume`, `cover`, `formletter` ou `email`. Ele retorna `name` e `url`. Inclua ambos no tipo correspondente em `files` e salve o registro atualizado. O documento só ficará vinculado na interface depois dessa atualização. Os arquivos devem estar em `Resultados` e ter até 12 MiB. Formatos disponíveis incluem PDF e texto.

## Respostas por e-mail

Quando Caroline conectar o Gmail em Labuta, o agente pode procurar mensagens associadas a uma candidatura. O acesso de escrita permite criar um rascunho na conversa original para Caroline revisar no Gmail.

```sh
node /projeto/Referencias/Ferramentas/vm-crm-client.mjs emails ID-DA-VAGA
node /projeto/Referencias/Ferramentas/vm-crm-client.mjs mensagem ID-DA-VAGA ID-DA-MENSAGEM
node /projeto/Referencias/Ferramentas/vm-crm-client.mjs rascunho ID-DA-VAGA ID-DA-MENSAGEM /tmp/resposta.txt
```

## implantação

Inicie `crm-writer.compose.yaml` com `CRM_WORKER_ORIGIN` e `CRM_VM_TOKEN_FILE`. O arquivo da credencial deve estar fora do volume do projeto e ser legível pelo gateway executado como usuário 1000. O socket `/egresso/crm.sock` é acessível para a mesma identidade no container do agente. Nenhuma porta é publicada. A rota do Worker precisa estar disponível antes de fazer verificação com uma candidatura sintética.
