"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const email = $("email"), password = $("password"), confirm = $("confirm");
  const modes = {
    login: ["Entrar na sua conta", "Use seu e-mail para acessar a Intermediei.", "Entrar"],
    signup: ["Crie sua conta", "Depois do cadastro, confirme seu e-mail para entrar.", "Criar conta"],
    forgot: ["Recuperar sua senha", "Informe o e-mail usado no seu cadastro.", "Enviar link"],
    recover: ["Crie uma nova senha", "Escolha uma senha com pelo menos 8 caracteres.", "Salvar nova senha"],
    account: ["Minha conta", "Você está na área do cliente da Intermediei.", ""]
  };
  const messages = {
    invalid_credentials: "E-mail ou senha incorretos.",
    email_not_confirmed: "Confirme seu e-mail antes de entrar. Confira também o spam.",
    weak_password: "Escolha uma senha mais forte e tente novamente.",
    same_password: "Escolha uma senha diferente da atual.",
    over_email_send_rate_limit: "Aguarde um pouco antes de pedir outro e-mail.",
    over_request_rate_limit: "Muitas tentativas. Aguarde um pouco e tente novamente.",
    email_address_not_authorized: "Este e-mail não está autorizado no ambiente de testes."
  };
  const neutralSignup = "Se este e-mail puder ser cadastrado, você receberá um link de confirmação. Abra no mesmo navegador usado no cadastro.";
  const neutralReset = "Se houver uma conta para esse e-mail, você receberá um link. Abra no mesmo navegador em que fez o pedido.";
  const badLink = "Não foi possível validar o link. Ele pode ter expirado ou ter sido aberto em outro navegador. Peça um novo link ou tente entrar se o e-mail já foi confirmado.";
  const recoveryKey = "intermediei-recovery-user";
  const callback = location.origin + location.pathname;
  let auth, mode = "login", busy = true, currentUser = null;

  function notify(text = "", error = false) {
    $("msg").textContent = text;
    $("msg").dataset.error = String(error);
  }
  function setBusy(value) {
    busy = value;
    $("fields").disabled = value;
    $("logout").disabled = value;
    $("form").setAttribute("aria-busy", String(value));
  }
  function show(next, focus = false) {
    mode = next;
    const [title, intro, label] = modes[next];
    const needsEmail = next === "login" || next === "signup" || next === "forgot";
    const needsPassword = next === "login" || next === "signup" || next === "recover";
    const newPassword = next === "signup" || next === "recover";
    $("title").textContent = title;
    $("intro").textContent = intro;
    $("submit").textContent = label;
    $("form").hidden = next === "account";
    $("account").hidden = next !== "account";
    $("who").textContent = next === "account" ? currentUser?.email || "" : "";
    $("email-row").hidden = !needsEmail;
    email.disabled = !needsEmail;
    email.required = needsEmail;
    $("password-row").hidden = !needsPassword;
    password.disabled = !needsPassword;
    password.required = needsPassword;
    password.autocomplete = newPassword ? "new-password" : "current-password";
    password.minLength = newPassword ? 8 : 1;
    $("password-label").textContent = next === "recover" ? "Nova senha" : "Senha";
    $("confirm-row").hidden = !newPassword;
    confirm.disabled = !newPassword;
    confirm.required = newPassword;
    $("create").hidden = next !== "login";
    $("forgot").hidden = next !== "login";
    $("back").hidden = next === "login";
    $("back").textContent = next === "recover" ? "Cancelar e sair" : "Voltar ao login";
    password.value = confirm.value = "";
    if (focus) $("title").focus();
  }
  function displayError(error, fallback) {
    notify(messages[error?.code] || fallback, true);
  }
  async function logout() {
    const {error} = await auth.signOut({scope:"local"});
    if (error) throw error;
    sessionStorage.removeItem(recoveryKey);
    currentUser = null;
    email.value = "";
    show("login", true);
  }
  async function signoutAction() {
    if (busy) return;
    setBusy(true);
    try { await logout(); notify("Você saiu da sua conta."); }
    catch (error) { displayError(error, "Não foi possível sair. Tente novamente."); }
    finally { setBusy(false); }
  }
  $("create").addEventListener("click", () => { notify(); show("signup", true); });
  $("forgot").addEventListener("click", () => { notify(); show("forgot", true); });
  $("back").addEventListener("click", () => {
    if (mode === "recover") void signoutAction();
    else { notify(); show("login", true); }
  });
  $("logout").addEventListener("click", signoutAction);
  $("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !auth || !event.currentTarget.reportValidity()) return;
    const requested = mode, address = email.value.trim(), secret = password.value;
    if ((requested === "signup" || requested === "recover") && secret !== confirm.value) {
      notify("As duas senhas precisam ser iguais.", true);
      confirm.focus();
      return;
    }
    setBusy(true);
    notify("Aguarde um instante…");
    try {
      if (requested === "login") {
        const {data,error} = await auth.signInWithPassword({email:address,password:secret});
        if (error || !data?.user || !data?.session) throw error;
        currentUser = data.user;
        sessionStorage.removeItem(recoveryKey);
        email.value = "";
        show("account", true);
        notify();
      } else if (requested === "signup") {
        const {data,error} = await auth.signUp({
          email:address,password:secret,options:{emailRedirectTo:callback}
        });
        if (error && !["user_already_exists","email_exists"].includes(error.code)) throw error;
        if (data?.session) {
          await logout();
          notify("A confirmação por e-mail precisa estar ativa para liberar novos cadastros.", true);
        } else {
          show("login", true);
          notify(neutralSignup);
        }
      } else if (requested === "forgot") {
        const {error} = await auth.resetPasswordForEmail(address,{redirectTo:callback+"?fluxo=recuperar"});
        if (error && error.code !== "user_not_found") throw error;
        show("login", true);
        notify(neutralReset);
      } else if (requested === "recover") {
        const {data,error} = await auth.getUser();
        if (error || !data?.user || data.user.id !== sessionStorage.getItem(recoveryKey)) {
          show("login", true);
          notify(badLink, true);
          return;
        }
        const {error:updateError} = await auth.updateUser({password:secret});
        if (updateError) throw updateError;
        sessionStorage.removeItem(recoveryKey);
        const {error:logoutError} = await auth.signOut({scope:"local"});
        if (logoutError) {
          currentUser = data.user;
          show("account", true);
          notify("Senha atualizada. Para testar a nova senha, saia da sessão e entre novamente.");
        } else {
          currentUser = null;
          show("login", true);
          notify("Senha atualizada. Entre com a nova senha.");
        }
      }
    } catch (error) {
      displayError(error, "Não foi possível concluir. Tente novamente em instantes.");
    } finally {
      password.value = confirm.value = "";
      setBusy(false);
    }
  });

  async function boot() {
    const cfg = window.INTERMEDIEI_AUTH;
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg?.url || "") ||
        !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(cfg?.publishableKey || "")) {
      notify("Cadastro e login ainda não estão configurados nesta versão de teste.", true);
      return;
    }
    if (!window.supabase?.createClient) {
      notify("Não foi possível carregar o acesso. Recarregue a página e tente novamente.", true);
      return;
    }
    try {
      auth = window.supabase.createClient(cfg.url,cfg.publishableKey,{
        auth:{flowType:"pkce",detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}
      }).auth;
      const params = new URLSearchParams(location.search);
      const fragment = new URLSearchParams(location.hash.slice(1));
      const code = params.get("code");
      const recovery = params.get("fluxo") === "recuperar";
      const hasError = params.has("error") || params.has("error_code") || fragment.has("error");
      if (code || hasError || recovery || location.hash) history.replaceState(null,"",location.pathname);
      if (hasError || (recovery && !code)) {
        notify(badLink,true);
      } else if (code) {
        const {data,error} = await auth.exchangeCodeForSession(code);
        if (error || !data?.session || !data?.user) {
          notify(badLink,true);
        } else if (recovery) {
          sessionStorage.setItem(recoveryKey,data.user.id);
          show("recover");
          notify("Link validado. Agora você pode trocar a senha.");
        } else {
          sessionStorage.removeItem(recoveryKey);
          currentUser = data.user;
          show("account");
          notify("E-mail confirmado. Você já está na sua conta.");
        }
      } else {
        const {data,error} = await auth.getUser();
        if (!error && data?.user) {
          currentUser = data.user;
          show(sessionStorage.getItem(recoveryKey) === data.user.id ? "recover" : "account");
        } else {
          sessionStorage.removeItem(recoveryKey);
        }
        notify();
      }
      auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" && !busy) {
          sessionStorage.removeItem(recoveryKey);
          currentUser = null;
          email.value = "";
          show("login");
          notify("Sessão encerrada. Entre novamente para continuar.");
        }
      });
      setBusy(false);
    } catch {
      notify("Não foi possível iniciar o acesso neste navegador. Recarregue e tente novamente.",true);
    }
  }
  void boot();
})();
