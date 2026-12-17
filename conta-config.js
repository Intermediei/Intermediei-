/* Autenticação habilitada somente na prévia. Use apenas chave publishable. */
const intermedieiPreview = location.origin === "https://deploy-preview-1--intermediei.netlify.app";
window.INTERMEDIEI_AUTH = Object.freeze({
  url: intermedieiPreview ? "https://ykpltxsyneiysmvuzfub.supabase.co" : "",
  publishableKey: intermedieiPreview ? "sb_publishable_HWDUcUqDrLhHH7wF4Xe0-g_Ys3eZLWV" : ""
});
