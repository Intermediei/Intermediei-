/* Autenticação nos endereços aprovados. Use apenas chave publishable. */
const intermedieiProductionOrigin = "https://intermedieiauto.com.br";
// Ativar cada etapa só depois da validação de domínio, TLS, SMTP e funções privadas.
const intermedieiProductionAuthEnabled = false;
const intermedieiProductionReviewEnabled = false;
const intermedieiProductionIntakeEnabled = false;
const intermedieiProduction = location.origin === intermedieiProductionOrigin;
const intermedieiAuthOrigins = [
  "https://deploy-preview-1--intermediei.netlify.app",
  "https://intermediei.netlify.app"
];
const intermedieiAuthHost = intermedieiAuthOrigins.includes(location.origin) || (intermedieiProduction && intermedieiProductionAuthEnabled);
if (location.origin === "https://intermediei.github.io" &&
    /^\/Intermediei-\/conta(?:\.html)?\/?$/.test(location.pathname)) {
  location.replace("https://intermediei.netlify.app/conta");
}
window.INTERMEDIEI_AUTH = Object.freeze({
  verificationProduction: intermedieiProduction,
  verificationReviewEnabled: intermedieiProduction && intermedieiProductionAuthEnabled && intermedieiProductionReviewEnabled,
  verificationIntakeEnabled: intermedieiProduction && intermedieiProductionAuthEnabled && intermedieiProductionReviewEnabled && intermedieiProductionIntakeEnabled,
  url: intermedieiAuthHost ? "https://ykpltxsyneiysmvuzfub.supabase.co" : "",
  publishableKey: intermedieiAuthHost ? "sb_publishable_HWDUcUqDrLhHH7wF4Xe0-g_Ys3eZLWV" : ""
});
