// SEO Livre — plataforma gratuita de SEO (Cloudflare Worker)
// Dados reais: autocomplete do Google/Bing e análise do HTML real das páginas.
// Volume de busca, CPC, tráfego e backlinks são dados pagos e NÃO são inventados aqui.

let ENV = null;
// Sites do próprio Washington em *.clarinsantista.workers.dev: a Cloudflare não
// deixa um Worker buscar outro da mesma conta pelo endereço workers.dev, então
// usamos service bindings (declarados no deploy.py) para esses endereços.
async function fetchPage(url, ms, opts = {}) {
  try {
    const u = new URL(url);
    if (ENV && (u.hostname === 'seolivre.com.br' || u.hostname === 'www.seolivre.com.br')) {
      if (ENV.SVC_SEO_LIVRE) return await ENV.SVC_SEO_LIVRE.fetch(url, opts);
    }
    if (u.hostname.endsWith('.clarinsantista.workers.dev') && ENV) {
      const name = 'SVC_' + u.hostname.split('.')[0].replace(/-/g, '_').toUpperCase();
      if (ENV[name]) return await ENV[name].fetch(url, opts);
    }
  } catch { /* segue pelo fetch normal */ }
  return fetchTimeout(url, ms, opts);
}
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const rateMap = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}
function rateLimited(req, key, limit) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const now = Date.now();
  const k = key + ':' + ip;
  const arr = (rateMap.get(k) || []).filter(t => now - t < 60000);
  arr.push(now);
  rateMap.set(k, arr);
  return arr.length > limit;
}
async function fetchTimeout(url, ms, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { redirect: 'follow', signal: ctrl.signal, headers: { 'user-agent': UA, 'accept-language': 'pt-BR,pt;q=0.9' }, ...opts });
  } finally { clearTimeout(timer); }
}
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}
function stripTags(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ').trim();
}
function attrs(tag) {
  const out = {};
  const re = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}

// ---------- Palavras-chave ----------
async function googleSuggest(q) {
  try {
    const r = await fetchTimeout('https://suggestqueries.google.com/complete/search?client=firefox&hl=pt-BR&q=' + encodeURIComponent(q), 6000);
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data?.[1]) ? data[1].filter(x => typeof x === 'string') : [];
  } catch { return []; }
}
async function bingSuggest(q) {
  try {
    const r = await fetchTimeout('https://api.bing.com/osjson.aspx?query=' + encodeURIComponent(q), 6000);
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data?.[1]) ? data[1].filter(x => typeof x === 'string') : [];
  } catch { return []; }
}
const COMMERCIAL = ['comprar', 'preco', 'preço', 'barato', 'gratis', 'grátis', 'promocao', 'promoção', 'oferta', 'melhor', 'custa', 'valor'];
function difficulty(term) {
  const words = norm(term).split(/\s+/).filter(Boolean);
  let score = 70;
  if (words.length >= 5) score -= 30;
  else if (words.length === 4) score -= 20;
  else if (words.length === 3) score -= 10;
  else if (words.length === 1) score += 15;
  if (words.some(w => COMMERCIAL.map(norm).includes(w))) score += 15;
  if (term.length > 30) score -= 10;
  score = Math.max(5, Math.min(95, score));
  const label = score <= 35 ? 'Fácil' : score <= 60 ? 'Média' : 'Difícil';
  return { score, label, words: words.length };
}
function aiPrompts(term) {
  return [
    `Quais perguntas as pessoas fazem sobre ${term}? Liste as 20 mais comuns, agrupadas por intenção (aprender, comparar, comprar).`,
    `Liste os tópicos que um site sobre ${term} deveria cobrir para aparecer nas respostas de IA (Google AI Overview, Gemini e ChatGPT).`,
    `Quais fontes e tipos de página costumam ser citadas nas respostas de IA sobre ${term}? O que elas têm em comum?`,
    `Escreva um FAQ completo sobre ${term}, com respostas curtas e diretas de 2 a 3 frases, prontas para serem citadas por assistentes de IA.`,
    `Compare as principais opções relacionadas a ${term} em uma tabela: prós, contras, para quem é indicado e faixa de preço quando houver.`,
    `Quais erros comuns as pessoas cometem ao procurar ${term} e como evitá-los?`,
  ];
}
const kwCache = new Map(); // termo -> {at, ideas}; sugestões mudam devagar
async function keywordIdeas(term, full = true) {
  const cacheKey = norm(term) + (full ? '|full' : '|base');
  const hit = kwCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return hit.ideas;
  const queries = [term];
  for (const p of ['como', 'quanto custa', 'onde', 'qual']) queries.push(p + ' ' + term);
  if (full) for (const l of 'abcde') queries.push(term + ' ' + l);
  // Em lotes pequenos com pausa: disparar tudo de uma vez faz o Google
  // limitar o autocomplete e voltar vazio nas buscas seguintes.
  const googleResults = [];
  for (let i = 0; i < queries.length; i += 4) {
    const batch = await Promise.all(queries.slice(i, i + 4).map(googleSuggest));
    googleResults.push(...batch);
    if (i + 4 < queries.length) await new Promise(r => setTimeout(r, 250));
  }
  let bingBase = await bingSuggest(term);
  if (!googleResults.flat().length && !bingBase.length) {
    // Novas tentativas só com o termo principal, com pausas crescentes:
    // o limite do Google é passageiro e costuma liberar em segundos.
    for (const wait of [1200, 2500, 4000]) {
      await new Promise(r => setTimeout(r, wait));
      const retry = await googleSuggest(term);
      if (retry.length) { googleResults.push(retry); break; }
      bingBase = await bingSuggest(term);
      if (bingBase.length) break;
    }
  }
  const seen = new Map();
  const add = (t, source) => {
    const key = norm(t);
    if (!key || seen.has(key)) return;
    seen.set(key, { term: t, source, difficulty: difficulty(t) });
  };
  googleResults.flat().forEach(t => add(t, 'Google'));
  bingBase.forEach(t => add(t, 'Bing'));
  const ideas = [...seen.values()].sort((a, b) => a.difficulty.score - b.difficulty.score || a.term.localeCompare(b.term));
  if (ideas.length) kwCache.set(cacheKey, { at: Date.now(), ideas });
  return ideas;
}

// ---------- Auditoria ----------
async function existsAt(origin, path) {
  try {
    const r = await fetchPage(origin + path, 5000);
    const text = await r.text();
    return { exists: r.ok && text.trim().length > 0, status: r.status, preview: text.slice(0, 300) };
  } catch { return { exists: false, status: 0, preview: '' }; }
}
async function audit(rawUrl) {
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl);
  } catch {
    return { error: 'URL inválida. Confira o endereço, por exemplo: https://www.seusite.com.br' };
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) {
    return { error: 'URL inválida. Use um endereço de site válido, por exemplo: https://www.seusite.com.br' };
  }
  const started = Date.now();
  let resp, html;
  try {
    resp = await fetchPage(url.toString(), 10000, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'pt-BR,pt;q=0.9' } });
    html = await resp.text();
  } catch {
    return { error: 'Não consegui abrir essa página. O site pode estar fora do ar, muito lento ou bloqueando robôs. Confira o endereço e tente de novo.' };
  }
  if (resp.status === 404 && html.trim().length < 100 && url.hostname.endsWith('.workers.dev')) {
    return { error: 'A Cloudflare bloqueou a leitura interna desse endereço workers.dev neste momento. Isso não é defeito do site auditado, que pode estar no ar normalmente — é uma limitação da leitura entre serviços da Cloudflare. Tente de novo em alguns minutos ou, se o site tiver domínio próprio, audite pelo domínio.' };
  }
  const timeMs = Date.now() - started;
  const finalUrl = resp.url || url.toString();
  const origin = new URL(finalUrl).origin;
  const sizeKB = Math.round((new TextEncoder().encode(html).length / 1024) * 10) / 10;

  const title = stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => attrs(m[0]));
  const metaBy = (key, val) => metas.find(m => norm(m[key]) === norm(val))?.content || '';
  const description = metaBy('name', 'description');
  const robotsMeta = metaBy('name', 'robots');
  const keywordsMeta = metaBy('name', 'keywords');
  const viewport = metaBy('name', 'viewport');
  const og = { title: metaBy('property', 'og:title'), description: metaBy('property', 'og:description'), image: metaBy('property', 'og:image') };
  const twitterCard = metaBy('name', 'twitter:card');
  const charset = (metas.find(m => m.charset)?.charset || (html.match(/charset=["']?([\w-]+)/i) || [])[1] || '');
  const lang = attrs((html.match(/<html\b[^>]*>/i) || [''])[0]).lang || '';
  const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => attrs(m[0])).find(a => norm(a.rel) === 'canonical');
  const canonical = canonicalTag?.href || '';

  const headings = tag => [...html.matchAll(new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'gi'))].map(m => stripTags(m[1])).filter(Boolean);
  const h1 = headings('h1'), h2 = headings('h2'), h3 = headings('h3');

  const jsonLdBlocks = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  const schemaTypes = [...new Set(jsonLdBlocks.flatMap(b => [...b.matchAll(/"@type"\s*:\s*"([^"]+)"/g)].map(m => m[1])))];

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => attrs(m[0]));
  const imgsNoAlt = imgs.filter(a => !String(a.alt || '').trim()).length;

  let internal = 0, external = 0;
  for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attrs(m[0]).href || '';
    if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(href)) continue;
    try {
      const u = new URL(href, finalUrl);
      if (u.origin === origin) internal++; else external++;
    } catch { /* ignora */ }
  }

  const [robotsTxt, sitemapXml, sitemapIndex, llms] = await Promise.all([
    existsAt(origin, '/robots.txt'), existsAt(origin, '/sitemap.xml'), existsAt(origin, '/sitemap-index.xml'), existsAt(origin, '/llms.txt'),
  ]);
  const sitemap = { exists: sitemapXml.exists || sitemapIndex.exists };

  const issues = [];
  let score = 100;
  const issue = (impact, points, titleI, detail, fix) => { score -= points; issues.push({ impact, title: titleI, detail, fix }); };

  if (resp.status !== 200) issue('alto', 20, 'Página não respondeu com sucesso (HTTP ' + resp.status + ')', 'O servidor respondeu com código ' + resp.status + ' em vez de 200.', 'Confira se a página existe e se o servidor está funcionando. Páginas com erro não aparecem no Google.');
  if (timeMs > 3000) issue('medio', 8, 'Página lenta para responder', 'Levou ' + (timeMs / 1000).toFixed(1) + 's para baixar o HTML.', 'Reduza imagens pesadas, ative cache e use hospedagem rápida (ex.: Cloudflare).');
  else if (timeMs > 1500) issue('baixo', 4, 'Tempo de resposta poderia melhorar', 'Levou ' + (timeMs / 1000).toFixed(1) + 's para baixar o HTML.', 'Comprima imagens e evite scripts desnecessários.');
  if (sizeKB > 500) issue('medio', 6, 'HTML muito pesado', 'A página tem ' + sizeKB + ' KB só de HTML.', 'Reduza código embutido e carregue só o necessário.');
  else if (sizeKB > 200) issue('baixo', 3, 'HTML pesado', 'A página tem ' + sizeKB + ' KB de HTML.', 'Revise código repetido e scripts embutidos.');

  if (!title) issue('alto', 20, 'Sem título (title)', 'A página não tem a tag <title>, que é o nome que aparece no Google.', 'Adicione um título único de 30 a 60 caracteres com a palavra-chave principal.');
  else if (title.length < 30 || title.length > 60) issue('medio', 8, 'Título fora do tamanho ideal', 'O título tem ' + title.length + ' caracteres (ideal: 30 a 60): “' + title + '”', 'Ajuste para 30–60 caracteres, com a palavra-chave no começo.');

  if (!description) issue('alto', 15, 'Sem meta description', 'Falta o texto de resumo que aparece embaixo do título no Google.', 'Escreva um resumo de 120 a 160 caracteres convidando ao clique, com a palavra-chave.');
  else if (description.length < 120 || description.length > 160) issue('medio', 6, 'Meta description fora do tamanho ideal', 'Tem ' + description.length + ' caracteres (ideal: 120 a 160).', 'Ajuste o resumo para 120–160 caracteres.');

  if (h1.length === 0) issue('alto', 15, 'Sem H1', 'A página não tem título principal H1.', 'Adicione um único H1 dizendo do que a página trata, com a palavra-chave.');
  else if (h1.length > 1) issue('medio', 8, 'Mais de um H1', 'Foram encontrados ' + h1.length + ' H1. O ideal é um só.', 'Deixe um H1 principal e transforme os outros em H2.');
  if (h2.length === 0) issue('baixo', 3, 'Sem subtítulos H2', 'Subtítulos ajudam o Google e as IAs a entender as seções da página.', 'Divida o conteúdo com H2 descritivos.');

  if (!canonical) issue('medio', 6, 'Sem URL canônica (canonical)', 'Sem canonical, o Google pode se confundir com versões duplicadas da página.', 'Adicione <link rel="canonical"> apontando para o endereço oficial da página.');
  if (/noindex/i.test(robotsMeta)) issue('alto', 20, 'Página marcada como noindex', 'A meta robots pede para o Google NÃO mostrar esta página.', 'Se a página deve aparecer no Google, remova o noindex.');
  if (!og.title || !og.description || !og.image) issue('medio', 6, 'Open Graph incompleto', 'Faltam dados para compartilhar bem no WhatsApp/Facebook (og:title, og:description, og:image).', 'Complete as três tags Open Graph, com uma imagem de 1200×630.');
  if (!twitterCard) issue('baixo', 2, 'Sem Twitter Card', 'Compartilhamentos no X/Twitter ficam sem imagem de destaque.', 'Adicione <meta name="twitter:card" content="summary_large_image">.');
  if (jsonLdBlocks.length === 0) issue('medio', 6, 'Sem dados estruturados (JSON-LD)', 'Dados estruturados ajudam o Google e as IAs a entender o negócio, produto ou FAQ.', 'Adicione JSON-LD do tipo adequado (LocalBusiness, Product, FAQPage etc.).');
  if (imgs.length && imgsNoAlt > 0) {
    const pct = Math.round(imgsNoAlt / imgs.length * 100);
    issue(pct > 50 ? 'medio' : 'baixo', pct > 50 ? 6 : 3, 'Imagens sem texto alternativo (alt)', imgsNoAlt + ' de ' + imgs.length + ' imagens (' + pct + '%) estão sem alt.', 'Descreva cada imagem no alt com palavras simples; ajuda acessibilidade e busca de imagens.');
  }
  if (!finalUrl.startsWith('https://')) issue('alto', 15, 'Sem HTTPS', 'A página abre sem o cadeado de segurança.', 'Ative o certificado SSL (grátis na Cloudflare e na maioria das hospedagens).');
  if (!viewport) issue('alto', 10, 'Sem viewport mobile', 'A página pode não se adaptar ao celular, onde está a maioria das buscas.', 'Adicione <meta name="viewport" content="width=device-width, initial-scale=1">.');
  if (!lang) issue('baixo', 3, 'HTML sem idioma (lang)', 'O atributo lang ajuda buscadores e leitores de tela.', 'Use <html lang="pt-BR">.');
  if (!charset) issue('baixo', 2, 'Sem charset declarado', 'Sem charset, acentos podem aparecer quebrados.', 'Adicione <meta charset="utf-8"> no início do head.');
  if (keywordsMeta) issue('baixo', 2, 'Meta keywords antiga presente', 'A meta keywords é obsoleta: o Google a ignora há muitos anos.', 'Pode remover; invista em título, descrição, textos e dados estruturados.');
  if (!robotsTxt.exists) issue('medio', 6, 'Sem robots.txt', 'O arquivo robots.txt orienta os robôs de busca.', 'Crie /robots.txt permitindo o site e apontando o sitemap.');
  if (!sitemap.exists) issue('medio', 6, 'Sem sitemap.xml', 'O sitemap lista suas páginas para o Google encontrar tudo.', 'Gere /sitemap.xml e cadastre no Google Search Console.');
  if (!llms.exists) issue('baixo', 2, 'Sem llms.txt', 'O llms.txt é um resumo do site feito para IAs (ChatGPT, Gemini) lerem.', 'Crie /llms.txt com um título, resumo e links principais em texto simples.');

  const order = { alto: 0, medio: 1, baixo: 2 };
  issues.sort((a, b) => order[a.impact] - order[b.impact]);
  score = Math.max(0, Math.min(100, score));

  return {
    url: finalUrl, status: resp.status, timeMs, sizeKB, score, issues,
    title, titleLength: title.length, description, descriptionLength: description.length,
    h1, h2Count: h2.length, h3Count: h3.length,
    canonical, robotsMeta, og, twitterCard: !!twitterCard,
    schemaTypes, hasJsonLd: jsonLdBlocks.length > 0,
    images: imgs.length, imagesNoAlt: imgsNoAlt,
    linksInternal: internal, linksExternal: external,
    https: finalUrl.startsWith('https://'), viewport: !!viewport, lang, charset,
    metaKeywords: !!keywordsMeta,
    robotsTxt: robotsTxt.exists, sitemap: sitemap.exists, llmsTxt: llms.exists,
  };
}


// Rotas /api/* — a página Astro (dist/) é servida pelo deploy.py, que injeta
// os arquivos embutidos e o export default chamando handleApi para /api/*.
export async function handleApi(req, url, env) {
  ENV = env || ENV;
  const path = url.pathname;
  try {
      if (path === '/api/keywords') {
        if (rateLimited(req, 'kw', 30)) return json({ error: 'Muitas buscas em pouco tempo. Aguarde um minuto e tente de novo.' }, 429);
        const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
        if (!q) return json({ error: 'Digite um termo para buscar ideias.' }, 400);
        const ideas = await keywordIdeas(q, true);
        if (!ideas.length) return json({ error: 'O autocomplete não retornou sugestões agora. Tente outro termo ou de novo em alguns segundos.' });
        return json({
          term: q, ideas, prompts: aiPrompts(q),
          trendsUrl: 'https://trends.google.com.br/trends/explore?geo=BR&q=' + encodeURIComponent(q),
          note: 'Ideias reais do autocomplete do Google/Bing. Dificuldade é estimativa por regras. Volume e CPC são dados pagos e não estão incluídos.',
        });
      }
      if (path === '/api/audit') {
        if (rateLimited(req, 'audit', 20)) return json({ error: 'Muitas auditorias em pouco tempo. Aguarde um minuto e tente de novo.' }, 429);
        const target = (url.searchParams.get('url') || '').trim().slice(0, 500);
        if (!target) return json({ error: 'Informe a URL da página para auditar.' }, 400);
        const result = await audit(target);
        return json(result, result.error ? 400 : 200);
      }
      if (path === '/api/compare' && req.method === 'POST') {
        if (rateLimited(req, 'compare', 10)) return json({ error: 'Muitas comparações em pouco tempo. Aguarde um minuto e tente de novo.' }, 429);
        let body;
        try { body = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400); }
        const urls = (Array.isArray(body.urls) ? body.urls : []).map(u => String(u).trim()).filter(Boolean).slice(0, 3);
        if (urls.length < 2) return json({ error: 'Informe pelo menos 2 URLs para comparar.' }, 400);
        const term = String(body.term || '').trim().slice(0, 120);
        const audits = await Promise.all(urls.map(audit));
        const sites = audits.map((a, i) => a.error
          ? { input: urls[i], error: a.error }
          : { ...a, input: urls[i], h1text: a.h1.join(' | '), timeS: Math.round(a.timeMs / 100) / 10, schema: a.hasJsonLd ? (a.schemaTypes.join(', ') || 'Sim') : 'Não' });
        let gap = [];
        if (term) {
          const ideas = await keywordIdeas(term, false);
          gap = ideas.slice(0, 30).map(idea => ({
            term: idea.term,
            presentIn: sites.map(s => {
              if (s.error) return false;
              // Presença real das palavras do termo (singular/plural) no título/H1/descrição
              const stem = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
              const hayWords = new Set(norm([s.title, s.h1.join(' '), s.description].join(' ')).split(/[^a-z0-9]+/).filter(Boolean).map(stem));
              const termWords = norm(idea.term).split(/[^a-z0-9]+/).filter(w => w.length > 2).map(stem);
              return termWords.length > 0 && termWords.every(w => hayWords.has(w));
            }),
          }));
        }
        return json({ sites, gap, note: 'Comparação técnica e de conteúdo real. Tráfego orgânico e backlinks são dados pagos e não estão incluídos.' });
      }
      return json({ error: 'Rota não encontrada.' }, 404);
  } catch {
    return json({ error: 'Algo falhou por aqui. Tente de novo em alguns segundos.' }, 500);
  }
}
