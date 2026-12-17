/* Autenticação nos endereços aprovados. Use apenas chave publishable. */
const intermedieiAuthOrigins = [
  "https://deploy-preview-1--intermediei.netlify.app",
  "https://intermediei.netlify.app"
];
const intermedieiAuthHost = intermedieiAuthOrigins.includes(location.origin);
if (location.origin === "https://intermediei.github.io" &&
    /^\/Intermediei-\/conta(?:\.html)?\/?$/.test(location.pathname)) {
  location.replace("https://intermediei.netlify.app/conta");
}
window.INTERMEDIEI_AUTH = Object.freeze({
  url: intermedieiAuthHost ? "https://ykpltxsyneiysmvuzfub.supabase.co" : "",
  publishableKey: intermedieiAuthHost ? "sb_publishable_HWDUcUqDrLhHH7wF4Xe0-g_Ys3eZLWV" : ""
});
