function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function $(id){return document.getElementById(id)}
document.querySelectorAll('.tabs button').forEach(function(b){b.onclick=function(){
  document.querySelectorAll('.tabs button').forEach(function(x){x.classList.remove('active')});
  b.classList.add('active');
  ['kw','trends','audit','comp','ia'].forEach(function(t){$('tab-'+t).classList.toggle('hidden',t!==b.dataset.tab)});
}});
function copyText(t,btn){navigator.clipboard.writeText(t).then(function(){btn.textContent='Copiado!';setTimeout(function(){btn.textContent='Copiar'},1500)})}
var lastIdeas=[];
$('kw-btn').onclick=async function(){
  var term=$('kw-input').value.trim(); if(!term)return;
  var out=$('kw-out'); out.innerHTML='<p class="muted">Buscando no autocomplete do Google...</p>'; $('kw-btn').disabled=true;
  try{
    var r=await fetch('/api/keywords?q='+encodeURIComponent(term)); var d=await r.json();
    if(d.error){out.innerHTML='<p>'+esc(d.error)+'</p>';return}
    lastIdeas=d.ideas;
    var h='<p><strong>'+d.ideas.length+' ideias reais</strong> para “'+esc(term)+'” · <a target="_blank" rel="noopener" href="'+esc(d.trendsUrl)+'">Ver no Google Trends</a></p>';
    h+='<div class="row"><button class="small" id="kw-copy">Copiar lista</button><button class="small" id="kw-csv">Exportar CSV</button></div>';
    h+='<table><tr><th>Palavra-chave</th><th>Fonte</th><th>Dificuldade estimada*</th></tr>';
    d.ideas.forEach(function(i){
      var cls=i.difficulty.label==='Fácil'?'b-facil':(i.difficulty.label==='Média'?'b-media':'b-dificil');
      h+='<tr><td>'+esc(i.term)+'</td><td>'+esc(i.source)+'</td><td><span class="badge '+cls+'">'+esc(i.difficulty.label)+' ('+i.difficulty.score+'/100)</span></td></tr>';
    });
    h+='</table><p class="muted">* Estimativa por regras (nº de palavras, termos comerciais, comprimento). Não é dado oficial do Google.</p>';
    h+='<h3>Prompts de IA para este termo</h3>';
    d.prompts.forEach(function(p){h+='<div class="prompt"><span>'+esc(p)+'</span><button class="small" data-copy="'+esc(p)+'">Copiar</button></div>'});
    out.innerHTML=h;
    out.querySelectorAll('[data-copy]').forEach(function(b){b.onclick=function(){copyText(b.dataset.copy,b)}});
    $('kw-copy').onclick=function(){copyText(lastIdeas.map(function(i){return i.term}).join('\n'),$('kw-copy'))};
    $('kw-csv').onclick=function(){
      var csv='palavra-chave;fonte;dificuldade_estimada\n'+lastIdeas.map(function(i){return '"'+i.term.replace(/"/g,'""')+'";'+i.source+';'+i.difficulty.score}).join('\n');
      var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='palavras-chave.csv';a.click();
    };
  }catch(e){out.innerHTML='<p>Algo falhou na busca. Tente de novo em alguns segundos.</p>'}
  $('kw-btn').disabled=false;
};

$('trends-btn').onclick=function(){
  var terms=[$('trends-1').value.trim(),$('trends-2').value.trim()].filter(Boolean);
  var out=$('trends-out');
  if(!terms.length){out.innerHTML='<p>Digite um termo para ver a tendência.</p>';return}
  var period=$('trends-period').value;
  var dates=terms.map(function(){return encodeURIComponent(period)}).join(',');
  var q=terms.map(encodeURIComponent).join(',');
  var explore='geo=BR&hl=pt-BR&date='+dates+'&q='+q;
  var link='https://trends.google.com.br/trends/explore?'+explore;
  var req=encodeURIComponent(JSON.stringify({comparisonItem:terms.map(function(t){return {keyword:t,geo:'BR',time:period}}),category:0,property:''}));
  var eq=encodeURIComponent('q='+terms.join(',')+'&geo=BR&date='+terms.map(function(){return period}).join(','));
  var embed='https://trends.google.com.br/trends/embed/explore/TIMESERIES?hl=pt-BR&tz='+new Date().getTimezoneOffset()+'&req='+req+'&eq='+eq;
  out.innerHTML='<p><strong>Interesse de busca no Brasil</strong> para '+terms.map(function(t){return '“'+esc(t)+'”'}).join(' × ')+' · <a target="_blank" rel="noopener" href="'+esc(link)+'">Abrir no Google Trends</a></p>'
    +'<p class="muted">Valores de 0 a 100 = interesse relativo no período (100 é o pico), não é número de buscas. Se o gráfico abaixo ficar em branco (bloqueador ou limite do Google), use o link acima — ele abre já com o termo preenchido.</p>'
    +'<div class="trends-chart"><iframe title="Gráfico do Google Trends" src="'+esc(embed)+'" loading="lazy" height="440"></iframe></div>';
};
['trends-1','trends-2'].forEach(function(id){
  $(id).addEventListener('keydown',function(e){if(e.key==='Enter')$('trends-btn').click()});
});
function auditHtml(d){
  var h='<div class="row" style="align-items:center"><div class="score">'+d.score+'<span class="muted" style="font-size:1rem">/100</span></div><div><strong>'+esc(d.url)+'</strong><br><span class="muted">HTTP '+d.status+' · '+(d.timeMs/1000).toFixed(1)+'s · '+d.sizeKB+' KB de HTML</span></div></div>';
  h+='<div class="grid" style="margin-top:.8rem">';
  var m=[['Título',d.title?d.titleLength+' caracteres':'Faltando'],['Meta description',d.description?d.descriptionLength+' caracteres':'Faltando'],['H1',d.h1.length],['H2 / H3',d.h2Count+' / '+d.h3Count],['Imagens',d.images+' ('+d.imagesNoAlt+' sem alt)'],['Links internos',d.linksInternal],['Links externos',d.linksExternal],['Dados estruturados',d.hasJsonLd?(d.schemaTypes.join(', ')||'Sim'):'Não'],['Canonical',d.canonical?'Sim':'Não'],['HTTPS',d.https?'Sim':'Não'],['Mobile (viewport)',d.viewport?'Sim':'Não'],['robots.txt',d.robotsTxt?'Sim':'Não'],['sitemap.xml',d.sitemap?'Sim':'Não'],['llms.txt',d.llmsTxt?'Sim':'Não']];
  m.forEach(function(x){h+='<div class="metric"><b>'+esc(x[1])+'</b><span>'+esc(x[0])+'</span></div>'});
  h+='</div>';
  if(d.title)h+='<p><strong>Título:</strong> '+esc(d.title)+'</p>';
  if(d.h1.length)h+='<p><strong>H1:</strong> '+esc(d.h1.join(' | '))+'</p>';
  if(d.issues.length){h+='<h3>Problemas por prioridade</h3>';
    d.issues.forEach(function(i){h+='<div class="issue"><span class="badge b-'+i.impact+'">'+i.impact+'</span> <strong>'+esc(i.title)+'</strong><p>'+esc(i.detail)+'</p><p><strong>Como corrigir:</strong> '+esc(i.fix)+'</p></div>'});
  }else{h+='<p><strong>Nenhum problema encontrado nesta análise. 🎉</strong></p>'}
  h+='<p class="muted" style="margin-top:1rem;border-top:1px solid #dadce0;padding-top:.8rem"><strong>Os dados acima são reais e medidos na hora</strong>, lidos diretamente da página analisada. A nota (de 0 a 100) é um resumo calculado a partir deles — não é uma nota oficial do Google.</p>';
  var cta=document.getElementById('cta-final'); if(cta)cta.style.display=(d.score<100?'none':'');
  if(d.score<100){
    h+='<div class="card" style="text-align:center;border:2px solid #1a73e8;margin-top:1rem"><strong>Quer um site nota 100?</strong><p class="muted">Criamos sites para corretores de imóveis já otimizados para o Google e para as buscas de IA — paga uma vez, o site é seu, sem mensalidade obrigatória. Landing page a partir de R$ 790.</p><p><a class="go" style="display:inline-block;text-decoration:none;padding:.9rem 2.2rem;border-radius:999px;font-size:1.1rem;font-weight:600" href="https://sites.seolivre.com.br/" target="_blank" rel="noopener">Quero um site nota 100 →</a></p></div>';
  }
  return h;
}
$('audit-btn').onclick=async function(){
  var url=$('audit-input').value.trim(); if(!url)return;
  var out=$('audit-out'); out.innerHTML='<p class="muted">Analisando a página...</p>'; $('audit-btn').disabled=true;
  try{
    var r=await fetch('/api/audit?url='+encodeURIComponent(url)); var d=await r.json();
    out.innerHTML=d.error?'<p>'+esc(d.error)+'</p>':auditHtml(d);
  }catch(e){out.innerHTML='<p>Algo falhou na auditoria. Tente de novo.</p>'}
  $('audit-btn').disabled=false;
};
$('comp-btn').onclick=async function(){
  var urls=[$('comp-1').value.trim(),$('comp-2').value.trim(),$('comp-3').value.trim()].filter(Boolean);
  var out=$('comp-out');
  if(urls.length<2){out.innerHTML='<p>Informe pelo menos 2 URLs para comparar.</p>';return}
  out.innerHTML='<p class="muted">Comparando as páginas...</p>'; $('comp-btn').disabled=true;
  try{
    var r=await fetch('/api/compare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({urls:urls,term:$('comp-term').value.trim()})});
    var d=await r.json();
    if(d.error){out.innerHTML='<p>'+esc(d.error)+'</p>';return}
    var rows=[['Nota técnica','score'],['Título','title'],['H1','h1text'],['Tamanho do HTML (KB)','sizeKB'],['Tempo (s)','timeS'],['Dados estruturados','schema'],['Imagens sem alt','imagesNoAlt'],['Links internos','linksInternal'],['sitemap.xml','sitemap'],['llms.txt','llmsTxt']];
    var h='<table><tr><th>Critério</th>'+d.sites.map(function(s){return '<th>'+esc(s.url||s.input)+'</th>'}).join('')+'</tr>';
    rows.forEach(function(row){
      h+='<tr><td><strong>'+row[0]+'</strong></td>'+d.sites.map(function(s){
        if(s.error)return '<td>'+esc(s.error)+'</td>';
        var v=s[row[1]]; if(typeof v==='boolean')v=v?'Sim':'Não';
        return '<td>'+esc(v==null||v===''?'—':v)+'</td>';
      }).join('')+'</tr>';
    });
    h+='</table>';
    if(d.gap&&d.gap.length){
      h+='<h3>Lacuna de palavras-chave</h3><p class="muted">Ideias reais do autocomplete e se cada termo aparece no título, H1 ou descrição de cada site (análise do conteúdo real, não de tráfego).</p>';
      h+='<table><tr><th>Termo</th>'+d.sites.map(function(s,i){return '<th>Site '+(i+1)+'</th>'}).join('')+'</tr>';
      d.gap.forEach(function(g){h+='<tr><td>'+esc(g.term)+'</td>'+g.presentIn.map(function(p){return '<td>'+(p?'✅ aparece':'— não aparece')+'</td>'}).join('')+'</tr>'});
      h+='</table>';
    }
    out.innerHTML=h;
  }catch(e){out.innerHTML='<p>Algo falhou na comparação. Tente de novo.</p>'}
  $('comp-btn').disabled=false;
};
$('ia-btn').onclick=function(){
  var term=$('ia-input').value.trim(); if(!term)return;
  var prompts=[
    'Quais perguntas as pessoas fazem sobre '+term+'? Liste as 20 mais comuns, agrupadas por intenção (aprender, comparar, comprar).',
    'Liste os tópicos que um site sobre '+term+' deveria cobrir para aparecer nas respostas de IA (Google AI Overview, Gemini e ChatGPT).',
    'Quais fontes e tipos de página costumam ser citadas nas respostas de IA sobre '+term+'? O que elas têm em comum?',
    'Escreva um FAQ completo sobre '+term+', com respostas curtas e diretas de 2 a 3 frases, prontas para serem citadas por assistentes de IA.',
    'Compare as principais opções relacionadas a '+term+' em uma tabela: prós, contras, para quem é indicado e faixa de preço quando houver.',
    'Quais erros comuns as pessoas cometem ao procurar '+term+' e como evitá-los?'
  ];
  var h='<p class="muted">Copie e cole no ChatGPT, Gemini ou outra IA:</p>';
  prompts.forEach(function(p){h+='<div class="prompt"><span>'+esc(p)+'</span><button class="small" data-copy="'+esc(p)+'">Copiar</button></div>'});
  $('ia-out').innerHTML=h;
  $('ia-out').querySelectorAll('[data-copy]').forEach(function(b){b.onclick=function(){copyText(b.dataset.copy,b)}});
};
['kw-input','audit-input','ia-input'].forEach(function(id){
  $(id).addEventListener('keydown',function(e){if(e.key==='Enter')$(id.replace('input','btn')).click()});
});
function goAudit(url){
  url=(url||'').trim(); if(!url)return;
  $('audit-input').value=url;
  document.querySelector('[data-tab="audit"]').click();
  $('audit-btn').click();
  $('ferramentas').scrollIntoView({behavior:'smooth'});
}
$('hero-btn').onclick=function(){goAudit($('hero-input').value)};
$('hero-input').addEventListener('keydown',function(e){if(e.key==='Enter')goAudit($('hero-input').value)});
