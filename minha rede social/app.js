import { firebaseConfig, useFirebaseEmulators } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, onAuthStateChanged,
  reauthenticateWithCredential, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, limit,
  onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const state = {
  user: null, profile: null, db: null, auth: null, profileSetupInProgress: false,
  chatUnsubscribe: null, searchType: "all", searchTimer: null, searchGeneration: 0, currentView: "feed",
  publicProfilesCache: null, profilePosts: [], profileTab: "all"
};
const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
})[character]);
let toastTimer;
const UPDATE_MANIFEST_URL = "https://papo-de-robotica.web.app/version.json";
const UPDATE_SITE_URL = "https://papo-de-robotica.web.app/";

function showToast(message) {
  const toast = $("#toast"); toast.textContent = message; toast.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

function compareVersions(left, right) {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index];
  }
  return 0;
}

function showUpdateNotice(version) {
  const notice = $("#update-notice");
  const action = $("#update-action");
  const nativeApp = window.Capacitor?.isNativePlatform?.() === true;
  $("#update-message").textContent = nativeApp
    ? `A versão ${version} está disponível. Abra o site atualizado agora ou gere e instale um novo APK para atualizar o app.`
    : `A versão ${version} está pronta. Atualize para carregar os arquivos mais recentes.`;
  action.textContent = nativeApp ? "Abrir site atualizado" : "Atualizar agora";
  action.addEventListener("click", () => {
    if (nativeApp) {
      window.location.assign(`${UPDATE_SITE_URL}?versao=${encodeURIComponent(version)}`);
      return;
    }
    const freshUrl = new URL(window.location.href);
    freshUrl.searchParams.set("versao", version);
    window.location.replace(freshUrl.href);
  }, { once: true });
  $("#update-dismiss").addEventListener("click", () => { notice.hidden = true; }, { once: true });
  notice.hidden = false;
}

async function checkForUpdates() {
  try {
    const currentVersion = document.querySelector('meta[name="app-version"]')?.content || "0.0.0";
    if (!/^\d+\.\d+\.\d+$/.test(currentVersion)) {
      throw new Error("A versão instalada do RoboClub está em formato inválido.");
    }
    const response = await fetch(`${UPDATE_MANIFEST_URL}?check=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`O servidor de versões respondeu HTTP ${response.status}.`);
    const manifest = await response.json();
    if (typeof manifest.version !== "string" || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
      throw new Error("O arquivo de versão do RoboClub está inválido.");
    }
    if (compareVersions(manifest.version, currentVersion) > 0) showUpdateNotice(manifest.version);
  } catch (error) {
    console.warn("Não foi possível verificar atualizações do RoboClub.", error);
    if (navigator.onLine) showToast("Não foi possível verificar atualizações agora.");
  }
}

function firebaseError(error) {
  const messages = {
    "auth/email-already-in-use": "Este e-mail já está cadastrado.",
    "auth/invalid-email": "Informe um e-mail válido.",
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/weak-password": "Escolha uma senha mais forte.",
    "auth/too-many-requests": "Muitas tentativas. Tente novamente mais tarde.",
    "auth/network-request-failed": "Falha de conexão. Verifique sua internet.",
    "auth/requires-recent-login": "Por segurança, entre novamente antes de excluir a conta.",
    "permission-denied": "Ação não autorizada pelas regras do Firebase.",
    "unavailable": "Firebase temporariamente indisponível. Tente novamente."
  };
  return messages[error?.code] || error?.message || "Não foi possível concluir a operação.";
}

function closeModal() { $("#modal-root").replaceChildren(); }

function openModal(content, wide = false) {
  const root = $("#modal-root");
  root.innerHTML = `<div class="modal-backdrop" data-backdrop><section class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true"></section></div>`;
  const modal = $(".modal", root); modal.innerHTML = content;
  $("[data-backdrop]", root).addEventListener("click", event => {
    if (event.target === event.currentTarget) closeModal();
  });
  $(".close", root)?.addEventListener("click", closeModal);
  $(".close", root)?.focus();
}

function privacyMarkup() {
  return `<div class="modal-head"><div><h2>Aviso de privacidade</h2><p class="modal-intro">Transparência sobre os dados usados no RoboClub.</p></div><button class="close" type="button" aria-label="Fechar">×</button></div>
    <div class="policy-copy">
      <p><strong>O que é público:</strong> suas publicações, nome de usuário, nome de exibição, biografia e equipe (se informada) ficam visíveis a qualquer pessoa, mesmo sem login e sem seguir seu perfil. Não publique informações que não queira tornar públicas.</p>
      <h3>Dados, finalidade e base legal</h3><p>Para criar uma conta, usamos e-mail e senha pelo Firebase Authentication, além de nome de usuário e, opcionalmente, nome da equipe no Cloud Firestore. Publicações e relações de seguir são armazenadas para operar a comunidade. O controlador informa o consentimento como base legal para esse tratamento; o cadastro registra a versão do aviso e a data do consentimento. Você pode retirar o consentimento excluindo sua conta.</p>
      <h3>Idade e participação</h3><p>O RoboClub é destinado a competidores de robótica com 12 anos ou mais. O cadastro exige autodeclaração de participação em competição; pessoas menores de 18 anos também declaram ter autorização do responsável legal. Essas declarações não são verificadas independentemente. Não informe dados pessoais em publicações públicas.</p>
      <h3>Retenção e exclusão</h3><p>Os dados da conta são mantidos enquanto ela estiver ativa. Ao excluir a conta, os dados e publicações são removidos do banco ativo. Não há rotina automática de exclusão de contas inativas nem backups programados neste projeto. Registros operacionais do Google/Firebase podem seguir prazos próprios do provedor.</p>
      <h3>Seus direitos</h3><p>Você pode solicitar confirmação e acesso aos dados baixando uma cópia em Configurações, ou pedir a exclusão permanente da conta. Para outros pedidos, fale com o controlador do serviço. O tratamento pode depender de obrigações legais aplicáveis.</p>
      <h3>Segurança e compartilhamento</h3><p>A senha é gerenciada pelo Firebase Authentication; as regras do Firestore limitam alterações às próprias publicações e relações de seguir. Não há publicidade nem rastreamento nesta versão. Google/Firebase processa dados para fornecer autenticação e banco conforme a configuração da plataforma.</p>
      <h3>Controlador e contato</h3><p>Controlador: Tec.Ds. Contato para privacidade: <a href="mailto:osilva29gear@gmail.com">osilva29gear@gmail.com</a>.</p>
      <p><small>Este aviso registra as definições fornecidas pelo controlador e não substitui a avaliação jurídica e operacional. A autodeclaração de idade, participação e autorização de responsável não é uma verificação independente.</small></p>
    </div>`;
}

function showPrivacy() { openModal(privacyMarkup(), true); }

function authMarkup(mode = "register") {
  const register = mode === "register";
  return `<div class="modal-head"><div><h2>${register ? "Entre para a comunidade" : "Que bom ver você de volta"}</h2><p class="modal-intro">${register ? "Uma conta para compartilhar seus projetos e conhecer outras equipes." : "Acesse sua conta RoboClub."}</p></div><button class="close" type="button" aria-label="Fechar">×</button></div>
    <form id="auth-form">
      ${register ? `<div class="form-grid">
        <div class="field"><label for="username">Nome de usuário</label><input id="username" name="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]+" autocomplete="username" required><small>3–24 caracteres: letras, números e _</small></div>
        <div class="field"><label for="team">Equipe <span class="muted">(opcional)</span></label><input id="team" name="team" maxlength="60" autocomplete="organization"></div>
        <div class="field full"><label for="email">E-mail</label><input id="email" name="email" type="email" maxlength="254" autocomplete="email" required></div>
        <div class="field full"><label for="password">Senha</label><input id="password" name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required><small>Use pelo menos 12 caracteres.</small></div>
      </div>
      <label class="check-row"><input type="checkbox" name="privacy" required><span>Li e consinto com o tratamento descrito no <button class="button-link" type="button" data-policy-inline>aviso de privacidade</button>. Entendo que meu nome de usuário, nome de exibição, equipe e publicações serão públicos.</span></label>
      <label class="check-row"><input type="checkbox" name="eligibility" required><span>Confirmo ter 12 anos ou mais e participar de competições de robótica. Se tenho menos de 18 anos, declaro ter autorização do meu responsável legal.</span></label>` :
      `<div class="field"><label for="email">E-mail</label><input id="email" name="email" type="email" maxlength="254" autocomplete="email" required></div><div class="field"><label for="password">Senha</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>`}
      <p class="form-error" id="auth-error" hidden></p>
      <button class="button button-primary" type="submit" style="width:100%">${register ? "Criar minha conta" : "Entrar"}</button>
      <div class="modal-actions"><span class="muted">${register ? "Já tem conta?" : "Ainda não tem conta?"}</span><button class="button-link" type="button" id="switch-auth">${register ? "Fazer login" : "Criar conta"}</button></div>
    </form>`;
}

function showAuth(mode = "register") {
  openModal(authMarkup(mode));
  $("[data-policy-inline]")?.addEventListener("click", showPrivacy);
  $("#switch-auth")?.addEventListener("click", () => showAuth(mode === "register" ? "login" : "register"));
  $("#auth-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const error = $("#auth-error"); error.hidden = true;
    try {
      const email = String(form.get("email")).trim();
      const password = String(form.get("password"));
      if (mode === "register") {
        const usernameLower = String(form.get("username")).trim().toLowerCase();
        const username = usernameLower;
        const team = String(form.get("team") || "").trim();
        if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) throw new Error("Use 3–24 letras, números ou _ no nome de usuário.");
        const credential = await createUserWithEmailAndPassword(state.auth, email, password);
        state.profileSetupInProgress = true;
        try {
          const batch = writeBatch(state.db);
          batch.set(doc(state.db, "users", credential.user.uid), {
            username, usernameLower, team, displayName: username, bio: "",
            privacyNoticeVersion: "2026-12-08-v3",
            privacyNoticeAcceptedAt: serverTimestamp(), eligibilityStatementAcceptedAt: serverTimestamp(),
            createdAt: serverTimestamp()
          });
          batch.set(doc(state.db, "usernames", usernameLower), { uid: credential.user.uid });
          await batch.commit();
          state.profile = { username, usernameLower, team };
        } catch (profileError) {
          await deleteUser(credential.user);
          throw profileError;
        } finally {
          state.profileSetupInProgress = false;
        }
      } else {
        const credential = await signInWithEmailAndPassword(state.auth, email, password);
        const profile = await getDoc(doc(state.db, "users", credential.user.uid));
        if (!profile.exists()) throw new Error("Perfil não encontrado. Contate o responsável pelo serviço.");
        state.profile = profile.data();
      }
      state.user = state.auth.currentUser;
      closeModal();
      renderAuth();
      await loadFeed();
      showToast(mode === "register" ? "Conta criada. Boas-vindas ao RoboClub!" : "Login realizado.");
    } catch (err) { error.textContent = firebaseError(err); error.hidden = false; }
  });
}

function renderAuth() {
  const actions = $("#auth-actions"); actions.replaceChildren();
  const profile = $("#profile-card");
  if (state.user && state.profile) {
    const letter = state.profile.username.slice(0, 1).toUpperCase();
    actions.innerHTML = `<button class="button button-quiet button-small" id="settings-button">Minha conta</button><button class="button button-primary button-small" id="logout-button">Sair</button>`;
    profile.innerHTML = `<div class="profile-banner"></div><div class="profile-body"><div class="avatar">${escapeHtml(letter)}</div><div class="profile-name">${escapeHtml(state.profile.displayName || `@${state.profile.username}`)}</div><div class="muted">@${escapeHtml(state.profile.username)}${state.profile.team ? ` · ${escapeHtml(state.profile.team)}` : ""}</div><p class="profile-desc">${escapeHtml(state.profile.bio || "Compartilhe seus projetos de robótica.")}</p><button class="button button-quiet button-small" type="button" id="profile-open">Abrir meu perfil</button></div>`;
    $("#settings-button").addEventListener("click", showSettings);
    $("#profile-open").addEventListener("click", () => setView("profile"));
    $("#logout-button").addEventListener("click", logout);
    $("#compose-card").hidden = false;
  } else {
    actions.innerHTML = `<button class="button button-quiet button-small" id="login-button">Entrar</button><button class="button button-primary button-small" id="signup-button">Criar conta</button>`;
    profile.innerHTML = `<div class="profile-banner"></div><div class="profile-body"><div class="avatar">⚙</div><div class="profile-name">Sua próxima equipe começa aqui.</div><p class="profile-desc">Crie uma conta para publicar e seguir outros competidores.</p><button class="button button-primary button-small" id="profile-signup">Participar da comunidade →</button></div>`;
    $("#login-button").addEventListener("click", () => showAuth("login"));
    $("#signup-button").addEventListener("click", () => showAuth("register"));
    $("#profile-signup").addEventListener("click", () => showAuth("register"));
    $("#compose-card").hidden = true;
  }
}

async function exportData() {
  const uid = state.user.uid;
  const [profileSnapshot, postsSnapshot, followingSnapshot, followersSnapshot, messagesSnapshot] = await Promise.all([
    getDoc(doc(state.db, "users", uid)),
    getDocs(query(collection(state.db, "posts"), where("ownerUsername", "==", state.profile.usernameLower))),
    getDocs(query(collection(state.db, "follows"), where("followerId", "==", uid))),
    getDocs(query(collection(state.db, "follows"), where("followedUsername", "==", state.profile.usernameLower))),
    getDocs(query(collection(state.db, "teamMessages"), where("senderId", "==", uid)))
  ]);
  const toJson = snapshot => Object.fromEntries(Object.entries(snapshot.data()).map(([key, value]) => [
    key, value?.toDate ? value.toDate().toISOString() : value
  ]));
  const data = {
    email: state.user.email,
    profile: profileSnapshot.exists() ? toJson(profileSnapshot) : null,
    posts: postsSnapshot.docs.map(post => ({ id: post.id, ...toJson(post) })),
    following: followingSnapshot.docs.map(item => toJson(item)),
    followers: followersSnapshot.docs.map(item => toJson(item)),
    teamMessages: messagesSnapshot.docs.map(item => ({ id: item.id, ...toJson(item) }))
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob); const link = document.createElement("a");
  link.href = url; link.download = "meus-dados-roboclub.json"; link.click(); URL.revokeObjectURL(url);
}

async function deleteOwnedDocuments() {
  const uid = state.user.uid;
  const profile = state.profile;
  const [posts, outgoingFollows, incomingFollows, messages, userSnapshot] = await Promise.all([
    getDocs(query(collection(state.db, "posts"), where("ownerUsername", "==", profile.usernameLower))),
    getDocs(query(collection(state.db, "follows"), where("followerId", "==", uid))),
    getDocs(query(collection(state.db, "follows"), where("followedUsername", "==", profile.usernameLower))),
    getDocs(query(collection(state.db, "teamMessages"), where("senderId", "==", uid))),
    getDoc(doc(state.db, "users", uid))
  ]);
  if (!userSnapshot.exists()) throw new Error("Perfil não encontrado para exclusão.");
  const refs = [
    ...posts.docs.map(item => item.ref),
    ...messages.docs.map(item => item.ref),
    ...new Map([...outgoingFollows.docs, ...incomingFollows.docs].map(item => [item.id, item.ref])).values(),
    doc(state.db, "usernames", profile.usernameLower),
    doc(state.db, "users", uid)
  ];
  for (let offset = 0; offset < refs.length; offset += 450) {
    const batch = writeBatch(state.db);
    refs.slice(offset, offset + 450).forEach(reference => batch.delete(reference));
    await batch.commit();
  }
}

function showSettings() {
  openModal(`<div class="modal-head"><div><h2>Personalizar perfil</h2><p class="modal-intro">Edite seu nome de exibição, biografia e equipe.</p></div><button class="close" type="button" aria-label="Fechar">×</button></div>
    <div class="settings-block"><h3>Meu perfil</h3><form id="profile-settings-form">
      <div class="field"><label for="profile-display-name">Nome de exibição</label><input id="profile-display-name" maxlength="40" value="${escapeHtml(state.profile.displayName || state.profile.username)}" required></div>
      <div class="field"><label for="profile-bio">Biografia</label><textarea id="profile-bio" maxlength="180" rows="3" placeholder="Conte sobre você e seus projetos…">${escapeHtml(state.profile.bio || "")}</textarea><small>Até 180 caracteres.</small></div>
      <button class="button button-primary" type="submit">Salvar perfil</button>
    </form></div>
    <div class="settings-block"><h3>Minha equipe</h3><p>O nome da equipe conecta você a um espaço privado de conversa. Até 60 caracteres.</p><form id="team-settings-form"><div class="field"><label for="team-name">Nome da equipe</label><input id="team-name" maxlength="60" value="${escapeHtml(state.profile.team || "")}" autocomplete="organization"></div><button class="button button-primary" type="submit">Salvar equipe</button></form></div>
    <div class="settings-block"><h3>Baixar meus dados</h3><p>Gere uma cópia dos dados da sua conta, publicações e pessoas que você segue.</p><div class="modal-actions"><button class="button button-quiet" id="export-button">Baixar cópia JSON</button></div></div>
    <div class="settings-block"><h3 class="danger">Excluir minha conta</h3><p>A exclusão remove permanentemente sua conta, publicações e relações de seguir do banco ativo. Essa ação não pode ser desfeita.</p><div class="modal-actions"><button class="button button-quiet danger" id="delete-account-button">Excluir conta e dados</button></div></div>`);
  $("#profile-settings-form").addEventListener("submit", async event => {
    event.preventDefault();
    const displayName = $("#profile-display-name").value.trim();
    const bio = $("#profile-bio").value.trim();
    if (!displayName || displayName.length > 40 || bio.length > 180) {
      showToast("Confira o nome de exibição e a biografia.");
      return;
    }
    try {
      const changes = { displayName, bio };
      await updateDoc(doc(state.db, "users", state.user.uid), changes);
      state.profile = { ...state.profile, ...changes };
      state.publicProfilesCache = null;
      renderAuth();
      if (state.currentView === "profile") await loadProfilePage();
      closeModal();
      showToast("Perfil atualizado.");
    } catch (err) { showToast(firebaseError(err)); }
  });
  $("#team-settings-form").addEventListener("submit", async event => {
    event.preventDefault();
    const team = $("#team-name").value.trim();
    try {
      await updateDoc(doc(state.db, "users", state.user.uid), { team });
      state.profile = { ...state.profile, team };
      state.publicProfilesCache = null;
      renderAuth();
      if (state.currentView === "profile") await loadProfilePage();
      showToast(team ? "Equipe atualizada." : "Equipe removida da sua conta.");
      closeModal();
    } catch (err) { showToast(firebaseError(err)); }
  });
  $("#export-button").addEventListener("click", async () => {
    try { await exportData(); }
    catch (err) { showToast(firebaseError(err)); }
  });
  $("#delete-account-button").addEventListener("click", () => {
    openModal(`<div class="modal-head"><div><h2>Excluir conta?</h2><p class="modal-intro">Esta ação apagará sua conta e suas publicações permanentemente.</p></div><button class="close" type="button" aria-label="Fechar">×</button></div><p class="form-error">Para confirmar sua identidade, digite sua senha. Os dados apagados não poderão ser recuperados.</p><div class="field"><label for="delete-password">Senha atual</label><input id="delete-password" type="password" autocomplete="current-password" required></div><p class="form-error" id="delete-error" hidden></p><div class="modal-actions"><button class="button button-quiet" id="cancel-delete">Cancelar</button><button class="button button-primary" id="confirm-delete">Confirmar exclusão</button></div>`);
    $("#cancel-delete").addEventListener("click", showSettings);
    $("#confirm-delete").addEventListener("click", async () => {
      const error = $("#delete-error"); error.hidden = true;
      try {
        const credential = EmailAuthProvider.credential(state.user.email, $("#delete-password").value);
        await reauthenticateWithCredential(state.user, credential);
        await deleteOwnedDocuments();
        await deleteUser(state.user);
        closeModal(); showToast("Conta e dados excluídos.");
      } catch (err) { error.textContent = firebaseError(err); error.hidden = false; }
    });
  });
}

async function logout() {
  try { await signOut(state.auth); }
  catch (err) { showToast(firebaseError(err)); }
}

function makePost(post) {
  const article = document.createElement("article"); article.className = "post-card";
  const header = document.createElement("div"); header.className = "post-header";
  const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = String(post.username || "?").slice(0, 1).toUpperCase();
  const meta = document.createElement("div"); meta.className = "post-meta";
  const author = document.createElement("div"); author.className = "post-author"; author.textContent = post.displayName || `@${post.username}`;
  const detail = document.createElement("div"); detail.className = "post-detail";
  detail.textContent = `${post.team || "Competidor(a)"} · ${new Date(post.createdAt).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" })}`;
  meta.append(author, detail); header.append(avatar, meta);
  if (state.user && state.profile?.usernameLower !== post.ownerUsername) {
    const follow = document.createElement("button"); follow.className = "button button-quiet button-small";
    follow.textContent = post.following ? "Seguindo" : "+ Seguir";
    follow.setAttribute("aria-label", `${post.following ? "Deixar de seguir" : "Seguir"} @${post.username}`);
    follow.addEventListener("click", async () => {
      try {
        const relation = doc(state.db, "follows", `${state.user.uid}_${post.ownerUsername}`);
        if (post.following) await deleteDoc(relation);
        else await setDoc(relation, {
          followerId: state.user.uid, followedUsername: post.ownerUsername, createdAt: serverTimestamp()
        });
        await loadFeed();
      } catch (err) { showToast(firebaseError(err)); }
    });
    header.append(follow);
  }
  article.append(header);
  const categories = { projeto: "PROJETO", competicao: "COMPETIÇÃO", duvida: "DÚVIDA", equipe: "EQUIPE" };
  const tag = document.createElement("span"); tag.className = "tag"; tag.textContent = categories[post.category] || "ROBÓTICA";
  const content = document.createElement("p"); content.className = "post-content";
  content.textContent = post.content || "Esta publicação não tem texto.";
  const footer = document.createElement("div"); footer.className = "post-footer";
  const actions = document.createElement("div"); actions.className = "post-actions";
  const like = document.createElement("button");
  like.type = "button";
  like.className = `post-action${post.liked ? " liked" : ""}`;
  like.textContent = `${post.liked ? "♥" : "♡"} ${post.likeCount || 0}`;
  like.addEventListener("click", async () => {
    if (!state.user) { showAuth("register"); return; }
    try {
      const likeRef = doc(state.db, "posts", post.id, "likes", state.user.uid);
      if (post.liked) await deleteDoc(likeRef);
      else await setDoc(likeRef, { uid: state.user.uid, createdAt: serverTimestamp() });
      await loadFeed();
    } catch (err) { showToast(firebaseError(err)); }
  });
  const comment = document.createElement("button");
  comment.type = "button";
  comment.className = "post-action";
  comment.textContent = `◯ ${post.commentCount || 0}`;
  comment.addEventListener("click", () => showPostComments(post));
  const share = document.createElement("button");
  share.type = "button";
  share.className = "post-action";
  share.textContent = "↗";
  share.setAttribute("aria-label", "Compartilhar publicação");
  share.addEventListener("click", async () => {
    const url = `${window.location.href.split("#")[0]}#post=${post.id}`;
    try {
      if (navigator.share) await navigator.share({ title: "RoboClub", text: post.content, url });
      else { await navigator.clipboard.writeText(url); showToast("Link da publicação copiado."); }
    } catch (err) {
      if (err?.name !== "AbortError") showToast("Não foi possível compartilhar.");
    }
  });
  actions.append(like, comment, share);
  footer.append(actions);
  if (state.user && state.profile?.usernameLower === post.ownerUsername) {
    const remove = document.createElement("button"); remove.className = "button-link"; remove.textContent = "Excluir";
    remove.addEventListener("click", async () => {
      if (!window.confirm("Excluir esta publicação permanentemente?")) return;
      try {
        await deleteDoc(doc(state.db, "posts", post.id));
        await loadFeed();
        showToast("Publicação excluída.");
      }
      catch (err) { showToast(firebaseError(err)); }
    });
    footer.append(remove);
  }
  article.append(tag, content);
  article.append(footer);
  return article;
}

async function loadFeed() {
  const feed = $("#feed"); feed.innerHTML = `<div class="panel empty">Carregando publicações…</div>`;
  try {
    const followedIds = new Set();
    if (state.user) {
      const followed = await getDocs(query(collection(state.db, "follows"), where("followerId", "==", state.user.uid)));
      followed.docs.forEach(item => followedIds.add(item.data().followedUsername));
    }
    const snapshots = await getDocs(query(collection(state.db, "posts"), orderBy("createdAt", "desc"), limit(100)));
    const posts = await Promise.all(snapshots.docs.map(async snapshot => {
      const data = snapshot.data();
      const [likesSnapshot, commentsSnapshot] = await Promise.all([
        getDocs(collection(state.db, "posts", snapshot.id, "likes")),
        getDocs(collection(state.db, "posts", snapshot.id, "comments"))
      ]);
      return {
        id: snapshot.id, ...data, following: followedIds.has(data.ownerUsername),
        liked: likesSnapshot.docs.some(item => item.id === state.user?.uid),
        likeCount: likesSnapshot.size, commentCount: commentsSnapshot.size,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString()
      };
    }));
    feed.replaceChildren();
    if (!posts.length) {
      const empty = document.createElement("div"); empty.className = "panel empty";
      empty.textContent = state.user ? "Ainda não há publicações. Seja a primeira pessoa a compartilhar uma ideia!" : "Ainda não há publicações. Crie uma conta e inaugure o feed da comunidade.";
      feed.append(empty);
    } else posts.forEach(post => feed.append(makePost(post)));
  } catch (err) {
    feed.innerHTML = ""; const error = document.createElement("div"); error.className = "panel empty"; error.textContent = firebaseError(err); feed.append(error);
  }
}

async function showPostComments(post) {
  openModal(`<div class="modal-head"><div><h2>Comentários</h2><p class="modal-intro">Conversa pública sobre esta publicação.</p></div><button class="close" type="button" aria-label="Fechar">×</button></div><div id="comments-list" class="search-results"><div class="empty">Carregando comentários…</div></div>${state.user ? `<form id="comment-form" class="chat-compose" style="padding:13px 0 0"><input id="comment-input" maxlength="500" placeholder="Escreva um comentário…" required><button class="button button-primary" type="submit">Enviar</button></form>` : `<p class="muted">Entre na conta para comentar.</p>`}`);
  const list = $("#comments-list");
  try {
    const snapshot = await getDocs(query(collection(state.db, "posts", post.id, "comments"), orderBy("createdAt", "desc"), limit(100)));
    if (!snapshot.size) list.innerHTML = `<div class="empty">Ainda não há comentários.</div>`;
    else {
      const fragment = document.createDocumentFragment();
      snapshot.forEach(item => {
        const comment = item.data();
        const row = document.createElement("article");
        row.className = "search-person";
        row.innerHTML = `<div class="avatar">${escapeHtml(String(comment.username || "?").slice(0, 1).toUpperCase())}</div><div class="search-person-info"><strong>@${escapeHtml(comment.username)}</strong><span>${escapeHtml(comment.content)}</span></div>`;
        fragment.append(row);
      });
      list.replaceChildren(fragment);
    }
  } catch (err) {
    list.innerHTML = `<div class="empty">${escapeHtml(firebaseError(err))}</div>`;
  }
  $("#comment-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const input = $("#comment-input");
    const content = input.value.trim();
    if (!content) return;
    try {
      await addDoc(collection(state.db, "posts", post.id, "comments"), {
        uid: state.user.uid,
        username: state.profile.username,
        content,
        createdAt: serverTimestamp()
      });
      closeModal();
      await loadFeed();
      showToast("Comentário publicado.");
    } catch (err) { showToast(firebaseError(err)); }
  });
}

function renderProfileGallery() {
  const gallery = $("#profile-posts");
  if (!gallery) return;
  const posts = state.profileTab === "projects"
    ? state.profilePosts.filter(post => post.category === "projeto")
    : state.profilePosts;
  gallery.replaceChildren();
  if (!posts.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = state.profileTab === "projects"
      ? "Ainda não há projetos publicados."
      : "Seu perfil está pronto. Faça sua primeira publicação para aparecer aqui.";
    gallery.append(empty);
    return;
  }
  posts.forEach(post => gallery.append(makePost(post)));
}

function renderProfilePage() {
  const container = $("#profile-page");
  if (!state.user || !state.profile) {
    container.innerHTML = `<div class="profile-page-cover"><span>🎄</span></div><div class="empty"><h2>Seu perfil RoboClub</h2><p>Entre para ver suas publicações e personalizar sua apresentação.</p><button class="button button-primary" id="profile-login">Entrar ou criar conta</button></div>`;
    $("#profile-login").addEventListener("click", () => showAuth("register"));
    return;
  }
  const profile = state.profile;
  const letter = String(profile.displayName || profile.username).slice(0, 1).toUpperCase();
  container.innerHTML = `<div class="profile-page-cover"><span>🎄</span><span>Perfil da equipe</span></div>
    <div class="profile-page-info"><div class="profile-page-top"><div class="profile-avatar-large">${escapeHtml(letter)}</div><button class="button button-quiet" id="edit-profile-button">Editar perfil</button></div>
    <h1>${escapeHtml(profile.displayName || `@${profile.username}`)}</h1>
    <div class="muted">@${escapeHtml(profile.username)}${profile.team ? ` · ${escapeHtml(profile.team)}` : ""}</div>
    <p class="profile-page-bio">${escapeHtml(profile.bio || "Adicione uma biografia para apresentar seus projetos.")}</p>
    <div class="muted">${state.profilePosts.length} publicações</div></div>
    <div class="profile-tabs" role="tablist" aria-label="Seções do portfólio">
      <button type="button" class="${state.profileTab === "all" ? "active" : ""}" data-profile-tab="all">Tudo</button>
      <button type="button" class="${state.profileTab === "projects" ? "active" : ""}" data-profile-tab="projects">Projetos</button>
    </div><div class="profile-posts" id="profile-posts"></div>`;
  $("#edit-profile-button").addEventListener("click", showSettings);
  container.querySelectorAll("[data-profile-tab]").forEach(button => {
    button.addEventListener("click", () => {
      state.profileTab = button.dataset.profileTab;
      container.querySelectorAll("[data-profile-tab]").forEach(tab =>
        tab.classList.toggle("active", tab === button));
      renderProfileGallery();
    });
  });
  renderProfileGallery();
}

async function loadProfilePage() {
  const container = $("#profile-page");
  if (!state.user || !state.profile) {
    renderProfilePage();
    return;
  }
  container.innerHTML = `<div class="empty">Carregando seu portfólio…</div>`;
  try {
    const snapshot = await getDocs(query(collection(state.db, "posts"),
      where("ownerUsername", "==", state.profile.usernameLower), limit(100)));
    state.profilePosts = snapshot.docs.map(item => {
      const post = item.data();
      return {
        id: item.id, ...post,
        createdAt: post.createdAt?.toDate ? post.createdAt.toDate().toISOString() : new Date().toISOString()
      };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    renderProfilePage();
  } catch (error) {
    container.innerHTML = `<div class="profile-page-cover"><span>🎄</span><span>Meu perfil</span></div><div class="empty"><h2>Não foi possível carregar seu perfil</h2><p>${escapeHtml(firebaseError(error))}</p><button class="button button-quiet" id="retry-profile">Tentar novamente</button></div>`;
    $("#retry-profile").addEventListener("click", loadProfilePage);
  }
}

function setView(view) {
  state.currentView = view;
  $("#feed-welcome").hidden = view !== "feed";
  $("#compose-card").hidden = view !== "feed" || !state.user;
  $("#feed-heading").hidden = view !== "feed";
  $("#feed").hidden = view !== "feed";
  $("#profile-view").hidden = view !== "profile";
  $("#search-view").hidden = view !== "search";
  $("#chat-view").hidden = view !== "chat";
  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  if (view === "chat") loadTeamChat();
  else if (view === "profile") loadProfilePage();
  else if (state.chatUnsubscribe) {
    state.chatUnsubscribe();
    state.chatUnsubscribe = null;
  }
}

function showSearchEmpty(message) {
  const empty = document.createElement("div");
  empty.className = "empty";
  empty.textContent = message;
  $("#search-results").replaceChildren(empty);
}

function getPublicProfiles() {
  if (!state.publicProfilesCache) {
    state.publicProfilesCache = getDocs(collection(state.db, "users")).then(snapshot =>
      snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
    ).catch(error => {
      state.publicProfilesCache = null;
      throw error;
    });
  }
  return state.publicProfilesCache;
}

function appendSearchPerson(profile, followedNames, container, isTeam = false) {
  const row = document.createElement("article");
  row.className = "search-person";
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = String(profile.username || "?").slice(0, 1).toUpperCase();
  const details = document.createElement("div");
  details.className = "search-person-info";
  const name = document.createElement("strong");
  name.textContent = isTeam ? profile.team : (profile.displayName || `@${profile.username}`);
  const description = document.createElement("span");
  description.textContent = isTeam ? `${profile.members} ${profile.members === 1 ? "competidor(a)" : "competidores"}` :
    (profile.bio || profile.team || "Competidor(a) de robótica");
  details.append(name, description);
  row.append(avatar, details);
  if (!isTeam && state.user && profile.usernameLower !== state.profile?.usernameLower) {
    const following = followedNames.has(profile.usernameLower);
    const follow = document.createElement("button");
    follow.className = "button button-quiet button-small";
    follow.textContent = following ? "Seguindo" : "+ Seguir";
    follow.addEventListener("click", async () => {
      try {
        const relation = doc(state.db, "follows", `${state.user.uid}_${profile.usernameLower}`);
        if (followedNames.has(profile.usernameLower)) {
          await deleteDoc(relation);
          followedNames.delete(profile.usernameLower);
        } else {
          await setDoc(relation, {
            followerId: state.user.uid, followedUsername: profile.usernameLower, createdAt: serverTimestamp()
          });
          followedNames.add(profile.usernameLower);
        }
        follow.textContent = followedNames.has(profile.usernameLower) ? "Seguindo" : "+ Seguir";
      } catch (err) { showToast(firebaseError(err)); }
    });
    row.append(follow);
  }
  container.append(row);
}

async function searchCommunity() {
  const term = $("#search-input").value.trim().replace(/^@/, "").toLocaleLowerCase("pt-BR");
  const generation = ++state.searchGeneration;
  if (term.length < 2) {
    showSearchEmpty("Digite pelo menos 2 caracteres para encontrar projetos, competidores e equipes.");
    return;
  }
  showSearchEmpty("Buscando na comunidade…");
  try {
    const [postSnapshot, profileResults, followedSnapshot] = await Promise.all([
      state.searchType === "people" || state.searchType === "teams" ? Promise.resolve(null) :
        getDocs(query(collection(state.db, "posts"), orderBy("createdAt", "desc"), limit(100))),
      state.searchType === "posts" ? Promise.resolve([]) : getPublicProfiles(),
      state.user ? getDocs(query(collection(state.db, "follows"), where("followerId", "==", state.user.uid))) : Promise.resolve(null)
    ]);
    if (generation !== state.searchGeneration) return;
    const results = document.createDocumentFragment();
    const followedNames = new Set(followedSnapshot?.docs.map(item => item.data().followedUsername) || []);
    let resultCount = 0;

    if (postSnapshot) {
      const posts = postSnapshot.docs.map(snapshot => {
        const data = snapshot.data();
        return {
          id: snapshot.id, ...data, following: followedNames.has(data.ownerUsername),
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString()
        };
      }).filter(post => [post.content, post.username, post.team, post.category]
        .some(value => String(value || "").toLocaleLowerCase("pt-BR").includes(term)));
      posts.forEach(post => results.append(makePost(post)));
      resultCount += posts.length;
    }

    const profiles = profileResults.filter(profile => profile.id !== state.user?.uid &&
      [profile.username, profile.team].some(value => String(value || "").toLocaleLowerCase("pt-BR").includes(term)));
    if (state.searchType === "teams" || state.searchType === "all") {
      const teams = new Map();
      profiles.forEach(profile => {
        if (!profile.team || !profile.team.toLocaleLowerCase("pt-BR").includes(term)) return;
        const key = profile.team;
        const team = teams.get(key) || { team: profile.team, username: profile.username, members: 0 };
        team.members += 1;
        teams.set(key, team);
      });
      teams.forEach(team => {
        appendSearchPerson(team, followedNames, results, true);
        resultCount += 1;
      });
    }
    if (state.searchType === "people" || state.searchType === "all") {
      profiles.forEach(profile => {
        if (state.searchType === "people" &&
            ![profile.username, profile.team].some(value => String(value || "").toLocaleLowerCase("pt-BR").includes(term))) return;
        appendSearchPerson(profile, followedNames, results);
        resultCount += 1;
      });
    }
    if (!resultCount) showSearchEmpty("Nenhum resultado. Tente outro nome, equipe ou termo de robótica.");
    else $("#search-results").replaceChildren(results);
  } catch (err) {
    if (generation === state.searchGeneration) showSearchEmpty(firebaseError(err));
  }
}

function renderChatMessages(snapshot) {
  const container = $("#chat-messages");
  const messages = snapshot.docs
    .slice()
    .sort((left, right) => {
      const leftTime = left.data().createdAt?.toMillis?.() || 0;
      const rightTime = right.data().createdAt?.toMillis?.() || 0;
      return leftTime - rightTime || left.id.localeCompare(right.id);
    })
    .slice(-100);
  if (!messages.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Este é o início da conversa da equipe. Dê oi!";
    container.replaceChildren(empty);
    return;
  }
  const content = document.createDocumentFragment();
  messages.forEach(snapshotItem => {
    const message = snapshotItem.data();
    const bubble = document.createElement("article");
    bubble.className = `chat-message${message.senderId === state.user?.uid ? " mine" : ""}`;
    const meta = document.createElement("div");
    meta.className = "chat-message-meta";
    const username = document.createElement("strong");
    username.textContent = `@${message.senderUsername}`;
    const time = document.createElement("span");
    const created = message.createdAt?.toDate ? message.createdAt.toDate() : new Date();
    time.textContent = created.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const text = document.createElement("p");
    text.textContent = message.content;
    meta.append(username, time);
    bubble.append(meta, text);
    content.append(bubble);
  });
  container.replaceChildren(content);
}

function loadTeamChat() {
  if (state.chatUnsubscribe) {
    state.chatUnsubscribe();
    state.chatUnsubscribe = null;
  }
  const container = $("#chat-messages");
  $("#chat-form").hidden = true;
  if (!state.user || !state.profile) {
    $("#chat-title").textContent = "Chat da equipe";
    $("#chat-description").textContent = "Entre para conversar com sua equipe.";
    const message = document.createElement("div");
    message.className = "empty";
    message.textContent = "O chat é privado para pessoas da mesma equipe. Entre ou crie uma conta para participar.";
    const login = document.createElement("button");
    login.className = "button button-primary";
    login.textContent = "Entrar ou criar conta";
    login.addEventListener("click", () => showAuth("register"));
    message.append(document.createElement("br"), login);
    container.replaceChildren(message);
    return;
  }
  const team = String(state.profile.team || "").trim();
  if (!team) {
    $("#chat-title").textContent = "Configure sua equipe";
    $("#chat-description").textContent = "Adicione o nome da sua equipe para acessar a conversa privada.";
    const message = document.createElement("div");
    message.className = "empty";
    message.textContent = "Seu chat fica disponível para as contas que informarem o mesmo nome de equipe.";
    const settings = document.createElement("button");
    settings.className = "button button-primary";
    settings.textContent = "Adicionar equipe";
    settings.addEventListener("click", showSettings);
    message.append(document.createElement("br"), settings);
    container.replaceChildren(message);
    return;
  }
  $("#chat-title").textContent = `Chat · ${team}`;
  $("#chat-description").textContent = "Conversa privada entre as contas que informaram esta equipe.";
  $("#chat-form").hidden = false;
  container.textContent = "Carregando conversa…";
  const messages = query(collection(state.db, "teamMessages"), where("team", "==", team));
  state.chatUnsubscribe = onSnapshot(messages, renderChatMessages, error => {
    container.textContent = firebaseError(error);
    showToast(firebaseError(error));
  });
}

$("#chat-form").addEventListener("submit", async event => {
  event.preventDefault();
  const input = $("#chat-input");
  const content = input.value.trim();
  if (!content || !state.user || !state.profile?.team) return;
  try {
    await addDoc(collection(state.db, "teamMessages"), {
      team: state.profile.team.trim(), senderId: state.user.uid, senderUsername: state.profile.username,
      content, createdAt: serverTimestamp()
    });
    input.value = "";
    input.focus();
  } catch (err) { showToast(firebaseError(err)); }
});

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => setView(button.dataset.view));
});
$("#global-search").addEventListener("input", event => {
  setView("search");
  $("#search-input").value = event.target.value;
  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(searchCommunity, 350);
});
$("#search-form").addEventListener("submit", event => {
  event.preventDefault();
  clearTimeout(state.searchTimer);
  searchCommunity();
});
$("#search-input").addEventListener("input", () => {
  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(searchCommunity, 350);
});
document.querySelectorAll("[data-search-type]").forEach(button => {
  button.addEventListener("click", () => {
    state.searchType = button.dataset.searchType;
    document.querySelectorAll("[data-search-type]").forEach(item =>
      item.classList.toggle("active", item === button));
    searchCommunity();
  });
});

$("#publish-button").addEventListener("click", async () => {
  const input = $("#post-input"); const content = input.value.trim();
  if (!content) { showToast("Escreva algo antes de publicar."); return; }
  const button = $("#publish-button");
  button.disabled = true;
  try {
    const post = {
      ownerUsername: state.profile.usernameLower,
      username: state.profile.username,
      displayName: state.profile.displayName || state.profile.username,
      team: state.profile.team || "",
      content,
      category: $("#post-category").value,
      createdAt: serverTimestamp()
    };
    await addDoc(collection(state.db, "posts"), post);
    input.value = ""; $("#char-count").textContent = "0";
    await loadFeed(); showToast("Publicação visível para toda a comunidade.");
  } catch (err) { showToast(firebaseError(err)); }
  finally { button.disabled = false; }
});
$("#post-input").addEventListener("input", event => { $("#char-count").textContent = String(event.target.value.length); });
$("#write-button").addEventListener("click", () => {
  if (!state.user) { showAuth("register"); return; }
  setView("feed");
  $("#post-input").focus();
});
document.addEventListener("click", event => { if (event.target.closest("[data-open-policy]")) showPrivacy(); });

void checkForUpdates();

const configValues = Object.values(firebaseConfig || {});
const configured = configValues.length > 0 && configValues.every(value =>
  typeof value === "string" && value && !value.startsWith("COLE_")
);
if (!configured) {
  renderAuth();
  $("#feed").innerHTML = `<div class="panel empty">Configure as credenciais do Firebase no arquivo <strong>firebase-config.js</strong> para ativar login e publicações.</div>`;
} else {
  try {
    const app = initializeApp(firebaseConfig);
    state.auth = getAuth(app);
    state.db = getFirestore(app);
    if (useFirebaseEmulators) {
      const host = window.location.hostname;
      connectAuthEmulator(state.auth, `http://${host}:9099`, { disableWarnings: true });
      connectFirestoreEmulator(state.db, host, 8080);
    }
    onAuthStateChanged(state.auth, async user => {
      state.user = user; state.profile = null;
      if (user) {
        try {
          const profile = await getDoc(doc(state.db, "users", user.uid));
          if (profile.exists()) state.profile = profile.data();
          else if (!state.profileSetupInProgress) showToast("Perfil não encontrado. Contate o responsável pelo serviço.");
        } catch (error) { showToast(firebaseError(error)); }
      }
      renderAuth();
      await loadFeed();
      if (state.currentView === "chat") loadTeamChat();
      if (state.currentView === "profile") await loadProfilePage();
    });
  } catch (error) {
    renderAuth();
    $("#feed").innerHTML = `<div class="panel empty">${firebaseError(error)}</div>`;
  }
}
