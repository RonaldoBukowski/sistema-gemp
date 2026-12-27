# Sistema GEMP — Grupo Espírita Mensageiros da Paz

Portal e gestão da casa (Alvorada/RS): calendário de eventos em linha do tempo,
inscrição com link de pagamento Pix por evento, área do membro (CPF + senha),
mensalidades/cobranças com página de pagamento, mural de avisos por setor e
painel administrativo com relatórios e exportação CSV. PWA instalável no
celular e no computador.

## Como funciona o pagamento

Sem gateway: o sistema gera o Pix BR Code (QR Code + copia-e-cola) a partir da
chave Pix cadastrada em **Admin → Configurações**, com o valor do evento ou da
cobrança. A baixa é manual no painel, após conferir o comprovante. A estrutura
permite plugar um gateway (Mercado Pago, Asaas etc.) depois para baixa automática.

## Persistência

Um único JSON de estado (`sistema-gemp/state.json`: eventos, membros,
cobranças, inscrições, avisos e configurações) guardado em **Vercel Blob
privado** — nunca exposto ao navegador; as APIs retornam só o necessário e as
senhas dos membros são guardadas com hash (scrypt). Sem o Blob configurado, o
app roda com estado em memória (seed) e avisa no painel admin — dados se perdem
ao reiniciar.

> Atenção: o tipo de acesso do Blob store (público/privado) é escolhido na
> criação e não pode ser alterado depois. Para este sistema, crie um store
> **privado** — não reutilize o store público da Mídia Indoor.

## Deploy na Vercel

1. Importe esta pasta como projeto na Vercel (framework: Next.js) ou faça o
   deploy pela integração/CLI.
2. No projeto, aba **Storage → Create Database → Blob**, crie um store com
   acesso **Private** e conecte ao projeto. Isso cria a variável
   `BLOB_READ_WRITE_TOKEN` automaticamente.
3. Em **Settings → Environment Variables**, crie `ADMIN_PASSWORD` com a senha
   do painel administrativo (produção, preview e desenvolvimento).
4. Faça um novo deploy para as variáveis valerem.
5. Acesse `/admin`, entre com a senha e cadastre a **chave Pix** em
   Configurações. Depois cadastre os membros e os eventos pagos.

Variáveis de ambiente:

| Variável | Obrigatória | Uso |
|---|---|---|
| `ADMIN_PASSWORD` | Sim | Senha do painel `/admin` (checada no servidor) |
| `BLOB_READ_WRITE_TOKEN` | Sim (produção) | Acesso ao Blob privado com o estado do sistema |
| `SESSION_SECRET` | Não | Assinatura da sessão do membro (padrão: usa `ADMIN_PASSWORD`) |

## Desenvolvimento local

```bash
npm install
ADMIN_PASSWORD=teste npm run dev
```

Sem `BLOB_READ_WRITE_TOKEN`, o estado fica em memória com a agenda inicial
(Junta Médica quartas 19h e sábados 14h, Trabalho de sábado 19h, próximas
4 semanas).

Datas de recesso (Admin → Configurações, padrão 30/12/2026 e
02/01/2027) escondem os eventos do dia da agenda pública e das
escalas sem apagar dados nem alterar a agenda do Google; no Admin
eles aparecem marcados como "Recesso". Eventos do Google com
"JUNTA MÉDICA" no título entram na categoria Junta Médica, e
duplicatas da agenda inicial são ocultadas do público quando o
Google cobre o mesmo tipo no mesmo dia ("Duplicata oculta" no Admin).

## Rotas principais

- `/` — home com próximos eventos e avisos
- `/eventos` — calendário (linha do tempo) · `/eventos/[id]` — detalhe + inscrição (link compartilhável)
- `/inscricao/[codigo]` — acompanhamento e pagamento Pix da inscrição
- `/avisos` — mural por setor
- `/membro` — área do membro · `/cobranca/[id]` — pagamento de mensalidade/cobrança
- `/admin` — painel administrativo
