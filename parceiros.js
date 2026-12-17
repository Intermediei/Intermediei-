"use strict";
(() => {
  const get = id => document.getElementById(id);
  const demo = new URLSearchParams(location.search).get("demo") === "1";
  if (demo) {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.append(robots);
  }
  const example = [
    {nome:"Oficina em destaque",categoria:"Manutenção",texto:"Exemplo de anúncio para uma oficina divulgar seus serviços e horários.",sigla:"OF"},
    {nome:"Estética automotiva",categoria:"Cuidados com o veículo",texto:"Exemplo de espaço para divulgação de higienização e polimento.",sigla:"EA"},
    {nome:"Vistoria veicular",categoria:"Compra e venda",texto:"Exemplo de espaço para anunciar inspeções e serviços pré-compra.",sigla:"VV"}
  ];
  const tz = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bahia",year:"numeric",month:"2-digit",day:"2-digit"});
  function today() {
    const p = Object.fromEntries(tz.formatToParts().map(({type,value}) => [type,value]));
    return [p.year,p.month,p.day].join("-");
  }
  function dateValid(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === s;
  }
  function destination(raw) {
    if (typeof raw !== "string") return null;
    try {
      const u = new URL(raw);
      return u.protocol === "https:" && u.hostname && !u.username && !u.password && !u.port ? u.href : null;
    } catch { return null; }
  }
  function text(raw,len) { return typeof raw === "string" ? raw.trim().slice(0,len) : ""; }
  function campaign(item) {
    if (!item || typeof item !== "object" || item.ativo !== true) return null;
    if (!dateValid(item.inicio) || !dateValid(item.fim) || item.inicio > item.fim) return null;
    const nome = text(item.nome,80), url = destination(item.url);
    if (!nome || !url) return null;
    const logo = typeof item.logo === "string" && /^logos\/[a-z0-9_-]+\.(png|jpe?g|webp|avif)$/.test(item.logo) ? item.logo : null;
    return {nome,url,logo,categoria:text(item.categoria,60),texto:text(item.texto,240),
      sigla: text(item.sigla,3) || [...nome].slice(0,2).join("").toLocaleUpperCase("pt-BR"),
      inicio:item.inicio,fim:item.fim};
  }
  const configured = Array.isArray(window.INTERMEDIEI_PARCEIROS) ? window.INTERMEDIEI_PARCEIROS : [];
  const valid = configured.map(campaign).filter(Boolean);
  const section = get("vitrine-title").parentElement, root = get("slides");
  const controls = get("actions"), rotation = get("rotation");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let current = 0, cards = [], list = [], shownDay, timer = null, hovering = false;
  let playing = !reduced.matches, pointerIntent;
  get("demo").hidden = !demo;
  function make(tag,txt,cls) {
    const el = document.createElement(tag);
    if (txt) el.textContent = txt;
    if (cls) el.className = cls;
    return el;
  }
  function card(item,i,total) {
    const article = make("article",null,"ad");
    article.setAttribute("aria-roledescription","slide");
    article.setAttribute("aria-label",(i+1)+" de "+total);
    const logo = make("div",null,"logo");
    logo.setAttribute("aria-hidden","true");
    const initials = make("span",item.sigla);
    logo.append(initials);
    if (item.logo) {
      const img = make("img");
      img.alt = "";
      img.decoding = "async";
      img.hidden = true;
      img.addEventListener("load",()=>{img.hidden=false;initials.hidden=true;},{once:true});
      img.src = item.logo;
      logo.append(img);
    }
    const content = make("div");
    content.append(make("span",demo ? "Exemplo de anúncio" : "Publicidade", "tag"),make("h3",item.nome));
    if (item.categoria) content.append(make("p",item.categoria));
    if (item.texto) content.append(make("p",item.texto));
    if (item.url) {
      const a = make("a","Conhecer anunciante","btn");
      a.href = item.url; a.rel = "sponsored nofollow noopener noreferrer"; a.target = "_blank";
      a.setAttribute("aria-label","Conhecer "+item.nome+" (abre em nova aba)");
      content.append(a);
    }
    article.append(logo,content);
    return article;
  }
  function render(index) {
    if (!cards.length) return;
    current = (index+cards.length)%cards.length;
    for (let i = 0; i < cards.length; i++) cards[i].hidden = i !== current;
    get("counter").textContent = (current+1)+" / "+cards.length;
  }
  function sync() {
    clearInterval(timer);
    const moving = playing && !hovering && !document.hidden && cards.length > 1;
    rotation.textContent = playing ? "Pausar rotação" : "Iniciar rotação";
    root.setAttribute("aria-live",moving ? "off" : "polite");
    if (moving) timer = setInterval(()=>render(current+1),6500);
  }
  function loadList(force = false) {
    const day = today();
    if (!force && day === shownDay) return false;
    shownDay = day;
    const nextList = demo ? example : valid.filter(a => a.inicio <= day && day <= a.fim);
    if (!force && nextList.length === list.length && nextList.every((a,i)=>a===list[i])) return false;
    list = nextList;
    cards = list.map((item,i) => card(item,i,list.length));
    root.replaceChildren(...cards);
    get("empty").hidden = cards.length !== 0;
    controls.hidden = cards.length < 2;
    render(0);
    sync();
    return true;
  }
  function move(dir) {
    playing = false; sync(); render(current+dir);
  }
  rotation.addEventListener("pointerdown",()=>{pointerIntent = !playing;});
  rotation.addEventListener("pointercancel",()=>{pointerIntent = undefined;});
  rotation.addEventListener("click",e=>{
    playing = e.detail > 0 && pointerIntent !== undefined ? pointerIntent : !playing;
    pointerIntent = undefined;
    sync();
  });
  get("previous").addEventListener("click",()=>move(-1));
  get("next").addEventListener("click",()=>move(1));
  section.addEventListener("focusin",()=>{ if (playing) {playing=false; sync();} });
  section.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse"){hovering=true;sync();}});
  section.addEventListener("pointerleave",e=>{if(e.pointerType==="mouse"){hovering=false;sync();}});
  document.addEventListener("visibilitychange",()=>{loadList();sync();});
  if (reduced.addEventListener) reduced.addEventListener("change",e=>{if(e.matches){playing=false;sync();}});
  loadList(true);
  if (!demo && valid.length) setInterval(()=>loadList(),60000);
})();
