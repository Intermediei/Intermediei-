# E-mails e revisão privada da Intermediei

**Estado deste pacote:** preparado para intermedieiauto.com.br; produção desativada. Nenhuma credencial ou chave privada faz parte do código.

## E-mails
1. Registrar o domínio e configurar DNS e HTTPS no Netlify. Não mudar a URL de produção ou a bio até validar.
2. Habilitar um provedor SMTP transacional no Supabase com domínio de envio verificado. Usar remetente sugerido Intermediei <conta@intermedieiauto.com.br>, autenticação de domínio indicada pelo provedor (SPF/DKIM e DMARC conforme a política de envio), sem rastreamento de links. Guardar credenciais no painel, não no Git.
3. Em Authentication → Emails → Templates, configurar Confirm sign up (assunto: Confirme seu cadastro na Intermediei) e Reset password (assunto: Redefina sua senha da Intermediei). Os HTML correspondentes usam a URL segura gerada pelo Supabase, sem domínio, token ou senha fixos no conteúdo.
4. Ajustar Site URL e os redirecionamentos exatos para /conta e /conta?fluxo=recuperar. Conservar somente os endereços de prévia ainda necessários. Testar confirmação, login, recuperação e o comportamento quando o link expira. Usar a mesma sessão/navegador para o fluxo PKCE conforme implementado. Autorizar apenas caixas de teste com consentimento. Não anunciar que clientes já recebem e-mails até verificar a entrega.

## Revisão
1. Preservar o armazenamento privado, permissões do Supabase, cron e exclusão automática existentes. Os interruptores do site controlam a disponibilização da interface; permissões no banco e no armazenamento continuam sendo a proteção efetiva.
2. Confirmar a pessoa autorizada e cadastrar seu usuário individual no papel existente de reviewer. Não reaproveitar conta fictícia, não conceder papel por metadados fornecidos pelo usuário e não compartilhar chaves ou códigos.
3. Depois de domínio, TLS e SMTP validados, ativar autenticação no domínio oficial e habilitar primeiro só a revisão com segundo fator. Confirmar que revisor sem segundo fator não tem acesso a dados de revisão. Testar separação entre vendedor, outro vendedor e revisor, arquivos privados e descarte sem enviar documentos reais.
4. A entrada de documentos em produção fica desativada até o teste e a decisão de lançamento. Habilitar contas individualmente no piloto. Se precisar fechar o envio, desativar a interface e revogar acessos de vendedor no banco conforme o runbook. Não interromper o descarte programado.
