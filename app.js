let state = {},
  selectedResearcher = '';
const $ = (x) => document.getElementById(x),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c],
    ),
  money = (n, c) => new Intl.NumberFormat('pt-BR', {style: 'currency', currency: c || 'BRL'}).format(n || 0),
  num = (n) => new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 1}).format(n || 0),
  date = (s) =>
    s
      ? new Date(s).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
const statusName = (s) =>
    ({
      APPROVED: 'Aprovado',
      'AWAITING REVIEW': 'Aguardando análise',
      'SCREENED OUT': 'Triagem',
      RETURNED: 'Devolvido',
      REJECTED: 'Rejeitado',
      'TIMED OUT': 'Tempo esgotado',
      Completed: 'Concluído',
      Pending: 'Pendente',
    })[s] || s,
  typeName = (s) =>
    ({
      'Mass Pay Payment': 'Crédito PayPal',
      'General Currency Conversion': 'Conversão de moeda',
      'User Initiated Withdrawal': 'Saque para banco',
    })[s] || s;
const emptyRow = (cols, text) => `<tr class="empty"><td colspan="${cols}">${text}</td></tr>`;
function cards(target, list) {
  $(target).innerHTML = list
    .map(
      ([label, v, desc]) =>
        `<div class="card"><span>${esc(label)}</span><strong>${esc(v)}</strong><small>${esc(desc || '')}</small></div>`,
    )
    .join('');
}
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function periodLabel(k) {
  let m = /^(\d{4})-(\d{2})$/.exec(k);
  return m ? MESES[+m[2] - 1] + '/' + m[1].slice(2) : k.replace(/^\d{4}-/, '');
}
function barChart(target, data, fields) {
  let el = $(target);
  if (!data.length) {
    el.innerHTML = '<p class="mini">Sem dados ainda.</p>';
    return;
  }
  let max = Math.max(1, ...data.flatMap((x) => fields.map((f) => x[f.key] || 0))),
    W = 620,
    H = 230,
    step = W / data.length,
    bw = Math.min(29, step / (fields.length + 1));
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico mensal"><line x1="20" y1="193" x2="${W}" y2="193" stroke="#cedce2"/>${data
    .map(
      (x, i) =>
        fields
          .map((f, j) => {
            let v = x[f.key] || 0,
              h = (v / max) * 150,
              xx = 25 + i * step + j * bw;
            return `<rect data-period="${esc(x.month)}" x="${xx}" y="${193 - h}" width="${bw - 3}" height="${h}" rx="3" fill="${f.color}"><title>${esc(x.month)}: ${f.label} ${num(v)}</title></rect>`;
          })
          .join('') +
        `<text x="${24 + i * step}" y="213" fill="#687d8a" font-size="11">${esc(periodLabel(x.month))}</text>`,
    )
    .join('')}</svg>`;
}
function rateFor(person, curr) {
  let records = filteredData().ss.filter(
    (x) => x.researcher === person.name && x.status === 'APPROVED' && x.currency === curr,
  );
  let hours = records.reduce(
    (sum, x) =>
      sum + (x.completed ? Math.max(0, (new Date(x.completed) - new Date(x.started)) / 3600000) : 0),
    0,
  );
  return hours ? (person[curr.toLowerCase()] + person['screen_bonus_' + curr.toLowerCase()]) / hours : 0;
}
function simpleBars(target, items, color = '#087f8c') {
  let top = Math.max(1, ...items.map((x) => x.value || 0));
  $(target).innerHTML =
    items
      .map(
        (x) =>
          `<div class="statbar"><span>${esc(x.label)}</span><span class="track"><i style="width:${Math.max(0, ((x.value || 0) / top) * 100)}%;background:${x.color || color}"></i></span><b>${esc(x.display ?? num(x.value))}</b></div>`,
      )
      .join('') || '<div class="empty-state">Sem dados para este gráfico.</div>';
}
function filteredData() {
  let currency = $('globalCurrency').value,
    researcher = $('globalResearcher').value,
    period = $('globalPeriod').value,
    start = $('dateStart').value,
    end = $('dateEnd').value;
  let min = '',
    max = '';
  if (period === 'custom') {
    min = start;
    max = end;
  } else if (period !== 'all') {
    let d = new Date();
    d.setDate(d.getDate() - Number(period) + 1);
    min = [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  }
  let good = (dt) => (!min || dt.slice(0, 10) >= min) && (!max || dt.slice(0, 10) <= max);
  return {
    ss: (state.studies || []).filter(
      (x) =>
        good(x.started || '') &&
        (!currency || x.currency === currency) &&
        (!researcher || x.researcher === researcher),
    ),
    pp: (state.paypal || []).filter((x) => good(x.dt || '') && (!currency || x.currency === currency)),
  };
}
function scopedMetrics(ss, pp) {
  let approved = ss.filter((x) => x.status === 'APPROVED'),
    credits = pp.filter((x) => x.type === 'Mass Pay Payment' && x.status === 'Completed'),
    sum = (rows, c) =>
      rows
        .filter((x) => x.currency === c)
        .reduce((n, x) => n + (x.reward === undefined ? x.total : x.reward + x.bonus), 0),
    withdrawals = pp.filter(
      (x) => x.type === 'User Initiated Withdrawal' && x.status === 'Completed' && x.currency === 'BRL',
    ),
    converted = pp.filter(
      (x) => x.type === 'General Currency Conversion' && x.status === 'Completed' && x.currency === 'BRL',
    );
  return {
    ...(state.metrics || {}),
    studies: ss.length,
    approved: approved.length,
    pending: ss.filter((x) => x.status === 'AWAITING REVIEW').length,
    gbp: sum(approved, 'GBP'),
    usd: sum(approved, 'USD'),
    paypal_gbp: sum(credits, 'GBP'),
    paypal_usd: sum(credits, 'USD'),
    paid_submissions: approved.length + ss.filter((x) => x.status === 'SCREENED OUT' && x.bonus > 0).length,
    screen_bonus_gbp: ss
      .filter((x) => x.status === 'SCREENED OUT' && x.currency === 'GBP')
      .reduce((n, x) => n + x.bonus, 0),
    screen_bonus_usd: ss
      .filter((x) => x.status === 'SCREENED OUT' && x.currency === 'USD')
      .reduce((n, x) => n + x.bonus, 0),
    earned_gbp:
      sum(approved, 'GBP') +
      ss.filter((x) => x.status === 'SCREENED OUT' && x.currency === 'GBP').reduce((n, x) => n + x.bonus, 0),
    earned_usd:
      sum(approved, 'USD') +
      ss.filter((x) => x.status === 'SCREENED OUT' && x.currency === 'USD').reduce((n, x) => n + x.bonus, 0),
    withdrawn: -withdrawals.reduce((n, x) => n + x.total, 0),
    converted: converted.reduce((n, x) => n + x.total, 0),
  };
}
function scopedResearchers(ss) {
  let o = {};
  for (let x of ss) {
    let g = (o[x.researcher] ??= {
      name: x.researcher,
      total: 0,
      approved: 0,
      pending: 0,
      screened: 0,
      returned: 0,
      gbp: 0,
      usd: 0,
      screen_bonus_gbp: 0,
      screen_bonus_usd: 0,
      minutes: 0,
    });
    g.total++;
    g.returned += x.status === 'RETURNED';
    g.approved += x.status === 'APPROVED';
    g.pending += x.status === 'AWAITING REVIEW';
    g.screened += x.status === 'SCREENED OUT';
    if (x.status === 'SCREENED OUT') g['screen_bonus_' + x.currency.toLowerCase()] += x.bonus;
    if (x.status === 'APPROVED') {
      g[x.currency.toLowerCase()] += x.reward + x.bonus;
      if (x.completed) g.minutes += Math.max(0, (new Date(x.completed) - new Date(x.started)) / 60000);
    }
  }
  return Object.values(o).sort((a, b) => b.approved - a.approved);
}
function paidValue(x) {
  if (x.status === 'APPROVED') return x.reward + x.bonus;
  if (x.status === 'SCREENED OUT') return x.bonus;
  return 0;
}
function scopedSeries(ss) {
  let byMonth = {},
    byWeek = {};
  for (let x of ss.filter((x) => paidValue(x) > 0 && x.started)) {
    let d = new Date(x.started),
      month = x.started.slice(0, 7),
      iso = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    iso.setUTCDate(iso.getUTCDate() + 4 - (iso.getUTCDay() || 7));
    let year = iso.getUTCFullYear(),
      week = Math.ceil(((iso - new Date(Date.UTC(year, 0, 1))) / 86400000 + 1) / 7),
      wk = year + '-S' + String(week).padStart(2, '0');
    for (let [obj, key] of [
      [byMonth, month],
      [byWeek, wk],
    ]) {
      let g = (obj[key] ??= {month: key, gbp: 0, usd: 0, hours: 0});
      g[x.currency.toLowerCase()] += paidValue(x);
      if (x.completed && x.status === 'APPROVED')
        g.hours += Math.max(0, (new Date(x.completed) - new Date(x.started)) / 3600000);
    }
  }
  return {
    monthly: Object.values(byMonth).sort((a, b) => a.month.localeCompare(b.month)),
    weekly: Object.values(byWeek).sort((a, b) => a.month.localeCompare(b.month)),
  };
}
// Contexto compartilhado entre as abas: filtros globais aplicados uma vez por render().
function buildContext() {
  let {ss, pp} = filteredData(),
    m = scopedMetrics(ss, pp),
    rr = scopedResearchers(ss),
    tx = state.tax || [],
    series = scopedSeries(ss);
  let approvedStudies = ss.filter((x) => x.status === 'APPROVED'),
    duration = (x) =>
      x.completed ? Math.max(0, (new Date(x.completed) - new Date(x.started)) / 3600000) : 0;
  let screened = ss.filter((x) => x.status === 'SCREENED OUT'),
    pending = ss.filter((x) => x.status === 'AWAITING REVIEW'),
    minutes = (x) =>
      x.completed && x.started ? Math.max(0, (new Date(x.completed) - new Date(x.started)) / 60000) : 0;
  let screenMinutes = screened.reduce((n, x) => n + minutes(x), 0),
    screenGBP = screened.filter((x) => x.currency === 'GBP').reduce((n, x) => n + x.bonus, 0),
    screenUSD = screened.filter((x) => x.currency === 'USD').reduce((n, x) => n + x.bonus, 0);
  // Itens de atenção respeitam filtros de estudos. Lotes usam só período/moeda; pesquisador não tem vínculo no extrato.
  let applicableLots = (state.lots || []).filter((x) => {
      let currency = $('globalCurrency').value,
        period = $('globalPeriod').value,
        start = $('dateStart').value,
        end = $('dateEnd').value,
        min = '';
      if (period === 'custom') min = start;
      else if (period !== 'all') {
        let d = new Date();
        d.setDate(d.getDate() - Number(period) + 1);
        min = [
          d.getFullYear(),
          String(d.getMonth() + 1).padStart(2, '0'),
          String(d.getDate()).padStart(2, '0'),
        ].join('-');
      }
      return (
        (!currency || x.currency === currency) &&
        (!min || x.day >= min) &&
        (!end || period !== 'custom' || x.day <= end)
      );
    }),
    unmatched = applicableLots.filter((x) => !x.matches.length),
    hypothetical = (state.tax || []).filter((x) => x.fx_note?.includes('hipótese')),
    oldPending = pending.filter(
      (x) => x.completed && Math.floor((new Date() - new Date(x.completed)) / 86400000) >= 22,
    );
  return {
    ss,
    pp,
    m,
    rr,
    tx,
    series,
    approvedStudies,
    duration,
    screened,
    pending,
    minutes,
    applicableLots,
    unmatched,
    hypothetical,
    oldPending,
    screenMinutes,
    screenGBP,
    screenUSD,
  };
}
function attentionItems({screened, pending, unmatched, hypothetical, oldPending}) {
  let attention = [
    {
      label: 'Pendentes para revisar',
      count: oldPending.length,
      urgent: true,
      desc: 'Mais de 22 dias desde conclusão; confirme o status no Prolific.',
      tab: 'auditoria',
    },
    {
      label: 'Câmbio usado como hipótese',
      count: hypothetical.length,
      urgent: true,
      desc: 'A taxa de domingo exige confirmação do critério.',
      tab: 'ir',
    },
    {
      label: 'Lotes sem combinação exata',
      count: unmatched.length,
      desc: 'Informativo: créditos diários do Prolific raramente batem com um estudo só. Não é prova de pagamento ausente.',
      tab: 'auditoria',
    },
    {
      label: 'Triagens com bônus no total',
      count: screened.filter((x) => x.bonus > 0).length,
      desc: 'Informativo: conferir se o total do Prolific continua conciliando após novas exportações.',
      tab: 'auditoria',
    },
  ];
  return attention;
}
function renderAttentionCount(ctx) {
  let attention = attentionItems(ctx);
  $('attentionCount').textContent = attention.filter((x) => x.urgent).reduce((n, x) => n + x.count, 0) || '';
}
function renderAtencao(ctx) {
  let attention = attentionItems(ctx);
  $('attentionList').innerHTML = attention
    .map(
      (x) =>
        `<div class="panel clickable attention-item" data-tabto="${x.tab}"><div class="row-between"><h2>${esc(x.label)}</h2><span class="pill">${x.count}</span></div><p class="mini">${esc(x.desc)}</p><span class="mini">Abrir ${x.tab === 'ir' ? 'Financeiro → IR estimado' : 'Estudos → Auditoria'} →</span></div>`,
    )
    .join('');
  $('attentionList')
    .querySelectorAll('[data-tabto]')
    .forEach((el) => (el.onclick = () => activateTab(el.dataset.tabto)));
}
function renderVisao({ss, m, rr, series, approvedStudies, duration}) {
  cards('cards', [
    ['Estudos', m.studies, 'No período/filtros selecionados'],
    [
      'Aprovados',
      m.approved,
      `${m.pending || 0} aguardando · ${m.paid_submissions || 0} remuneradas com triagens`,
    ],
    ['Total ganho GBP', money(m.earned_gbp, 'GBP'), 'Aprovados + bônus de triagens'],
    ['Total ganho USD', money(m.earned_usd, 'USD'), 'Aprovados + bônus de triagens'],
    ['Créditos PayPal GBP', money(m.paypal_gbp, 'GBP'), 'Créditos concluídos'],
    ['Créditos PayPal USD', money(m.paypal_usd, 'USD'), 'Créditos concluídos'],
    ['Convertido em BRL', money(m.converted), 'Não somar aos créditos'],
    ['Sacado em BRL', money(m.withdrawn), 'Saídas para banco'],
  ]);
  let screenedTotal = ss.filter((x) => x.status === 'SCREENED OUT').length,
    returnedTotal = ss.filter((x) => x.status === 'RETURNED').length;
  let approvedHrs = approvedStudies.reduce((a, x) => a + duration(x), 0),
    screenHrs = ss.filter((x) => x.status === 'SCREENED OUT').reduce((a, x) => a + duration(x), 0);
  let byCurrency = (c) => approvedStudies.filter((x) => x.currency === c),
    rate = (c) => {
      let a = byCurrency(c),
        hours = a.reduce((n, x) => n + duration(x), 0);
      return hours ? a.reduce((n, x) => n + x.reward + x.bonus, 0) / hours : 0;
    };
  let bonus = (c) => byCurrency(c).reduce((n, x) => n + x.bonus, 0);
  $('quickInsights').innerHTML =
    `<span class="metric-chip">${m.paid_submissions || 0} submissões remuneradas (inclui triagens)</span><span class="metric-chip">Triagens: ${money(m.screen_bonus_gbp, 'GBP')} · ${money(m.screen_bonus_usd, 'USD')}</span><span class="metric-chip">⏱ ${num(approvedHrs)} h aprovadas</span><span class="metric-chip">£ ${num(rate('GBP'))}/h</span><span class="metric-chip">$ ${num(rate('USD'))}/h</span><span class="metric-chip">Bônus aprovados: ${money(bonus('GBP'), 'GBP')} · ${money(bonus('USD'), 'USD')}</span>`;
  simpleBars('statusChart', [
    {label: 'Aprovados', value: m.approved || 0, color: '#087f8c'},
    {label: 'Aguardando', value: m.pending || 0, color: '#f2b84b'},
    {label: 'Triagens', value: screenedTotal, color: '#8b9fb4'},
    {label: 'Devolvidos', value: returnedTotal, color: '#bdc8d2'},
  ]);
  $('statusChart')
    .querySelectorAll('.statbar')
    .forEach((el, i) => {
      el.classList.add('clickable');
      el.onclick = () => {
        $('studyStatus').value = ['APPROVED', 'AWAITING REVIEW', 'SCREENED OUT', 'RETURNED'][i];
        activateTab('estudos');
        render();
      };
    });
  let mode = $('weekdayMode').value,
    names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    days = names.map((label, i) => ({
      label,
      value: approvedStudies.reduce((n, x) => {
        let d = new Date(x.started);
        if (d.getDay() !== i) return n;
        return (
          n +
          (mode === 'count'
            ? 1
            : mode === 'minutes'
              ? duration(x)
              : x.currency.toLowerCase() === mode
                ? x.reward + x.bonus
                : 0)
        );
      }, 0),
    }));
  simpleBars('weekdayChart', days, mode === 'usd' ? '#f2b84b' : '#087f8c');
  $('readout').innerHTML =
    `<p><b>${screenedTotal}</b> triagens consumiram <b>${num(screenHrs)} horas</b> registradas; elas não entram no ganho/hora aprovado.</p><p><b>${m.pending || 0}</b> estudos ainda aguardam análise. Veja os detalhes em <b>Estudos → Auditoria</b>. <button class="btn" id="openAudit" type="button">Abrir Auditoria</button></p><p><b>${rr.length}</b> pesquisadores no histórico; o ranking não é uma recomendação automática de qualidade.</p><p class="mini">Ganho/hora aprovado por moeda = recompensa + bônus de estudos aprovados ÷ tempo nesses estudos. A aba Eficiência usa também bônus de triagens no numerador. Não inclui espera pela oferta de estudos.</p>`;
  $('openAudit').onclick = () => activateTab('auditoria');
  barChart('monthChart', ($('chartPeriod').value === 'week' ? series.weekly : series.monthly) || [], [
    {key: 'gbp', label: 'GBP', color: '#087f8c'},
    {key: 'usd', label: 'USD', color: '#f2b84b'},
  ]);
  barChart('timeChart', ($('chartPeriod').value === 'week' ? series.weekly : series.monthly) || [], [
    {key: 'hours', label: 'Horas', color: '#087f8c'},
  ]);
  for (let chart of ['monthChart', 'timeChart'])
    $(chart)
      .querySelectorAll('rect[data-period]')
      .forEach((el) => {
        el.style.cursor = 'pointer';
        el.onclick = () => {
          let period = el.dataset.period,
            range;
          if (period.includes('-S')) {
            let [yr, wk] = period.split('-S').map(Number),
              jan4 = new Date(yr, 0, 4),
              monday = new Date(yr, 0, 4 - ((jan4.getDay() + 6) % 7) + (wk - 1) * 7);
            range = [monday, new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)];
          } else {
            let [yr, mo] = period.split('-').map(Number);
            range = [new Date(yr, mo - 1, 1), new Date(yr, mo, 0)];
          }
          let iso = (d) =>
            [
              d.getFullYear(),
              String(d.getMonth() + 1).padStart(2, '0'),
              String(d.getDate()).padStart(2, '0'),
            ].join('-');
          $('globalPeriod').value = 'custom';
          $('dateStart').disabled = $('dateEnd').disabled = false;
          $('dateStart').value = iso(range[0]);
          $('dateEnd').value = iso(range[1]);
          activateTab('estudos');
          render();
        };
      });
  $('cash').innerHTML =
    `<p><b>Prolific total ganho:</b> ${money(m.earned_gbp, 'GBP')} e ${money(m.earned_usd, 'USD')} <span class="mini">(aprovados + bônus de triagens)</span></p><p><b>PayPal creditado:</b> ${money(m.paypal_gbp, 'GBP')} e ${money(m.paypal_usd, 'USD')}</p><p><b>BRL convertido:</b> ${money(m.converted)} · <b>BRL sacado:</b> ${money(m.withdrawn)}</p><p class="mini">Conversão e saque são movimentos do mesmo saldo, não novos rendimentos.</p>`;
  $('topResearchers').innerHTML = rr
    .slice(0, 7)
    .map(
      (x) =>
        `<div class="rank-item"><div class="row-between"><b>${esc(x.name)}</b><span>${x.approved} aprovados</span></div><div class="bar"><i style="width:${Math.max(3, (100 * x.approved) / Math.max(1, rr[0]?.approved || 1))}%"></i></div></div>`,
    )
    .join('');
  renderRatesNotice();
  renderGoalBanner();
  renderPace();
}
function renderAuditoria({screened, pending, minutes, applicableLots, screenMinutes, screenGBP, screenUSD}) {
  cards('auditCards', [
    ['Triagens', screened.length, 'Participações com triagem'],
    ['Tempo em triagens', num(screenMinutes) + ' min', 'Pelos horários disponíveis'],
    ['Bônus triagem • GBP', money(screenGBP, 'GBP'), 'Incluído no total ganho'],
    ['Bônus triagem • USD', money(screenUSD, 'USD'), 'Incluído no total ganho'],
  ]);
  $('screenRows').innerHTML =
    screened
      .map(
        (x) =>
          `<tr><td>${date(x.started)}</td><td>${esc(x.researcher)}</td><td class="ellipsis" title="${esc(x.title)}">${esc(x.title)}</td><td>${num(minutes(x))} min</td><td>${money(x.bonus, x.currency)}</td><td><span class="badge other">Incluído no total ganho</span></td></tr>`,
      )
      .join('') || emptyRow(6, 'Nenhuma triagem no período.');
  let today = new Date();
  $('pendingRows').innerHTML =
    pending
      .map((x) => {
        let days = x.completed ? Math.max(0, Math.floor((today - new Date(x.completed)) / 86400000)) : null;
        return `<tr><td>${date(x.completed || x.started)}</td><td class="ellipsis" title="${esc(x.title)}">${esc(x.title)}</td><td>${esc(x.researcher)}</td><td>${money(x.reward, x.currency)}</td><td>${days === null ? 'Sem data' : days + ' dias'}</td><td><span class="badge ${days !== null && days >= 22 ? 'pending' : 'other'}">${days !== null && days >= 22 ? 'Revisar no Prolific' : 'Aguardando'}</span></td></tr>`;
      })
      .join('') || emptyRow(6, 'Nenhum estudo em análise.');
  $('lotRows').innerHTML =
    applicableLots
      .map(
        (x, i) =>
          `<tr class="clickable" data-lot="${i}"><td>${esc(x.day)}</td><td>${esc(x.currency)}</td><td>${money(x.amount, x.currency)}</td><td>${x.transactions}</td><td>${x.candidates}</td><td>${esc(x.status)} · clique para detalhes</td></tr>`,
      )
      .join('') || emptyRow(6, 'Ainda não há créditos concluídos.');
  $('lotRows')
    .querySelectorAll('[data-lot]')
    .forEach(
      (row) =>
        (row.onclick = () => {
          let lot = applicableLots[Number(row.dataset.lot)],
            box = $('lotDetail');
          box.classList.remove('hidden');
          box.innerHTML = `<b>${esc(lot.day)} · ${money(lot.amount, lot.currency)}</b><p>${esc(lot.status)}</p>${lot.matches.length ? lot.matches.map((match, i) => `<p><b>Possibilidade ${i + 1}:</b> ${match.map((m) => `${esc(m.title)} (${money(m.amount, lot.currency)})`).join(' + ')}</p>`).join('') : '<p>Nenhuma combinação exata nesta janela de 30 dias.</p>'}<p class="mini">Isto é uma sugestão para auditoria, não associação confirmada.</p>`;
        }),
    );
}
function renderEficiencia({ss, m, rr, approvedStudies, duration}) {
  renderEffExtras({ss, approvedStudies});
  // Eficiência: denominador inclui TODO o tempo registrado por moeda, inclusive triagens/devolvidos/pendentes.
  let allHours = (c) => ss.filter((x) => x.currency === c).reduce((sum, x) => sum + duration(x), 0),
    fullRate = (c) => (allHours(c) ? (c === 'GBP' ? m.earned_gbp : m.earned_usd) / allHours(c) : 0);
  cards('effCards', [
    [
      'GBP por hora de participação',
      allHours('GBP') ? money(fullRate('GBP'), 'GBP') : 'Sem tempo',
      num(allHours('GBP')) + ' h registradas em GBP',
    ],
    [
      'USD por hora de participação',
      allHours('USD') ? money(fullRate('USD'), 'USD') : 'Sem tempo',
      num(allHours('USD')) + ' h registradas em USD',
    ],
    ['Estudos aprovados', m.approved || 0, 'Além deles, bônus de triagens entram no total ganho'],
    ['Estudos ainda pendentes', m.pending || 0, 'Tempo conta; pagamento ainda não'],
  ]);
  let chosen = $('effCurrency').value,
    qualified = approvedStudies
      .filter((x) => x.currency === chosen && duration(x) > 0)
      .map((x) => ({...x, hourRate: (x.reward + x.bonus) / duration(x)}))
      .sort((a, b) => b.hourRate - a.hourRate);
  let bins = [
    {label: 'Abaixo de 6/h', min: 0, max: 6},
    {label: '6–9/h', min: 6, max: 9},
    {label: '9–12/h', min: 9, max: 12},
    {label: '12–20/h', min: 12, max: 20},
    {label: '20/h ou mais', min: 20, max: Infinity},
  ];
  simpleBars(
    'effDistribution',
    bins.map((b) => ({
      label: b.label,
      value: qualified.filter((x) => x.hourRate >= b.min && x.hourRate < b.max).length,
    })),
    chosen === 'GBP' ? '#087f8c' : '#f2b84b',
  );
  let extremes = [
    ...qualified.slice(0, 3),
    ...qualified
      .slice(-3)
      .reverse()
      .filter((x) => !qualified.slice(0, 3).includes(x)),
  ];
  $('effExtremes').innerHTML = extremes.length
    ? extremes
        .map(
          (x, i) =>
            `<div class="list-item"><b>${esc(x.title)}</b><br><span class="mini">${esc(x.researcher)} · ${num(duration(x) * 60)} min · ${money(x.hourRate, chosen)}/h</span></div>`,
        )
        .join('')
    : '<div class="empty-state">Sem estudos aprovados com tempo válido nessa moeda.</div>';
  $('effResearchRows').innerHTML = rr
    .map((p) => {
      let rec = ss.filter((x) => x.researcher === p.name),
        hours = (c) => rec.filter((x) => x.currency === c).reduce((n, x) => n + duration(x), 0),
        triage = rec.filter((x) => x.status === 'SCREENED OUT').reduce((n, x) => n + duration(x), 0),
        tot = hours('GBP') + hours('USD');
      return `<tr><td><b>${esc(p.name)}</b></td><td>${p.total}</td><td>${num(tot)} h</td><td>${num(triage)} h</td><td>${money(p.gbp + p.screen_bonus_gbp, 'GBP')}</td><td>${hours('GBP') ? money((p.gbp + p.screen_bonus_gbp) / hours('GBP'), 'GBP') : '—'}</td><td>${money(p.usd + p.screen_bonus_usd, 'USD')}</td><td>${hours('USD') ? money((p.usd + p.screen_bonus_usd) / hours('USD'), 'USD') : '—'}</td></tr>`;
    })
    .join('');
  function windowStats(start, end) {
    let arr = ss.filter((x) => x.started && new Date(x.started) >= start && new Date(x.started) < end),
      done = arr.filter((x) => x.status === 'APPROVED');
    return {
      total: arr.length,
      approved: done.length,
      hours: arr.reduce((n, x) => n + duration(x), 0),
      gbp: arr.filter((x) => x.currency === 'GBP').reduce((n, x) => n + paidValue(x), 0),
      usd: arr.filter((x) => x.currency === 'USD').reduce((n, x) => n + paidValue(x), 0),
    };
  }
  let now = new Date(),
    currentStart,
    previousStart,
    nextStart;
  if ($('comparePeriod').value === 'week') {
    currentStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    previousStart = new Date(currentStart.getFullYear(), currentStart.getMonth(), currentStart.getDate() - 7);
    nextStart = new Date(currentStart.getFullYear(), currentStart.getMonth(), currentStart.getDate() + 7);
  } else {
    currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
    previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    nextStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  }
  let current = windowStats(currentStart, nextStart),
    previous = windowStats(previousStart, currentStart),
    compare = [
      ['Participações', 'total', ''],
      ['Aprovados', 'approved', ''],
      ['Horas registradas', 'hours', ' h'],
      ['Ganhos GBP', 'gbp', 'GBP'],
      ['Ganhos USD', 'usd', 'USD'],
    ];
  $('effComparison').innerHTML =
    `<p class="mini">Anterior: ${previousStart.toLocaleDateString('pt-BR')}–${new Date(currentStart - 86400000).toLocaleDateString('pt-BR')} · Atual: ${currentStart.toLocaleDateString('pt-BR')}–${new Date(nextStart - 86400000).toLocaleDateString('pt-BR')}</p><div class="tablewrap"><table><thead><tr><th>Métrica</th><th>Anterior</th><th>Atual (parcial)</th><th>Variação</th></tr></thead><tbody>${compare
      .map(([label, key, unit]) => {
        let old = previous[key],
          newv = current[key],
          delta = newv - old,
          format = (x) => (unit === 'GBP' || unit === 'USD' ? money(x, unit) : num(x) + unit);
        return `<tr><td>${label}</td><td>${format(old)}</td><td>${format(newv)}</td><td>${delta > 0 ? '+' : ''}${format(delta)}</td></tr>`;
      })
      .join('')}</tbody></table></div>`;
}
function renderEstudos({ss}) {
  let q = $('findStudy').value.toLowerCase(),
    status = $('studyStatus').value;
  let shown = ss.filter(
    (x) =>
      (!status || x.status === status) && (!q || (x.title + ' ' + x.researcher).toLowerCase().includes(q)),
  );
  {
    let T = {n: shown.length, gbp: 0, usd: 0, bgbp: 0, busd: 0, mins: 0, noTime: 0};
    for (let x of shown) {
      let c = x.currency.toLowerCase(),
        paid = x.status === 'APPROVED';
      if (paid) {
        T[c] += x.reward;
        T['b' + c] += x.bonus;
      } else if (x.status === 'SCREENED OUT') T['b' + c] += x.bonus;
      if (x.completed) T.mins += Math.max(0, (new Date(x.completed) - new Date(x.started)) / 60000);
      else T.noTime++;
    }
    $('studyTotals').innerHTML =
      `<tr><td colspan="5">Total: ${T.n} estudos (recompensa só de aprovados; bônus de aprovados e triagens)</td><td>${money(T.usd, 'USD')}<br>${money(T.gbp, 'GBP')}</td><td>${money(T.busd, 'USD')}<br>${money(T.bgbp, 'GBP')}</td><td>${num(T.mins / 60)} h${T.mins ? ' · ' + money(((T.usd + T.busd) * 60) / T.mins, 'USD') + '/h (USD ÷ todas as horas)' : ''}${T.noTime ? `<br><span class="mini">${T.noTime} sem hora de término</span>` : ''}</td></tr>`;
  }
  $('studyRows').innerHTML =
    shown
      .map((x) => {
        let mins = x.completed ? Math.max(0, (new Date(x.completed) - new Date(x.started)) / 60000) : 0,
          rate = mins && x.status === 'APPROVED' ? ((x.reward + x.bonus) * 60) / mins : 0;
        return `<tr><td data-v="${x.started}">${date(x.started)}</td><td class="ellipsis" title="${esc(x.title)}">${esc(x.title)}</td><td>${esc(x.researcher)}</td><td><span class="badge ${x.status === 'APPROVED' ? '' : x.status === 'AWAITING REVIEW' ? 'pending' : x.status === 'RETURNED' || x.status === 'REJECTED' || x.status === 'TIMED OUT' ? 'bad' : 'other'}">${esc(statusName(x.status))}</span></td><td>${esc(x.currency)}</td><td>${money(x.reward, x.currency)}</td><td>${money(x.bonus, x.currency)}</td><td data-v="${mins}">${mins ? num(mins) + ' min' : '<span class="mini">sem término</span>'}${rate ? ' · ' + money(rate, x.currency) + '/h' : ''}</td></tr>`;
      })
      .join('') || emptyRow(8, 'Nenhum estudo com esses filtros.');
}
function renderPesquisadores({ss, rr}) {
  let rq = $('findResearch').value.toLowerCase(),
    sort = $('researchSort').value;
  let rlist = rr
    .filter((x) => x.name.toLowerCase().includes(rq))
    .sort((a, b) =>
      sort === 'total'
        ? b.total - a.total
        : sort === 'gbph' || sort === 'usdh'
          ? rateFor(b, sort === 'gbph' ? 'GBP' : 'USD') - rateFor(a, sort === 'gbph' ? 'GBP' : 'USD')
          : b.approved - a.approved,
    );
  let aprov = (x) => {
    let fin = x.total - x.pending;
    return fin ? x.approved / fin : null;
  };
  $('researchRows').innerHTML =
    rlist
      .map((x) => {
        let a = aprov(x);
        return `<tr class="clickable${a !== null && a < 0.7 && x.total >= 3 ? ' lowrate' : ''}" data-research="${esc(x.name)}"><td><b>${esc(x.name)}</b></td><td>${x.total}</td><td>${x.approved}</td><td>${x.pending}</td><td>${x.screened}</td><td>${x.returned}</td><td data-v="${a ?? -1}">${a === null ? '—' : Math.round(a * 100) + '%'}</td><td>${money(x.gbp, 'GBP')}</td><td>${money(x.usd, 'USD')}</td><td data-v="${x.minutes}">${num(x.minutes / 60)} h</td></tr>`;
      })
      .join('') || emptyRow(10, 'Nenhum pesquisador com esses filtros.');
  {
    let T = rlist.reduce(
        (t, x) => {
          for (let k of ['total', 'approved', 'pending', 'screened', 'returned', 'gbp', 'usd', 'minutes'])
            t[k] += x[k];
          return t;
        },
        {total: 0, approved: 0, pending: 0, screened: 0, returned: 0, gbp: 0, usd: 0, minutes: 0},
      ),
      a = aprov(T);
    $('researchTotals').innerHTML =
      `<tr><td>Total (${rlist.length} pesquisadores)</td><td>${T.total}</td><td>${T.approved}</td><td>${T.pending}</td><td>${T.screened}</td><td>${T.returned}</td><td>${a === null ? '—' : Math.round(a * 100) + '%'}</td><td>${money(T.gbp, 'GBP')}</td><td>${money(T.usd, 'USD')}</td><td>${num(T.minutes / 60)} h</td></tr>`;
  }
  $('researchRows')
    .querySelectorAll('[data-research]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          selectedResearcher = el.dataset.research;
          render();
        }),
    );
  let person = rr.find((x) => x.name === selectedResearcher);
  let rs = ss.filter((x) => x.researcher === selectedResearcher && x.status === 'APPROVED');
  let hrs = (c) =>
    rs
      .filter((x) => x.currency === c)
      .reduce(
        (sum, x) =>
          sum + (x.completed ? Math.max(0, (new Date(x.completed) - new Date(x.started)) / 3600000) : 0),
        0,
      );
  $('researchDetail').innerHTML = person
    ? `<div class="detail"><b>${esc(person.name)}</b> <span class="pill">${person.approved} aprovados</span><p>Ganho/hora GBP: <b>${hrs('GBP') ? money(person.gbp / hrs('GBP'), 'GBP') : '—'}</b> · USD: <b>${hrs('USD') ? money(person.usd / hrs('USD'), 'USD') : '—'}</b></p><p class="mini">${person.pending} pendentes · ${person.screened} triagens · ${person.total} participações. Ganho/hora calculado somente nos estudos aprovados da respectiva moeda.</p></div>`
    : '';
}
function renderPaypal({ss, pp}) {
  renderPaypalExtras({ss, pp});
  let pf = (state.paypal_forecast || {})[$('forecastCurrency').value],
    inputAmount = Number($('forecastAmount').value);
  $('forecastResult').innerHTML =
    pf && Number.isFinite(inputAmount) && inputAmount > 0
      ? `<div class="metric-row"><span class="metric-chip">Estimativa: ${money(inputAmount * pf.rate)}</span><span class="metric-chip">Faixa observada: ${money(inputAmount * pf.min)} – ${money(inputAmount * pf.max)}</span><span class="metric-chip">${pf.samples} conversões · última em ${esc(pf.last_date)}</span></div><p class="mini">Taxa média ponderada observada: R$ ${Number(pf.rate).toFixed(4).replace('.', ',')} por ${$('forecastCurrency').value}. A faixa mostra apenas o mínimo/máximo histórico, não limita a cotação futura.</p>`
      : '<div class="empty-state">Informe um valor positivo e importe conversões PayPal concluídas nesta moeda.</div>';
  $('conversionRows').innerHTML = pf?.all_conversions?.length
    ? pf.all_conversions
        .map((x) => {
          let delta = x.rounding_brl,
            small = delta !== null && Math.abs(delta) <= 0.011;
          return `<tr><td>${date(x.dt)}</td><td>${esc(x.currency)}</td><td>${money(x.foreign, x.currency)}</td><td>${money(x.brl)}</td><td>${x.paypal_rate === null ? 'Não informado' : Number(x.paypal_rate).toFixed(6).replace('.', ',')}</td><td>${Number(x.rate).toFixed(6).replace('.', ',')}</td><td>${delta === null ? '—' : money(delta)}</td><td>${delta === null ? 'Sem taxa declarada' : small ? 'Compatível com arredondamento' : 'Conferir tarifa/lançamento'}</td></tr>`;
        })
        .join('')
    : emptyRow(8, 'Nenhuma conversão concluída nessa moeda.');
  let q = $('findPaypal').value.toLowerCase();
  let status = $('paypalStatus').value;
  $('paypalRows').innerHTML =
    pp
      .filter(
        (x) =>
          (!status || x.status === status) &&
          (!q || (x.type + ' ' + x.currency + ' ' + x.transaction_id).toLowerCase().includes(q)),
      )
      .map(
        (x) =>
          `<tr><td>${date(x.dt)}</td><td>${esc(typeName(x.type))}</td><td><span class="badge ${x.status === 'Pending' ? 'pending' : ''}">${esc(statusName(x.status))}</span></td><td>${esc(x.currency)}</td><td>${money(x.total, x.currency)}</td><td>${x.fx ? num(x.fx) : '—'}</td><td>${esc(x.transaction_id)}</td></tr>`,
      )
      .join('') || emptyRow(7, 'Nenhuma transação PayPal com esses filtros.');
}
function renderIr({m, tx}) {
  cards('taxCards', [
    ['Créditos com referências cambiais', money(m.tax_brl_complete), 'Estimativa BRL, não imposto devido'],
    ['Pendências de cotação', m.tax_missing, 'Créditos sem taxa suficiente'],
    ['Saques (não base fiscal)', money(m.withdrawn), 'Apenas para comparação'],
    ['Outras rendas', 'Não informadas', 'Não gere DARF apenas com este valor'],
  ]);
  $('taxValidation').textContent =
    (m.tax_missing
      ? 'Faltam cotações para ' + m.tax_missing + ' crédito(s). '
      : 'Todas as cotações dos créditos conhecidos estão preenchidas. ') +
    'A referência de 18/10 usa a taxa de 16/10 por ser domingo e precisa ser validada. Outras rendas e deduções não foram informadas; nenhum valor desta página deve ser tratado como DARF pronto.';
  $('fiscalRows').innerHTML =
    (state.fiscal_usd || [])
      .sort((a, b) => b.month.localeCompare(a.month))
      .map(
        (x) =>
          `<tr><td>${esc(x.month)}</td><td>R$ ${Number(x.rate).toFixed(4).replace('.', ',')}</td><td>${esc(x.source)}</td></tr>`,
      )
      .join('') || emptyRow(3, 'Nenhum dólar fiscal cadastrado.');
  {
    let bym = {};
    for (let x of tx) {
      let k = (x.day || '').slice(0, 7),
        o = bym[k] || (bym[k] = {month: k, n: 0, usd: 0, gbp: 0, brl: 0, missing: 0});
      o.n++;
      if (x.currency === 'GBP') o.gbp += x.amount;
      else o.usd += x.amount;
      if (x.brl_tax === null) o.missing++;
      else o.brl += x.brl_tax;
    }
    $('taxMonthRows').innerHTML =
      Object.values(bym)
        .sort((a, b) => b.month.localeCompare(a.month))
        .map(
          (o) =>
            `<tr><td>${esc(o.month)}</td><td>${o.n}</td><td>${o.usd ? usdFmt(o.usd) : '—'}</td><td>${o.gbp ? money(o.gbp, 'GBP') : '—'}</td><td><b>${money(o.brl)}</b>${o.missing ? ' (parcial)' : ''}</td><td>${o.missing || '—'}</td></tr>`,
        )
        .join('') || emptyRow(6, 'Nenhum crédito PayPal importado.');
  }
  $('taxRows').innerHTML =
    tx
      .map(
        (x) =>
          `<tr><td>${esc(x.day)}</td><td>${esc(x.currency)}</td><td>${money(x.amount, x.currency)}</td><td>${x.gbpusd || '—'}</td><td>${x.brl_tax === null ? 'Pendente' : money(x.brl_tax)}</td><td>${x.usd_buy ? 'R$ ' + Number(x.usd_buy).toFixed(4).replace('.', ',') : 'Pendente'}</td><td>${x.currency === 'GBP' ? esc((state.fx || []).find((f) => f.day === x.day)?.source || 'Fonte não informada') : 'Receita Federal (USD/BRL)'}</td><td>${esc(x.fx_note || '')}</td></tr>`,
      )
      .join('') || emptyRow(8, 'Nenhum crédito PayPal importado.');
}
function renderImportar() {
  $('importRows').innerHTML =
    (state.imports || [])
      .map(
        (x) =>
          `<tr><td>${esc(x.imported_at)}</td><td>${esc(x.source)}</td><td>${esc(x.filename)}</td><td>${x.rows}</td><td>${x.added}</td><td>${x.updated}</td><td>${x.skipped}</td></tr>`,
      )
      .join('') || emptyRow(7, 'Nenhuma importação feita pelo app ainda.');
}
const sectionRenderers = {
  visao: renderVisao,
  diario: () => renderDaily(),
  atencao: renderAtencao,
  eficiencia: renderEficiencia,
  estudos: renderEstudos,
  pesquisadores: renderPesquisadores,
  auditoria: renderAuditoria,
  paypal: renderPaypal,
  ir: renderIr,
  importar: renderImportar,
};
let ctx = null,
  dirtySections = new Set(),
  currentTab = 'visao';
// render() recalcula o contexto e desenha só a aba visível; as outras são desenhadas ao abrir (renderSection).
function render() {
  ctx = buildContext();
  dirtySections = new Set(Object.keys(sectionRenderers));
  renderAttentionCount(ctx);
  renderSection(currentTab);
  updateTitle();
}
// Título da aba do navegador mostra o progresso de hoje.
function updateTitle() {
  try {
    let s = periodSnapshot(),
      goal = s.g.daily_tasks;
    document.title = `${goal && s.t.done >= goal ? '✅ ' : ''}${s.t.done}${goal ? '/' + goal : ''} · ${usdFmt(s.t.usd)} — Prolific + PayPal`;
  } catch (e) {
    console.error(e);
  }
}
function renderSection(tab) {
  if (!ctx || !dirtySections.has(tab)) return;
  dirtySections.delete(tab);
  $(tab).querySelector(':scope > .render-error')?.remove();
  try {
    sectionRenderers[tab]?.(ctx);
    applySorts();
  } catch (e) {
    console.error(e);
    $(tab).insertAdjacentHTML(
      'afterbegin',
      '<div class="warning render-error">Erro ao montar esta aba: ' + esc(e.message) + '</div>',
    );
  }
}

const dayKey = (d) =>
    [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
      '-',
    ),
  addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n),
  usdFmt = (v) => money(v, 'USD');
function dailyScope() {
  let currency = $('globalCurrency').value,
    researcher = $('globalResearcher').value;
  return (state.studies || []).filter(
    (x) =>
      x.started && (!currency || x.currency === currency) && (!researcher || x.researcher === researcher),
  );
}
function emptyBucket(day) {
  return {
    day,
    total: 0,
    done: 0,
    approved: 0,
    pending: 0,
    returned: 0,
    screened: 0,
    usd: 0,
    gbp: 0,
    pendingUsd: 0,
    pendingGbp: 0,
    screenUsd: 0,
    screenGbp: 0,
    hours: 0,
  };
}
function addStudy(d, x) {
  d.total++;
  let cur = (x.currency || 'USD').toLowerCase();
  if (x.status === 'APPROVED' || x.status === 'AWAITING REVIEW') d.done++;
  if (x.status === 'APPROVED') d.approved++;
  d[cur] += paidValue(x);
  if (x.status === 'AWAITING REVIEW') {
    d.pending++;
    d['pending' + cur[0].toUpperCase() + cur.slice(1)] += x.reward + x.bonus;
  }
  if (x.status === 'RETURNED') d.returned++;
  if (x.status === 'SCREENED OUT') {
    d.screened++;
    d['screen' + cur[0].toUpperCase() + cur.slice(1)] += x.bonus;
  }
  if (x.completed) d.hours += Math.max(0, (new Date(x.completed) - new Date(x.started)) / 3600000);
}
function dailyBuckets(ss) {
  let days = {};
  for (let x of ss) {
    let k = dayKey(new Date(x.started));
    addStudy(days[k] || (days[k] = emptyBucket(k)), x);
  }
  return days;
}
function sumRange(days, from, to) {
  let acc = emptyBucket('');
  for (let d = new Date(from); d < to; d = addDays(d, 1)) {
    let b = days[dayKey(d)];
    if (!b) continue;
    for (let k in acc) if (k !== 'day') acc[k] += b[k];
  }
  return acc;
}
function goalBar(label, value, goal, fmt) {
  if (!goal)
    return `<div class="statbar"><span>${esc(label)}</span><span class="track"><i style="width:0"></i></span><b>${fmt(value)}</b></div>`;
  let pct = Math.min(100, (value / goal) * 100);
  return `<div class="statbar"><span>${esc(label)}</span><span class="track"><i style="width:${pct}%;background:${pct >= 100 ? '#2e9e5b' : '#087f8c'}"></i></span><b>${fmt(value)} / ${fmt(goal)} · ${Math.round((value / goal) * 100)}%</b></div>`;
}
function periodSnapshot() {
  let ss = dailyScope(),
    days = dailyBuckets(ss),
    g = state.goals || {},
    now = new Date(),
    today = new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    tomorrow = addDays(today, 1),
    weekStart = addDays(today, -((today.getDay() + 6) % 7)),
    weekEnd = addDays(weekStart, 7),
    monthStart = new Date(today.getFullYear(), today.getMonth(), 1),
    monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 1),
    daysInMonth = Math.round((monthEnd - monthStart) / 86400000),
    dayOfMonth = today.getDate(),
    dayOfWeek = ((today.getDay() + 6) % 7) + 1;
  return {
    ss,
    days,
    g,
    today,
    tomorrow,
    weekStart,
    weekEnd,
    monthStart,
    monthEnd,
    daysInMonth,
    dayOfMonth,
    dayOfWeek,
    t: sumRange(days, today, tomorrow),
    w: sumRange(days, weekStart, weekEnd),
    mo: sumRange(days, monthStart, monthEnd),
  };
}
function activeMin(g) {
  return g.daily_tasks ? Math.max(1, Math.ceil(g.daily_tasks / 2)) : 1;
}
function activeStats(s) {
  let min = activeMin(s.g),
    tk = dayKey(s.today),
    from = dayKey(addDays(s.today, -30)),
    active = Object.values(s.days).filter((b) => b.day < tk && b.day >= from && b.done >= min),
    avgDone = active.length ? active.reduce((n, b) => n + b.done, 0) / active.length : 0,
    avgUsd = active.length ? active.reduce((n, b) => n + b.usd, 0) / active.length : 0;
  return {min, active, avgDone, avgUsd};
}
function workInfo(s) {
  let wd = s.g.work_days > 0 ? Math.min(7, Math.round(s.g.work_days)) : 0,
    min = activeMin(s.g),
    tk = dayKey(s.today),
    act = (from, to) => {
      let n = 0;
      for (let d = new Date(from); d < to; d = addDays(d, 1)) {
        let k = dayKey(d),
          b = s.days[k];
        if (b && b.done >= min && k !== tk) n++;
      }
      return n;
    },
    calW = 7 - s.dayOfWeek + 1,
    calM = s.daysInMonth - s.dayOfMonth + 1,
    wdM = wd ? Math.round((wd * s.daysInMonth) / 7) : 0,
    actW = act(s.weekStart, s.tomorrow),
    actM = act(s.monthStart, s.tomorrow),
    leftW = wd ? Math.max(1, Math.min(calW, wd - actW)) : calW,
    leftM = wd ? Math.max(1, Math.min(calM, wdM - actM)) : calM;
  return {wd, wdM, actW, actM, leftW, leftM, calW, calM};
}
function goalAdvice(s, wi) {
  let g = s.g,
    D = g.daily_tasks;
  if (!D) return '';
  let tk = dayKey(s.today),
    from = dayKey(addDays(s.today, -28)),
    from14 = dayKey(addDays(s.today, -14)),
    min = activeMin(g),
    act = Object.values(s.days).filter((b) => b.day < tk && b.day >= from && b.done >= min),
    rec = act.filter((b) => b.day >= from14);
  if (act.length < 5)
    return `<div class="gb off"><h3>Subir a meta?</h3><p class="mini">Preciso de pelo menos 5 dias ativos (≥${min} tarefas) nos últimos 28 dias para avaliar (tenho ${act.length}).</p></div>`;
  let med = (a) => {
      let v = a.map((b) => b.done).sort((x, y) => x - y);
      return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
    },
    avg = (a) => (a.length ? a.reduce((n, b) => n + b.done, 0) / a.length : 0),
    m28 = med(act),
    a14 = avg(rec),
    wd = wi.wd || 5,
    plan = (N) => `${N}/dia · ${N * wd}/semana · ${Math.round((N * wd * s.daysInMonth) / 7)}/mês`;
  let cands = [1, 2, 3].map((k) => {
      let N = D + k,
        hits = act.filter((b) => b.done >= N).length,
        share = hits / act.length;
      return {
        N,
        hits,
        share,
        pct: Math.round(share * 100),
        ok: share >= 0.7 && a14 >= N,
        tight: (share >= 0.5 && share < 0.7) || (share >= 0.7 && a14 < N),
      };
    }),
    ready = cands.filter((c) => c.ok).pop(),
    tight = cands.find((c) => !c.ok && c.tight && (!ready || c.N > ready.N)),
    lines = [
      `Últimos 28 dias: <b>${act.length}</b> dias ativos (≥${min} tarefas), mediana de <b>${num(m28)}</b> tarefas/dia · últimas 2 semanas: média <b>${num(a14)}</b>/dia ativo (meta atual: ${D}).`,
    ];
  if (ready)
    lines.push(
      `🚀 Dá para subir para <b>${ready.N} por dia</b>: você fez ${ready.N}+ em ${ready.hits} de ${act.length} dias ativos (${ready.pct}%). <button class="btn mini-btn" data-goal="${ready.N}">Aplicar ${plan(ready.N)}</button>`,
    );
  if (tight)
    lines.push(
      `<b>${tight.N}</b> por dia seria apertado: ${tight.hits} de ${act.length} dias (${tight.pct}%)${a14 < tight.N ? `, média recente abaixo (${num(a14)})` : ''}.`,
    );
  if (!ready && !tight)
    lines.push(
      `Ainda não compensa subir: ${cands[0].N}+ só em ${cands[0].hits} de ${act.length} dias ativos (${cands[0].pct}%). Manter ${D} está ótimo.`,
    );
  if (g.weekly_tasks) {
    let below = 0;
    for (let i = 1; i <= 2; i++) {
      let ws = addDays(s.weekStart, -7 * i);
      if (sumRange(s.days, ws, addDays(ws, 7)).done < g.weekly_tasks) below++;
    }
    if (below === 2)
      lines.push(
        `As 2 últimas semanas ficaram abaixo de ${g.weekly_tasks}: vale manter (ou reduzir) a meta, sem culpa.`,
      );
  }
  return `<div class="gb ${ready ? 'done' : ''}"><h3>Subir a meta?</h3>${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
}
function renderGoalBanner() {
  let snap = periodSnapshot(),
    {g, t, w, mo, dayOfWeek, daysInMonth, dayOfMonth, today, weekStart, weekEnd, monthStart} = snap,
    wi = workInfo(snap),
    {avgDone, avgUsd} = activeStats(snap),
    anyGoal = Object.keys(g).length > 0;
  let detail = (b) =>
    `${b.gbp ? 'GBP: ' + money(b.gbp, 'GBP') + ' · ' : ''}${b.approved} aprovadas · ${b.pending} em análise${b.pendingUsd || b.pendingGbp ? ' (a confirmar: ' + [b.pendingUsd ? usdFmt(b.pendingUsd) : '', b.pendingGbp ? money(b.pendingGbp, 'GBP') : ''].filter(Boolean).join(' + ') + ')' : ''} · ${b.screened} triagens${b.screenUsd || b.screenGbp ? ' (bônus ' + [b.screenUsd ? usdFmt(b.screenUsd) : '', b.screenGbp ? money(b.screenGbp, 'GBP') : ''].filter(Boolean).join(' + ') + ' já incluído)' : ''} · ${b.returned} devolvidos · ${num(b.hours)} h${b.hours ? ' · ' + usdFmt(b.usd / b.hours) + '/h' : ''}`;
  let est = (b, left) => [
      Math.max(b.done, b.done - t.done + avgDone * left),
      Math.max(b.usd, b.usd - t.usd + avgUsd * left),
    ],
    eW = est(w, wi.leftW),
    eM = est(mo, wi.leftM),
    lbl = wi.wd ? 'dia útil' : 'dia',
    projW =
      avgDone && dayOfWeek < 7
        ? `Ritmo (~${num(avgDone)}/${lbl}, ${wi.leftW} restante${wi.leftW > 1 ? 's' : ''}): fecha a semana com ~${num(eW[0])} tarefas e ${usdFmt(eW[1])}`
        : '',
    projM =
      avgDone && dayOfMonth < daysInMonth
        ? `Ritmo (~${num(avgDone)}/${lbl}, ${wi.leftM} restante${wi.leftM > 1 ? 's' : ''}): fecha o mês com ~${num(eM[0])} tarefas e ${usdFmt(eM[1])}`
        : '';
  let block = (title, sub, b, taskGoal, usdGoal, daysLeft, perDayLabel, extra) => {
    let lines = [],
      done = true,
      pct = null;
    if (taskGoal) {
      let left = taskGoal - b.done;
      pct = Math.min(100, (b.done / taskGoal) * 100);
      if (left > 0) {
        done = false;
        lines.push(
          `<b>${b.done}</b> de <b>${taskGoal}</b> tarefas — faltam <b>${left}</b>${daysLeft > 1 ? ` (~${num(left / daysLeft)} por dia${perDayLabel})` : ''}`,
        );
      } else
        lines.push(
          `✅ <b>${b.done}</b> de ${taskGoal} tarefas — meta batida${left < 0 ? ` com ${-left} extra` : ''}`,
        );
    }
    if (usdGoal) {
      let left = usdGoal - b.usd,
        p = Math.min(100, (b.usd / usdGoal) * 100);
      pct = pct === null ? p : Math.min(pct, p);
      if (left > 0) {
        done = false;
        lines.push(
          `<b>${usdFmt(b.usd)}</b> de <b>${usdFmt(usdGoal)}</b> — faltam <b>${usdFmt(left)}</b>${daysLeft > 1 ? ` (~${usdFmt(left / daysLeft)} por dia${perDayLabel})` : ''}`,
        );
      } else
        lines.push(
          `✅ <b>${usdFmt(b.usd)}</b> de ${usdFmt(usdGoal)} — meta batida${left < 0 ? ` (+${usdFmt(-left)})` : ''}`,
        );
    }
    if (!taskGoal && !usdGoal) {
      lines.push(
        `<b>${b.done}</b> tarefas concluídas · <b>${usdFmt(b.usd)}</b>${b.gbp ? ' · ' + money(b.gbp, 'GBP') : ''}`,
      );
      done = false;
    }
    let cls = !taskGoal && !usdGoal ? 'off' : done ? 'done' : '';
    return `<div class="gb ${cls}"><h3>${title} <small>${esc(sub)}</small></h3>${lines.map((l) => `<p>${l}</p>`).join('')}${pct !== null ? `<span class="track"><i style="width:${pct}%"></i></span>` : ''}<p class="mini">${detail(b)}${extra ? '<br>' + extra : ''}</p></div>`;
  };
  $('goalBanner').innerHTML =
    block(
      'Hoje',
      today.toLocaleDateString('pt-BR'),
      t,
      g.daily_tasks,
      g.daily_usd,
      1,
      '',
      avgDone ? `Média dos dias ativos: ${num(avgDone)} tarefas · ${usdFmt(avgUsd)}` : '',
    ) +
    block(
      'Esta semana',
      weekStart.toLocaleDateString('pt-BR') + ' – ' + addDays(weekEnd, -1).toLocaleDateString('pt-BR'),
      w,
      g.weekly_tasks,
      g.weekly_usd,
      wi.leftW,
      wi.wd ? ` útil, ${wi.leftW} restante${wi.leftW > 1 ? 's' : ''}` : ' até domingo',
      projW,
    ) +
    block(
      'Este mês',
      monthStart.toLocaleDateString('pt-BR', {month: 'long', year: 'numeric'}),
      mo,
      g.monthly_tasks,
      g.monthly_usd,
      wi.leftM,
      wi.wd ? ` útil, ${wi.leftM} restante${wi.leftM > 1 ? 's' : ''}` : ' até o fim do mês',
      projM,
    ) +
    (anyGoal
      ? goalAdvice(snap, wi)
      : `<div class="gb off"><h3>Metas</h3><p>Nenhuma meta definida. <a href="#diario" data-tabto="diario">Defina metas de tarefas e USD</a> para acompanhar aqui quanto falta por dia, semana e mês.</p></div>`);
  $('goalBanner')
    .querySelectorAll('[data-tabto]')
    .forEach(
      (el) =>
        (el.onclick = (e) => {
          e.preventDefault();
          activateTab(el.dataset.tabto);
        }),
    );
  $('goalBanner')
    .querySelectorAll('[data-goal]')
    .forEach(
      (el) =>
        (el.onclick = async () => {
          let N = +el.dataset.goal,
            wd = wi.wd || 5,
            body = {
              ...g,
              daily_tasks: N,
              weekly_tasks: N * wd,
              monthly_tasks: Math.round((N * wd * daysInMonth) / 7),
            };
          if (!g.work_days) body.work_days = wd;
          if (
            !confirm(
              `Aplicar nova meta: ${N}/dia, ${body.weekly_tasks}/semana, ${body.monthly_tasks}/mês (${wd} dias de trabalho por semana)?`,
            )
          )
            return;
          el.disabled = true;
          try {
            let r = await fetch('/api/goals', {method: 'POST', body: JSON.stringify(body)});
            if (!r.ok) throw new Error('HTTP ' + r.status);
            goalsDirty = false;
            await refresh();
          } catch (e) {
            alert('Erro ao salvar meta: ' + e.message);
            el.disabled = false;
          }
        }),
    );
}
function renderDaily() {
  let snap = periodSnapshot(),
    {
      ss,
      days,
      g,
      today,
      tomorrow,
      weekStart,
      weekEnd,
      monthStart,
      monthEnd,
      daysInMonth,
      dayOfMonth,
      dayOfWeek,
      t,
      w,
      mo,
    } = snap,
    wi = workInfo(snap);
  let {min: activeMinTasks, avgDone, avgUsd} = activeStats(snap);
  let hit = (b) => (g.daily_tasks ? b.done >= g.daily_tasks : b.done > 0),
    wk = (b) =>
      g.weekly_tasks ? b.done >= g.weekly_tasks : g.weekly_usd ? b.usd >= g.weekly_usd : b.done > 0,
    mk = (b) =>
      g.monthly_tasks ? b.done >= g.monthly_tasks : g.monthly_usd ? b.usd >= g.monthly_usd : b.done > 0;
  let wStreak = 0,
    wsCur = wk(w) ? weekStart : addDays(weekStart, -7);
  while (wStreak < 520 && wk(sumRange(days, wsCur, addDays(wsCur, 7)))) {
    wStreak++;
    wsCur = addDays(wsCur, -7);
  }
  let mStreak = 0,
    msCur = mk(mo) ? monthStart : new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, 1);
  while (mStreak < 120 && mk(sumRange(days, msCur, new Date(msCur.getFullYear(), msCur.getMonth() + 1, 1)))) {
    mStreak++;
    msCur = new Date(msCur.getFullYear(), msCur.getMonth() - 1, 1);
  }
  let hitWeek = 0;
  for (let d = new Date(weekStart); d < tomorrow; d = addDays(d, 1))
    if (hit(days[dayKey(d)] || emptyBucket(''))) hitWeek++;
  let hitMonth = 0;
  for (let d = new Date(monthStart); d < tomorrow; d = addDays(d, 1))
    if (hit(days[dayKey(d)] || emptyBucket(''))) hitMonth++;
  $('streakRow').innerHTML = [
    [
      wStreak,
      (wStreak === 1 ? 'semana seguida' : 'semanas seguidas') +
        (g.weekly_tasks || g.weekly_usd ? ' batendo a meta' : ' com tarefas') +
        (wk(w)
          ? ' (incl. esta)'
          : g.weekly_tasks
            ? ' · esta: ' + Math.round((w.done / g.weekly_tasks) * 100) + '%'
            : ''),
    ],
    [
      mStreak,
      (mStreak === 1 ? 'mês seguido' : 'meses seguidos') +
        (g.monthly_tasks || g.monthly_usd ? ' batendo a meta' : ' com tarefas') +
        (mk(mo)
          ? ' (incl. este)'
          : g.monthly_tasks
            ? ' · este: ' + Math.round((mo.done / g.monthly_tasks) * 100) + '%'
            : ''),
    ],
    [
      hitWeek + (wi.wd ? ' / ' + wi.wd : ''),
      'dias ' + (g.daily_tasks ? 'com meta batida' : 'ativos') + ' nesta semana',
    ],
    [
      hitMonth + ' / ' + (wi.wd ? wi.wdM : dayOfMonth),
      'dias ' + (g.daily_tasks ? 'com meta batida' : 'ativos') + ' no mês',
    ],
    [num(avgDone), `tarefas/dia ativo (30 d, ≥${activeMinTasks})`],
    [usdFmt(avgUsd), 'USD/dia ativo (30 d)'],
  ]
    .map(([v, l]) => `<div><strong>${esc(v)}</strong><span>${esc(l)}</span></div>`)
    .join('');
  let cells = [],
    start = addDays(weekStart, -19 * 7),
    maxDone = Math.max(
      1,
      ...Object.values(days)
        .filter((b) => b.day >= dayKey(start))
        .map((b) => b.done),
    );
  for (let d = new Date(start); d < weekEnd; d = addDays(d, 1)) {
    let k = dayKey(d),
      b = days[k],
      lvl = !b || !b.done ? 0 : Math.max(1, Math.ceil((b.done / maxDone) * 4)),
      future = d > today;
    cells.push(
      `<i class="l${lvl}${k === dayKey(today) ? ' today' : ''}" style="${future ? 'visibility:hidden' : ''}" title="${d.toLocaleDateString('pt-BR', {weekday: 'short', day: '2-digit', month: '2-digit'})}: ${b ? b.done + ' concluídas de ' + b.total + ' · ' + usdFmt(b.usd) + (b.gbp ? ' · ' + money(b.gbp, 'GBP') : '') + ' · ' + num(b.hours) + ' h' : 'sem atividade'}"></i>`,
    );
  }
  $('heatmap').innerHTML = cells.join('');
  let hours = {},
    hourFilter = $('hourStudy').value,
    hourSet = hourFilter ? ss.filter((x) => (x.title || '').startsWith(hourFilter)) : ss;
  renderWeekHour(hourSet);
  for (let x of hourSet) {
    let h = new Date(x.started).getHours(),
      o = hours[h] || (hours[h] = {h, done: 0, finished: 0, approved: 0, usd: 0});
    if (x.status === 'APPROVED' || x.status === 'AWAITING REVIEW') o.done++;
    if (x.status !== 'AWAITING REVIEW') {
      o.finished++;
      if (x.status === 'APPROVED') o.approved++;
      if (x.currency === 'USD') o.usd += paidValue(x);
    }
  }
  {
    let list = [];
    for (let h = 0; h < 24; h++) list.push(hours[h] || {h, done: 0, finished: 0, approved: 0, usd: 0});
    let top = Math.max(1, ...list.map((o) => o.done)),
      best = [...list]
        .sort((a, b) => b.done - a.done)
        .slice(0, 3)
        .filter((o) => o.done);
    $('hourChart').innerHTML =
      `<div class="hours">${list
        .map((o) => {
          let rate = o.finished ? Math.round((o.approved / o.finished) * 100) : 0,
            hh = String(o.h).padStart(2, '0');
          return `<div class="hour${best.includes(o) ? ' best' : ''}" title="${hh}h: ${o.done} concluídas · ${rate}% aprovação · ${usdFmt(o.usd)}"><i style="height:${Math.round((o.done / top) * 100)}%"></i><span>${hh}</span></div>`;
        })
        .join('')}</div>` +
      (best.length
        ? `<p class="mini">Melhores horas de início: ${best.map((o) => `<b>${String(o.h).padStart(2, '0')}h</b> (${o.done})`).join(', ')}. Passe o mouse para ver aprovação e USD.</p>`
        : '<div class="empty-state">Sem dados para este gráfico.</div>') +
      (hourFilter ? `<p class="mini">${hourSet.length} participações consideradas.</p>` : '');
  }
  let rows = [];
  for (let i = 13; i >= 0; i--) {
    let d = addDays(today, -i),
      k = dayKey(d),
      b = days[k] || emptyBucket(k),
      goalCell =
        g.daily_tasks || g.daily_usd
          ? [
              g.daily_tasks ? (b.done >= g.daily_tasks ? '✔' : '✘') + ' ' + b.done + '/' + g.daily_tasks : '',
              g.daily_usd ? (b.usd >= g.daily_usd ? '✔' : '✘') + ' ' + usdFmt(b.usd) : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : '—';
    rows.push(
      `<tr><td>${d.toLocaleDateString('pt-BR', {weekday: 'short', day: '2-digit', month: '2-digit'})}</td><td>${b.total}</td><td><b>${b.done}</b></td><td>${b.approved}</td><td>${b.pending}</td><td>${b.screened}</td><td>${b.returned}</td><td>${usdFmt(b.usd)}</td><td>${b.gbp ? money(b.gbp, 'GBP') : '—'}</td><td>${num(b.hours)}</td><td>${b.hours ? usdFmt(b.usd / b.hours) : '—'}</td><td>${goalCell}</td></tr>`,
    );
  }
  $('dailyRows').innerHTML = rows.join('');
  {
    let T = emptyBucket('');
    for (let i = 0; i < 14; i++) {
      let b = days[dayKey(addDays(today, -i))];
      if (b) for (let k in T) if (k !== 'day') T[k] += b[k];
    }
    $('dailyTotals').innerHTML =
      `<tr><td>14 dias</td><td>${T.total}</td><td>${T.done}</td><td>${T.approved}</td><td>${T.pending}</td><td>${T.screened}</td><td>${T.returned}</td><td>${usdFmt(T.usd)}</td><td>${T.gbp ? money(T.gbp, 'GBP') : '—'}</td><td>${num(T.hours)}</td><td>${T.hours ? usdFmt(T.usd / T.hours) : '—'}</td><td>média ${num(T.done / 14)}/dia</td></tr>`;
  }
  let aging = ss
    .filter((x) => x.status === 'AWAITING REVIEW' && (today - new Date(x.started)) / 86400000 > 14)
    .sort((a, b) => a.started.localeCompare(b.started));
  $('agingPending').innerHTML = aging.length
    ? `<div class="tablewrap"><table><thead><tr><th>Início</th><th>Dias</th><th>Estudo</th><th>Pesquisador</th><th>Valor</th></tr></thead><tbody>${aging.map((x) => `<tr><td>${date(x.started)}</td><td><b>${Math.floor((today - new Date(x.started)) / 86400000)}</b></td><td>${esc(x.title)}</td><td>${esc(x.researcher)}</td><td>${money(x.reward + x.bonus, x.currency)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty-state">Nenhum estudo em análise há mais de 14 dias.</div>';
  if (!goalsDirty) for (let [id, name] of goalFields) $(id).value = g[name] ?? '';
  renderMonthBars();
  renderTrend();
  renderRecords();
}
$('hourStudy').onchange = () => renderDaily();
const goalFields = [
  ['goalWorkDays', 'work_days'],
  ['goalDailyTasks', 'daily_tasks'],
  ['goalDailyUsd', 'daily_usd'],
  ['goalWeeklyTasks', 'weekly_tasks'],
  ['goalWeeklyUsd', 'weekly_usd'],
  ['goalMonthlyTasks', 'monthly_tasks'],
  ['goalMonthlyUsd', 'monthly_usd'],
];
let goalsDirty = false;
for (let [id] of goalFields)
  $(id).addEventListener('input', () => {
    goalsDirty = true;
  });
$('saveGoals').onclick = async () => {
  let body = {};
  for (let [id, name] of goalFields) body[name] = $(id).value;
  $('goalsMessage').textContent = 'Salvando...';
  try {
    let r = await fetch('/api/goals', {method: 'POST', body: JSON.stringify(body)});
    let data = null;
    try {
      data = await r.json();
    } catch (e) {}
    if (!r.ok)
      throw new Error(
        data?.erro ||
          (r.status === 404
            ? 'O app precisa ser reiniciado para ativar as metas (feche e abra o Prolific + PayPal).'
            : 'HTTP ' + r.status),
      );
    $('goalsMessage').textContent = 'Metas salvas.';
    goalsDirty = false;
    await refresh();
  } catch (e) {
    $('goalsMessage').textContent = 'Erro: ' + e.message;
  }
};
async function fetchRates(msgId) {
  let msg = $(msgId);
  msg.textContent = 'Consultando o Banco Central...';
  document.querySelectorAll('#fetchRates,#fetchRatesHome').forEach((b) => (b.disabled = true));
  try {
    let r = await fetch('/api/fetch-rates', {method: 'POST', body: '{}'});
    let d = null;
    try {
      d = await r.json();
    } catch (e) {}
    if (!r.ok)
      throw new Error(
        d?.erro ||
          (r.status === 404
            ? 'O app precisa ser reiniciado (feche e abra o Prolific + PayPal).'
            : 'HTTP ' + r.status),
      );
    let parts = [];
    if (d.fiscal.length)
      parts.push(
        d.fiscal.length +
          ' mês(es) de dólar fiscal: ' +
          d.fiscal.map((x) => x.month + ' = R$ ' + x.rate.toFixed(4)).join(', '),
      );
    if (d.fx.length) parts.push(d.fx.length + ' cotação(ões) GBP→USD');
    if (!parts.length && !d.erros.length)
      parts.push('Nada pendente: todas as cotações já estão preenchidas.');
    msg.textContent = parts.join(' · ') + (d.erros.length ? ' · Avisos: ' + d.erros.join('; ') : '');
    await refresh();
  } catch (e) {
    msg.textContent = 'Erro: ' + e.message;
  } finally {
    document.querySelectorAll('#fetchRates,#fetchRatesHome').forEach((b) => (b.disabled = false));
  }
}
$('fetchRates').onclick = () => fetchRates('fetchRatesMsg');
function renderRatesNotice() {
  let missing = (state.metrics || {}).tax_missing || 0;
  $('ratesNotice').innerHTML = missing
    ? `<div class="warning row-wrap"><span class="grow"><b>${missing} crédito(s) PayPal sem cotação oficial</b> — a estimativa de IR está incompleta. Dá para preencher automaticamente com a PTAX do Banco Central.</span><button class="btn" id="fetchRatesHome">Buscar cotações oficiais</button><span class="mini" id="fetchRatesHomeMsg" class="full"></span></div>`
    : '';
  let b = document.getElementById('fetchRatesHome');
  if (b) b.onclick = () => fetchRates('fetchRatesHomeMsg');
}
async function refresh() {
  state = await (await fetch('/api/data')).json();
  let months = [
    ...(state.studies || []).map((x) => x.started?.slice(0, 7)),
    ...(state.paypal || []).map((x) => x.dt?.slice(0, 7)),
  ]
    .filter(Boolean)
    .sort();
  if (!$('reportMonth').value && months.length) $('reportMonth').value = months[months.length - 1];
  let sel = $('globalResearcher'),
    chosen = sel.value,
    names = [...new Set((state.studies || []).map((x) => x.researcher))].sort();
  sel.innerHTML =
    '<option value="">Todos</option>' +
    names.map((x) => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('');
  sel.value = chosen;
  render();
}
const groups = {
  painel: [
    ['visao', 'Hoje'],
    ['diario', 'Metas e histórico'],
    ['atencao', 'Atenção'],
    ['eficiencia', 'Eficiência'],
  ],
  estudos: [
    ['estudos', 'Participações'],
    ['pesquisadores', 'Pesquisadores'],
    ['auditoria', 'Auditoria'],
  ],
  financeiro: [
    ['paypal', 'PayPal'],
    ['ir', 'IR estimado'],
  ],
  relatorios: [['relatorios', 'Relatório mensal']],
  importar: [['importar', 'Importar CSV']],
};
let lastTab = {};
function activateTab(tab, scroll = true) {
  let group = Object.keys(groups).find((k) => groups[k].some(([id]) => id === tab));
  if (!group) return;
  lastTab[group] = tab;
  $('globalBar').style.display = group === 'relatorios' || group === 'importar' ? 'none' : '';
  document.querySelectorAll('nav button,.section').forEach((e) => e.classList.remove('active'));
  document.querySelector('nav button[data-group="' + group + '"]').classList.add('active');
  $(tab).classList.add('active');
  currentTab = tab;
  renderSection(tab);
  $('subnav').innerHTML =
    groups[group].length < 2
      ? ''
      : groups[group]
          .map(
            ([id, label]) =>
              `<button class="${id === tab ? 'active' : ''}" data-sub="${id}">${esc(label)}</button>`,
          )
          .join('');
  $('subnav')
    .querySelectorAll('[data-sub]')
    .forEach((b) => (b.onclick = () => activateTab(b.dataset.sub)));
  history.replaceState(null, '', '#' + tab);
  if (scroll) window.scrollTo({top: 0, behavior: 'smooth'});
}
for (let b of document.querySelectorAll('nav button'))
  b.onclick = () => activateTab(lastTab[b.dataset.group] || groups[b.dataset.group][0][0]);
activateTab(
  Object.values(groups)
    .flat()
    .some(([id]) => id === location.hash.slice(1))
    ? location.hash.slice(1)
    : 'visao',
  false,
);
$('globalPeriod').onchange = () => {
  let custom = $('globalPeriod').value === 'custom';
  $('dateStart').disabled = !custom;
  $('dateEnd').disabled = !custom;
  render();
};
$('clearGlobal').onclick = () => {
  for (let id of ['globalPeriod', 'globalCurrency', 'globalResearcher']) $(id).selectedIndex = 0;
  $('dateStart').value = '';
  $('dateEnd').value = '';
  $('dateStart').disabled = $('dateEnd').disabled = true;
  render();
};
for (let id of ['globalCurrency', 'globalResearcher', 'dateStart', 'dateEnd'])
  $(id).addEventListener('change', render);
for (let id of [
  'findStudy',
  'studyStatus',
  'findPaypal',
  'paypalStatus',
  'findResearch',
  'researchSort',
  'chartPeriod',
  'weekdayMode',
  'effCurrency',
  'comparePeriod',
  'forecastCurrency',
  'forecastAmount',
  'monthMetric',
  'trendMetric',
  'cumCurrency',
])
  $(id).addEventListener('input', render);
$('restoreFile').addEventListener('change', async () => {
  let f = $('restoreFile').files[0];
  if (!f) return;
  let msg = $('backupMsg');
  if (
    !confirm(
      `Restaurar "${f.name}"?\n\nOs dados atuais serão substituídos pelos do arquivo (uma cópia do banco atual fica em backups/).`,
    )
  ) {
    $('restoreFile').value = '';
    return;
  }
  msg.textContent = 'Restaurando...';
  try {
    let r = await fetch('/api/restore', {method: 'POST', body: await f.arrayBuffer()}),
      x = await r.json();
    if (!r.ok) throw new Error(x.erro || 'HTTP ' + r.status);
    msg.textContent = `Restaurado: ${x.estudos} estudos e ${x.paypal} transações PayPal. Banco anterior salvo em backups/${x.backup_anterior}.`;
    await refresh();
    await loadLatest();
  } catch (e) {
    msg.textContent = 'Erro: ' + e.message;
  } finally {
    $('restoreFile').value = '';
  }
});
async function upload(id, type) {
  let f = $(id).files[0];
  if (!f) return;
  let r = await fetch('/api/import/' + type + '?filename=' + encodeURIComponent(f.name), {
    method: 'POST',
    body: await f.arrayBuffer(),
  });
  let data = await r.json();
  $('importMessage').className = 'warning ' + (r.ok ? 'success' : '');
  $('importMessage').textContent = r.ok
    ? `${type === 'prolific' ? 'Prolific' : 'PayPal'}: ${data.novos} novos${data.atualizados !== undefined ? ', ' + data.atualizados + ' atualizados' : ''}. ${data.aviso || 'Registros repetidos ignorados.'}`
    : 'Erro: ' + data.erro;
  await refresh();
  $(id).value = '';
}
function reportUrl(fmt) {
  let month = $('reportMonth').value;
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) {
    alert('Escolha um mês válido.');
    return null;
  }
  return '/api/report?month=' + encodeURIComponent(month) + '&format=' + fmt;
}
$('reportCsv').onclick = () => {
  let url = reportUrl('csv');
  if (url) window.location.href = url;
};
$('reportPdf').onclick = () => {
  let url = reportUrl('html');
  if (url) window.open(url, '_blank', 'noopener');
};
$('saveFiscal').onclick = async () => {
  let month = $('fiscalMonth').value,
    rate = Number($('fiscalRate').value.replace(',', '.')),
    source = $('fiscalSource').value.trim();
  if (!month || !rate || !source) return alert('Preencha mês, USD compra e fonte verificada.');
  let r = await fetch('/api/fiscal-rate', {method: 'POST', body: JSON.stringify({month, rate, source})});
  if (!r.ok) return alert((await r.json()).erro);
  await refresh();
  alert('Taxa fiscal salva. Confira a fonte antes de usar no Carnê-Leão.');
};
$('prolificFile').onchange = () => upload('prolificFile', 'prolific');
$('paypalFile').onchange = () => upload('paypalFile', 'paypal');
$('saveFx').onclick = async () => {
  let day = $('fxDate').value,
    rate = $('fxRate').value,
    source = $('fxSource').value;
  if (!day || !rate) return alert('Informe data e taxa');
  let r = await fetch('/api/fx', {method: 'POST', body: JSON.stringify({day, rate, source})});
  if (!r.ok) return alert((await r.json()).erro);
  await refresh();
  alert('Taxa salva. Confira o critério fiscal antes de usar.');
};
refresh();

// Ordenação por coluna: clique no cabeçalho de qualquer tabela. Mantida entre re-renderizações.
const sortState = {};
function cellValue(td) {
  if (td.dataset.v !== undefined) {
    let n = Number(td.dataset.v);
    return isNaN(n) ? td.dataset.v : n;
  }
  let t = td.textContent.trim();
  let d = t.match(/^(\d{2})\/(\d{2})\/(\d{2,4})(?:,?\s*(\d{2}):(\d{2}))?/);
  if (d) {
    let y = d[3].length === 2 ? 2000 + Number(d[3]) : Number(d[3]);
    return new Date(y, Number(d[2]) - 1, Number(d[1]), Number(d[4] || 0), Number(d[5] || 0)).getTime();
  }
  let m = t.replace(/\s/g, '').match(/-?\d[\d.]*(,\d+)?%?/);
  if (m && /^[^A-Za-z]*[\d]/.test(t.replace(/^(US\$|R\$|£|\$)/, '').trim())) {
    return Number(m[0].replace(/\./g, '').replace(',', '.').replace('%', ''));
  }
  return t.toLowerCase();
}
function applySorts() {
  for (let id in sortState) {
    let tb = document.getElementById(id);
    if (!tb) continue;
    let {col, dir} = sortState[id],
      rows = [...tb.querySelectorAll(':scope > tr')];
    if (rows.length < 2) continue;
    rows.sort((a, b) => {
      let va = cellValue(a.children[col] || a),
        vb = cellValue(b.children[col] || b);
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), 'pt-BR') * dir;
    });
    rows.forEach((r) => tb.appendChild(r));
    let table = tb.closest('table');
    table.querySelectorAll('thead th').forEach((th, i) => {
      th.classList.toggle('sorted', i === col);
      th.dataset.dir = i === col ? (dir > 0 ? '↑' : '↓') : '';
    });
  }
}
document.addEventListener('click', (e) => {
  let th = e.target.closest('thead th');
  if (!th) return;
  let table = th.closest('table'),
    tb = table && table.querySelector('tbody[id]');
  if (!tb) return;
  let col = [...th.parentNode.children].indexOf(th),
    cur = sortState[tb.id];
  sortState[tb.id] = {col, dir: cur && cur.col === col ? -cur.dir : 1};
  applySorts();
});

// ===== Gráficos adicionais (SVG puro, sem dependências) =====
const PALETTE = ['#087f8c', '#f2b84b', '#7b5ea7', '#e36c5a', '#3f8f5f', '#4f6fb3', '#c0699a', '#8a7a2c'];
function svgOpen(W, H, label) {
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" class="chart">`;
}
function niceMax(v) {
  if (!(v > 0)) return 1;
  let p = Math.pow(10, Math.floor(Math.log10(v))),
    f = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => f <= n) || 10) * p;
}
// Rótulos curtos de eixo: 1.2k, 350, 7,5
const shortNum = (v) =>
  Math.abs(v) >= 1000 ? num(v / 1000) + 'k' : Math.abs(v) >= 10 ? num(Math.round(v)) : num(v);
function chartLegend(items) {
  return `<div class="legend">${items.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
}
// series: [{label, color, values:[number|null], dashed, points}] · opts: {labels, fmt, hLine:{value,label}, title}
function lineChart(target, series, opts = {}) {
  let el = $(target),
    n = Math.max(0, ...series.map((s) => s.values.length));
  if (!n || !series.some((s) => s.values.some((v) => v != null))) {
    el.innerHTML = '<div class="empty-state">Sem dados para este gráfico.</div>';
    return;
  }
  let W = 620,
    H = 230,
    L = 50,
    R = 12,
    T = 14,
    B = 34,
    fmt = opts.fmt || ((v) => num(v)),
    labels = opts.labels || [],
    max = niceMax(
      Math.max(
        opts.hLine ? opts.hLine.value : 0,
        ...series.flatMap((s) => s.values.filter((v) => v != null)),
      ),
    ),
    x = (i) => L + (n === 1 ? 0 : (i * (W - L - R)) / (n - 1)),
    y = (v) => T + (H - T - B) * (1 - v / max),
    step = Math.ceil(n / 8);
  let grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (f) =>
        `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end" class="axis">${esc(shortNum(max * f))}</text>`,
    )
    .join('');
  let xl = labels
    .map((l, i) =>
      i % step === 0 && i <= n - step / 2
        ? `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="axis">${esc(l)}</text>`
        : '',
    )
    .join('');
  let paths = series
    .map((s) => {
      let d = '',
        pts = '';
      s.values.forEach((v, i) => {
        if (v == null) return;
        d += (d && s.values[i - 1] != null ? 'L' : 'M') + x(i) + ' ' + y(v) + ' ';
        if (s.points !== false)
          pts += `<circle cx="${x(i)}" cy="${y(v)}" r="2.5" fill="${s.color}"><title>${esc((labels[i] || '') + ': ' + fmt(v) + (s.label ? ' · ' + s.label : ''))}</title></circle>`;
      });
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"${s.dashed ? ' stroke-dasharray="5 4"' : ''}/>${pts}`;
    })
    .join('');
  let hl = opts.hLine
    ? `<line x1="${L}" x2="${W - R}" y1="${y(opts.hLine.value)}" y2="${y(opts.hLine.value)}" class="goal-line"/><text x="${W - R}" y="${y(opts.hLine.value) - 4}" text-anchor="end" class="axis goal-text">${esc(opts.hLine.label)}</text>`
    : '';
  el.innerHTML = `${svgOpen(W, H, opts.title || 'Gráfico de linhas')}${grid}${hl}${paths}${xl}</svg>${chartLegend(series.filter((s) => s.label))}`;
}
// points: [{x (min), y, color, title}] · opts: {fmtY, refLines:[{slope (por hora), label}], legend:[{label,color}]}
function scatterChart(target, points, opts = {}) {
  let el = $(target);
  if (!points.length) {
    el.innerHTML = '<div class="empty-state">Sem estudos aprovados com tempo válido nessa moeda.</div>';
    return;
  }
  let W = 620,
    H = 260,
    L = 50,
    R = 12,
    T = 14,
    B = 34,
    fmtY = opts.fmtY || ((v) => num(v)),
    maxX = niceMax(Math.max(...points.map((p) => p.x))),
    maxY = niceMax(Math.max(...points.map((p) => p.y))),
    x = (v) => L + (v / maxX) * (W - L - R),
    y = (v) => T + (H - T - B) * (1 - v / maxY);
  let grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (f) =>
        `<line x1="${L}" x2="${W - R}" y1="${y(maxY * f)}" y2="${y(maxY * f)}" class="grid"/><text x="${L - 6}" y="${y(maxY * f) + 4}" text-anchor="end" class="axis">${esc(shortNum(maxY * f))}</text><text x="${x(maxX * f)}" y="${H - 10}" text-anchor="middle" class="axis">${esc(num(maxX * f))} min</text>`,
    )
    .join('');
  let refs = (opts.refLines || [])
    .map((r) => {
      let xe = Math.min(maxX, (maxY * 60) / r.slope),
        ye = (r.slope * xe) / 60;
      return `<line x1="${x(0)}" y1="${y(0)}" x2="${x(xe)}" y2="${y(ye)}" class="ref-line"/><text x="${x(xe) - 4}" y="${y(ye) + (ye >= maxY * 0.9 ? 12 : -5)}" text-anchor="end" class="axis">${esc(r.label)}</text>`;
    })
    .join('');
  let dots = points
    .map(
      (p) =>
        `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="4" fill="${p.color}" fill-opacity=".75"><title>${esc(p.title)}</title></circle>`,
    )
    .join('');
  el.innerHTML = `${svgOpen(W, H, 'Dispersão tempo × valor')}${grid}${refs}${dots}</svg>${opts.legend ? chartLegend(opts.legend) : ''}`;
}
// items: [{label, value, future}] · barras do mês com linha de meta
function dayBars(target, items, goal, fmt) {
  let el = $(target),
    n = items.length,
    W = 620,
    H = 200,
    L = 44,
    R = 8,
    T = 14,
    B = 26,
    max = niceMax(Math.max(goal || 0, ...items.map((i) => i.value || 0))),
    bw = (W - L - R) / n,
    y = (v) => T + (H - T - B) * (1 - v / max);
  let bars = items
    .map((it, i) => {
      let v = it.value || 0,
        cls = goal && v >= goal ? 'hit' : 'miss';
      return `<rect class="bar ${cls}" x="${L + i * bw + 1}" y="${y(v)}" width="${Math.max(1, bw - 2)}" height="${y(0) - y(v)}" rx="2"><title>${esc(it.label + ': ' + fmt(v))}</title></rect>${
        i % 2 === 0
          ? `<text x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle" class="axis">${i + 1}</text>`
          : ''
      }`;
    })
    .join('');
  let g = goal
    ? `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" class="goal-line"/><text x="${W - R}" y="${y(goal) - 4}" text-anchor="end" class="axis goal-text">meta ${esc(fmt(goal))}</text>`
    : '';
  let grid = [0.5, 1]
    .map(
      (f) =>
        `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end" class="axis">${esc(shortNum(max * f))}</text>`,
    )
    .join('');
  el.innerHTML = `${svgOpen(W, H, 'Dia a dia do mês')}${grid}${g}${bars}</svg>`;
}
const studyMinutes = (x) =>
  x.completed && x.started ? Math.max(0, (new Date(x.completed) - new Date(x.started)) / 60000) : 0;
const shortLabel = (d) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
function median(arr) {
  if (!arr.length) return 0;
  let a = [...arr].sort((p, q) => p - q),
    m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
// Sessões: tarefas em sequência (qualquer status) com pausa < 30 min entre a conclusão de uma e o início da próxima.
function workSessions(ss) {
  let list = ss.filter((x) => x.started && x.completed).sort((a, b) => a.started.localeCompare(b.started)),
    sessions = [],
    cur = null;
  for (let x of list) {
    let st = new Date(x.started),
      en = new Date(x.completed);
    if (cur && st - cur.end < 30 * 60000) {
      cur.tasks.push(x);
      if (en > cur.end) cur.end = en;
    } else {
      cur = {start: st, end: en, tasks: [x]};
      sessions.push(cur);
    }
  }
  for (let s of sessions) {
    s.hours = Math.max(1 / 60, (s.end - s.start) / 3600000);
    s.taskHours = s.tasks.reduce((n, x) => n + studyMinutes(x), 0) / 60;
    s.usd = s.tasks.filter((x) => x.currency === 'USD').reduce((n, x) => n + paidValue(x), 0);
    s.done = s.tasks.filter((x) => x.status === 'APPROVED' || x.status === 'AWAITING REVIEW').length;
  }
  return sessions;
}
// --- Hoje: ritmo da meta do mês
function renderPace() {
  let s = periodSnapshot(),
    g = s.g,
    panel = $('pacePanel');
  if (!g.monthly_usd && !g.monthly_tasks) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  let useUsd = !!g.monthly_usd,
    goal = useUsd ? g.monthly_usd : g.monthly_tasks,
    key = useUsd ? 'usd' : 'done',
    fmt = useUsd ? usdFmt : (v) => num(v),
    {avgDone, avgUsd} = activeStats(s),
    wi = workInfo(s),
    perDay = useUsd ? avgUsd : avgDone,
    labels = [],
    actual = [],
    ideal = [],
    proj = [],
    cum = 0;
  for (let d = 1; d <= s.daysInMonth; d++) {
    let day = new Date(s.today.getFullYear(), s.today.getMonth(), d),
      b = s.days[dayKey(day)];
    labels.push(String(d));
    ideal.push((goal * d) / s.daysInMonth);
    if (d <= s.dayOfMonth) {
      cum += b ? b[key] : 0;
      actual.push(cum);
      proj.push(d === s.dayOfMonth ? cum : null);
    } else {
      actual.push(null);
      proj.push(null);
    }
  }
  // Projeção: a partir de hoje, soma a média dos dias ativos nos dias de trabalho restantes (distribuídos no calendário).
  if (perDay && s.dayOfMonth < s.daysInMonth) {
    let left = s.daysInMonth - s.dayOfMonth,
      perCal = (perDay * wi.leftM) / left,
      v = cum;
    for (let d = s.dayOfMonth + 1; d <= s.daysInMonth; d++) {
      v += perCal;
      proj[d - 1] = v;
    }
  }
  lineChart(
    'paceChart',
    [
      {label: 'Acumulado', color: '#087f8c', values: actual},
      {label: 'Projeção no ritmo atual', color: '#087f8c', values: proj, dashed: true, points: false},
      {label: 'Linha ideal', color: '#9fb3c0', values: ideal, dashed: true, points: false},
    ],
    {labels, fmt, hLine: {value: goal, label: 'meta ' + fmt(goal)}, title: 'Ritmo da meta do mês'},
  );
  let idealToday = (goal * s.dayOfMonth) / s.daysInMonth,
    diff = cum - idealToday,
    final = proj[s.daysInMonth - 1] ?? cum,
    hitDay = null;
  for (let d = 0; d < s.daysInMonth; d++)
    if ((actual[d] ?? proj[d] ?? 0) >= goal) {
      hitDay = d + 1;
      break;
    }
  $('paceSub').textContent =
    `${s.today.toLocaleDateString('pt-BR', {month: 'long'})} · ${fmt(cum)} de ${fmt(goal)}`;
  $('paceNote').innerHTML =
    cum >= goal
      ? `✅ Meta batida com ${fmt(cum - goal)} de sobra.`
      : `${diff >= 0 ? 'Adiantado' : 'Atrasado'} <b>${fmt(Math.abs(diff))}</b> em relação à linha ideal. ` +
        (perDay
          ? hitDay
            ? `No ritmo atual (${fmt(perDay)}/dia ativo) a meta é batida por volta do dia <b>${hitDay}</b>; o mês fecharia em ~${fmt(final)}.`
            : `No ritmo atual (${fmt(perDay)}/dia ativo) o mês fecharia em ~${fmt(final)} — faltariam ${fmt(goal - final)}.`
          : 'Sem dias ativos recentes para projetar.');
}
// --- Metas e histórico: mês dia a dia, tendência, dia×hora, recordes
function renderMonthBars() {
  let s = periodSnapshot(),
    metric = $('monthMetric').value,
    fmt = metric === 'usd' ? usdFmt : (v) => num(v),
    goal = metric === 'usd' ? s.g.daily_usd : s.g.daily_tasks,
    items = [];
  for (let d = 1; d <= s.daysInMonth; d++) {
    let day = new Date(s.today.getFullYear(), s.today.getMonth(), d),
      b = s.days[dayKey(day)];
    items.push({label: day.toLocaleDateString('pt-BR'), value: d <= s.dayOfMonth && b ? b[metric] : 0});
  }
  dayBars('monthBars', items, goal || null, fmt);
}
function renderTrend() {
  let s = periodSnapshot(),
    metric = $('trendMetric').value,
    N = 90,
    labels = [],
    raw = [],
    ma = [];
  for (let i = N - 1; i >= 0; i--) {
    let day = addDays(s.today, -i),
      b = s.days[dayKey(day)];
    labels.push(shortLabel(day));
    raw.push(b ? (metric === 'rate' ? (b.hours ? b.usd / b.hours : 0) : b[metric]) : 0);
  }
  for (let i = 0; i < N; i++) {
    let from = Math.max(0, i - 6),
      slice = raw.slice(from, i + 1);
    if (metric === 'rate') {
      let act = slice.filter((v) => v > 0);
      ma.push(act.length ? act.reduce((a, b) => a + b, 0) / act.length : null);
    } else ma.push(slice.reduce((a, b) => a + b, 0) / slice.length);
  }
  let fmt = metric === 'done' ? (v) => num(v) : usdFmt,
    goal = metric === 'done' ? s.g.daily_tasks : metric === 'usd' ? s.g.daily_usd : null;
  lineChart(
    'trendChart',
    [
      {label: 'Dia', color: '#cfdde5', values: raw.map((v) => (v > 0 ? v : null)), points: false},
      {label: 'Média 7 dias', color: '#087f8c', values: ma, points: false},
    ],
    {labels, fmt, hLine: goal ? {value: goal, label: 'meta ' + fmt(goal)} : null, title: 'Tendência'},
  );
}
function renderWeekHour(hourSet) {
  let names = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
    cells = Array.from({length: 7}, () =>
      Array.from({length: 24}, () => ({done: 0, finished: 0, approved: 0, usd: 0})),
    );
  for (let x of hourSet) {
    let d = new Date(x.started),
      c = cells[(d.getDay() + 6) % 7][d.getHours()];
    if (x.status === 'APPROVED' || x.status === 'AWAITING REVIEW') c.done++;
    if (x.status !== 'AWAITING REVIEW') {
      c.finished++;
      if (x.status === 'APPROVED') {
        c.approved++;
        if (x.currency === 'USD') c.usd += paidValue(x);
      }
    }
  }
  let top = Math.max(1, ...cells.flat().map((c) => c.done)),
    lvl = (v) => (!v ? '' : v >= top * 0.75 ? 'l4' : v >= top * 0.5 ? 'l3' : v >= top * 0.25 ? 'l2' : 'l1');
  $('weekHourHeat').innerHTML =
    `<div class="wh-row wh-head"><span></span>${Array.from({length: 24}, (_, h) => `<span>${h % 3 === 0 ? h : ''}</span>`).join('')}</div>` +
    cells
      .map(
        (row, i) =>
          `<div class="wh-row"><span>${names[i]}</span>${row
            .map(
              (c, h) =>
                `<i class="${lvl(c.done)}" title="${esc(`${names[i]} ${h}h: ${c.done} tarefas${c.finished ? ' · ' + Math.round((100 * c.approved) / c.finished) + '% aprovação' : ''}${c.usd ? ' · ' + usdFmt(c.usd) : ''}`)}"></i>`,
            )
            .join('')}</div>`,
      )
      .join('');
}
function renderRecords() {
  let s = periodSnapshot(),
    days = Object.values(s.days).filter((b) => b.done > 0),
    best = (arr, key) => arr.reduce((m, b) => (!m || b[key] > m[key] ? b : m), null),
    weeks = {},
    months = {};
  for (let b of days) {
    let d = new Date(b.day + 'T00:00:00'),
      wk = dayKey(addDays(d, -((d.getDay() + 6) % 7))),
      mk = b.day.slice(0, 7);
    (weeks[wk] = weeks[wk] || {day: wk, done: 0, usd: 0}).done += b.done;
    weeks[wk].usd += b.usd;
    (months[mk] = months[mk] || {day: mk, done: 0, usd: 0}).done += b.done;
    months[mk].usd += b.usd;
  }
  let sessions = workSessions(s.ss),
    longest = sessions.reduce((m, x) => (!m || x.hours > m.hours ? x : m), null),
    richest = sessions.reduce((m, x) => (!m || x.usd > m.usd ? x : m), null),
    bestRate = best(
      days.filter((b) => b.done >= 3 && b.hours > 0).map((b) => ({...b, rate: b.usd / b.hours})),
      'rate',
    ),
    fmtDay = (k) =>
      k.length === 7
        ? k.split('-').reverse().join('/')
        : new Date(k + 'T00:00:00').toLocaleDateString('pt-BR'),
    rows = [
      [
        'Melhor dia (tarefas)',
        best(days, 'done'),
        (b) => `${b.done} tarefas · ${usdFmt(b.usd)}`,
        (b) => fmtDay(b.day),
      ],
      [
        'Melhor dia (US$)',
        best(days, 'usd'),
        (b) => `${usdFmt(b.usd)} · ${b.done} tarefas`,
        (b) => fmtDay(b.day),
      ],
      [
        'Melhor dia (US$/h)',
        bestRate,
        (b) => `${usdFmt(b.rate)}/h · ${num(b.hours)} h`,
        (b) => fmtDay(b.day),
      ],
      [
        'Melhor semana',
        best(Object.values(weeks), 'usd'),
        (b) => `${usdFmt(b.usd)} · ${b.done} tarefas`,
        (b) => 'semana de ' + fmtDay(b.day),
      ],
      [
        'Melhor mês',
        best(Object.values(months), 'usd'),
        (b) => `${usdFmt(b.usd)} · ${b.done} tarefas`,
        (b) => fmtDay(b.day),
      ],
      [
        'Sessão mais longa',
        longest,
        (x) => `${num(x.hours)} h · ${x.done} tarefas`,
        (x) =>
          shortLabel(x.start) +
          ' ' +
          x.start.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}),
      ],
      [
        'Sessão mais rentável',
        richest,
        (x) => `${usdFmt(x.usd)} em ${num(x.hours)} h`,
        (x) =>
          shortLabel(x.start) +
          ' ' +
          x.start.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}),
      ],
    ];
  $('records').innerHTML =
    rows
      .filter(([, v]) => v)
      .map(
        ([label, v, val, when]) =>
          `<div class="record"><span>${esc(label)}</span><b>${esc(val(v))}</b><small>${esc(when(v))}</small></div>`,
      )
      .join('') || '<div class="empty-state">Ainda sem dados.</div>';
}
// --- Eficiência: dispersão, duração, tipos, sessões
function renderEffExtras({ss, approvedStudies}) {
  let cur = $('effCurrency').value,
    pts = approvedStudies.filter((x) => x.currency === cur && studyMinutes(x) > 0),
    names = [...new Set(pts.map((x) => x.researcher))],
    counts = Object.fromEntries(names.map((n) => [n, pts.filter((x) => x.researcher === n).length])),
    topNames = names.sort((a, b) => counts[b] - counts[a]).slice(0, PALETTE.length - 1),
    color = (n) => (topNames.includes(n) ? PALETTE[topNames.indexOf(n)] : '#9fb3c0');
  scatterChart(
    'scatterChart',
    pts.map((x) => ({
      x: studyMinutes(x),
      y: x.reward + x.bonus,
      color: color(x.researcher),
      title: `${x.title} · ${x.researcher} · ${num(studyMinutes(x))} min · ${money(x.reward + x.bonus, cur)} (${money(((x.reward + x.bonus) * 60) / studyMinutes(x), cur)}/h)`,
    })),
    {
      fmtY: (v) => money(v, cur),
      refLines: [
        {slope: 10, label: '10/h'},
        {slope: 20, label: '20/h'},
      ],
      legend: [
        ...topNames.map((n) => ({label: n, color: color(n)})),
        ...(names.length > topNames.length ? [{label: 'outros', color: '#9fb3c0'}] : []),
      ],
    },
  );
  let mins = ss.filter((x) => studyMinutes(x) > 0).map(studyMinutes),
    bins = [
      ['até 5 min', 0, 5],
      ['5–10', 5, 10],
      ['10–15', 10, 15],
      ['15–20', 15, 20],
      ['20–30', 20, 30],
      ['30–60', 30, 60],
      ['mais de 60', 60, Infinity],
    ];
  simpleBars(
    'durationHist',
    bins.map(([label, a, b]) => ({label, value: mins.filter((m) => m >= a && m < b).length})),
  );
  $('durationNote').textContent = mins.length
    ? `${mins.length} participações com tempo · mediana ${num(median(mins))} min · média ${num(mins.reduce((a, b) => a + b, 0) / mins.length)} min.`
    : 'Sem tempos registrados.';
  let types = {};
  for (let x of ss) {
    let k = (x.title || '').replace(/\s*[-–—:]\s*Evaluation.*$/i, '').trim() || 'Sem título',
      o = types[k] || (types[k] = {label: k, value: 0, usd: 0, gbp: 0});
    o.value++;
    if (x.status === 'APPROVED') o[x.currency.toLowerCase()] += x.reward + x.bonus;
  }
  let tl = Object.values(types).sort((a, b) => b.value - a.value),
    shown = tl.slice(0, 7),
    rest = tl.slice(7);
  if (rest.length)
    shown.push(
      rest.reduce(
        (o, t) => ({
          label: `outros (${rest.length})`,
          value: o.value + t.value,
          usd: o.usd + t.usd,
          gbp: o.gbp + t.gbp,
        }),
        {value: 0, usd: 0, gbp: 0},
      ),
    );
  simpleBars(
    'studyTypes',
    shown.map((t) => ({
      label: `${t.label} · ${[t.usd ? usdFmt(t.usd) : '', t.gbp ? money(t.gbp, 'GBP') : ''].filter(Boolean).join(' + ') || '—'}`,
      value: t.value,
    })),
    '#7b5ea7',
  );
  let sessions = workSessions(ss),
    hours = sessions.reduce((n, x) => n + x.hours, 0),
    taskHours = sessions.reduce((n, x) => n + x.taskHours, 0),
    usd = sessions.reduce((n, x) => n + x.usd, 0),
    recent = sessions.slice(-8).reverse();
  $('sessions').innerHTML = sessions.length
    ? `<div class="metric-row"><span class="metric-chip">${sessions.length} sessões</span><span class="metric-chip">mediana ${num(median(sessions.map((x) => x.hours)) * 60)} min · ${num(median(sessions.map((x) => x.done)))} tarefas</span><span class="metric-chip">${usdFmt(hours ? usd / hours : 0)}/h na sessão</span><span class="metric-chip">${usdFmt(taskHours ? usd / taskHours : 0)}/h na tarefa</span></div><div class="session-list">${recent
        .map(
          (x) =>
            `<div class="row-between"><span>${shortLabel(x.start)} ${x.start.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}–${x.end.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</span><span>${x.done} tarefas · ${usdFmt(x.usd)} · ${num(x.hours * 60)} min</span></div>`,
        )
        .join('')}</div>`
    : '<div class="empty-state">Sem sessões no período.</div>';
}
// --- PayPal: ganho × recebido acumulado e taxa efetiva
function renderPaypalExtras({ss, pp}) {
  let cur = $('cumCurrency').value,
    earned = {},
    received = {};
  for (let x of ss)
    if (x.currency === cur && x.started && paidValue(x) > 0)
      earned[x.started.slice(0, 10)] = (earned[x.started.slice(0, 10)] || 0) + paidValue(x);
  for (let x of pp)
    if (x.currency === cur && x.type === 'Mass Pay Payment' && x.status === 'Completed')
      received[x.dt.slice(0, 10)] = (received[x.dt.slice(0, 10)] || 0) + x.total;
  let keys = [...new Set([...Object.keys(earned), ...Object.keys(received)])].sort();
  if (!keys.length) {
    $('cumChart').innerHTML = '<div class="empty-state">Sem dados nessa moeda.</div>';
    $('cumNote').textContent = '';
  } else {
    let start = new Date(keys[0] + 'T00:00:00'),
      end = new Date(),
      labels = [],
      a = [],
      b = [],
      ca = 0,
      cb = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      let k = dayKey(d);
      ca += earned[k] || 0;
      cb += received[k] || 0;
      labels.push(shortLabel(d));
      a.push(ca);
      b.push(cb);
    }
    lineChart(
      'cumChart',
      [
        {label: 'Ganho (aprovados + triagens)', color: '#087f8c', values: a, points: false},
        {label: 'Recebido no PayPal', color: '#f2b84b', values: b, points: false},
      ],
      {labels, fmt: (v) => money(v, cur), title: 'Ganho × recebido'},
    );
    $('cumNote').innerHTML =
      `Ganho ${money(ca, cur)} · recebido ${money(cb, cur)} · <b>${money(Math.max(0, ca - cb), cur)}</b> ainda não creditado (ou pago antes do período filtrado). A distância horizontal entre as linhas é o atraso típico do Prolific.`;
  }
  let conv = state.paypal_forecast || {},
    series = ['GBP', 'USD']
      .map((c, i) => ({
        c,
        list: (conv[c]?.all_conversions || []).slice().sort((p, q) => p.dt.localeCompare(q.dt)),
        color: i ? '#f2b84b' : '#087f8c',
      }))
      .filter((s) => s.list.length);
  if (!series.length) {
    $('rateTrend').innerHTML = '<div class="empty-state">Nenhuma conversão concluída ainda.</div>';
    return;
  }
  let all = series.flatMap((s) => s.list.map((x) => x.dt.slice(0, 10))).sort(),
    days = [...new Set(all)],
    labels = days.map((k) => shortLabel(new Date(k + 'T00:00:00')));
  lineChart(
    'rateTrend',
    series.map((s) => ({
      label: `R$ por ${s.c}`,
      color: s.color,
      values: days.map((k) => {
        let same = s.list.filter((x) => x.dt.slice(0, 10) === k);
        return same.length
          ? same.reduce((n, x) => n + x.brl, 0) / same.reduce((n, x) => n + x.foreign, 0)
          : null;
      }),
    })),
    {labels, fmt: (v) => 'R$ ' + num(v), title: 'Taxa efetiva'},
  );
}
// Atalhos: 1–5 trocam o grupo de abas; "/" foca a busca da aba atual.
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,select,textarea')) return;
  let names = Object.keys(groups);
  if (e.key >= '1' && e.key <= String(names.length)) {
    let gname = names[Number(e.key) - 1];
    activateTab(lastTab[gname] || groups[gname][0][0]);
  } else if (e.key === '/') {
    e.preventDefault();
    document
      .querySelector('.section.active input[type="search"], .section.active input[type="text"]')
      ?.focus();
  }
});
// Tema claro/escuro: segue o sistema, salvo override em localStorage.
(function () {
  let saved = localStorage.getItem('tema');
  let apply = (t) => {
    document.documentElement.dataset.theme = t;
    $('themeToggle').textContent = t === 'dark' ? '☀ Claro' : '☾ Escuro';
  };
  let system = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  apply(saved || system());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!localStorage.getItem('tema')) apply(system());
  });
  $('themeToggle').onclick = () => {
    let t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('tema', t);
    apply(t);
  };
})();
// Importação com um clique a partir de ~/Downloads
async function loadLatest() {
  try {
    let r = await fetch('/api/downloads');
    let d = await r.json();
    if (!r.ok) throw new Error(d.erro || 'HTTP ' + r.status);
    let lab = {prolific: 'Prolific', paypal: 'PayPal'};
    $('latestFiles').innerHTML = ['prolific', 'paypal']
      .map((k) => {
        let f = d[k];
        return f
          ? `<div><button class="btn" data-latest="${k}">Importar ${lab[k]}</button><div class="file">${esc(f.name)} · ${esc(f.modified)} · ${f.rows} linhas · ${f.imported ? '<b>já importado</b> em ' + esc(f.imported_at) : '<b>novo</b>, ainda não importado'}</div></div>`
          : `<div><button class="btn" disabled>Importar ${lab[k]}</button><div class="file">nenhum CSV ${lab[k]} encontrado em Downloads</div></div>`;
      })
      .join('');
    $('latestFiles')
      .querySelectorAll('[data-latest]')
      .forEach(
        (b) =>
          (b.onclick = async () => {
            b.disabled = true;
            $('latestMsg').textContent = 'Importando...';
            try {
              let r = await fetch('/api/import-latest?source=' + b.dataset.latest, {
                method: 'POST',
                body: '{}',
              });
              let x = await r.json();
              if (!r.ok) throw new Error(x.erro || 'HTTP ' + r.status);
              $('latestMsg').textContent = x.ja_importado
                ? `${lab[b.dataset.latest]}: ${x.aviso}`
                : `${lab[b.dataset.latest]}: ${x.novos} novos${x.atualizados !== undefined ? ', ' + x.atualizados + ' atualizados' : ''}, ${x.ignorados} iguais · arquivo ${x.arquivo} · backup ${x.backup}`;
              await refresh();
              await loadLatest();
            } catch (e) {
              $('latestMsg').textContent = 'Erro: ' + e.message;
            } finally {
              b.disabled = false;
            }
          }),
      );
  } catch (e) {
    $('latestFiles').innerHTML = '<span class="mini">Erro ao listar Downloads: ' + esc(e.message) + '</span>';
  }
}
loadLatest();
