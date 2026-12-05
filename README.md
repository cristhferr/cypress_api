# Cypress API — Produtos

Este projeto executa diretamente no Cypress 46 cenários da API de produtos, escritos em JavaScript e usando `cy.request()`. A suíte autentica uma vez, prepara pares válidos de categoria e fornecedor e testa paginação, cadastro, atualização e exclusão. Cada cenário prepara os próprios produtos, e os filtros de categoria/fornecedor são derivados dos dados retornados pela API. Não depende da collection do Postman nem dos arquivos ou diretório do Selenium Java.

## Documentação da API

A documentação Swagger da API está disponível em [https://northwind-test-platform.vercel.app/api-docs](https://northwind-test-platform.vercel.app/api-docs).

## Configuração

Requer Node.js 20 ou superior. Na pasta `cypress-api-tests`, instale as dependências:

```powershell
npm ci
```

Configure as variáveis de ambiente antes de executar. No PowerShell, elas permanecem disponíveis enquanto essa janela estiver aberta. Não coloque credenciais no código nem as compartilhe:

```powershell
$env:CYPRESS_API_EMAIL = "seu-usuario-de-teste"
$env:CYPRESS_API_PASSWORD = "sua-senha-de-teste"
npm test
```

`CYPRESS_API_EMAIL` e `CYPRESS_API_PASSWORD` são obrigatórias. `CYPRESS_API_BASE_URL` é opcional e, quando omitida, usa `https://northwind-test-platform.vercel.app/api/v1`. Se definir essa variável, informe a URL base da API, sem acrescentar `/auth/login`.

Comandos úteis:

```powershell
npm run open
npx cypress run --spec "cypress/e2e/products.cy.js"
npx cypress run --browser chrome
```

Para executar localmente e gravar o resultado no Cypress Cloud, configure também a record key e use o script que já inclui `--record`:

```powershell
$env:CYPRESS_RECORD_KEY = "sua-record-key"
npm run test:cloud
```

## Executar no Cypress Cloud pelo GitHub Actions

O Cypress Cloud registra e organiza as execuções; o GitHub Actions executa os testes em um runner na nuvem. O projeto já possui `projectId` configurado em `cypress.config.js`, e o workflow está em `.github/workflows/cypress.yml`.

1. Envie o projeto para um repositório GitHub.
2. No repositório, abra **Settings > Secrets and variables > Actions** e crie estes repository secrets:
   - `CYPRESS_RECORD_KEY`: record key do projeto no Cypress Cloud.
   - `CYPRESS_API_EMAIL`: e-mail do usuário de teste da API.
   - `CYPRESS_API_PASSWORD`: senha desse usuário.
3. Envie o workflow ao GitHub. Cada `push` executará a suíte no runner e publicará o resultado no projeto Cypress Cloud. Também é possível iniciar uma execução manual em **Actions > Cypress API tests > Run workflow**. Se a API usar uma URL diferente da padrão, configure `CYPRESS_API_BASE_URL` como variável de repositório no GitHub e adicione-a ao bloco `env` do workflow.

Nunca versione a record key ou as credenciais. O GitHub não disponibiliza secrets para workflows iniciados por pull requests de forks.

## Efeitos dos testes

A suíte envia requisições `POST`, `PUT`, `PATCH` e `DELETE` à API configurada. Ela cria produtos de teste e tenta remover todos eles ao final da execução, inclusive os já excluídos por um cenário. Uma interrupção abrupta (por exemplo, cancelamento do workflow ou indisponibilidade da API) pode impedir a limpeza. Execute somente contra um ambiente de teste isolado, nunca contra produção, e use uma conta dedicada a testes.

## Solução de problemas

- **Credenciais ausentes:** configure `CYPRESS_API_EMAIL` e `CYPRESS_API_PASSWORD` no mesmo terminal ou nos secrets do CI.
- **HTTP 404 no login:** confira se `CYPRESS_API_BASE_URL` é a URL base correta (por padrão, `https://northwind-test-platform.vercel.app/api/v1`) e não inclui `/auth/login`.
- **Record key ausente:** configure `CYPRESS_RECORD_KEY`; para gravar no Cloud, execute `npm run test:cloud` ou use o workflow do GitHub Actions.
- **Erro de support file:** mantenha `supportFile: false` em `e2e` no `cypress.config.js`; este projeto não precisa de arquivo de suporte.
