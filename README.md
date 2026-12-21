# SEO Livre

Plataforma gratuita de SEO e visibilidade em IA, estilo Ubersuggest, feita em **Astro** e publicada na Cloudflare:
**https://seolivre.com.br**

## O que é esta ferramenta

O **SEO Livre** é uma plataforma gratuita de SEO e de visibilidade em buscas de IA — como o Google AI Overview, o Gemini e o ChatGPT — feita para pesquisa de palavras-chave, auditoria técnica de páginas, análise de concorrentes e acompanhamento de rankings, no estilo de ferramentas conhecidas como o Ubersuggest, mas sem cadastro e sem custo. Essa explicação também aparece na própria página do site, na seção “O que é esta ferramenta”.

- **O que ela faz com dados reais:** as ideias de palavras-chave vêm do autocomplete do Google (o que as pessoas realmente digitam, incluindo perguntas; o Bing entra quando responde), e a auditoria e a comparação leem o HTML real das páginas — título, descrição, H1–H3, imagens, dados estruturados, canonical, Open Graph, robots.txt, sitemap.xml e llms.txt. A lacuna de palavras-chave mostra quais termos do autocomplete aparecem ou não no título, H1 e descrição de cada site comparado.
- **O que é estimativa:** a “dificuldade” de cada palavra-chave é uma estimativa por regras (cauda longa tende a ser mais fácil; termos comerciais, mais disputados) e vem sempre rotulada assim. Os prompts de IA são sugestões geradas por modelo de texto, para colar no ChatGPT ou no Gemini.
- **O que não está incluído, por ser dado pago:** volume de busca e CPC (o Google só libera no Keyword Planner, que exige conta de anúncios), tráfego orgânico de concorrentes e backlinks (dados de Ahrefs, SEMrush e Ubersuggest), além de rastreio automático de posições (raspar o Google é bloqueado e contra os termos dele). Nenhum número é inventado. Alternativas gratuitas: Google Keyword Planner, Google Trends e, para posições reais do próprio site, o Google Search Console (a aba Rankings explica o passo a passo).

## Funcionalidades

- **Palavras-chave**: ideias reais do autocomplete com expansão por perguntas e letras, dificuldade estimada rotulada, copiar/exportar CSV, link para o Google Trends e prompts de IA do termo.
- **Tendências**: consulta preparada para o Google Trends (interesse relativo de 0 a 100 no Brasil, 90 dias/12 meses/5 anos, comparação de dois termos) com botão "Ver no Google Trends" que abre o gráfico já preenchido. Não é volume de busca. Não há caminho estável de gráfico dentro da página: o incorporador oficial expira/volta em branco (testado em 21/12/2026, inclusive no Firefox) e o Google limita a leitura dos dados pelo servidor — por isso a experiência é o botão, sem área em branco nem promessa de gráfico interno.
- **Auditoria técnica**: nota 0–100 por regras transparentes e problemas priorizados por impacto (alto/médio/baixo), com explicação simples de como corrigir cada um.
- **Concorrência**: compara 2–3 páginas com a mesma auditoria, lado a lado, mais a lacuna de palavras-chave no conteúdo.
- **IA (prompts)**: prompts prontos para ChatGPT/Gemini e checklist para ser citado pelas IAs.
- **Rankings**: como acompanhar posições de graça no Google Search Console.

## Estrutura (Astro)

- `src/pages/index.astro` — página principal (abas e seção “O que é esta ferramenta”); chama as APIs do próprio Worker via `fetch`.
- `src/layouts/BaseLayout.astro` — `<head>` com SEO moderno (title/description, canonical, Open Graph, Twitter Card, JSON-LD WebApplication).
- `src/styles/global.css` — estilos (tema claro, acento roxo/índigo, responsivo).
- `public/` — `robots.txt`, `llms.txt`, `favicon.svg`, `og-image.svg`, `site.webmanifest`, `app.js` (lógica das abas no navegador).
- `worker/worker.js` — rotas `/api/keywords`, `/api/audit` e `/api/compare` (exporta `handleApi`), com timeouts e limite básico por IP.
- `deploy.py` — embute o `dist/` do Astro no Worker junto das APIs, publica na Cloudflare e habilita o endereço workers.dev.
- `astro.config.mjs` — site oficial e sitemap automático.

## Como atualizar

```bash
cd ~/workspace/seo-livre
npm install        # só na primeira vez
npm run build
python3 deploy.py
```

Depois confira https://seolivre.com.br

Sem GitHub, sem login, sem custo (plano gratuito da Cloudflare).
