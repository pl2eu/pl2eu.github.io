/* Переезд в Европу из Польши: рейтинг, страница страны, сравнение. Без библиотек.
   Данные: data/cards.json (массив карточек), data/meta.json, docs/<КОД>.json (документ и журнал, грузятся по требованию). */
(() => {
'use strict';

// ------------------------------------------------------------------ утилиты
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = v => String(v).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const num = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v)) return parseFloat(v.replace(',', '.'));
  return null;
};
const txt = v => (v == null || v === '' ? null : typeof v === 'object' ? JSON.stringify(v) : String(v));
const arr = v => (Array.isArray(v) ? v.filter(x => x != null && x !== '') : v == null || v === '' ? [] : [v]);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const ND = '<span class="nd">нет данных</span>';
const show = v => (txt(v) == null ? ND : esc(txt(v)));
const nf = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 0});
const nf1 = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 1});
const eur = v => (num(v) == null ? null : nf.format(num(v)) + ' €');
const pct = v => (num(v) == null ? null : nf1.format(num(v)) + ' %');
const dateRu = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : txt(s); };
const safeUrl = u => (typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);
const plural = (n, a, b, c) => { const d = Math.abs(n) % 100, e = d % 10; return d > 10 && d < 20 ? c : e === 1 ? a : e >= 2 && e <= 4 ? b : c; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* хранилища может не быть */ } },
};

// ------------------------------------------------------------------ справочники
const GROUPS = [
  ['schengen_eu', 'Шенген и ЕС'],
  ['schengen_non_eu', 'Шенген вне ЕС'],
  ['eu_non_schengen', 'ЕС вне Шенгена'],
  ['other_europe', 'Остальная Европа'],
];
const GROUP_NAME = Object.fromEntries(GROUPS);
const STATUS = {open: ['Открыто', 'good'], restricted: ['Ограничено', 'warn'], closed: ['Закрыто', 'bad']};
const SCEN = {s1: 'Есть ВНЖ страны ЕС', s2: 'Нет ВНЖ в ЕС'};
const HOME = '<span class="base" title="Исследование сделано с позиции человека, который живёт в Польше: для неё это вариант «остаться»">исходная страна</span>';
// Частные баллы: ключ, полное название, короткое (для узких колонок)
const SCORES = [
  ['entry', 'Вход: первый ВНЖ', 'Вход'],
  ['russia_trip', 'Нужна ли поездка в РФ', 'РФ'],
  ['bureaucracy', 'Бюрократия и сроки', 'Бюр.'],
  ['business', 'Открыть и вести ИП', 'ИП'],
  ['tax', 'Налоговая нагрузка', 'Налог'],
  ['language', 'Язык', 'Язык'],
  ['pr_path', 'Путь к ПМЖ', 'ПМЖ'],
  ['attitude_banks', 'Отношение и банки', 'Банки'],
  ['people_ru', 'Жители: отношение к паспорту РФ', 'Жители'],
  ['state_ru', 'Власти: отношение к паспорту РФ', 'Власти'],
];
const RU_KEYS = new Set(['people_ru', 'state_ru']);
const TONE = {neg: ['негатив', 'bad'], pos: ['позитив', 'good'], neutral: ['нейтрально', 'mute']};

const score = (c, key, s) => {
  const o = obj(obj(c.scores)[key]);
  return RU_KEYS.has(key) ? (num(o.score) ?? num(o[s])) : (num(o[s]) ?? num(o.score));
};
const why = (c, key) => txt(obj(obj(c.scores)[key]).why);
const best = c => obj(obj(c.taxes).best_realistic);
const chip = (v, cls = '') => {
  const n = num(v);
  if (n == null) return `<span class="sc sc-nd ${cls}" title="нет данных">–</span>`;
  const band = Math.min(10, Math.max(1, Math.round(n)));
  return `<span class="sc ${cls}" data-s="${band}">${esc(nf1.format(n))}</span>`;
};
const pill = (text, kind = 'mute') => `<span class="pill pill-${kind}">${esc(text)}</span>`;
const VERDICT = {
  confirmed_primary: ['подтверждено первоисточником', 'good'],
  confirmed_secondary: ['подтверждено вторичными источниками', 'mute'],
  corrected: ['исправлено', 'warn'],
  unverifiable: ['не удалось подтвердить', 'bad'],
};
const verdictPill = v => { const x = VERDICT[v]; return x ? pill(x[0], x[1]) : txt(v) ? pill(txt(v), 'mute') : ND; };
const fcBadge = c => {
  const f = c._fc;
  if (!f) return meta.fc_done ? ' <span class="fc fc-wait" title="Проверка фактов по этой стране ещё не закончена">проверка идёт</span>' : '';
  const ok = (num(f.primary) || 0) + (num(f.secondary) || 0);
  return ` <span class="fc fc-ok" title="Проверка фактов${f.date ? ' ' + esc(dateRu(f.date)) : ''}: подтверждено ${ok}, исправлено ${num(f.corrected) || 0}, не удалось подтвердить ${num(f.unverifiable) || 0}">✓ проверено ${ok + (num(f.corrected) || 0)} из ${num(f.total) || 0}</span>`;
};
const srcLink = (u, title) => { const s = safeUrl(u); return s ? `<a href="${esc(s)}" target="_blank" rel="noopener">${esc(txt(title) || new URL(s).hostname)}</a>` : (txt(title) ? esc(txt(title)) : ''); };
const fcBlock = fc => {
  if (!fc) return '<p class="muted">Проверка фактов по этой стране ещё не закончена. Пока она идёт, цифры и утверждения на странице — это данные исследователей без независимой перепроверки.</p>';
  const claims = arr(fc.claims).filter(x => x && typeof x === 'object');
  const n = v => claims.filter(x => x.verdict === v).length;
  const tax = obj(fc.tax), sc = arr(fc.score_changes).filter(x => x && typeof x === 'object');
  const row = x => `<tr class="v-${esc(txt(x.verdict) || '')}">
    <td class="fc-id">${esc(txt(x.id) || '')}</td>
    <td><b>${esc(txt(x.topic) || '')}</b><div>${show(x.claim)}</div>${txt(x.now) ? `<div class="fc-now"><span>Правильно:</span> ${esc(txt(x.now))}</div>` : ''}${txt(x.note) ? `<small>${esc(txt(x.note))}</small>` : ''}</td>
    <td class="fc-v">${verdictPill(x.verdict)}</td>
    <td class="fc-src">${srcLink(x.source_url, x.source_title)}${txt(x.source_date) ? `<small>${esc(txt(x.source_date))}</small>` : ''}${txt(x.quote_ru) ? `<details><summary>цитата</summary><q>${esc(txt(x.quote_ru))}</q>${txt(x.quote_orig) ? `<q class="orig">${esc(txt(x.quote_orig))}</q>` : ''}</details>` : ''}</td></tr>`;
  return `<p class="fc-sum">Проверено ${claims.length} ${plural(claims.length, 'утверждение', 'утверждения', 'утверждений')}${txt(fc.checked_at) ? ' (' + esc(dateRu(fc.checked_at)) + ')' : ''}:
      ${pill('первоисточник: ' + n('confirmed_primary'), 'good')} ${pill('вторичные: ' + n('confirmed_secondary'), 'mute')} ${pill('исправлено: ' + n('corrected'), 'warn')} ${pill('не подтвердить: ' + n('unverifiable'), 'bad')}</p>
    ${txt(tax.regime) || num(tax.net_after) != null ? `<p class="fc-tax"><b>Налоги, независимый пересчёт:</b> ${show(tax.regime)}. На руки ${num(tax.net_before) != null ? esc(eur(tax.net_before)) + ' → ' : ''}<b>${num(tax.net_after) != null ? esc(eur(tax.net_after)) : 'нет данных'}</b>${num(tax.diff_pct) != null ? ` (расхождение ${esc(pct(tax.diff_pct))})` : ''} ${verdictPill(tax.verdict)}${txt(tax.method) ? `<small>${esc(txt(tax.method))}</small>` : ''}</p>` : ''}
    ${sc.length ? `<p class="fc-tax"><b>Баллы изменены:</b> ${sc.map(x => `${esc(txt(x.key) || '')}: ${esc(txt(x.was) ?? '–')} → ${esc(txt(x.now) ?? '–')}${txt(x.why) ? ' (' + esc(txt(x.why)) + ')' : ''}`).join('; ')}</p>` : ''}
    <div class="tw"><table class="fct"><thead><tr><th>№</th><th>Утверждение</th><th>Вердикт</th><th>Источник</th></tr></thead><tbody>${claims.map(row).join('')}</tbody></table></div>
    ${arr(fc.open_questions).length ? `<h3>Осталось невыясненным</h3>${list(fc.open_questions, 'ul', 'unknowns')}` : ''}`;
};
const statusPill = c => { const s = STATUS[c.status]; return s ? pill(s[0], s[1]) : pill('статус не указан', 'mute'); };
const kindOf = (v, good, warn, bad) => {
  const t = (txt(v) || '').toLowerCase().trim();
  if (!t) return 'mute';
  if (bad.some(x => t.startsWith(x))) return 'bad';
  if (warn.some(x => t.startsWith(x))) return 'warn';
  if (good.some(x => t.startsWith(x))) return 'good';
  return 'mute';
};
const fitsPill = v => (txt(v) ? pill(txt(v), kindOf(v, ['да'], ['частично'], ['нет'])) : ND);
const russiaPill = v => (txt(v) ? pill(txt(v), kindOf(v, ['нет'], ['только'], ['да'])) : ND);
const yesNo = (v, yes = 'да', no = 'нет', goodIsTrue = true) =>
  v === true ? pill(yes, goodIsTrue ? 'good' : 'bad') : v === false ? pill(no, goodIsTrue ? 'bad' : 'good') : txt(v) ? esc(txt(v)) : ND;
const months = c => {
  const p = obj(c.processing), a = num(p.real_months_min), b = num(p.real_months_max);
  if (a == null && b == null) return null;
  if (a != null && b != null && a !== b) return `${nf1.format(a)}–${nf1.format(b)} мес.`;
  return `${nf1.format(a ?? b)} мес.`;
};
const list = (items, tag = 'ul', cls = '') => {
  const a = arr(items);
  return a.length ? `<${tag} class="${cls}">${a.map(x => `<li>${esc(txt(x))}</li>`).join('')}</${tag}>` : `<p>${ND}</p>`;
};
const dots = v => {
  const n = num(v);
  if (n == null) return ND;
  const k = Math.min(5, Math.max(0, Math.round(n)));
  return `<span class="dots" aria-hidden="true">${'●'.repeat(k)}${'○'.repeat(5 - k)}</span> ${esc(nf1.format(n))} из 5`;
};

// Жильё, земля, медицина: минимальный статус для покупки и значки «можно / нельзя»
const MIN_RANK = [['без внж', 1], ['нельзя', 5], ['гражданство', 4], ['пмж', 3], ['внж', 2]];
const minRank = v => { const s = (txt(v) || '').toLowerCase().trim(); const f = MIN_RANK.find(([k]) => s.startsWith(k)); return f ? f[1] : null; };
const minPill = v => { const r = minRank(v); return txt(v) ? pill(txt(v), r == null ? 'mute' : r === 1 ? 'good' : r <= 3 ? 'warn' : 'bad') : ND; };
const allowPill = v => (txt(v) ? pill(txt(v), kindOf(v, ['да'], ['с разрешением', 'ограничено'], ['нет'])) : ND);
const prop = c => obj(c.property);
const BASE = 100000, BASE_TXT = '100 000 €';
const recalced = c => num(obj(c.taxes).base_revenue_eur) === BASE;
const pendingAll = () => num(meta.base_100k) != null && num(meta.base_100k) < full().length;
const baseNote = c => (recalced(c) ? '' : `<small>ещё не пересчитано на ${BASE_TXT}</small>`);
const absOf = c => { const a = obj(c._abs); return Object.keys(a).length ? a : obj(c.absence); };
const priceOf = c => obj(c._prices);

// Метрики для сортировки рейтинга и подсветки в сравнении. better: что считать лучшим.
const METRICS = {
  total: {label: 'Итоговая сложность', get: (c, s) => score(c, 'total', s), better: 'low'},
  ...Object.fromEntries(SCORES.map(([k, label]) => [k, {label, get: (c, s) => score(c, k, s), better: 'low'}])),
  net: {label: 'На руки в год', get: c => num(best(c).net_year_eur), better: 'high'},
  eff: {label: 'Эффективная ставка', get: c => num(best(c).effective_rate_pct), better: 'low'},
  pr: {label: 'Лет до ПМЖ', get: c => num(obj(c.pr).years), better: 'low'},
  abroad: {label: 'Можно быть вне страны, дней в год', get: c => num(absOf(c).max_abroad_days_per_year), better: 'high'},
  trip: {label: 'Самый длинный выезд подряд, дней', get: c => num(absOf(c).max_single_days), better: 'high'},
  cit: {label: 'Лет до гражданства', get: c => num(obj(c.citizenship).years), better: 'low'},
  proc: {label: 'Реальный срок рассмотрения', get: c => num(obj(c.processing).real_months_max) ?? num(obj(c.processing).real_months_min), better: 'low'},
  english: {label: 'Можно жить на английском', get: c => num(obj(c.language).english_ok), better: 'high'},
  winter: {label: 'Зима, °C', get: c => num(obj(c.living).winter_c), better: 'high'},
  summer: {label: 'Лето, °C', get: c => num(obj(c.living).summer_c), better: 'high'},
  sun: {label: 'Солнце, часов в год', get: c => num(obj(c.living).sun_hours_year), better: 'high'},
  inet: {label: 'Интернет проводной, Мбит/с', get: c => num(obj(c.living).internet_fixed_mbps), better: 'high'},
  mob: {label: 'Интернет мобильный, Мбит/с', get: c => num(obj(c.living).internet_mobile_mbps), better: 'high'},
  rent: {label: 'Аренда в столице', get: c => num(obj(c.living).rent_capital_eur), better: 'low'},
  rent2: {label: 'Аренда во втором городе', get: c => num(obj(c.living).rent_second_city_eur), better: 'low'},
  apt: {label: 'Квартира: минимальный статус для покупки', get: c => minRank(obj(prop(c).apartment).min_status), better: 'low'},
  land: {label: 'Земля: минимальный статус для покупки', get: c => minRank(obj(prop(c).land).min_status), better: 'low'},
  m2: {label: 'Цена м² в столице', get: c => num(prop(c).price_m2_capital_eur), better: 'low'},
  squat: {label: 'Окупасы: риск', get: c => num(obj(c.squatting).risk), better: 'low'},
  health: {label: 'Медицина: оценка', get: c => num(obj(c.healthcare).score), better: 'low'},
  medcost: {label: 'Медицина: обязательный платёж в месяц', get: c => num(obj(c.healthcare).mandatory_eur_month), better: 'low'},
};

// ------------------------------------------------------------------ состояние
let cards = [], byCode = {}, meta = {};
let scen = store.get('pe.scenario', 's1') === 's2' ? 's2' : 's1';
let compare = arr(store.get('pe.compare', [])).filter(x => typeof x === 'string');
const R = Object.assign({sort: 'total', rev: false, view: 'scores', grouped: true, groups: [], statuses: [], q: ''}, obj(store.get('pe.rating', {})));
if (!METRICS[R.sort]) R.sort = 'total';
R.q = '';
let current = '';          // текущий маршрут
let pendingJ = null;       // запись журнала, которую надо показать после перехода
const docCache = {};
const full = () => cards.filter(c => !c._stub);
const hashOf = c => '#' + c.code.toLowerCase();

const saveCompare = () => { store.set('pe.compare', compare); };
const saveR = () => { const {q, ...rest} = R; store.set('pe.rating', rest); };

function loadDoc(code) {
  if (!docCache[code]) {
    docCache[code] = fetch(`docs/${encodeURIComponent(code)}.json`)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(e => { delete docCache[code]; throw e; });
  }
  return docCache[code];
}

// ------------------------------------------------------------------ рейтинг
const VIEWS = {
  scores: 'Баллы по критериям',
  money: 'Деньги, статус, сроки',
  living: 'Быт',
  home: 'Жильё, земля, медицина',
};
function columns() {
  if (R.view === 'money') return [
    {k: 'net', h: 'На руки в год', t: 'Лучший реально доступный вариант при базовом доходе', num: 1,
      cell: c => { const b = best(c); return eur(b.net_year_eur) ? `<b>${eur(b.net_year_eur)}</b><small>${eur(num(b.net_year_eur) / 12)} в мес.</small>${baseNote(c)}` : ND; }},
    {k: 'eff', h: 'Ставка', t: 'Эффективная ставка налогов и взносов', num: 1, cell: c => pct(best(c).effective_rate_pct) || ND},
    {k: 'pr', h: 'ПМЖ, лет', num: 1, cell: c => show(obj(c.pr).years)},
    {k: 'abroad', h: 'Вне страны, дн./год', t: 'Сколько дней в году в среднем можно быть вне страны на пути к ПМЖ, не теряя ВНЖ и зачёта срока', num: 1, cell: c => { const a = absOf(c); return num(a.max_abroad_days_per_year) == null ? ND : `<b>${nf.format(a.max_abroad_days_per_year)}</b>${num(a.max_single_days) != null ? `<small>подряд до ${nf.format(a.max_single_days)} дн.</small>` : ''}`; }},
    {k: 'cit', h: 'Гражд., лет', t: 'Лет до гражданства', num: 1, cell: c => show(obj(c.citizenship).years)},
    {k: null, h: 'Язык', cell: c => { const l = obj(c.language); return txt(l.name) ? `${esc(l.name)}<small>для ПМЖ: ${show(l.for_pr)}</small>` : ND; }},
    {k: 'proc', h: 'Срок', t: 'Реальный срок рассмотрения первого ВНЖ', num: 1, cell: c => (months(c) ? esc(months(c)) : ND)},
    {k: null, h: 'Ехать в РФ', cell: c => russiaPill(obj(c.apply).russia_needed)},
    {k: null, h: 'Паспорт на 5 лет', t: 'Принимают ли небиометрический 5-летний загранпаспорт', cell: c => yesNo(obj(c.apply).passport_5y_accepted, 'принимают', 'не принимают')},
  ];
  if (R.view === 'living') return [
    {k: 'winter', h: 'Зима', t: 'Средняя температура зимой, °C', num: 1, cell: c => deg(obj(c.living).winter_c)},
    {k: 'summer', h: 'Лето', t: 'Средняя температура летом, °C', num: 1, cell: c => deg(obj(c.living).summer_c)},
    {k: 'sun', h: 'Солнце, ч/год', num: 1, cell: c => (num(obj(c.living).sun_hours_year) == null ? ND : nf.format(obj(c.living).sun_hours_year))},
    {k: 'inet', h: 'Интернет', t: 'Проводной, Мбит/с', num: 1, cell: c => (num(obj(c.living).internet_fixed_mbps) == null ? ND : nf.format(obj(c.living).internet_fixed_mbps) + ' Мбит/с')},
    {k: 'mob', h: 'Мобильный', t: 'Мобильный интернет, Мбит/с', num: 1, cell: c => (num(obj(c.living).internet_mobile_mbps) == null ? ND : nf.format(obj(c.living).internet_mobile_mbps) + ' Мбит/с')},
    {k: 'rent', h: 'Аренда, столица', num: 1, cell: c => eur(obj(c.living).rent_capital_eur) || ND},
    {k: 'rent2', h: 'Аренда, 2-й город', num: 1, cell: c => eur(obj(c.living).rent_second_city_eur) || ND},
    {k: 'english', h: 'Английский', t: '1 = без местного языка никак, 5 = можно жить на английском', cell: c => dots(obj(c.language).english_ok)},
  ];
  if (R.view === 'home') return [
    {k: 'apt', h: 'Квартира: с какого статуса', t: 'Минимальный статус, с которого гражданин РФ может купить квартиру', cell: c => { const a = obj(prop(c).apartment); return a.min_status ? minPill(a.min_status) + (txt(a.min_status_note) ? `<small>${esc(txt(a.min_status_note))}</small>` : '') : ND; }},
    {k: 'land', h: 'Земля: с какого статуса', t: 'Минимальный статус, с которого гражданин РФ может купить землю', cell: c => { const a = obj(prop(c).land); return a.min_status ? minPill(a.min_status) + (txt(a.min_status_note) ? `<small>${esc(txt(a.min_status_note))}</small>` : '') : ND; }},
    {k: 'm2', h: 'м², столица', t: 'Цена квадратного метра в столице', num: 1, cell: c => eur(prop(c).price_m2_capital_eur) || ND},
    {k: 'squat', h: 'Окупасы', t: 'Риск самовольного захвата жилья: 1 — нет явления, 10 — массово, выселение годами', sc: 1, cell: c => `<span title="${esc(txt(obj(c.squatting).why) || '')}">${chip(obj(c.squatting).risk)}</span>`},
    {k: 'health', h: 'Медицина', t: 'Оценка медицины: 1 — качественно и недорого, 10 — плохо или очень дорого', sc: 1, cell: c => `<span title="${esc(txt(obj(c.healthcare).why) || '')}">${chip(obj(c.healthcare).score)}</span>`},
    {k: 'medcost', h: 'Взнос в мес.', t: 'Обязательный взнос или страховка самозанятого при базовом доходе', num: 1, cell: c => { const h = obj(c.healthcare); return eur(h.mandatory_eur_month) ? `${eur(h.mandatory_eur_month)}${txt(h.included_in_tax_calc) ? `<small>в «на руки» учтён: ${esc(txt(h.included_in_tax_calc))}</small>` : ''}` : ND; }},
  ];
  return SCORES.map(([k, label, short]) => ({k, h: short, t: label, sc: 1, cell: c => `<span title="${esc(why(c, k) || label)}">${chip(score(c, k, scen))}</span>`}));
}
const deg = v => (num(v) == null ? ND : `${num(v) > 0 ? '+' : ''}${nf1.format(num(v))} °C`);

function sortCards(list0) {
  const m = METRICS[R.sort] || METRICS.total;
  const dir = (m.better === 'high' ? -1 : 1) * (R.rev ? -1 : 1);
  return [...list0].sort((a, b) => {
    const x = m.get(a, scen), y = m.get(b, scen);
    if (x == null && y == null) return a.name.localeCompare(b.name, 'ru');
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * dir || (score(a, 'total', scen) ?? 99) - (score(b, 'total', scen) ?? 99) || a.name.localeCompare(b.name, 'ru');
  });
}
function filtered() {
  const q = R.q.trim().toLowerCase();
  return full().filter(c =>
    (!R.groups.length || R.groups.includes(c.group)) &&
    (!R.statuses.length || R.statuses.includes(c.status)) &&
    (!q || `${c.name} ${c.code}`.toLowerCase().includes(q)));
}

function renderRating() {
  const have = full().length, stubs = cards.filter(c => c._stub);
  const groupsPresent = GROUPS.filter(([g]) => full().some(c => c.group === g));
  const optg = (label, keys) => `<optgroup label="${label}">${keys.map(k => `<option value="${k}"${R.sort === k ? ' selected' : ''}>${esc(METRICS[k].label)}</option>`).join('')}</optgroup>`;
  app.innerHTML = `
  <h1 class="vh">Куда переезжать: страны по возрастанию сложности</h1>
  ${have ? `
  <section class="controls" aria-label="Настройки рейтинга">
    <div class="ctl">
      <label for="r-sort">Сортировать по</label>
      <div class="row">
        <select id="r-sort">
          ${optg('Итог', ['total'])}
          ${optg('Частные баллы', SCORES.map(s => s[0]))}
          ${optg('Деньги', ['net', 'eff'])}
          ${optg('Статус и сроки', ['pr', 'abroad', 'trip', 'cit', 'proc', 'english'])}
          ${optg('Быт', ['winter', 'summer', 'sun', 'inet', 'mob', 'rent', 'rent2'])}
          ${optg('Жильё, земля, медицина', ['apt', 'land', 'm2', 'squat', 'health', 'medcost'])}
        </select>
        <button type="button" class="btn btn-ghost" id="r-rev" aria-pressed="${R.rev}" title="Перевернуть порядок">${R.rev ? 'худшие сверху' : 'лучшие сверху'}</button>
      </div>
    </div>
    <div class="ctl ctl-view">
      <span class="ctl-l">Колонки</span>
      <div class="seg" role="group" aria-label="Набор колонок">
        ${Object.entries(VIEWS).map(([k, v]) => `<button type="button" data-view="${k}" aria-pressed="${R.view === k}">${v}</button>`).join('')}
      </div>
    </div>
    <div class="ctl">
      <span class="ctl-l">Группы</span>
      <div class="row wrapx">
        <label class="check"><input type="checkbox" id="r-grouped"${R.grouped ? ' checked' : ''}> по группам</label>
        ${groupsPresent.length > 1 ? groupsPresent.map(([g, n]) => `<button type="button" class="tag" data-fgroup="${g}" aria-pressed="${R.groups.includes(g)}">${n}</button>`).join('') : ''}
      </div>
    </div>
    <div class="ctl">
      <span class="ctl-l">Статус</span>
      <div class="row wrapx">
        ${Object.entries(STATUS).map(([k, v]) => `<button type="button" class="tag" data-fstatus="${k}" aria-pressed="${R.statuses.includes(k)}">${v[0]}</button>`).join('')}
      </div>
    </div>
    <div class="ctl ctl-q">
      <label for="r-q">Найти страну</label>
      <input type="search" id="r-q" placeholder="например, Испания" autocomplete="off">
    </div>
  </section>
  <div id="rlist"></div>` : `
  <section class="empty">
    <h2>Карточек стран пока нет</h2>
    <p>Рейтинг и сравнение появятся, когда исследователи сдадут первые карточки. Документы по странам уже можно читать ниже.</p>
  </section>`}
  ${stubs.length ? `
  <section class="stubs">
    <h2>Документ есть, карточки для рейтинга ещё нет</h2>
    <p class="muted">Эти страны не участвуют в рейтинге и сравнении, пока не сдана карточка. Заметки можно читать уже сейчас.</p>
    ${GROUPS.map(([g, n]) => {
      const a = stubs.filter(c => c.group === g).sort((x, y) => x.name.localeCompare(y.name, 'ru'));
      return a.length ? `<div class="stub-g"><span class="stub-gn">${n}</span>${a.map(c =>
        `<a class="stub" href="${hashOf(c)}"><b>${esc(c.code)}</b> ${esc(c.name)}<small>${c._doc ? 'документ и журнал' : 'только журнал'}</small></a>`).join('')}</div>` : '';
    }).join('')}
  </section>` : ''}
  ${meta.report ? `<p class="foot-note">Главный вывод и рекомендации по обоим сценариям: <a href="#report">Итоговый отчёт</a>. Какое разрешение ведёт к ПМЖ и через сколько лет: <a href="#pr">Пути к ПМЖ</a>.${meta.fc_report ? ' Что проверено по первоисточникам: <a href="#factcheck">Проверка фактов</a>.' : ''}</p>` : ''}
  ${meta.general && (meta.general.doc || meta.general.journal) ? `<p class="foot-note">Правила, общие для всех стран (визы, паспорта, консульства, санкции): <a href="#general">Общие правила ЕС и РФ</a>. ${meta.built ? `Сайт собран ${esc(meta.built)}.` : ''}</p>` : ''}`;
  if (have) renderRatingList();
}

function renderRatingList() {
  const box = $('#rlist');
  if (!box) return;
  const cols = columns();
  const rows = filtered();
  if (!rows.length) { box.innerHTML = '<p class="empty-line">Под фильтры не подходит ни одна страна. Снимите часть фильтров.</p>'; return; }
  const sections = R.grouped
    ? GROUPS.map(([g, n]) => [n, sortCards(rows.filter(c => c.group === g))]).concat([['Группа не указана', sortCards(rows.filter(c => !GROUP_NAME[c.group]))]]).filter(s => s[1].length)
    : [[null, sortCards(rows)]];
  const th = (k, h, t, cls = '') => k
    ? `<th class="${cls}${R.sort === k ? ' sorted' : ''}" ${R.sort === k ? `aria-sort="${R.rev ? 'descending' : 'ascending'}"` : ''}><button type="button" data-sort="${k}" title="${esc(t || METRICS[k].label)}: сортировать">${h}${R.sort === k ? `<span class="arr">${R.rev ? '▼' : '▲'}</span>` : ''}</button></th>`
    : `<th class="${cls}" title="${esc(t || '')}">${h}</th>`;
  let rank = 0;
  const tr = c => {
    rank++;
    const on = compare.includes(c.code);
    return `<tr class="${on ? 'picked' : ''}">
      <td class="c-cmp"><input type="checkbox" data-cmp="${c.code}" id="cmp-${c.code}"${on ? ' checked' : ''} aria-label="Добавить в сравнение: ${esc(c.name)}"></td>
      <td class="c-rank">${rank}</td>
      <th scope="row" class="c-name"><a href="${hashOf(c)}">${esc(c.name)}</a>${statusPill(c)}${c.code === 'PL' ? ' ' + HOME : ''}${fcBadge(c)}
        <small title="${esc(txt(c.status_note) || '')}">${esc(txt(obj(c.main_path).name) || txt(c.status_note) || '')}</small></th>
      <td class="c-total"><span title="${esc(why(c, 'total') || '')}">${chip(score(c, 'total', scen), 'sc-lg')}</span></td>
      ${cols.map(col => `<td class="${col.sc ? 'c-sc' : col.num ? 'c-num' : 'c-txt'}">${col.cell(c)}</td>`).join('')}
    </tr>`;
  };
  const card = (c, r) => {
    const on = compare.includes(c.code), b = best(c), l = obj(c.language);
    return `<article class="rcard${on ? ' picked' : ''}">
      <header>
        <span class="rc-rank">${r}</span>
        <div class="rc-title"><a href="${hashOf(c)}">${esc(c.name)}</a>${c.code === 'PL' ? ' ' + HOME : ''}<div>${statusPill(c)}${fcBadge(c)}</div></div>
        <div class="rc-total">${chip(score(c, 'total', scen), 'sc-lg')}<small>сложность</small></div>
      </header>
      ${txt(obj(c.main_path).name) ? `<p class="rc-path">${esc(c.main_path.name)}</p>` : ''}
      <div class="rc-scores">${SCORES.map(([k, label, short]) => `<span title="${esc(label)}">${chip(score(c, k, scen), 'sc-sm')}<small>${short}</small></span>`).join('')}</div>
      <dl class="rc-facts">
        <div><dt>На руки</dt><dd>${eur(b.net_year_eur) ? `${eur(b.net_year_eur)} в год<small>${eur(num(b.net_year_eur) / 12)} в мес., ставка ${pct(b.effective_rate_pct) || '?'}</small>` : ND}</dd></div>
        <div><dt>ПМЖ / гражданство</dt><dd>${show(obj(c.pr).years)} / ${show(obj(c.citizenship).years)} лет</dd></div>
        <div><dt>Язык</dt><dd>${txt(l.name) ? `${esc(l.name)}, для ПМЖ ${show(l.for_pr)}` : ND}</dd></div>
        <div><dt>Срок ВНЖ</dt><dd>${months(c) ? esc(months(c)) : ND}</dd></div>
        <div><dt>Ехать в РФ</dt><dd>${russiaPill(obj(c.apply).russia_needed)}</dd></div>
        <div><dt>Паспорт на 5 лет</dt><dd>${yesNo(obj(c.apply).passport_5y_accepted, 'принимают', 'не принимают')}</dd></div>
      </dl>
      <button type="button" class="btn ${on ? 'btn-on' : ''}" data-cmp="${c.code}" aria-pressed="${on}">${on ? '✓ В сравнении' : '＋ В сравнение'}</button>
    </article>`;
  };
  const head = `<thead><tr>
    <th class="c-cmp" title="Отметьте страны, чтобы сравнить"><span class="vh">Сравнить</span></th>
    <th class="c-rank">№</th><th class="c-name">Страна и статус</th>
    ${th('total', 'Сложность', 'Итоговая оценка в выбранном сценарии', 'c-total')}
    ${cols.map(col => th(col.k, col.h, col.t, col.sc ? 'c-sc' : col.num ? 'c-num' : 'c-txt')).join('')}
  </tr></thead>`;
  const ncol = 4 + cols.length;
  let html = `<div class="tw rtable-w"><table class="rtable view-${R.view}">${head}`;
  for (const [name, list0] of sections) {
    html += '<tbody>' + (name ? `<tr class="grp"><th colspan="${ncol}" scope="colgroup">${esc(name)} <span>${list0.length}</span></th></tr>` : '') + list0.map(tr).join('') + '</tbody>';
  }
  html += '</table></div><div class="rcards">';
  rank = 0;
  for (const [name, list0] of sections) {
    html += (name ? `<h2 class="grp-h">${esc(name)} <span>${list0.length}</span></h2>` : '') + list0.map(c => card(c, ++rank)).join('');
  }
  box.innerHTML = html + '</div>';
}

// ------------------------------------------------------------------ страница страны
function scoreTable(c) {
  return `<div class="tw"><table class="stable">
    <thead><tr><th>Критерий</th><th class="${scen === 's1' ? 'act' : ''}">есть ВНЖ ЕС</th><th class="${scen === 's2' ? 'act' : ''}">нет ВНЖ ЕС</th><th>Почему</th></tr></thead>
    <tbody>
    ${SCORES.map(([k, label]) => {
      const o = obj(obj(c.scores)[k]);
      const cells = RU_KEYS.has(k)
        ? `<td colspan="2" class="mid">${chip(score(c, k, scen))}</td>`
        : `<td class="${scen === 's1' ? 'act' : ''}">${chip(o.s1)}</td><td class="${scen === 's2' ? 'act' : ''}">${chip(o.s2)}</td>`;
      return `<tr><th scope="row">${label}</th>${cells}<td class="why">${show(o.why)}</td></tr>`;
    }).join('')}
    <tr class="tot"><th scope="row">Итог (суждение, не среднее)</th>
      <td class="${scen === 's1' ? 'act' : ''}">${chip(obj(obj(c.scores).total).s1, 'sc-lg')}</td>
      <td class="${scen === 's2' ? 'act' : ''}">${chip(obj(obj(c.scores).total).s2, 'sc-lg')}</td>
      <td class="why">${show(why(c, 'total'))}</td></tr>
    </tbody></table></div>`;
}
function ruPanel(c, key, title) {
  const o = obj(obj(c.scores)[key]);
  return `<div class="panel"><div class="panel-h">${chip(o.score, 'sc-lg')}<h3>${title}</h3></div>
    <p>${show(o.why)}</p>${arr(o.facts).length ? list(o.facts, 'ul', 'facts') : ''}</div>`;
}
function taxBlock(c) {
  const t = obj(c.taxes), b = obj(t.best_realistic), vs = arr(t.variants).filter(v => v && typeof v === 'object');
  const row = (v, isBest) => {
    const net = num(v.net_year_eur), er = num(v.effective_rate_pct), share = net == null ? null : Math.max(0, Math.min(100, er != null ? 100 - er : net / ((recalced(c) ? BASE : BASE * 0.9) / 100)));
    return `<tr class="${isBest ? 'best-row' : ''}">
      <th scope="row">${show(v.name)}${isBest ? ' <span class="base">реально доступен</span>' : ''}${v.available_at_100k === false ? ' ' + pill('недоступен при 100 000 €', 'bad') : ''}${txt(v.note) ? `<small>${esc(v.note)}</small>` : ''}${txt(v.threshold_note) ? `<small>Порог: ${esc(v.threshold_note)}</small>` : ''}</th>
      <td class="c-num"><b>${eur(net) || ND}</b></td>
      <td class="c-num">${net == null ? ND : eur(net / 12)}</td>
      <td class="c-num">${pct(v.effective_rate_pct) || ND}</td>
      <td class="bar-c">${share == null ? '' : `<div class="bar" role="img" aria-label="На руки остаётся ${nf.format(share)} % дохода"><i style="width:${share.toFixed(1)}%"></i></div><small>${nf.format(share)} % на руки</small>`}</td>
    </tr>`;
  };
  const same = v => txt(v.name) && txt(v.name) === txt(b.name);
  const rows = vs.map(v => row(v, same(v)));
  if (txt(b.name) && !vs.some(same)) rows.unshift(row(b, true));
  return `${rows.length ? `<div class="tw"><table class="ttable">
    <thead><tr><th>Вариант</th><th class="c-num">На руки в год</th><th class="c-num">В месяц</th><th class="c-num">Эфф. ставка</th><th>Доля дохода</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>` : `<p>${ND}</p>`}
    <p class="muted">${txt(t.rates_year) ? `Ставки ${esc(t.rates_year)} года. ` : ''}${txt(t.note) ? esc(t.note) : ''}</p>`;
}
function permitsBlock(c) {
  const ps = arr(c.permits).filter(p => p && typeof p === 'object');
  if (!ps.length) return `<p>${ND}</p>`;
  return `<div class="permits">${ps.map(p => `<article class="permit">
    <header><h3>${show(p.name)}</h3><span class="fits">подходит: ${fitsPill(p.fits)}</span></header>
    ${txt(p.requirements) ? `<p>${esc(p.requirements)}</p>` : ''}
    <dl class="kv">
      <div><dt>Первый срок</dt><dd>${show(p.first_term)}</dd></div>
      <div><dt>Срок по закону</dt><dd>${show(p.processing_law)}</dd></div>
      <div><dt>Реальный срок</dt><dd>${show(p.processing_real)}</dd></div>
      <div><dt>Ведёт к ПМЖ</dt><dd>${yesNo(p.leads_to_pr)}</dd></div>
      <div><dt>Доход из-за рубежа</dt><dd>${yesNo(p.foreign_client_ok, 'допустим', 'не допустим')}</dd></div>
    </dl></article>`).join('')}</div>`;
}
function nonEuBlock(c) {
  const n = obj(c.non_eu_client); if (!txt(n.summary) && !txt(n.vat) && !txt(n.permit)) return '';
  const rows = [['Нормы о заказчиках (тесты самостоятельности)', n.client_norms], ['Условия ВНЖ', n.permit], ['НДС', n.vat], ['Налоги', n.tax], ['Получение денег', n.money]]
    .filter(([, v]) => txt(v)).map(([k, v]) => [k, esc(txt(v))]);
  return `<div class="panel absb"><h3>Если заказчики вне ЕС (например, в США)</h3>
    ${txt(n.summary) ? `<p>${esc(txt(n.summary))}</p>` : ''}${rows.length ? kv(rows) : ''}</div>`;
}
function absBlock(c) {
  const a = absOf(c); if (!txt(a.binding) && !a.pr && !a.temp) return '';
  const quote = x => (txt(x.quote_ru) ? `<details><summary>цитата</summary><q>${esc(txt(x.quote_ru))}</q>${txt(x.quote_orig) ? `<q class="orig">${esc(txt(x.quote_orig))}</q>` : ''}</details>` : '');
  const row = (stage, x0) => { const x = typeof x0 === 'string' ? {rule: x0} : obj(x0); if (!txt(x.rule)) return '';
    const extra = [['Последствие', x.consequence], ['Требование присутствия', x.min_presence], ['Суммарный лимит', x.max_total], ['Уважительные причины', x.excused], ['При превышении', x.if_exceeded]]
      .filter(([, v]) => txt(v)).map(([k, v]) => `<small>${k}: ${esc(txt(v))}</small>`).join('');
    return `<tr><th scope="row">${stage}</th><td>${esc(txt(x.rule))}${extra}</td>
      <td class="fc-src">${txt(x.article) ? esc(txt(x.article)) + ' ' : ''}${safeUrl(x.source_url) ? srcLink(x.source_url, 'источник') : ''}${txt(x.source_date) ? `<small>${esc(txt(x.source_date))}</small>` : ''}${quote(x)}</td>
      <td>${x.verdict ? verdictPill(x.verdict) : (typeof x0 === 'string' ? '' : pill('ещё не проверено', 'mute'))}</td></tr>`; };
  const temps = Array.isArray(a.temp) ? a.temp : (a.temp ? [a.temp] : []);
  const rows = [...temps.map(t => row(`Временный ВНЖ${txt(obj(t).permit) ? `<small>${esc(txt(obj(t).permit))}</small>` : ''}`, t)),
    row(`Зачёт срока для ПМЖ${txt(obj(a.pr).status_name) ? `<small>${esc(txt(obj(a.pr).status_name))}</small>` : ''}`, a.pr),
    obj(a.eu_ltr).available === false || /совпадает/i.test(txt(obj(a.eu_ltr).rule) || '') ? '' : row('Статус резидента ЕС', a.eu_ltr),
    row('После получения ПМЖ', a.after_pr)].join('');
  return `<div class="panel absb"><h3>Сколько можно отсутствовать на пути к ПМЖ</h3>
    <div class="mini">
      <div><span>Вне страны в год, в среднем</span><b>${num(a.max_abroad_days_per_year) == null ? ND : nf.format(a.max_abroad_days_per_year) + ' дн.'}</b></div>
      <div><span>Самый длинный выезд подряд</span><b>${num(a.max_single_days) == null ? ND : nf.format(a.max_single_days) + ' дн.'}</b></div>
    </div>
    ${txt(a.binding) ? `<p><b>Самое жёсткое правило:</b> ${esc(txt(a.binding))}</p>` : ''}
    ${rows ? `<div class="tw"><table class="fct abst"><thead><tr><th>Этап</th><th>Правило</th><th>Норма и источник</th><th>Проверка</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
    ${txt(a.citizenship) ? `<p class="muted">Для гражданства: ${esc(txt(a.citizenship))}</p>` : ''}
    ${arr(a.practice).length ? `<p class="muted">Как проверяют на деле: ${arr(a.practice).map(x => esc(txt(obj(x).text) || txt(x) || '')).filter(Boolean).join(' · ')}</p>` : ''}
    ${a.verified_at ? '' : '<p class="muted">Собрано, проверка по текстам законов ещё идёт.</p>'}</div>`;
}
function priceBlock(c) {
  const p = priceOf(c); if (!Object.keys(p).length) return '';
  const ci = obj(p.cities);
  const line = (label, x0, unit) => { const x = obj(x0); if (num(x.estimate) == null && num(x.numbeo) == null) return '';
    const gap = num(x.numbeo_gap_pct);
    return `<tr><th scope="row">${label}</th><td class="num"><b>${eur(x.estimate) || ND}</b>${unit}${Array.isArray(x.range) && x.range.length === 2 && num(x.range[0]) != null ? `<small>${nf.format(x.range[0])}–${nf.format(x.range[1])} €</small>` : ''}</td>
      <td class="num">${eur(x.numbeo) || ND}${gap == null ? '' : `<small>${gap > 0 ? '+' : ''}${nf.format(gap)} % к оценке</small>`}</td>
      <td>${txt(x.confidence) ? pill({high: 'высокая', medium: 'средняя', low: 'низкая'}[x.confidence] || x.confidence, {high: 'good', medium: 'warn', low: 'bad'}[x.confidence] || 'mute') : ''}</td>
      <td>${txt(x.basis) ? esc(txt(x.basis)) : ''}${txt(x.kind) ? `<small>${esc(txt(x.kind))}</small>` : ''}${arr(x.sources).length ? `<small>${arr(x.sources).map(s0 => { const s = obj(s0); return (safeUrl(s.url) ? srcLink(s.url, txt(s.name) || txt(s.type)) : esc(txt(s.name) || txt(s.type) || '')) + (num(s.value_eur) != null ? ` ${nf.format(s.value_eur)} €` : '') + (txt(s.data_date) ? ` (${esc(txt(s.data_date))})` : ''); }).join(' · ')}</small>` : ''}</td></tr>`; };
  const r = obj(p.rent), b = obj(p.buy_m2), cap = txt(ci.capital) || 'столица', sec = txt(ci.second) || 'второй город';
  const rows = [line(`Аренда: ${esc(cap)}, вне центра`, r.capital_outside, ' в мес.'), line(`Аренда: ${esc(cap)}, центр`, r.capital_center, ' в мес.'),
    line(`Аренда: ${esc(sec)}, вне центра`, r.second_outside, ' в мес.'), line(`Аренда: ${esc(sec)}, центр`, r.second_center, ' в мес.'),
    line(`Покупка, м²: ${esc(cap)}`, b.capital, ''), line(`Покупка, м²: ${esc(cap)}, центр`, b.capital_center, ''), line(`Покупка, м²: ${esc(sec)}`, b.second, '')].join('');
  if (!rows) return '';
  return `<div class="panel absb"><h3>Цены жилья: несколько источников</h3>
    <p class="muted">Квартира с одной спальней, долгий срок, без коммунальных. Рабочая оценка опирается на порталы объявлений и статистику; Numbeo показан для сравнения.${txt(p.checked_at) ? ` Собрано ${esc(dateRu(p.checked_at))}.` : ''}${txt(p.verified_at) ? ` Источники перепроверены ${esc(dateRu(p.verified_at))}.` : ' Перепроверка источников идёт.'}</p>
    <div class="tw"><table class="fct abst"><thead><tr><th>Что</th><th>Рабочая оценка</th><th>Numbeo</th><th>Уверенность</th><th>На чём основано</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${num(r.utilities_month_eur) != null ? `<p class="muted">Коммунальные: около ${eur(r.utilities_month_eur)} в месяц.</p>` : ''}
    ${txt(p.diff) ? `<p class="muted">Что изменилось: ${esc(txt(p.diff))}</p>` : ''}</div>`;
}
function homeBlock(c) {
  if (!c.healthcare && !c.squatting && !c.property) return '<p class="muted">Эти темы по стране ещё собираются: медицина, окупасы, покупка квартиры и земли.</p>';
  const h = obj(c.healthcare), s = obj(c.squatting), p = prop(c), ap = obj(p.apartment), la = obj(p.land);
  const cell = x0 => { const x = obj(x0); return `<td>${allowPill(x.allowed)}${txt(x.how) ? `<div>${esc(txt(x.how))}</div>` : ''}${safeUrl(x.source_url) ? `<small>${srcLink(x.source_url, 'источник')}${txt(x.source_date) ? ', ' + esc(txt(x.source_date)) : ''}${txt(x.source_level) && x.source_level !== 'primary' ? ' · не первоисточник' : ''}</small>` : '<small>источник не указан</small>'}${txt(x.quote_ru) ? `<details><summary>цитата</summary><q>${esc(txt(x.quote_ru))}</q></details>` : ''}</td>`; };
  const says = vs => { const a = arr(vs).filter(v => v && typeof v === 'object'); return a.length ? `<ul class="facts">${a.map(v => `<li>${esc(txt(v.text) || '')}${safeUrl(v.url) ? ` <small>${srcLink(v.url, txt(v.source) || 'источник')}${txt(v.date) ? ', ' + esc(txt(v.date)) : ''}</small>` : txt(v.source) ? ` <small>${esc(txt(v.source))}</small>` : ''}</li>`).join('')}</ul>` : ''; };
  return `
    <div class="mini">
      <div><span>Квартира: с какого статуса</span><b>${minPill(ap.min_status)}</b></div>
      <div><span>Земля: с какого статуса</span><b>${minPill(la.min_status)}</b></div>
      <div><span>Окупасы: риск</span><b>${chip(s.risk)}</b></div>
      <div><span>Медицина: оценка</span><b>${chip(h.score)}</b></div>
      <div><span>Взнос на медицину</span><b>${eur(h.mandatory_eur_month) ? eur(h.mandatory_eur_month) + ' в мес.' : ND}</b></div>
      <div><span>м² в столице</span><b>${eur(p.price_m2_capital_eur) || ND}</b></div>
    </div>
    <h3>Может ли гражданин РФ купить</h3>
    <div class="tw"><table class="fct buy"><thead><tr><th></th><th>без ВНЖ</th><th>с временным ВНЖ</th><th>с ПМЖ</th></tr></thead><tbody>
      <tr><th scope="row">Квартира</th>${cell(ap.no_permit)}${cell(ap.temp_permit)}${cell(ap.pr)}</tr>
      <tr><th scope="row">Земля</th>${cell(la.no_permit)}${cell(la.temp_permit)}${cell(la.pr)}</tr>
    </tbody></table></div>
    ${kv([['Квартира: оговорки', show(ap.min_status_note)], ['Земля: оговорки', show(la.min_status_note)], ['Участок под дом', show(la.building_plot)], ['Сельхозземля', show(la.agricultural)], ['Лес', show(la.forest)], ['Приграничные и прибрежные зоны', show(la.border_coastal)],
      ['Взаимность с Россией', show(p.reciprocity)], ['Ограничения для граждан РФ', show(p.ru_restrictions)], ['Через местную компанию', show(p.via_company)], ['Даёт ли покупка ВНЖ', show(p.gives_residence)],
      ['Расходы на сделку', txt(p.purchase_costs_pct) ? esc(txt(p.purchase_costs_pct)) + ' % цены' : ND], ['Ежегодный налог', show(p.annual_tax)], ['Ипотека иностранцу', show(p.mortgage)],
      ['Цена м²', eur(p.price_m2_capital_eur) ? `столица ${eur(p.price_m2_capital_eur)}${eur(p.price_m2_second_city_eur) ? ', второй город ' + eur(p.price_m2_second_city_eur) : ''}${txt(p.price_year) ? ' (' + esc(txt(p.price_year)) + ')' : ''}` : ND]])}
    <div class="duo">
      <div class="panel"><h3>${chip(s.risk)} Окупасы: самовольный захват жилья</h3>
        ${kv([['Есть ли явление', txt(s.exists) ? pill(txt(s.exists), kindOf(s.exists, ['нет'], ['редко'], ['да'])) : ND], ['Коротко', show(s.summary)], ['Масштаб', show(s.scale)], ['Закон', show(s.law)], ['Выселение полицией без суда', show(s.police_without_court)], ['Выселение через суд, месяцев', show(s.court_eviction_months)], ['Почему такая оценка', show(s.why)]])}${says(s.voices)}</div>
      <div class="panel"><h3>${chip(h.score)} Медицина</h3>
        ${kv([['Система', show(h.system)], ['Что получает держатель ВНЖ', show(h.access)], ['Обязательный платёж', eur(h.mandatory_eur_month) ? `${eur(h.mandatory_eur_month)} в мес.${txt(h.mandatory_note) ? `<small>${esc(txt(h.mandatory_note))}</small>` : ''}` : show(h.mandatory_note)], ['Учтён в «на руки»', show(h.included_in_tax_calc)],
          ['Частная страховка', txt(h.private_insurance_eur_month) ? esc(txt(h.private_insurance_eur_month)) + ' € в мес.' : ND], ['Платный приём', eur(h.gp_visit_eur) ? `терапевт ${eur(h.gp_visit_eur)}${eur(h.specialist_visit_eur) ? ', специалист ' + eur(h.specialist_visit_eur) : ''}` : ND],
          ['Продолжительность жизни', num(h.life_expectancy) == null ? ND : esc(nf1.format(h.life_expectancy)) + ' лет'], ['Врачей на 1 000 жителей', num(h.doctors_per_1000) == null ? ND : esc(nf1.format(h.doctors_per_1000))], ['Индекс Numbeo (опрос пользователей)', num(h.numbeo_index) == null ? ND : esc(nf1.format(h.numbeo_index))], ['Очереди', show(h.waiting)], ['Почему такая оценка', show(h.why)]])}${says(h.voices)}</div>
    </div>`;
}

function voicesBlock(c) {
  const vs = arr(c.voices).filter(v => v && typeof v === 'object');
  if (!vs.length) return `<p>${ND}</p>`;
  const cnt = k => vs.filter(v => (TONE[v.tone] ? v.tone : 'neutral') === k).length;
  return `<div class="row wrapx vfilter" role="group" aria-label="Тон отзывов">
      <button type="button" class="tag" data-tone="all" aria-pressed="true">все ${vs.length}</button>
      ${Object.entries(TONE).map(([k, v]) => cnt(k) ? `<button type="button" class="tag" data-tone="${k}" aria-pressed="false">${v[0]} ${cnt(k)}</button>` : '').join('')}
    </div>
    <div class="voices">${vs.map(v => {
      const tone = TONE[v.tone] ? v.tone : 'neutral', u = safeUrl(v.url);
      return `<blockquote class="voice tone-${tone}" data-tone="${tone}">
        <p>${show(v.text)}</p>
        <footer>${pill(TONE[tone][0], TONE[tone][1])} <span>${show(v.source)}${txt(v.date) ? ', ' + esc(v.date) : ''}</span>
          ${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">источник ↗</a>` : ''}</footer>
      </blockquote>`;
    }).join('')}</div>`;
}
const kv = pairs => `<dl class="kv">${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const cmpBtn = c => { const on = compare.includes(c.code); return `<button type="button" class="btn ${on ? 'btn-on' : 'btn-main'}" data-cmp="${c.code}" aria-pressed="${on}">${on ? '✓ В сравнении' : '＋ В сравнение'}</button>`; };

function docBlocks(code, openDoc) {
  return `<section id="s-doc" class="docs">
    <details id="d-doc"${openDoc ? ' open' : ''}><summary><h2>Полный документ</h2><span class="muted" id="d-doc-info">загружаю…</span></summary><div class="doc" id="doc-body"></div></details>
    <details id="d-journal"><summary><h2>Журнал источников</h2><span class="muted" id="d-journal-info">загружаю…</span></summary><div class="doc journal" id="journal-body"></div></details>
  </section>`;
}
function fillDocs(code) {
  loadDoc(code).then(d => {
    if (current !== code) return;
    const body = $('#doc-body'), jb = $('#journal-body'), fb = $('#fc-body');
    if (fb) fb.innerHTML = fcBlock(d.fc);
    if (!body) return;
    if (d.doc_html) {
      const toc = arr(d.doc_toc);
      body.innerHTML = (toc.length ? `<nav class="toc" aria-label="Разделы документа">${toc.map((t, i) => `<button type="button" data-sec="${i}">${esc(t)}</button>`).join('')}</nav>` : '') + d.doc_html;
      $('#d-doc-info').textContent = `${toc.length} ${plural(toc.length, 'раздел', 'раздела', 'разделов')}${d.doc_updated ? ', файл от ' + dateRu(d.doc_updated) : ''}`;
    } else { body.innerHTML = '<p class="muted">Основной документ по этой стране ещё не написан.</p>'; $('#d-doc-info').textContent = 'ещё не написан'; }
    if (!jb) { /* страница без журнала */ } else if (d.journal_html) {
      jb.innerHTML = d.journal_html;
      $('#d-journal-info').textContent = `${d.journal_entries} ${plural(d.journal_entries, 'запись', 'записи', 'записей')}${d.journal_updated ? ', файл от ' + dateRu(d.journal_updated) : ''}`;
    } else { jb.innerHTML = '<p class="muted">Журнала пока нет.</p>'; $('#d-journal-info').textContent = 'пока нет'; }
    if (pendingJ && pendingJ.code === code) { const j = pendingJ.j; pendingJ = null; showInJournal(j); }
  }).catch(() => {
    if (current !== code) return;
    for (const id of ['#d-doc-info', '#d-journal-info']) { const el = $(id); if (el) el.textContent = 'нет файла'; }
    const fb = $('#fc-body'); if (fb) fb.innerHTML = fcBlock(null);
    const body = $('#doc-body'); if (body) body.innerHTML = '<p class="muted">Документ по этой стране ещё не собран. Он появится после следующей сборки сайта.</p>';
    const jb = $('#journal-body'); if (jb) jb.innerHTML = '<p class="muted">Журнала пока нет.</p>';
  });
}


function renderCountry(c) {
  const eyebrow = `${esc(c.code)} · ${esc(GROUP_NAME[c.group] || 'группа не указана')}${txt(c.updated) ? ' · обновлено ' + esc(dateRu(c.updated)) : ''}`;
  if (c._stub) {
    app.innerHTML = `<a class="back" href="#rating">← Рейтинг</a>
      <header class="c-head"><div><p class="eyebrow">${eyebrow}</p><h1>${esc(c.name)}</h1></div></header>
      <p class="notice">Карточка этой страны для рейтинга ещё не сдана, поэтому баллов и сравнения нет. Ниже ${c._doc ? 'полный документ исследователя и журнал источников' : 'журнал источников: основной документ ещё пишется'}.</p>
      ${docBlocks(c.code, true)}`;
    if (!c._doc) { const j = $('#d-journal'); if (j) j.open = true; }
    fillDocs(c.code);
    return;
  }
  const b = best(c), l = obj(c.language), p = obj(c.pr), ci = obj(c.citizenship), a = obj(c.apply), pr = obj(c.processing), lv = obj(c.living), mp = obj(c.main_path), t = obj(obj(c.scores).total);
  const secs = [
    ['s-scores', 'Оценки'], ['s-ru', 'Паспорт РФ'], ['s-steps', 'Шаги'], ['s-permits', 'Пути к ВНЖ'], ['s-apply', 'Подача и РФ'],
    ['s-tax', 'Налоги'], ['s-pr', 'ПМЖ и гражданство'], ['s-lang', 'Язык'], ['s-time', 'Сроки'], ['s-living', 'Быт'], ['s-home', 'Жильё и медицина'],
    ['s-voices', 'Эмигранты'], ['s-unknown', 'Невыясненное'], ['s-fc', 'Проверка фактов'], ['s-doc', 'Документ и журнал'],
  ];
  const steps = (key, s, title) => `<div class="steps${scen === s ? ' act' : ''}"><h3>${title}${scen === s ? ' <span class="base">выбран</span>' : ''}</h3>${list(c[key], 'ol', 'steplist')}</div>`;
  app.innerHTML = `
  <a class="back" href="#rating">← Рейтинг</a>
  <header class="c-head">
    <div>
      <p class="eyebrow">${eyebrow}${c.telegram_pass === false ? ' · чаты Telegram ещё не пройдены' : ''}</p>
      <h1>${esc(c.name)}${c.code === 'PL' ? ' ' + HOME : ''}</h1>
      <p class="status-line">${statusPill(c)}${fcBadge(c)} ${txt(c.status_note) ? esc(c.status_note) : ''}</p>
    </div>
    <div class="c-actions">${cmpBtn(c)}</div>
  </header>
  <p class="verdict">${show(c.verdict)}</p>
  <section class="tiles" aria-label="Главное">
    <div class="tile tile-total">
      <span class="tile-l">Сложность переезда</span>
      <div class="twin">
        <div class="${scen === 's1' ? 'act' : ''}">${chip(t.s1, 'sc-xl')}<small>есть ВНЖ ЕС</small></div>
        <div class="${scen === 's2' ? 'act' : ''}">${chip(t.s2, 'sc-xl')}<small>нет ВНЖ ЕС</small></div>
      </div>
      <p>${show(t.why)}</p>
    </div>
    <div class="tile">
      <span class="tile-l">На руки со ${BASE_TXT} в год</span>
      <b class="big">${eur(b.net_year_eur) || ND}</b>
      <p>${eur(b.net_year_eur) ? `${eur(num(b.net_year_eur) / 12)} в месяц, эффективная ставка ${pct(b.effective_rate_pct) || 'не посчитана'}` : ''}</p>${baseNote(c)}
      <p class="muted">${show(b.name)}</p>
    </div>
    <div class="tile">
      <span class="tile-l">ПМЖ и гражданство</span>
      <b class="big">${num(p.years) == null ? ND : `${nf1.format(p.years)} ${plural(p.years, 'год', 'года', 'лет')}`}</b>
      <p>до ПМЖ; до гражданства ${num(ci.years) == null ? ND : `${nf1.format(ci.years)} ${plural(ci.years, 'год', 'года', 'лет')}`}</p>
      <p class="muted">Польские годы в стаж: ${show(p.poland_years_count)}</p>
    </div>
    <div class="tile">
      <span class="tile-l">Язык</span>
      <b class="big">${show(l.name)}</b>
      <p>для ВНЖ: ${show(l.for_permit)}; для ПМЖ: ${show(l.for_pr)}; для гражданства: ${show(l.for_citizenship)}</p>
      <p class="muted">На английском: ${dots(l.english_ok)}</p>
    </div>
    <div class="tile">
      <span class="tile-l">Срок рассмотрения, реально</span>
      <b class="big">${months(c) ? esc(months(c)) : ND}</b>
      <p class="muted">По закону: ${show(pr.law)}</p>
    </div>
    <div class="tile">
      <span class="tile-l">Поездка в Россию</span>
      <b class="big">${russiaPill(a.russia_needed)}</b>
      <p>Паспорт на 5 лет: ${yesNo(a.passport_5y_accepted, 'принимают', 'не принимают')}</p>
    </div>
  </section>
  <section class="duo">
    <div class="panel"><h3>Главный путь: ${show(mp.name)}</h3><p>${show(mp.summary)}</p></div>
    <div class="panel panel-stop"><h3>Стоп-факторы</h3>${list(c.stop_factors, 'ul', 'stops')}</div>
  </section>
  <nav class="subnav" aria-label="Разделы страницы">${secs.map(([id, n]) => `<button type="button" data-goto="${id}">${n}</button>`).join('')}</nav>

  <section id="s-scores"><h2>Оценка сложности по критериям</h2>${scoreTable(c)}</section>
  <section id="s-ru"><h2>Отношение к держателям паспорта РФ</h2>
    <div class="duo">${ruPanel(c, 'people_ru', 'Жители страны')}${ruPanel(c, 'state_ru', 'Власти: закон и практика')}</div>
    ${kv([['К мигрантам в целом', show(lv.attitude_migrants)], ['К россиянам', show(lv.attitude_russians)], ['Банки', show(lv.banks)]])}
  </section>
  <section id="s-steps"><h2>Процесс легализации по шагам</h2>
    <div class="duo">${scen === 's2' ? steps('scenario2_steps', 's2', 'Сценарий 2: нет ВНЖ в ЕС') + steps('scenario1_steps', 's1', 'Сценарий 1: есть ВНЖ страны ЕС')
      : steps('scenario1_steps', 's1', 'Сценарий 1: есть ВНЖ страны ЕС') + steps('scenario2_steps', 's2', 'Сценарий 2: нет ВНЖ в ЕС')}</div>
  </section>
  <section id="s-permits"><h2>Пути к ВНЖ</h2>${permitsBlock(c)}</section>
  <section id="s-apply"><h2>Где подавать и нужна ли поездка в Россию</h2>
    ${kv([
      ['В консульстве в стране проживания, с картой ВНЖ (проверено для Варшавы)', show(a.warsaw_with_card)],
      ['Там же, пока заявление на ВНЖ рассматривается (штамп, карты нет)', show(a.warsaw_with_stamp)],
      ['Внутри страны, въехав по ВНЖ другой страны Шенгена', show(a.in_country)],
      ['Без ВНЖ в ЕС: откуда подаваться', show(a.third_countries)],
      ['Нужно ли ехать в Россию', `${russiaPill(a.russia_needed)}${txt(a.russia_note) ? ' ' + esc(a.russia_note) : ''}`],
      ['Паспорт РФ на 5 лет (без чипа)', yesNo(a.passport_5y_accepted, 'принимают', 'не принимают')],
    ])}
  </section>
  <section id="s-tax"><h2>Налоги со ${BASE_TXT} в год</h2>${recalced(c) ? '' : `<p class="muted">Суммы в этом разделе ещё не пересчитаны на ${BASE_TXT}: пересчёт идёт.</p>`}${taxBlock(c)}${nonEuBlock(c)}</section>
  <section id="s-pr"><h2>ПМЖ и гражданство</h2>
    <div class="duo">
      <div class="panel"><h3>ПМЖ</h3>${kv([['Лет до ПМЖ', show(p.years)], ['Годы в другой стране ЕС засчитываются', txt(p.poland_years_count) ? pill(p.poland_years_count, kindOf(p.poland_years_count, ['да'], ['частично'], ['нет'])) : ND], ['Язык', show(p.language)]])}${txt(p.note) ? `<p>${esc(p.note)}</p>` : ''}</div>
      <div class="panel"><h3>Гражданство</h3>${kv([['Лет до гражданства', show(ci.years)], ['Язык', show(ci.language)], ['Отказ от гражданства РФ', txt(ci.renounce_ru) ? pill(ci.renounce_ru, kindOf(ci.renounce_ru, ['нет'], ['формально'], ['да'])) : ND]])}${txt(ci.note) ? `<p>${esc(ci.note)}</p>` : ''}</div>
    </div>
    ${absBlock(c)}
  </section>
  <section id="s-lang"><h2>Язык</h2>
    ${kv([['Какой язык учить', show(l.name)], ['Для первого ВНЖ', show(l.for_permit)], ['Для ПМЖ', show(l.for_pr)], ['Для гражданства', show(l.for_citizenship)],
      ['Можно ли жить на английском', `${dots(l.english_ok)}${txt(l.english_note) ? `<small>${esc(l.english_note)}</small>` : ''}`], ['Русскоязычное сообщество', show(l.russian_community)]])}
  </section>
  <section id="s-time"><h2>Сроки и очереди</h2>
    ${kv([['По закону', show(pr.law)], ['Реально', show(pr.real)], ['Реально, месяцев', months(c) ? esc(months(c)) : ND]])}
  </section>
  <section id="s-living"><h2>Быт</h2>
    <div class="mini">
      <div><span>Зима</span><b>${deg(lv.winter_c)}</b></div>
      <div><span>Лето</span><b>${deg(lv.summer_c)}</b></div>
      <div><span>Солнце</span><b>${num(lv.sun_hours_year) == null ? ND : nf.format(lv.sun_hours_year) + ' ч в год'}</b></div>
      <div><span>Интернет проводной</span><b>${num(lv.internet_fixed_mbps) == null ? ND : nf.format(lv.internet_fixed_mbps) + ' Мбит/с'}</b></div>
      <div><span>Интернет мобильный</span><b>${num(lv.internet_mobile_mbps) == null ? ND : nf.format(lv.internet_mobile_mbps) + ' Мбит/с'}</b></div>
      <div><span>Аренда, столица</span><b>${eur(lv.rent_capital_eur) ? eur(lv.rent_capital_eur) + ' в мес.' : ND}</b></div>
      <div><span>Аренда, второй город</span><b>${eur(lv.rent_second_city_eur) ? eur(lv.rent_second_city_eur) + ' в мес.' : ND}</b></div>
    </div>
    ${txt(lv.rent_note) ? `<p class="muted">Аренда: ${esc(txt(lv.rent_note))}</p>` : ''}
    ${priceBlock(c)}
    ${kv([['Интернет: подробности', show(lv.internet_note)], ['Темп сервисов и чиновников', show(lv.pace)], ['Отношение к мигрантам', show(lv.attitude_migrants)], ['Отношение к россиянам', show(lv.attitude_russians)], ['Банки', show(lv.banks)]])}
  </section>
  <section id="s-home"><h2>Покупка квартиры и земли, окупасы, медицина</h2>${homeBlock(c)}</section>
  <section id="s-voices"><h2>Что пишут эмигранты</h2>
    <div class="duo duo-wide">
      <div>${voicesBlock(c)}</div>
      <div class="panel panel-stop"><h3>Главные жалобы</h3>${list(c.complaints, 'ol', 'complaints')}</div>
    </div>
  </section>
  <section id="s-unknown"><h2>Что не удалось выяснить</h2>${list(c.unknowns, 'ul', 'unknowns')}</section>
  <section id="s-fc"><h2>Проверка фактов</h2><div id="fc-body"><p class="muted">загружаю…</p></div></section>
  ${docBlocks(c.code, false)}`;
  fillDocs(c.code);
}

// ------------------------------------------------------------------ общие правила
function renderGeneral() {
  app.innerHTML = `<a class="back" href="#rating">← Рейтинг</a>
    <header class="c-head"><div><p class="eyebrow">Для всех стран</p><h1>Общие правила ЕС и РФ</h1>
    <p class="status-line">Визы и консульства, паспорта, статус в стране ЕС и поездки по Шенгену, санкции. На эти записи ссылаются документы стран пометками [ОБЩ-J…] и [00 J…].</p></div></header>
    ${docBlocks('00', true)}`;
  fillDocs('00');
}

// ------------------------------------------------------------------ итоговый отчёт
function renderReport() {
  app.innerHTML = `<a class="back" href="#rating">← Рейтинг</a>
    <header class="c-head"><div><p class="eyebrow">Сводка по всем странам</p><h1>Итоговый отчёт</h1>
    <p class="status-line">Главный вывод, общий рейтинг по двум сценариям, рейтинги по отдельным критериям, сквозные темы, список невыясненного и оценка качества данных.${meta.fc_report ? ' Отдельно: <a href="#factcheck">отчёт о проверке фактов</a>.' : meta.fc_done ? ` Проверка фактов идёт: готово ${esc(meta.fc_done)} ${plural(meta.fc_done, 'страна', 'страны', 'стран')}; отчёт будет пересобран по её итогам.` : ''}</p></div></header>
    <section id="s-doc" class="docs"><details id="d-doc" open><summary><h2>Отчёт</h2><span class="muted" id="d-doc-info">загружаю…</span></summary><div class="doc" id="doc-body"></div></details></section>`;
  fillDocs('RP');
}

// ------------------------------------------------------------------ пути к ПМЖ
const COUNTS = {yes: ['да', 'good'], half: ['наполовину', 'warn'], no: ['нет', 'bad'], unclear: ['не ясно', 'mute']};
const monthRu = s => { const m = /^(\d{4})-(\d\d)/.exec(txt(s) || ''); return m ? `${m[2]}.${m[1]}` : txt(s); };
const ymRu = s => String(s).replace(/(\d{4})-(\d\d)(?!\d)/g, '$2.$1');
const earlyHtml = s => { const t = txt(s) || '', m = /^(\d{4})-(\d\d)(?:-\d\d)?\s*(.*)$/s.exec(t);
  if (!m) return `<small>${esc(ymRu(t))}</small>`;
  const rest = m[3].replace(/^\((.*)\)$/s, '$1');
  return `<b>${m[2]}.${m[1]}</b>${rest ? `<small>${esc(ymRu(rest))}</small>` : ''}`; };
function renderPR() {
  const rows = full().map(c => {
    const f = obj(obj(c._fc).pr), p = obj(c.pr), ci = obj(c.citizenship);
    const checked = !!(c._fc && c._fc.pr);
    return {c, checked, years: num(f.years) ?? num(p.years), early: txt(f.earliest_if_move_2027_07),
      path: txt(f.path) || txt(obj(c.main_path).name), counts: txt(f.main_permit_counts), status: txt(f.status_name),
      lang: txt(f.language) || txt(p.language), cond: txt(f.conditions), abs: txt(f.absences), ltr: txt(f.eu_ltr),
      cit: num(f.citizenship_years) ?? num(ci.years), ren: txt(f.renounce_ru) || txt(ci.renounce_ru), verdict: f.verdict, src: f.source_url};
  });
  const key = r => [r.early && /^\d{4}-\d\d/.test(r.early) ? r.early.slice(0, 7) : '9999-99', r.years ?? 99, score(r.c, 'total', scen) ?? 99, r.c.name];
  rows.sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) { if (x[i] < y[i]) return -1; if (x[i] > y[i]) return 1; } return 0; });
  const done = rows.filter(r => r.checked).length;
  const cnt = v => { const k = (v || '').split(/[\s|,(]/)[0].toLowerCase(); const x = COUNTS[k]; return x ? pill(x[0], x[1]) + (v.length > k.length ? `<small>${esc(v.slice(k.length).replace(/^[\s|,]+/, ''))}</small>` : '') : v ? esc(v) : ND; };
  app.innerHTML = `<a class="back" href="#rating">← Рейтинг</a>
    <header class="c-head"><div><p class="eyebrow">Все страны</p><h1>Пути к ПМЖ: страна, путь, срок</h1>
    <p class="status-line">Какое разрешение ведёт к постоянному проживанию и через сколько лет. Самый ранний месяц посчитан для переезда в июле 2027 года. Балл сложности показан для сценария «${esc(SCEN[scen])}». Проверено по первоисточникам: ${done} из ${rows.length} ${plural(rows.length, 'страны', 'стран', 'стран')}${done < rows.length ? '; у остальных пока данные исследователей без перепроверки, они помечены' : ''}.</p></div></header>
    <div class="tw"><table class="fct prt"><thead><tr><th>№</th><th>Страна</th><th>Путь к ПМЖ</th><th>Лет</th><th>Годы на первом разрешении</th><th>Самое раннее</th><th>Можно отсутствовать</th><th>Язык</th><th>Условия и отсутствия</th><th>Гражданство</th><th>Проверка</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="${r.checked ? '' : 'unchecked'}">
      <td class="fc-id">${i + 1}</td>
      <th scope="row"><a href="${hashOf(r.c)}">${esc(r.c.name)}</a> ${chip(score(r.c, 'total', scen), 'sc-sm')}<small>${esc(GROUP_NAME[r.c.group] || '')}</small></th>
      <td>${show(r.path)}${r.status ? `<small>Статус: ${esc(r.status)}</small>` : ''}${r.ltr ? `<small>Резидент ЕС: ${esc(r.ltr)}</small>` : ''}</td>
      <td class="num">${r.years == null ? ND : esc(nf1.format(r.years))}</td>
      <td>${r.checked ? cnt(r.counts) : ND}</td>
      <td class="early">${r.early ? earlyHtml(r.early) : ND}</td>
      <td class="absc">${(() => { const a = absOf(r.c), yr = num(a.max_abroad_days_per_year), one = num(a.max_single_days), bind = txt(a.binding);
        if (!bind && yr == null) return r.abs ? `<small>${esc(r.abs)}</small>` : ND;
        const head = `${yr != null ? `<b>${nf.format(yr)} дн. в год</b>` : ''}${one != null ? `<small>подряд до ${nf.format(one)} дн.</small>` : ''}`;
        const first = bind ? bind.split(/(?<=[.;])\s/)[0] : '', lead = first.length > 170 ? first.slice(0, 168).trimEnd() + '…' : first;
        return `${head}${!head && lead ? `<small>${esc(lead)}</small>` : ''}${bind && (head || lead !== bind) ? `<details><summary>самое жёсткое правило</summary><small>${esc(bind)}</small></details>` : ''}${a.verified_at || a.verified === true ? '' : '<small>проверка идёт</small>'}`; })()}</td>
      <td>${show(r.lang)}</td>
      <td>${r.cond ? esc(r.cond) : ND}</td>
      <td>${r.cit == null ? ND : esc(nf1.format(r.cit)) + ' ' + plural(r.cit, 'год', 'года', 'лет')}${r.ren ? `<small>отказ от гражданства РФ: ${esc(r.ren)}</small>` : ''}</td>
      <td>${r.checked ? verdictPill(r.verdict) + (safeUrl(r.src) ? `<small>${srcLink(r.src, 'источник')}</small>` : '') : pill('ещё не проверено', 'mute')}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="foot-note">Годы, прожитые в другой стране ЕС, в срок для ПМЖ обычно не входят (исключение — Голубая карта ЕС). Подробности и источники — в блоке «Проверка фактов» на странице страны.</p>`;
}

function renderFactcheck() {
  app.innerHTML = `<a class="back" href="#report">← Итоги</a>
    <header class="c-head"><div><p class="eyebrow">Сводка по всем странам</p><h1>Проверка фактов</h1>
    <p class="status-line">Что подтверждено первоисточниками, что исправлено, что подтвердить не удалось, и пересчёт налогов до и после.</p></div></header>
    <section id="s-doc" class="docs"><details id="d-doc" open><summary><h2>Отчёт о проверке</h2><span class="muted" id="d-doc-info">загружаю…</span></summary><div class="doc" id="doc-body"></div></details></section>`;
  fillDocs('FC');
}

// ------------------------------------------------------------------ сравнение
function cmpRows() {
  const S = (k, label) => ({label, n: (c, s) => score(c, k, s), better: 'low',
    html: (c, s) => `<div class="cell-sc">${chip(score(c, k, s))}<span>${show(why(c, k))}</span></div>`});
  const T = (label, f) => ({label, html: c => show(f(c))});
  const L = (label, f, tag = 'ul', max = 99) => ({label, html: c => { const a = arr(f(c)).slice(0, max); return a.length ? list(a, tag, 'tight') : ND; }});
  const N = (label, metric, fmt) => ({label, n: c => METRICS[metric].get(c), better: METRICS[metric].better, html: c => { const v = METRICS[metric].get(c); return v == null ? ND : fmt(v, c); }});
  return [
    ['Итог', [
      {label: 'Статус', html: c => `${statusPill(c)}<div class="sub">${show(c.status_note)}</div>`},
      {label: 'Сложность: есть ВНЖ ЕС', n: c => score(c, 'total', 's1'), better: 'low', html: c => chip(score(c, 'total', 's1'), 'sc-lg'), act: 's1'},
      {label: 'Сложность: нет ВНЖ в ЕС', n: c => score(c, 'total', 's2'), better: 'low', html: c => chip(score(c, 'total', 's2'), 'sc-lg'), act: 's2'},
      T('Почему такой итог', c => why(c, 'total')),
      T('Вердикт', c => c.verdict),
      {label: 'Главный путь', html: c => `<b>${show(obj(c.main_path).name)}</b><div class="sub">${show(obj(c.main_path).summary)}</div>`},
      L('Стоп-факторы', c => c.stop_factors),
    ]],
    [`Баллы по критериям: сценарий «${SCEN[scen]}»`, SCORES.filter(([k]) => !RU_KEYS.has(k)).map(([k, label]) => S(k, label))],
    ['Отношение к держателям паспорта РФ', [
      S('people_ru', 'Жители: балл'), L('Жители: факты', c => obj(obj(c.scores).people_ru).facts),
      S('state_ru', 'Власти: балл'), L('Власти: факты', c => obj(obj(c.scores).state_ru).facts),
      T('Отношение к мигрантам', c => obj(c.living).attitude_migrants),
      T('Банки', c => obj(c.living).banks),
    ]],
    [`Деньги: со ${BASE_TXT} в год`, [
      ...(pendingAll() ? [T(`Пересчёт на ${BASE_TXT}`, c => (recalced(c) ? 'сделан' : 'ещё не сделан'))] : []),
      N('На руки в год', 'net', v => `<b>${eur(v)}</b><div class="sub">${eur(v / 12)} в месяц</div>`),
      N('Эффективная ставка', 'eff', v => pct(v)),
      T('Реально доступный вариант', c => best(c).name),
      {label: 'Все варианты', html: c => { const v = arr(obj(c.taxes).variants).filter(x => x && typeof x === 'object'); return v.length ? `<ul class="tight">${v.map(x => `<li>${show(x.name)}: ${eur(x.net_year_eur) || 'нет данных'}, ${pct(x.effective_rate_pct) || '?'}</li>`).join('')}</ul>` : ND; }},
      T('Оговорки', c => obj(c.taxes).note),
      T('Если заказчики вне ЕС (например, в США)', c => obj(c.non_eu_client).summary),
    ]],
    ['ПМЖ и гражданство', [
      N('Лет до ПМЖ', 'pr', v => nf1.format(v)),
      N('Можно быть вне страны, дней в год', 'abroad', v => nf.format(v)),
      N('Самый длинный выезд подряд, дней', 'trip', v => nf.format(v)),
      T('Отсутствия: самое жёсткое правило', c => absOf(c).binding),
      T('Польские годы в стаж ПМЖ', c => obj(c.pr).poland_years_count),
      N('Лет до гражданства', 'cit', v => nf1.format(v)),
      T('Отказ от гражданства РФ', c => obj(c.citizenship).renounce_ru),
    ]],
    ['Язык', [
      T('Какой язык', c => obj(c.language).name),
      T('Для первого ВНЖ', c => obj(c.language).for_permit),
      T('Для ПМЖ', c => obj(c.language).for_pr),
      T('Для гражданства', c => obj(c.language).for_citizenship),
      {label: 'Жизнь на английском', n: c => METRICS.english.get(c), better: 'high', html: c => dots(obj(c.language).english_ok)},
    ]],
    ['Сроки и подача', [
      N('Реальный срок, месяцев', 'proc', (v, c) => esc(months(c))),
      T('Срок по закону', c => obj(c.processing).law),
      T('Реальный срок: примеры', c => obj(c.processing).real),
      {label: 'Нужно ли ехать в Россию', html: c => `${russiaPill(obj(c.apply).russia_needed)}<div class="sub">${esc(txt(obj(c.apply).russia_note) || '')}</div>`},
      {label: 'Паспорт РФ на 5 лет', html: c => yesNo(obj(c.apply).passport_5y_accepted, 'принимают', 'не принимают')},
      T('Консульство в стране проживания, с картой (Варшава)', c => obj(c.apply).warsaw_with_card),
      T('Там же, пока заявление рассматривается', c => obj(c.apply).warsaw_with_stamp),
      T('Подача внутри страны', c => obj(c.apply).in_country),
      T('Без ВНЖ в ЕС', c => obj(c.apply).third_countries),
    ]],
    ['Быт', [
      N('Зима', 'winter', v => deg(v)), N('Лето', 'summer', v => deg(v)), N('Солнце, часов в год', 'sun', v => nf.format(v)),
      N('Интернет проводной', 'inet', v => nf.format(v) + ' Мбит/с'), N('Интернет мобильный', 'mob', v => nf.format(v) + ' Мбит/с'),
      N('Аренда, столица', 'rent', v => eur(v) + ' в мес.'), N('Аренда, второй город', 'rent2', v => eur(v) + ' в мес.'),
      T('Темп сервисов и чиновников', c => obj(c.living).pace),
    ]],
    ['Жильё, земля, медицина', [
      {label: 'Квартира: с какого статуса', n: c => METRICS.apt.get(c), better: 'low', html: c => minPill(obj(prop(c).apartment).min_status) + `<div class="sub">${esc(txt(obj(prop(c).apartment).min_status_note) || '')}</div>`},
      {label: 'Квартира без ВНЖ', html: c => allowPill(obj(obj(prop(c).apartment).no_permit).allowed) + `<div class="sub">${esc(txt(obj(obj(prop(c).apartment).no_permit).how) || '')}</div>`},
      {label: 'Земля: с какого статуса', n: c => METRICS.land.get(c), better: 'low', html: c => minPill(obj(prop(c).land).min_status) + `<div class="sub">${esc(txt(obj(prop(c).land).min_status_note) || '')}</div>`},
      {label: 'Земля без ВНЖ', html: c => allowPill(obj(obj(prop(c).land).no_permit).allowed) + `<div class="sub">${esc(txt(obj(obj(prop(c).land).no_permit).how) || '')}</div>`},
      T('Сельхозземля', c => obj(prop(c).land).agricultural),
      T('Ограничения для граждан РФ', c => prop(c).ru_restrictions),
      T('Расходы на сделку, %', c => prop(c).purchase_costs_pct),
      N('Цена м² в столице', 'm2', v => eur(v)),
      {label: 'Окупасы: риск', n: c => METRICS.squat.get(c), better: 'low', html: c => `<div class="cell-sc">${chip(obj(c.squatting).risk)}<span>${show(obj(c.squatting).summary)}</span></div>`},
      T('Выселение через суд, месяцев', c => obj(c.squatting).court_eviction_months),
      {label: 'Медицина: оценка', n: c => METRICS.health.get(c), better: 'low', html: c => `<div class="cell-sc">${chip(obj(c.healthcare).score)}<span>${show(obj(c.healthcare).why)}</span></div>`},
      N('Медицина: обязательный платёж', 'medcost', v => eur(v) + ' в мес.'),
      T('Частная страховка, € в мес.', c => obj(c.healthcare).private_insurance_eur_month),
    ]],
    ['Голоса эмигрантов', [
      L('Главные жалобы (первые 5)', c => c.complaints, 'ol', 5),
      {label: 'Тон отзывов', html: c => { const v = arr(c.voices); if (!v.length) return ND; const k = t => v.filter(x => x && x.tone === t).length; return `${pill('негатив ' + k('neg'), 'bad')} ${pill('позитив ' + k('pos'), 'good')} ${pill('нейтрально ' + (v.length - k('neg') - k('pos')), 'mute')}`; }},
    ]],
  ];
}

function renderCompare() {
  compare = compare.filter(code => byCode[code] && !byCode[code]._stub);
  const sel = compare.map(code => byCode[code]);
  const rest = full().filter(c => !compare.includes(c.code)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const pl = byCode.PL && !byCode.PL._stub && !compare.includes('PL');
  const picker = `<section class="picker" aria-label="Выбор стран">
    ${sel.map(c => `<span class="pick">${esc(c.name)}<button type="button" data-cmp="${c.code}" aria-label="Убрать из сравнения: ${esc(c.name)}">×</button></span>`).join('')}
    ${rest.length ? `<select id="cmp-add" aria-label="Добавить страну в сравнение"><option value="">＋ добавить страну…</option>${
      GROUPS.map(([g, n]) => { const a = rest.filter(c => c.group === g); return a.length ? `<optgroup label="${n}">${a.map(c => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select>` : ''}
    ${pl ? '<button type="button" class="btn btn-ghost" data-cmp="PL">＋ Польша (исходная страна)</button>' : ''}
    ${sel.length ? '<button type="button" class="btn btn-ghost" data-clear="1">Очистить</button>' : ''}
  </section>`;
  if (sel.length < 2) {
    app.innerHTML = `<h1>Сравнение стран</h1>${picker}
      <section class="empty"><h2>${sel.length ? 'Добавьте ещё хотя бы одну страну' : 'Страны ещё не выбраны'}</h2>
      <p>Отмечайте страны галочкой в <a href="#rating">рейтинге</a> или добавляйте здесь. Польшу удобно держать в сравнении: исследование сделано с позиции живущего там, для неё это вариант «остаться».</p>
      ${full().length >= 2 ? '<button type="button" class="btn btn-main" data-top3="1">Сравнить три лучшие по текущему сценарию с Польшей</button>' : '<p class="muted">Карточек стран пока меньше двух.</p>'}</section>`;
    return;
  }
  let body = '';
  for (const [title, rows] of cmpRows()) {
    body += `<tr class="sec"><th colspan="${sel.length + 1}" scope="colgroup"><span>${esc(title)}</span></th></tr>`;
    for (const r of rows) {
      let hi = {};
      if (r.n) {
        const vals = sel.map(c => r.n(c, scen)), ok = vals.filter(v => v != null);
        if (ok.length >= 2 && Math.max(...ok) !== Math.min(...ok)) {
          const bestV = r.better === 'high' ? Math.max(...ok) : Math.min(...ok), worstV = r.better === 'high' ? Math.min(...ok) : Math.max(...ok);
          vals.forEach((v, i) => { if (v === bestV) hi[i] = 'best'; else if (v === worstV) hi[i] = 'worst'; });
        }
      }
      body += `<tr class="${r.act === scen ? 'act-row' : ''}"><th scope="row">${esc(r.label)}${r.act === scen ? ' <span class="base">выбран</span>' : ''}</th>${sel.map((c, i) =>
        `<td class="${hi[i] || ''}">${hi[i] ? `<span class="mark" title="${hi[i] === 'best' ? 'лучшее в строке' : 'худшее в строке'}">${hi[i] === 'best' ? '▲ лучше всех' : '▼ хуже всех'}</span>` : ''}${r.html(c, scen)}</td>`).join('')}</tr>`;
    }
  }
  app.innerHTML = `<h1>Сравнение стран</h1>
    <p class="lead">Баллы по критериям показаны для сценария <b>«${esc(SCEN[scen])}»</b>. В строках с числами отмечены лучшее и худшее значения.</p>
    ${picker}
    <div class="cmp-wrap" tabindex="0" aria-label="Таблица сравнения, прокручивается"><table class="cmp" style="--n:${sel.length}">
      <thead><tr><th class="corner">Критерий</th>${sel.map(c => `<th scope="col"><a href="${hashOf(c)}">${esc(c.name)}</a>${c.code === 'PL' ? ' ' + HOME : ''}
        <button type="button" class="x" data-cmp="${c.code}" aria-label="Убрать: ${esc(c.name)}">×</button></th>`).join('')}</tr></thead>
      <tbody>${body}</tbody></table></div>`;
}

// ------------------------------------------------------------------ полоса сравнения
function renderBar() {
  const bar = $('#cbar');
  compare = compare.filter(code => !cards.length || (byCode[code] && !byCode[code]._stub));
  const n = compare.length;
  $('#nav-count').textContent = n ? n : '';
  if (!n || current === 'compare') { bar.hidden = true; document.body.classList.remove('has-bar'); return; }
  const pl = byCode.PL && !byCode.PL._stub && !compare.includes('PL');
  bar.hidden = false;
  document.body.classList.add('has-bar');
  bar.innerHTML = `<div class="cbar-in">
    <span class="cbar-t">К сравнению</span>
    <div class="cbar-list">${compare.map(code => `<span class="pick">${esc(byCode[code].name)}<button type="button" data-cmp="${code}" aria-label="Убрать: ${esc(byCode[code].name)}">×</button></span>`).join('')}
      ${pl ? '<button type="button" class="pick pick-add" data-cmp="PL">＋ Польша (исходная страна)</button>' : ''}</div>
    <button type="button" class="btn btn-ghost" data-clear="1">Очистить</button>
    <a class="btn btn-main" href="#compare">${n < 2 ? 'Выберите ещё одну' : `Сравнить ${n} ${plural(n, 'страну', 'страны', 'стран')}`}</a>
  </div>`;
}

// ------------------------------------------------------------------ сноски на журнал
function entryNodes(root, j) {
  const h = $$('h3[data-j]', root).find(x => x.dataset.j === j);
  if (!h) return null;
  const out = [h];
  for (let n = h.nextElementSibling; n && !/^H[123]$/.test(n.tagName); n = n.nextElementSibling) out.push(n);
  return out;
}
function openSheet(code, j) {
  const sheet = $('#sheet');
  const name = code === '00' ? 'Общие правила' : (byCode[code] ? byCode[code].name : code);
  sheet.hidden = false;
  sheet.innerHTML = `<div class="sheet-h"><b>Журнал: ${esc(name)}, запись J${esc(j)}</b><button type="button" class="x" data-close="1" aria-label="Закрыть">×</button></div><div class="sheet-b doc"><p class="muted">загружаю…</p></div>`;
  loadDoc(code).then(d => {
    const tmp = document.createElement('div');
    tmp.innerHTML = d.journal_html || '';
    const nodes = entryNodes(tmp, j);
    const b = $('.sheet-b', sheet);
    if (!b) return;
    if (!nodes) { b.innerHTML = `<p>Записи J${esc(j)} в журнале «${esc(name)}» нет. Возможно, журнал ещё дописывается.</p>`; return; }
    b.innerHTML = '';
    nodes.forEach(n => b.appendChild(n));
    const more = document.createElement('p');
    more.innerHTML = `<button type="button" class="btn btn-ghost" data-injournal="${esc(code)}" data-j="${esc(j)}">Показать в журнале</button>`;
    b.appendChild(more);
  }).catch(() => { const b = $('.sheet-b', sheet); if (b) b.innerHTML = `<p>Журнал «${esc(name)}» ещё не собран.</p>`; });
}
function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; }
// Окно «Для кого этот расчёт»: профиль, сценарий и шкала. Открывается само один раз, потом по «?» в шапке.
const about = $('#about'), aboutBtn = $('#about-btn');
const aboutOpen = () => !!about && about.hasAttribute('open');
let aboutAuto = false;       // окно открылось само: после закрытия один раз подсветить «?»
function openAbout(auto) {
  if (!about || aboutOpen()) return;
  aboutAuto = !!auto;
  const have = full().length, stubs = cards.filter(c => c._stub).length;
  const pick = (s, label) => `<button type="button" data-scen="${s}" aria-pressed="${scen === s}">${label}</button>`;
  about.innerHTML = `
    <header class="about-h"><h2 id="about-t" tabindex="-1">Для кого этот расчёт</h2><button type="button" class="x" data-about-close="1" aria-label="Закрыть">×</button></header>
    <div class="about-b">
      <div class="about-pick" role="group" aria-labelledby="about-q">
        <p class="about-q" id="about-q">У вас есть действующий ВНЖ страны ЕС или Шенгена?</p>
        <div class="about-row">${pick('s1', 'Есть ВНЖ')}${pick('s2', 'Нет ВНЖ')}</div>
        <small>Два сценария, показан выбранный. Переключатель есть и в шапке.</small>
      </div>
      <h3>Остальные условия расчёта</h3>
      <dl class="about-who">
        <div><dt>Гражданство</dt><dd>РФ</dd></div>
        <div><dt>Работа</dt><dd>самозанятый (ИП), удалённо по контракту</dd></div>
        <div><dt>Доход</dt><dd>${BASE_TXT} в год${pendingAll() ? `<small>Пересчёт сумм на ${BASE_TXT} идёт: готово ${esc(meta.base_100k)} из ${have} стран, остальные помечены.</small>` : ''}</dd></div>
        <div><dt>Живёт</dt><dd>в Польше<small>«Консульство в стране проживания» проверялось для Варшавы.</small></dd></div>
      </dl>
      <h3>Балл сложности</h3>
      <div class="legend" role="img" aria-label="Шкала от 1 до 10: 1 — легко, 10 — закрыто">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => chip(n, 'sc-sm')).join('')}
        <span class="legend-t">1 легко … 10 закрыто</span>
      </div>
      ${have ? `<p class="about-n">Стран в рейтинге: ${have}${stubs ? `, ещё ${stubs} в работе` : ''}.</p>` : ''}
    </div>
    <footer class="about-f"><button type="button" class="btn btn-main" data-about-close="1">Готово</button></footer>`;
  if (typeof about.showModal === 'function') { try { about.showModal(); } catch (e) { about.setAttribute('open', ''); } }
  else about.setAttribute('open', '');
  const t = $('#about-t'); if (t) t.focus();
}
function closeAbout() {      // кнопка, фон, Esc: любое закрытие считается просмотром
  if (!aboutOpen()) return;
  if (typeof about.close === 'function') about.close();
  else { about.removeAttribute('open'); aboutClosed(); }
}
function aboutClosed() {
  store.set('pe.about', 1);
  aboutBtn.focus({preventScroll: true});
  if (aboutAuto) { aboutAuto = false; aboutBtn.classList.add('ping'); setTimeout(() => aboutBtn.classList.remove('ping'), 2000); }
}
if (about) {
  about.addEventListener('close', aboutClosed);
  about.addEventListener('click', e => { if (e.target === about) closeAbout(); });   // клик по фону
}

function showInJournal(j) {
  const d = $('#d-journal'), body = $('#journal-body');
  if (!d || !body) return;
  d.open = true;
  const nodes = entryNodes(body, j);
  if (!nodes) return;
  nodes[0].scrollIntoView({block: 'start'});
  nodes[0].classList.add('flash');
  setTimeout(() => nodes[0].classList.remove('flash'), 2500);
}

// ------------------------------------------------------------------ маршруты
function route(keepScroll) {
  const h = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  let name = 'rating';
  if (h === 'compare' || h === 'general' || h === 'report' || h === 'pr' || h === 'factcheck') name = h;
  else if (h && h !== 'rating' && byCode[h.toUpperCase()]) name = h.toUpperCase();
  const y = window.scrollY;
  current = name === 'general' ? '00' : name === 'report' ? 'RP' : name === 'factcheck' ? 'FC' : name;
  closeSheet();
  if (name === 'rating') renderRating();
  else if (name === 'compare') renderCompare();
  else if (name === 'general') renderGeneral();
  else if (name === 'report') renderReport();
  else if (name === 'pr') renderPR();
  else if (name === 'factcheck') renderFactcheck();
  else renderCountry(byCode[name]);
  $$('.nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === name));
  $$('[data-scen]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scen === scen)));
  document.title = name === 'rating' ? 'Переезд в Европу из Польши' : name === 'compare' ? 'Сравнение · Переезд в Европу из Польши' : name === 'general' ? 'Общие правила · Переезд в Европу из Польши' : name === 'report' ? 'Итоговый отчёт · Переезд в Европу из Польши' : name === 'pr' ? 'Пути к ПМЖ · Переезд в Европу из Польши' : name === 'factcheck' ? 'Проверка фактов · Переезд в Европу из Польши' : `${byCode[name].name} · Переезд в Европу из Польши`;
  renderBar();
  window.scrollTo({top: keepScroll ? y : 0, behavior: 'instant'});
}
function toggleCompare(code) {
  if (!byCode[code] || byCode[code]._stub) return;
  compare = compare.includes(code) ? compare.filter(x => x !== code) : [...compare, code];
  saveCompare();
}
function refresh() {      // после изменения списка сравнения или сценария
  if (current === 'rating') { renderRatingList(); renderBar(); }
  else route(true);
}

document.addEventListener('click', e => {
  const t = e.target.closest('button, a, input[type=checkbox]');
  if (!t) return;
  const d = t.dataset;
  if (t.matches('input[type=checkbox]')) return;           // обрабатывается в change
  if (d.scen) { scen = d.scen; store.set('pe.scenario', scen); route(true); }
  else if (d.cmp) { toggleCompare(d.cmp); refresh(); }
  else if (d.clear) { compare = []; saveCompare(); refresh(); }
  else if (d.top3) {
    const top = [...full()].filter(c => c.code !== 'PL').sort((a, b) => (score(a, 'total', scen) ?? 99) - (score(b, 'total', scen) ?? 99)).slice(0, 3).map(c => c.code);
    compare = [...(byCode.PL && !byCode.PL._stub ? ['PL'] : []), ...top]; saveCompare(); route(false);
  }
  else if (d.sort) { if (R.sort === d.sort) R.rev = !R.rev; else { R.sort = d.sort; R.rev = false; } saveR(); renderRating(); }
  else if (t.id === 'r-rev') { R.rev = !R.rev; saveR(); renderRating(); }
  else if (d.view) { R.view = d.view; saveR(); renderRating(); }
  else if (d.fgroup) { R.groups = R.groups.includes(d.fgroup) ? R.groups.filter(x => x !== d.fgroup) : [...R.groups, d.fgroup]; saveR(); t.setAttribute('aria-pressed', String(R.groups.includes(d.fgroup))); renderRatingList(); }
  else if (d.fstatus) { R.statuses = R.statuses.includes(d.fstatus) ? R.statuses.filter(x => x !== d.fstatus) : [...R.statuses, d.fstatus]; saveR(); t.setAttribute('aria-pressed', String(R.statuses.includes(d.fstatus))); renderRatingList(); }
  else if (d.goto) { const el = document.getElementById(d.goto); if (el) el.scrollIntoView({block: 'start'}); }
  else if (d.sec != null && t.closest('.toc')) { const el = $(`#doc-body h2[data-sec="${d.sec}"]`); if (el) el.scrollIntoView({block: 'start'}); }
  else if (d.tone) {
    const box = t.closest('section');
    $$('[data-tone]', t.parentElement).forEach(b => b.setAttribute('aria-pressed', String(b === t)));
    $$('.voice', box).forEach(v => { v.hidden = d.tone !== 'all' && v.dataset.tone !== d.tone; });
  }
  else if (t.classList.contains('jref')) { openSheet(d.c, d.j); }
  else if (d.close) closeSheet();
  else if (t.id === 'about-btn') openAbout(false);
  else if (d.aboutClose) closeAbout();
  else if (d.injournal) {
    const code = d.injournal, j = d.j;
    closeSheet();
    if (current === code) showInJournal(j);
    else { pendingJ = {code, j}; location.hash = code === '00' ? 'general' : code.toLowerCase(); }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('input[data-cmp]')) { toggleCompare(t.dataset.cmp); refresh(); }
  else if (t.id === 'r-sort') { R.sort = t.value; R.rev = false; saveR(); renderRating(); }
  else if (t.id === 'r-grouped') { R.grouped = t.checked; saveR(); renderRatingList(); }
  else if (t.id === 'cmp-add' && t.value) { toggleCompare(t.value); route(true); }
});
document.addEventListener('input', e => { if (e.target.id === 'r-q') { R.q = e.target.value; renderRatingList(); } });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return;
  if (!aboutOpen()) closeSheet();                                    // модальное окно «?» браузер закрывает по Esc сам
  else if (typeof about.showModal !== 'function') closeAbout();      // старый браузер без <dialog>
});
window.addEventListener('hashchange', () => route(false));

const top = $('.top');
const setTop = () => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px');
setTop();
if (window.ResizeObserver) new ResizeObserver(setTop).observe(top);

Promise.all([
  fetch('data/cards.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
  fetch('data/meta.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})),
]).then(([c, m]) => {
  cards = arr(c).filter(x => x && typeof x === 'object' && typeof x.code === 'string').map(x => ({...x, code: x.code.toUpperCase(), name: txt(x.name) || x.code}));
  byCode = Object.fromEntries(cards.map(x => [x.code, x]));
  meta = obj(m);
  route(false);
  if (!store.get('pe.about', 0)) openAbout(true);      // первый заход: один раз, на любой странице
}).catch(err => {
  app.innerHTML = `<section class="empty"><h2>Данные не загрузились</h2><p>Не удалось прочитать data/cards.json (${esc(err.message)}). Если сайт открыт с диска как файл, запустите его через <code>python3 -m http.server</code> в папке site/dist.</p></section>`;
});
})();
