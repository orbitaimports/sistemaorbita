// ============================================================================
// ÓRBITA IMPORTS — Configuração do Firebase
// ============================================================================
// 1. Crie um projeto gratuito em https://console.firebase.google.com
// 2. Ative "Authentication" > método "E-mail/senha"
// 3. Em Authentication > Users, adicione um usuário com o e-mail e a senha
//    definidos abaixo em LOGIN_EMAIL / (a senha "orbita0089" deve ser criada lá)
// 4. Ative "Firestore Database" (modo produção, região southamerica-east1)
// 5. Em Configurações do projeto > Seus apps > Web, copie o objeto de config
//    e cole substituindo os valores "COLE_AQUI" abaixo.
// ============================================================================

export const firebaseConfig = {
  apiKey: "COLE_AQUI",
  authDomain: "COLE_AQUI.firebaseapp.com",
  projectId: "COLE_AQUI",
  storageBucket: "COLE_AQUI.appspot.com",
  messagingSenderId: "COLE_AQUI",
  appId: "COLE_AQUI",
};

// Usuário/senha exibidos na tela de login do sistema.
export const LOGIN_USERNAME = "orbitaimportsfranca";

// E-mail interno usado para autenticar no Firebase (crie este usuário no
// Firebase Authentication com a senha "orbita0089").
export const LOGIN_EMAIL = "orbitaimportsfranca@orbita-imports.app";

// Meta de vendas padrão do mês, usada apenas na primeira vez (depois fica
// editável direto no painel e salva no Firestore).
export const DEFAULT_MONTHLY_GOAL = 25;
