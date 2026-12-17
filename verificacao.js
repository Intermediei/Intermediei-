"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const specialPreview="https://deploy-preview-1--intermediei.netlify.app";
  const preview=location.origin===specialPreview;
  const demo=preview&&new URLSearchParams(location.search).get("demo")==="1";
  const bucket="im-verification-private";
  const statusNames={draft:"Rascunho",submitted:"Em análise",approved:"Conferido na revisão interna",needs_changes:"Precisa corrigir"};
  const publicFields="id,user_id,seller_type,business_name,cnpj,relationship,vehicle,status,created_at,expires_at,submitted_at,decided_at,reviewer_note,retention_purged_at";
  let api,mode,user,draftId=null;
  function status(msg="",error=false){$("message").textContent=msg;$("message").dataset.error=String(error);}
  function el(tag,value,cls){const e=document.createElement(tag);if(value)e.textContent=value;if(cls)e.className=cls;return e;}
  function toggles(){
    const dealer=$("seller-type").value==="dealer";
    $("dealer-fields").hidden=!dealer;
    for(const n of ["business","cnpj"]){$(n).disabled=!dealer;$(n).required=dealer;}
    const authorized=$("relationship").value==="authorized";
    $("authz").hidden=!authorized;
    $("autorizacao").disabled=demo||!authorized;
    $("autorizacao").required=!demo&&authorized;
  }
  $("seller-type").addEventListener("change",toggles);
  $("relationship").addEventListener("change",toggles);
  function lockDraft(){
    for(const n of ["vehicle","business","cnpj"])$(n).readOnly=Boolean(draftId);
    $("seller-type").disabled=Boolean(draftId);
    $("relationship").disabled=Boolean(draftId);
  }
  function homeForm(){
    $("seller").hidden=false;$("request-fields").disabled=false;
    $("uploads").hidden=demo;$("demoInput").hidden=!demo;
    for(const name of ["crlv","chassi"]){$(name).disabled=demo;$(name).required=!demo;}
    toggles();lockDraft();
  }
  function msg(error){
    const v=error?.message||"";
    for(const [code,human] of Object.entries({
      IM_REQUEST_LIMIT:"Você atingiu o limite de solicitações neste mês.",
      IM_MISSING_DOCUMENTS:"Faltam arquivos para enviar este pedido.",
      IM_NOTE_REQUIRED:"Informe ao vendedor o que precisa ser corrigido.",
      IM_NOTE_TOO_LONG:"O comentário pode ter até 500 caracteres.",
      IM_CHECKS_REQUIRED:"Confirme as três checagens antes de aprovar.",
      IM_NOT_AUTHORIZED:"Sua conta não tem permissão para esta etapa.",
      IM_NOT_REVIEWABLE:"O pedido não está mais disponível para análise."
    }))if(v.includes(code))return human;
    return "Não foi possível concluir esta etapa. Confira os dados e tente novamente.";
  }
  async function checkFile(f,kind){
    if(!f||f.size<4||f.size>5*1024*1024)throw Error("Arquivo ausente ou acima de 5 MB.");
    const a=new Uint8Array(await f.slice(0,8).arrayBuffer());
    if(kind!=="chassi"&&f.type==="application/pdf"&&a.slice(0,5).join() === "37,80,68,70,45")return "pdf";
    if(f.type==="image/jpeg"&&a[0]===255&&a[1]===216&&a[2]===255)return "jpg";
    if(f.type==="image/png"&&a.join()==="137,80,78,71,13,10,26,10")return "png";
    throw Error("Envie um arquivo válido no formato indicado.");
  }
  async function addFiles(id,files){
    const prefix=user.id+"/"+id;
    const {data,error}=await api.storage.from(bucket).list(prefix,{limit:10});if(error)throw error;
    for(const f of files){
      const name=f.kind+"."+f.ext;
      const existing=(data||[]).filter(x=>x.name.split(".")[0]===f.kind);
      if(existing.length>0){
        const removed=await api.storage.from(bucket).remove(existing.map(e=>prefix+"/"+e.name));
        if(removed.error)throw removed.error;
      }
      const uploaded=await api.storage.from(bucket).upload(prefix+"/"+name,f.file,{contentType:f.file.type,upsert:false,cacheControl:"0"});
      if(uploaded.error)throw uploaded.error;
    }
  }
  $("request").addEventListener("submit",async evt=>{
    evt.preventDefault();
    if(mode!=="seller"&&!demo)return;
    if(!evt.currentTarget.reportValidity())return;
    $("request-fields").disabled=true;status();
    const seller_type=$("seller-type").value, relationship=$("relationship").value;
    try{
      if(demo){render([{id:"DEMO",vehicle:$("vehicle").value, seller_type,relationship,status:"submitted"}]);
        $("seller").hidden=true;status("Simulação concluída. Nenhum arquivo foi enviado.");return;}
      const files=[];
      for(const kind of (relationship==="authorized"?["crlv","chassi","autorizacao"]:["crlv","chassi"])){
        const file=$(kind).files[0];
        let ext;try{ext=await checkFile(file,kind);}catch(e){status(kind.toUpperCase()+": "+e.message,true);return;}
        files.push({kind,file,ext});
      }
      if(!draftId){
        const {data,error}=await api.rpc("im_verification_start",{p_type:seller_type,p_relationship:relationship,
          p_vehicle:$("vehicle").value,p_business:$("business").value||null,p_cnpj:$("cnpj").value||null});
        if(error)throw error;
        draftId=data;
        lockDraft();
      }
      await addFiles(draftId,files);
      const {error}=await api.rpc("im_verification_submit",{p_id:draftId});if(error)throw error;
      draftId=null;
      $("seller").hidden=true;
      status("Pedido enviado. Seu anúncio ainda não foi publicado.");
      await listRequests();
    }catch(e){status(msg(e),true);}
    finally{$("request-fields").disabled=false;}
  });
  function getFiles(card,row){
    const button=el("button","Ver arquivos disponíveis","secondary");button.type="button";card.append(button);
    button.addEventListener("click",async()=>{
      button.disabled=true;
      const prefix=row.user_id+"/"+row.id;
      try{
        const res=await api.storage.from(bucket).list(prefix,{limit:10});if(res.error)throw res.error;
        if(!res.data?.length)status("Nenhum arquivo disponível.");
        const choices=el("div");button.after(choices);
        for(const obj of res.data){
          if(!/^(crlv|chassi|autorizacao)\.(pdf|jpg|png)$/.test(obj.name))continue;
          const dl=el("button","Baixar "+obj.name,"secondary");dl.type="button";choices.append(dl);
          dl.addEventListener("click",async()=>{
            dl.disabled=true;
            try{
              const result=await api.storage.from(bucket).download(prefix+"/"+obj.name);if(result.error)throw result.error;
              const url=URL.createObjectURL(result.data);
              const a=el("a");a.href=url;a.download=obj.name;document.body.append(a);a.click();a.remove();
              setTimeout(()=>URL.revokeObjectURL(url),3000);
            }catch(e){status(msg(e),true);}finally{dl.disabled=false;}
          });
        }
      }catch(e){status(msg(e),true);button.disabled=false;}
    });
  }
  function reviewBlock(card,row){
    const field=el("fieldset"), confirm=[];
    for(const label of ["CRLV-e e dados do anúncio conferidos","Chassi compatível com o documento","Titular ou representante autorizado conferido"]){
      const item=el("label"),check=el("input");check.type="checkbox";item.append(check," "+label);field.append(item);confirm.push(check);
    }
    const note=el("textarea");note.maxLength=500;note.setAttribute("aria-label","Observação para o vendedor");
    const noteLabel=el("label","Observação para o vendedor. Não inclua números de documentos.");noteLabel.append(note);field.append(noteLabel);
    for(const [dest,label] of [["approved","Marcar como conferido"],["needs_changes","Pedir correção"]]){
      const b=el("button",label,dest==="approved"?"":"secondary");b.type="button";field.append(b);
      b.addEventListener("click",async()=>{
        field.disabled=true;status();
        try{
          const {error}=await api.rpc("im_verification_review",{
            p_id:row.id,p_status:dest,p_note:note.value,
            p_document_ok:confirm[0].checked,p_chassis_ok:confirm[1].checked,p_seller_ok:confirm[2].checked
          });if(error)throw error;
          status("Resultado da análise salvo. Nenhum anúncio foi publicado automaticamente.");await listRequests();
        }catch(e){status(msg(e),true);}finally{field.disabled=false;}
      });
    }
    card.append(field);
  }
  function resumeDraft(card,row){
    const b=el("button","Continuar este rascunho","secondary");b.type="button";card.append(b);
    b.addEventListener("click",()=>{
      draftId=row.id;
      $("seller-type").value=row.seller_type;$("relationship").value=row.relationship;
      $("vehicle").value=row.vehicle;$("business").value=row.business_name||"";
      $("cnpj").value=row.cnpj||"";
      for(const n of ["crlv","chassi","autorizacao"])$(n).value="";
      $("ack").checked=false;homeForm();
      $("seller").scrollIntoView({block:"start"});
      status("Rascunho retomado. Selecione novamente os arquivos fictícios para concluir.");
    });
  }
  function render(list){
    $("requests").hidden=false;
    $("queue-title").textContent=mode==="reviewer"?"Fila interna de análise":"Meus pedidos de análise";
    const target=$("request-list");target.replaceChildren();
    if(!list.length){target.append(el("p","Nenhum pedido encontrado."));return;}
    for(const row of list){
      const card=el("article");card.append(el("h3",row.vehicle),el("p",row.seller_type==="dealer"?"Loja":"Particular","sub"),el("span",statusNames[row.status]||"Em análise","mark"));
      if(row.business_name)card.append(el("p",row.business_name+(mode==="reviewer"&&row.cnpj?" · CNPJ "+row.cnpj:""),"sub"));
      if(row.reviewer_note)card.append(el("p",row.reviewer_note));
      if(row.retention_purged_at)card.append(el("p","Anexos excluídos. Se precisar corrigir, envie um novo pedido.","sub"));
      if(!demo&&mode==="seller"&&row.status==="draft"&&Date.parse(row.expires_at)>Date.now())resumeDraft(card,row);
      if(!demo&&row.status!=="draft"&&Date.parse(row.expires_at)>Date.now())getFiles(card,row);
      if(mode==="reviewer"&&row.status==="submitted"&&Date.parse(row.expires_at)>Date.now())reviewBlock(card,row);
      target.append(card);
    }
  }
  async function listRequests(){
    const {data,error}=await api.from("im_verification_requests").select(publicFields).order("created_at",{ascending:false}).limit(30);
    if(error)throw error;render(data||[]);
  }
  async function reviewerMfa(){
    const panel=$("reviewer-mfa"), setup=$("mfa-setup"), form=$("mfa-form"),
      code=$("mfa-code"), confirm=$("mfa-confirm"), key=$("mfa-key");
    const result=await api.auth.mfa.listFactors();if(result.error)throw result.error;
    let factor=result.data.totp[0]?.id;
    panel.hidden=false;setup.hidden=!!factor;form.hidden=!factor;
    status("Confirme o segundo fator para acessar a fila interna.");
    setup.onclick=async()=>{
      setup.disabled=true;
      try{
        const label="Intermediei - revisão interna";
        // Só remove configuração inacabada deste mesmo recurso se a pessoa recomeçar.
        const latest=await api.auth.mfa.listFactors();if(latest.error)throw latest.error;
        if(latest.data.totp.length){factor=latest.data.totp[0].id;setup.hidden=true;form.hidden=false;code.focus();return;}
        for(const previous of (latest.data.all||[])){
          if(previous.factor_type==="totp"&&previous.status==="unverified"&&previous.friendly_name===label){
            const abandoned=await api.auth.mfa.unenroll({factorId:previous.id});if(abandoned.error)throw abandoned.error;
          }
        }
        const enrollment=await api.auth.mfa.enroll({factorType:"totp",friendlyName:label});
        if(enrollment.error||!enrollment.data?.totp?.secret)throw enrollment.error||Error("MFA setup");
        factor=enrollment.data.id;key.value=enrollment.data.totp.secret;$("mfa-key-box").hidden=false;
        setup.hidden=true;form.hidden=false;key.focus();
      }catch{status("Não foi possível configurar o autenticador. Tente novamente.",true);}
      finally{setup.disabled=false;}
    };
    form.onsubmit=async event=>{
      event.preventDefault();if(!factor||!/^\d{6}$/.test(code.value))return;
      confirm.disabled=true;
      try{
        const result=await api.auth.mfa.challengeAndVerify({factorId:factor,code:code.value});
        if(result.error){status("Código inválido ou expirado. Use o código atual do aplicativo.",true);return;}
        code.value="";key.value="";
        const access=await api.rpc("im_verification_mode");
        if(access.error||access.data!=="reviewer")throw access.error||Error("MFA prohibited");
        mode="reviewer";panel.hidden=true;await listRequests();status();
      }catch{status("Não foi possível abrir a fila interna. Entre novamente.",true);}
      finally{code.value="";confirm.disabled=false;}
    };
    window.addEventListener("pagehide",()=>{key.value="";code.value="";},{once:true});
  }
  async function boot(){
    if(demo){mode="seller";homeForm();render([]);status("Modo demonstração. Nenhum dado é enviado ou salvo.");return;}
    const c=window.INTERMEDIEI_AUTH;
    const production = c?.verificationProduction === true;
    const review = production && c?.verificationReviewEnabled === true;
    const intake = review && c?.verificationIntakeEnabled === true;
    if(!preview) {
      $("entry").querySelector('a[href="?demo=1"]').hidden=true;
      $("notice").textContent="Envie documentos somente pela área privada quando a verificação estiver disponível.";
      $("ack").parentElement.lastChild.textContent=" Entendi que estes documentos são privados e serão usados para a análise do anúncio.";
      $("file-hint").textContent="Até 5 MB por arquivo. Envie somente os documentos solicitados.";
    }
    if((!preview&&!review)||!c?.url||!c?.publishableKey||!window.supabase){
      status("A área de análise ainda não está aceitando documentos.");return;
    }
    try {
      // Same Supabase project and storage defaults as conta.js.
      api=window.supabase.createClient(c.url,c.publishableKey,{
        auth:{flowType:"pkce",detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}
      });
      const who=await api.auth.getUser();user=who.data?.user;
      if(who.error||!user){status(preview?"Entre na sua conta ou veja a demonstração.":"Entre na sua conta para acessar a verificação.");$("entry").hidden=false;return;}
      const access=await api.rpc("im_verification_mode");if(access.error)throw access.error;
      mode=access.data;
      if(mode==="reviewer_mfa"){await reviewerMfa();return;}
      if(mode==="seller"&&production&&!intake){status("O envio de documentos ainda não está disponível.");return;}
      if(mode!=="seller"&&mode!=="reviewer"){status(preview?"Envio restrito às contas autorizadas para o piloto.":"Acesso à verificação não disponível para esta conta.");$("entry").hidden=false;return;}
      if(mode==="seller")homeForm();
      await listRequests();status();
    }catch(e){status(preview?"Envio não disponível. Você pode ver a demonstração sem arquivos.":"A verificação está indisponível no momento.",true);$("entry").hidden=false;}
  }
  void boot();
})();
