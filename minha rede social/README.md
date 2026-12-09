# RoboClub

Rede social para competidores de robótica, construída com Firebase Authentication, Cloud Firestore e Firebase Hosting. O feed e os perfis são públicos: qualquer pessoa pode ler, mesmo sem conta ou sem seguir o autor.

## Configuração do Firebase

Este app está conectado ao projeto Firebase `papo-de-robotica` (plano Spark, sem upgrade de cobrança). O Firestore foi criado na região `southamerica-east1` (São Paulo), o login por e-mail/senha está habilitado e o app Web RoboClub está registrado. A configuração pública do SDK está em `firebase-config.js`.

O site publicado está em https://papo-de-robotica.web.app. Para outro ambiente ou projeto, habilite **Authentication → Sign-in method → E-mail/senha**, registre um app Web e substitua os valores em `firebase-config.js`. Escolha cuidadosamente a região do Firestore, pois ela não pode ser alterada depois da criação. Confirme também em **Authentication → Settings → Authorized domains** que o domínio do app está autorizado.

Sirva o site por HTTP(S); os módulos ES e o Firebase SDK não funcionam de forma confiável abrindo `index.html` via `file://`.

## Executar e publicar

Instale Node.js e Firebase CLI. Na pasta do projeto:

```powershell
npm install -g firebase-tools
firebase login
firebase deploy --project papo-de-robotica --only firestore:rules,firestore:indexes,hosting
```

Para desenvolvimento local, defina `useFirebaseEmulators` como `true` em `firebase-config.js` e execute `firebase emulators:start --only hosting,auth,firestore`. O app usa o Firebase hospedado quando esse valor está `false`.

### Atualizar o site e preparar o APK

Depois de alterar os arquivos do site, execute `npm.cmd run release:patch` no PowerShell do Windows (`npm run release:patch` em outros terminais) para incrementar a versão, copiar os arquivos atuais (incluindo o chat) para `www`, sincronizar o projeto Android quando ele estiver presente e publicar o site. Use `npm.cmd run release:minor` ou `npm.cmd run release:major` para incrementos maiores. Abra o projeto Android no Android Studio e gere um novo APK para distribuir a atualização.

O site verifica novas versões ao abrir e oferece recarga imediata. O APK também avisa quando há uma versão web mais nova e pode abrir o site atualizado; mudanças no APK ainda exigem gerar e instalar um APK novo. A sincronização usa `npm.cmd run sync:android` no PowerShell, sem publicar o site.

O arquivo `firebase-config.js` contém configuração pública do cliente Firebase, não uma senha. A segurança dos dados depende das regras em `firestore.rules` e dos índices em `firestore.indexes.json`, que devem ser publicados antes de abrir o app. Nunca adicione credenciais de Admin SDK ou service account ao frontend.

## Recursos e dados

- Cadastro e login com Firebase Authentication (e-mail e senha).
- Feed social público com publicações por tema (projeto, competição, dúvida e equipe), perfil personalizável (nome de exibição e biografia), busca e relações de seguir.
- Perfil com lista das publicações do usuário e filtro de projetos.
- Busca por conteúdo das 100 publicações mais recentes e por nomes de usuário/equipes cadastrados.
- Chat ao vivo no Firestore para contas que informaram o mesmo nome de equipe. A associação não é verificada: outra pessoa pode informar o mesmo nome.
- Nome de usuário e equipe podem ser pesquisados e são públicos; o chat só pode ser lido por contas autenticadas cujo perfil tenha exatamente o mesmo nome de equipe.
- Cadastro destinado a competidores com 12 anos ou mais, mediante autodeclaração; menores de 18 declaram ter autorização do responsável. A idade, a participação e a autorização não são verificadas independentemente.
- Seguir não filtra o feed: todas as publicações permanecem visíveis para todos.
- Exportação dos dados do titular e opção de exclusão de perfil, publicações e relações de seguir (inclusive referências de seguidores).
- Exportação e exclusão também incluem as mensagens de equipe enviadas pela própria conta.
- Regras negam alterações de publicações por terceiros e acesso às relações de seguir de outras contas; mensagens do chat são limitadas ao nome de equipe no perfil.

O e-mail e a senha são gerenciados pelo Firebase Authentication; não são copiados para documentos públicos do Firestore. Nome de usuário, nome de exibição, biografia, equipe e conteúdo publicado são públicos.
O app não armazena imagens ou vídeos de usuários nesta versão.
Os dados da conta são mantidos enquanto ela estiver ativa. A exclusão remove os dados do banco ativo; não há limpeza automática de contas inativas nem backups programados. Registros operacionais do Google/Firebase podem seguir os prazos do provedor.

## LGPD e operação

Este protótipo oferece algumas salvaguardas técnicas, mas não garante por si só conformidade com a LGPD. O aviso informa o controlador Tec.Ds, o contato osilva29gear@gmail.com e o consentimento como base legal, conforme dados fornecidos pelo controlador. O controlador ainda precisa avaliar a base legal, atender solicitações de titulares e avaliar operadores/transferências internacionais. Para o público de 12 anos ou mais, a idade, a participação em competições e a autorização de responsáveis são autodeclaradas, não verificadas; avalie medidas adicionais de proteção de adolescentes e a revisão jurídica antes de divulgar amplamente o serviço.

Evite coletar dados pessoais desnecessários. O Firebase pode manter registros conforme a configuração e os termos do provedor; excluir documentos do banco não significa apagar imediatamente todo registro operacional do fornecedor.
