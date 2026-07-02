# Órbita Imports — Sistema de Registro de Vendas

Painel interno para registrar vendas de iPhones, calcular lucro automaticamente
e gerar relatórios mensais. Funciona no computador da loja e no celular,
com os dados sincronizados em tempo real entre os dois (via Firebase).

Não precisa instalar Node, Python nem nada no computador — é só HTML/CSS/JS
puro. Você só precisa criar uma conta gratuita no Firebase para os dados
ficarem salvos e compartilhados entre os aparelhos.

## Arquivos

- `index.html` — estrutura de todas as telas (login, dashboard, formulário, histórico, relatórios)
- `styles.css` — visual (tema escuro laranja/roxo da Órbita)
- `app.js` — toda a lógica (login, salvar/editar/excluir venda, filtros, gráficos, exportação)
- `firebase-config.js` — **você precisa editar este arquivo** com as chaves do seu projeto Firebase

## Passo 1 — Criar o projeto no Firebase (gratuito)

1. Acesse **https://console.firebase.google.com** e faça login com uma conta Google.
2. Clique em **Criar projeto**, dê o nome `orbita-imports-vendas` (pode desativar o Google Analytics, não é necessário).
3. No menu lateral, vá em **Build > Authentication** → **Vamos começar** → aba **Sign-in method** → ative **E-mail/senha**.
4. Ainda em Authentication, vá na aba **Users** → **Add user**:
   - E-mail: `orbitaimportsfranca@orbita-imports.app`
   - Senha: `orbita0089`
   (esse e-mail é só interno, o sistema mostra a tela de login pedindo usuário `orbitaimportsfranca`, não o e-mail).
5. No menu lateral, vá em **Build > Firestore Database** → **Criar banco de dados**:
   - Região: `southamerica-east1` (São Paulo)
   - Modo: **produção**
6. Vá em **Configurações do projeto** (ícone de engrenagem) → aba **Geral** → role até "Seus apps" → clique no ícone **`</>`** (Web) → dê um nome (ex: `orbita-vendas`) → **Registrar app**.
7. Copie o objeto `firebaseConfig` que aparece na tela (algo como abaixo) e cole no arquivo `firebase-config.js`, substituindo os valores `"COLE_AQUI"`:

```js
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "orbita-imports-vendas.firebaseapp.com",
  projectId: "orbita-imports-vendas",
  storageBucket: "orbita-imports-vendas.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef",
};
```

## Passo 2 — Regras de segurança do Firestore

Em **Firestore Database > Regras**, substitua o conteúdo por:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

Isso garante que só quem está logado (usuário/senha da loja) consegue ler ou
gravar dados — ninguém de fora acessa as vendas.

Clique em **Publicar**.

## Passo 3 — Colocar o sistema no ar (para acessar do celular também)

Como o sistema é só HTML/CSS/JS, a forma mais simples e gratuita de deixar
ele acessível de qualquer lugar (loja e celular) é hospedar os 3 arquivos
(`index.html`, `styles.css`, `app.js`, `firebase-config.js`) em um site estático:

**Opção mais simples — Netlify Drop (sem instalar nada, sem precisar de conta):**

1. Acesse **https://app.netlify.com/drop**
2. Arraste a pasta `orbita-vendas` inteira para a página
3. Em segundos você recebe um link (ex: `https://orbita-vendas-xyz.netlify.app`) — abra esse link no computador da loja e no celular do Wanderson.

Se quiser um link fixo e poder atualizar depois, crie uma conta gratuita no
Netlify (ou Vercel/GitHub Pages) — qualquer um desses serve, porque é só
arquivo estático.

> Importante: o sistema usa `import` de módulos JavaScript, então **não
> funciona abrindo o `index.html` direto por duplo-clique** (o navegador
> bloqueia por segurança). Ele precisa ser aberto por um servidor web —
> seja o Netlify (produção) ou um servidor local só para testar (veja abaixo).

## Testar localmente antes de publicar (opcional)

Sem precisar instalar Node ou Python, você pode abrir o PowerShell dentro da
pasta `orbita-vendas` e rodar o `serve.ps1` incluso:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
./serve.ps1
```

Depois acesse **http://localhost:5500** no navegador.

## Login do sistema

- **Usuário:** `orbitaimportsfranca`
- **Senha:** `orbita0089`

(a senha real fica guardada com segurança no Firebase Authentication, não em
nenhum arquivo do sistema)

## O que já vem pronto

- Login único, painel completo (sem níveis de permissão)
- Cadastro de venda com: categoria, modelo (iPhone 11 ao 17, incluindo Mini/Plus/Pro/Pro Max/Air/16e), capacidade, cor, IMEI, valores, lucro automático, forma de pagamento (com parcelas e troca/trade-in), brindes, garantia automática por categoria, status, cliente, vendedor, data e observações
- Alerta quando um IMEI já cadastrado é digitado de novo
- Histórico com busca (cliente/IMEI/modelo) e filtros (período, categoria, vendedor, pagamento, modelo), com edição e exclusão
- Dashboard com total de vendas, faturamento, lucro, ticket médio, meta mensal com barra de progresso, ranking de modelos mais vendidos, gráfico de vendas por mês e distribuição por forma de pagamento
- Relatório mensal exportável em **CSV**, **Excel (.xlsx)** e **PDF**
- Totalmente responsivo (menu inferior no celular, tabelas/gráficos lado a lado no computador)
- Dados sincronizados em tempo real entre todos os aparelhos logados (Firebase Firestore)
