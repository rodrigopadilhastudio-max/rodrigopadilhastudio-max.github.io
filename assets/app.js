/* ============================================================
   Rodrigo Padilha · Fotos — lógica compartilhada
   ============================================================ */
const CFG = window.RP_CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const moeda = v => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const params = new URLSearchParams(location.search);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function dataBR(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', weekday: 'short' });
}
function toast(msg, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function storage(key, val) {
  try {
    if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) { return null; }
}

/* ---------- topo e rodapé ---------- */
function montarTopo() {
  const el = document.createElement('header');
  el.className = 'topo';
  el.innerHTML = `
    <div class="topo-in">
      <a class="logo" href="index.html" aria-label="${esc(CFG.marca)}"><img src="assets/logo-branco.png" alt="${esc(CFG.marca)}"></a>
      <nav>
        <a href="index.html" class="esconde">Eventos</a>
        <a href="pedido.html">Meus pedidos</a>
        <a href="https://wa.me/${CFG.whatsapp}" target="_blank" rel="noopener" class="esconde">Contato</a>
        <a class="btn-carrinho" href="#" id="topoCarrinho">Carrinho <b id="topoQtd">0</b></a>
      </nav>
    </div>`;
  document.body.prepend(el);
  const faixa = document.createElement('div'); faixa.className = 'faixa';
  el.after(faixa);
  atualizarTopoCarrinho();
  $('#topoCarrinho').addEventListener('click', e => {
    e.preventDefault();
    const c = carrinhoAtivo();
    if (c) location.href = `checkout.html?e=${encodeURIComponent(c)}`;
    else toast('Seu carrinho está vazio. Escolha suas fotos em um evento.');
  });
}
function montarRodape() {
  const f = document.createElement('footer');
  f.className = 'rodape';
  f.innerHTML = `
    <div class="faixa"></div>
    <div class="rodape-in">
      <img class="icones" src="assets/icones.png" alt="">
      <div class="contato">
        <a href="https://wa.me/${CFG.whatsapp}" target="_blank" rel="noopener">WhatsApp ${esc(CFG.whatsappTexto)}</a>
        <a href="https://instagram.com/${CFG.instagram}" target="_blank" rel="noopener">@${esc(CFG.instagram)}</a>
      </div>
    </div>`;
  document.body.appendChild(f);
}

/* ---------- dados ---------- */
async function carregarJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('Não foi possível carregar ' + url);
  return r.json();
}
const carregarEventos = () => carregarJSON('eventos/index.json').then(d => d.eventos || []);
const carregarEvento = slug => carregarJSON(`eventos/${encodeURIComponent(slug)}/evento.json`);

/* ---------- carrinho (um por evento) ---------- */
const chaveCarrinho = slug => 'rp_carrinho_' + slug;
function lerCarrinho(slug) { return storage(chaveCarrinho(slug)) || { fotos: [], todas: false }; }
function salvarCarrinho(slug, c) {
  storage(chaveCarrinho(slug), c);
  if (c.fotos.length || c.todas) storage('rp_carrinho_ativo', slug);
  atualizarTopoCarrinho();
}
function carrinhoAtivo() {
  const s = storage('rp_carrinho_ativo');
  if (!s) return null;
  const c = lerCarrinho(s);
  return (c.fotos.length || c.todas) ? s : null;
}
function atualizarTopoCarrinho() {
  const b = $('#topoQtd'); if (!b) return;
  const s = carrinhoAtivo();
  const c = s ? lerCarrinho(s) : null;
  b.textContent = c ? (c.todas ? 'tudo' : c.fotos.length) : 0;
}

/* ---------- preços: valor por foto + desconto progressivo + pacote "todas as fotos" ---------- */
function calcularPreco(ev, qtd, todas) {
  const preco = Number(ev.preco) || 0;
  const totalFotos = ev.fotos.length;
  if (todas && ev.pacoteTodas) {
    const cheio = preco * totalFotos;
    return { qtd: totalFotos, subtotal: cheio, desconto: Math.max(0, cheio - ev.pacoteTodas), total: Number(ev.pacoteTodas), pct: 0, todas: true };
  }
  const subtotal = preco * qtd;
  let pct = 0;
  (ev.descontos || []).forEach(d => { if (qtd >= d.qtd && d.pct > pct) pct = d.pct; });
  let total = Math.round(subtotal * (100 - pct)) / 100;
  // se passar do valor do pacote, cobra o pacote (nunca cobra mais que "todas")
  let viraPacote = false;
  if (ev.pacoteTodas && total >= ev.pacoteTodas) { total = Number(ev.pacoteTodas); viraPacote = true; }
  return { qtd, subtotal, desconto: Math.max(0, subtotal - total), total, pct, todas: viraPacote };
}
function proximoDesconto(ev, qtd) {
  const prox = (ev.descontos || []).filter(d => d.qtd > qtd).sort((a, b) => a.qtd - b.qtd)[0];
  return prox ? `Faltam ${prox.qtd - qtd} foto${prox.qtd - qtd > 1 ? 's' : ''} para ${prox.pct}% de desconto` : '';
}

/* ---------- PIX "copia e cola" (BR Code estático, padrão Banco Central) ---------- */
function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase(); }
function campo(id, v) { return id + String(v.length).padStart(2, '0') + v; }
function crc16(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function gerarPix({ chave, nome, cidade, valor, txid, descricao }) {
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave.trim()) + (descricao ? campo('02', semAcento(descricao).slice(0, 40)) : '');
  let p = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986')
    + (valor > 0 ? campo('54', Number(valor).toFixed(2)) : '') + campo('58', 'BR')
    + campo('59', semAcento(nome).slice(0, 25) || 'RECEBEDOR') + campo('60', semAcento(cidade).slice(0, 15) || 'BRASIL')
    + campo('62', campo('05', (txid || '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***'))
    + '6304';
  return p + crc16(p);
}

/* ---------- pedidos ---------- */
function novoIdPedido() {
  const t = Date.now().toString(36).toUpperCase().slice(-5);
  const r = Math.random().toString(36).toUpperCase().slice(2, 6);
  return 'RP' + t + r;
}
function lerPedidos() { return storage('rp_pedidos') || []; }
function guardarPedido(p) {
  const l = lerPedidos().filter(x => x.id !== p.id); l.unshift(p); storage('rp_pedidos', l.slice(0, 50));
}
async function enviarPedidoPlanilha(p) {
  if (!CFG.pedidosUrl) return { ok: false, motivo: 'sem-planilha' };
  try {
    const r = await fetch(CFG.pedidosUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'criar', pedido: p }) });
    return await r.json();
  } catch (e) { return { ok: false, motivo: e.message }; }
}
async function consultarPedido(id) {
  if (!CFG.pedidosUrl) return null;
  try {
    const r = await fetch(`${CFG.pedidosUrl}?acao=consultar&id=${encodeURIComponent(id)}`);
    return await r.json();
  } catch (e) { return null; }
}
function linkPedido(id) {
  const base = CFG.siteUrl || location.href.replace(/[^/]*$/, '');
  return base.replace(/\/?$/, '/') + 'pedido.html?id=' + id;
}
function mensagemWhatsPedido(p) {
  const fotos = p.todas ? `TODAS as fotos do evento (${p.qtd})` : p.fotos.join(', ');
  return [
    `Olá, Rodrigo! Fiz um pedido de fotos 📸`,
    ``,
    `*Pedido:* ${p.id}`,
    `*Evento:* ${p.evento}`,
    `*Fotos (${p.qtd}):* ${fotos}`,
    `*Total pago no Pix:* ${moeda(p.total)}`,
    `*Nome:* ${p.nome}`,
    ``,
    `Segue o comprovante do Pix. Acompanhar: ${linkPedido(p.id)}`
  ].join('\n');
}
const linkWhats = (numero, texto) => `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;

/* ---------- painel de pagamento Pix (checkout e página do pedido) ---------- */
function carregarQR() {
  if (window.QRCode) return Promise.resolve();
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    s.onload = ok; s.onerror = erro; document.head.appendChild(s);
  });
}
async function mostrarPix(el, p) {
  const temPix = !!(CFG.pixChave || '').trim();
  const codigo = temPix ? gerarPix({ chave: CFG.pixChave, nome: CFG.pixNome, cidade: CFG.pixCidade, valor: p.total, txid: p.id, descricao: 'Fotos ' + p.id }) : '';
  el.innerHTML = `
    <div class="pix">
      <span class="rotulo leve">Pedido ${esc(p.id)}</span>
      <div class="valor">${moeda(p.total)}</div>
      ${temPix ? `
        <div class="qr" id="qrPix"></div>
        <textarea readonly id="pixCopia">${codigo}</textarea>
        <button class="btn btn-preto" style="width:100%" id="copiarPix">Copiar código Pix</button>
      ` : `<div class="aviso">O Pix automático ainda não foi configurado. Toque abaixo para combinar o pagamento pelo WhatsApp.</div>`}
      <ol class="etapas">
        <li>Abra o app do seu banco e pague com <b>Pix copia e cola</b> ou lendo o QR Code.</li>
        <li>Toque em <b>Já paguei</b> e envie o comprovante no WhatsApp.</li>
        <li>Assim que o pagamento for confirmado, você recebe o <b>link para baixar</b> suas fotos sem marca d'água.</li>
      </ol>
      <a class="btn btn-verm" style="width:100%" target="_blank" rel="noopener" href="${linkWhats(CFG.whatsapp, mensagemWhatsPedido(p))}">Já paguei · enviar comprovante</a>
      <a class="btn btn-claro" style="width:100%;margin-top:8px" href="pedido.html?id=${encodeURIComponent(p.id)}">Acompanhar meu pedido</a>
    </div>`;
  if (temPix) {
    $('#copiarPix', el).onclick = async () => {
      try { await navigator.clipboard.writeText(codigo); } catch (e) { $('#pixCopia', el).select(); document.execCommand('copy'); }
      toast('Código Pix copiado! Cole no app do seu banco.');
    };
    try { await carregarQR(); new QRCode($('#qrPix', el), { text: codigo, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M }); }
    catch (e) { $('#qrPix', el).textContent = 'Use o código copia e cola abaixo.'; }
  }
}

/* ---------- ícones ---------- */
const ICONE = {
  carrinho: '<svg viewBox="0 0 24 24" fill="none"><path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.5" cy="20" r="1.4" fill="#111"/><circle cx="17.5" cy="20" r="1.4" fill="#111"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.2 4.2L19 7" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  rosto: '<svg viewBox="0 0 32 32" fill="none"><path d="M4 10V7a3 3 0 0 1 3-3h3M22 4h3a3 3 0 0 1 3 3v3M28 22v3a3 3 0 0 1-3 3h-3M10 28H7a3 3 0 0 1-3-3v-3" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="14" r="1.6" fill="#EA4B32"/><circle cx="20" cy="14" r="1.6" fill="#EA4B32"/><path d="M11.5 19.5c2.6 2.4 6.4 2.4 9 0" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>',
  fechar: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="#111" stroke-width="2.4" stroke-linecap="round"/></svg>',
  esq: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M15 5l-7 7 7 7" stroke="#111" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  dir: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M9 5l7 7-7 7" stroke="#111" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  escudo: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M12 3l7 3v6c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6l7-3z" stroke="#6d6d6d" stroke-width="2"/><path d="M9 12l2 2 4-4" stroke="#6d6d6d" stroke-width="2" stroke-linecap="round"/></svg>'
};
