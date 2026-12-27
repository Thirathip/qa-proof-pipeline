import { data, h, homeLink, languageButton, load, save, t, tx } from './ui.js';

const { cases, modules, questions, coverage, requirements, feature } = data;
const empty = () => ({ decisions: {}, remarks: {}, answers: {}, extra: [] });
let state = load('review', empty());
let view = 'list';
let active = modules[0].key;
let query = '';
let filter = 'all';
let collapsed = false;
const selected = new Set();

const persist = () => save('review', state);
const isReviewed = ({ ref }) => Boolean(state.decisions[ref]);
const isAnswered = ({ id }) => Boolean(state.answers[id]?.trim());
const inModule = (key) => cases.filter(({ module }) => module === key);
const button = (label, onclick, props = {}) =>
  h('button', { type: 'button', onclick, ...props }, label);

const FILTERS = {
  all: [() => t('แสดงทุกเคส', 'Show every case'), () => true],
  open: [() => t('เฉพาะที่ยังไม่รีวิว', 'Not reviewed yet'), (item) => !isReviewed(item)],
  remark: [
    () => t('เฉพาะที่มีคอมเมนต์', 'With a remark'),
    ({ ref }) => Boolean(state.remarks[ref]?.trim()),
  ],
};
const passes = (item) => FILTERS[filter][1](item);
const searchText = ({ ref, title, precondition, technique, steps }) =>
  JSON.stringify([ref, title, precondition, technique, steps]).toLowerCase();

function decide(refs, decision) {
  for (const ref of refs) {
    if (decision) state.decisions[ref] = decision;
    else delete state.decisions[ref];
  }
  persist();
  draw();
}

function show(key) {
  view = 'list';
  active = key;
  query = '';
  selected.clear();
  draw();
  scrollTo(0, 0);
}
function jump(ref) {
  const item = cases.find((entry) => entry.ref === ref);
  filter = 'all';
  show(item ? item.module : 'pending');
  document.getElementById(ref)?.scrollIntoView();
}
const caseLink = (ref) =>
  h(
    'a',
    {
      href: `#${ref}`,
      class: 'case-link',
      onclick: (event) => {
        event.preventDefault();
        jump(ref);
      },
    },
    ref,
  );

function downloadCsv() {
  const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
  const rows = cases.flatMap((item) =>
    item.steps.map((step, index) => [
      item.ref,
      tx(item.title),
      item.priority,
      tx(item.precondition),
      index + 1,
      tx(step.action),
      step.data,
      step.expected.map(({ text }) => tx(text)).join('\n'),
    ]),
  );
  const head = [
    'Ref',
    'Name',
    'Priority',
    'Precondition',
    'Step',
    'Action',
    'Test Data',
    'Expected Result',
  ];
  const csv = `\ufeff${[head, ...rows].map((row) => row.map(quote).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  h('a', { href: url, download: 'checkout-test-cases.csv' }).click();
  URL.revokeObjectURL(url);
}

/* Drawing */

function meter(label, done, total, tone = '') {
  return h(
    'div',
    { class: `tile ${tone}` },
    h('div', { class: 'tile-label' }, label),
    h('b', {}, `${done} / ${total}`),
    h('div', { class: 'meter' }, h('i', { style: `width:${total ? (done / total) * 100 : 0}%` })),
  );
}

function topbar() {
  const fact = (label, value) => h('div', {}, h('div', { class: 'key' }, label), h('b', {}, value));
  return h(
    'header',
    {},
    h(
      'div',
      { class: 'head' },
      h('h1', {}, `${feature} — Test Case Draft Review`),
      h(
        'div',
        { class: 'tools' },
        homeLink(),
        languageButton(draw),
        button(collapsed ? t('▾ ขยาย', '▾ Expand') : t('▴ ย่อ', '▴ Collapse'), () => {
          collapsed = !collapsed;
          draw();
        }),
      ),
    ),
    !collapsed &&
      h(
        'div',
        {},
        h(
          'p',
          { class: 'muted' },
          t(
            'Demo บนเว็บฝึกเทส Sauce Demo · สิ่งที่กดเก็บใน browser นี้เท่านั้น',
            'Demo on the practice shop Sauce Demo · your choices stay in this browser',
          ),
        ),
        h(
          'div',
          { class: 'facts' },
          fact('Requirement', `${requirements[0].id}–${requirements.at(-1).id}`),
          fact(t('จำนวนเคสที่เขียน', 'Cases written'), String(cases.length)),
          fact(
            t('Pending ที่เปิดอยู่', 'Open questions'),
            String(questions.filter((q) => !isAnswered(q)).length),
          ),
        ),
        h(
          'div',
          { class: 'tiles' },
          meter(
            t('Pending Confirmation ตอบแล้ว', 'Questions answered'),
            questions.filter(isAnswered).length,
            questions.length,
            'pending',
          ),
          meter(t('เคสรีวิวแล้ว', 'Cases reviewed'), cases.filter(isReviewed).length, cases.length),
        ),
      ),
    h(
      'div',
      { class: 'toolbar' },
      [
        ['list', '📋 List'],
        ['matrix', '📊 Test Matrix'],
      ].map(([key, label]) =>
        button(
          label,
          () => {
            view = key;
            draw();
            scrollTo(0, 0);
          },
          { class: view === key ? 'active' : '', 'aria-pressed': String(view === key) },
        ),
      ),
      h('input', {
        type: 'search',
        value: query,
        'aria-label': t('ค้นหาเคส', 'Find a case'),
        placeholder: t(
          'ค้นหาเคส (ref, ชื่อ, precondition, step)...',
          'Find a case (ref, name, precondition, step)...',
        ),
        oninput: ({ target }) => {
          query = target.value;
          if (view !== 'list') {
            view = 'list';
            draw();
            document.querySelector('input[type=search]').focus();
          } else drawContent();
        },
      }),
      button(t('ดาวน์โหลด CSV', 'Download CSV'), downloadCsv, { class: 'primary' }),
      h(
        'select',
        {
          'aria-label': t('เลือกเคสที่จะแสดง', 'Choose which cases to show'),
          onchange: ({ target }) => {
            filter = target.value;
            draw();
          },
        },
        Object.entries(FILTERS).map(([key, [label, test]]) =>
          h(
            'option',
            { value: key, selected: filter === key },
            key === 'all' ? label() : `${label()} (${cases.filter(test).length})`,
          ),
        ),
      ),
      button(t('เริ่มใหม่', 'Start over'), () => {
        state = empty();
        filter = 'all';
        persist();
        show(modules[0].key);
      }),
    ),
  );
}

function sidebar() {
  const entry = (key, label, done, total) =>
    h(
      'button',
      {
        type: 'button',
        class: key === active && !query ? 'active' : '',
        'aria-current': key === active && !query ? 'true' : null,
        onclick: () => show(key),
      },
      h('span', {}, label),
      h('span', { class: 'count' }, `${done}/${total}`),
    );
  return h(
    'nav',
    { 'aria-label': t('หมวดเคส', 'Case groups') },
    entry('pending', 'Pending Confirmation', questions.filter(isAnswered).length, questions.length),
    h('hr'),
    modules.map(({ key, label }) =>
      entry(key, tx(label), inModule(key).filter(isReviewed).length, inModule(key).length),
    ),
  );
}

function card(item) {
  const { ref } = item;
  const decision = state.decisions[ref];
  const choice = (value, label) =>
    button(label, () => decide([ref], decision === value ? undefined : value), {
      class: `choice ${value}`,
      'aria-pressed': String(decision === value),
    });
  return h(
    'article',
    { id: ref },
    h(
      'div',
      { class: 'card-head' },
      h('span', { class: 'chip ref' }, ref),
      h('span', { class: `chip ${item.priority.toLowerCase()}` }, item.priority),
      decision && h('span', { class: `chip ${decision}` }, decision),
      h('span', { class: 'chip verified' }, t('● ยืนยันแล้ว', '● Verified')),
      h('h3', {}, tx(item.title)),
      h('input', {
        type: 'checkbox',
        checked: selected.has(ref),
        'aria-label': t(`เลือก ${ref}`, `Select ${ref}`),
        onchange: ({ target }) => {
          if (target.checked) selected.add(ref);
          else selected.delete(ref);
          drawContent();
        },
      }),
    ),
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'key' }, 'Precondition'),
      h('span', {}, tx(item.precondition)),
    ),
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'key' }, 'Labels'),
      h('span', { class: 'mono' }, [item.technique, ...item.requirements].join(', ')),
    ),
    h(
      'div',
      {
        class: 'scroll',
        tabIndex: 0,
        role: 'group',
        'aria-label': t(`ขั้นตอนของ ${ref}`, `Steps of ${ref}`),
      },
      h(
        'table',
        { class: 'steps' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['#', 'Step', 'Test Data', 'Expected Result'].map((name) =>
              h('th', { scope: 'col' }, name),
            ),
          ),
        ),
        h(
          'tbody',
          {},
          item.steps.map((step, index) =>
            h(
              'tr',
              {},
              h('td', {}, String(index + 1)),
              h('td', {}, tx(step.action)),
              h('td', {}, step.data),
              h(
                'td',
                {},
                step.expected.map(({ text }, i, all) =>
                  h('div', {}, all.length > 1 ? `${i + 1}. ${tx(text)}` : tx(text)),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'review' },
      h('span', { class: 'key' }, t('รีวิว', 'Review')),
      h(
        'div',
        { class: 'choices' },
        choice('agree', t('เห็นด้วยกับเคสนี้', 'Agree with this case')),
        choice('disagree', t('ต้องแก้', 'Needs a change')),
      ),
      h('textarea', {
        rows: 2,
        value: state.remarks[ref] ?? '',
        'aria-label': `Remark ${ref}`,
        placeholder: t('remark เพิ่มเติม...', 'Add a remark...'),
        oninput: ({ target }) => {
          state.remarks[ref] = target.value;
          persist();
        },
      }),
    ),
  );
}

function bulkBar(list) {
  const chosen = list.filter(({ ref }) => selected.has(ref)).map(({ ref }) => ref);
  const act = (label, tone, decision) =>
    button(
      label,
      () => {
        selected.clear();
        decide(chosen, decision);
      },
      { class: tone, disabled: !chosen.length },
    );
  return h(
    'div',
    { class: 'bulk' },
    h('span', {}, h('b', {}, String(chosen.length)), t(' เคสที่เลือก', ' selected')),
    button(t('เลือกทั้งหมดในหมวด', 'Select all in this group'), () => {
      for (const { ref } of list) selected.add(ref);
      drawContent();
    }),
    act(t('เห็นด้วยทั้งหมดที่เลือก', 'Agree with selected'), 'ok', 'agree'),
    act(t('ต้องแก้ทั้งหมดที่เลือก', 'Selected need a change'), 'bad', 'disagree'),
  );
}

function pendingSection() {
  return [
    h(
      'h2',
      {},
      t(
        `Pending Confirmation — ${questions.length} ข้อ`,
        `Pending Confirmation — ${questions.length}`,
      ),
    ),
    h(
      'p',
      { class: 'muted' },
      t(
        'ข้อที่ requirement ไม่ได้บอก ถามก่อน ไม่เดาแล้วเขียนเป็นเคส',
        'What the requirement leaves open. We ask instead of guessing a test case.',
      ),
    ),
    ...questions.map((question) =>
      h(
        'article',
        { id: question.id, class: `question${isAnswered(question) ? ' answered' : ''}` },
        h(
          'b',
          { class: 'key' },
          t(
            `คำถาม ${question.id} · ${question.requirement}`,
            `Question ${question.id} · ${question.requirement}`,
          ),
        ),
        h('p', {}, tx(question.text)),
        h('textarea', {
          rows: 3,
          value: state.answers[question.id] ?? '',
          'aria-label': t(`คำตอบ ${question.id}`, `Answer ${question.id}`),
          placeholder: t('พิมพ์คำตอบที่นี่...', 'Type the answer here...'),
          oninput: ({ target }) => {
            state.answers[question.id] = target.value;
            persist();
          },
          onchange: draw,
        }),
      ),
    ),
  ];
}

function moduleSection({ key, label }) {
  const list = inModule(key).filter(passes);
  const extra = state.extra.filter((item) => item.module === key);
  const box = (item, field, name) => [
    h(
      'label',
      {},
      name,
      h('textarea', {
        rows: 2,
        value: item[field],
        oninput: ({ target }) => {
          item[field] = target.value;
          persist();
        },
      }),
    ),
  ];
  return [
    h('h2', {}, tx(label)),
    ...(list.length
      ? [bulkBar(list), ...list.map(card)]
      : [
          h(
            'p',
            { class: 'muted' },
            t('✓ ไม่มีเคสที่ตรงกับตัวกรองในหมวดนี้', '✓ No case in this group matches the filter'),
          ),
        ]),
    ...extra.map((item) =>
      h(
        'article',
        { class: 'extra' },
        button(
          t('ลบ ✕', 'Remove ✕'),
          () => {
            state.extra = state.extra.filter((other) => other !== item);
            persist();
            drawContent();
          },
          { class: 'remove' },
        ),
        box(item, 'condition', t('เงื่อนไข (Condition)', 'Condition')),
        box(item, 'expected', t('ผลที่คาดหวัง (Expected Result)', 'Expected result')),
      ),
    ),
    button(
      t('+ เพิ่มเทสเคสในหมวดนี้', '+ Suggest a case in this group'),
      () => {
        state.extra.push({ module: key, condition: '', expected: '' });
        persist();
        drawContent();
      },
      { class: 'add' },
    ),
  ];
}

function content() {
  const words = query.trim().toLowerCase();
  if (words) {
    const found = cases.filter((item) => searchText(item).includes(words));
    return [
      h(
        'h2',
        {},
        t(
          `ผลการค้นหา "${query.trim()}" — พบ ${found.length} เคส`,
          `Results for "${query.trim()}" — ${found.length} cases`,
        ),
      ),
      ...found.map(card),
    ];
  }
  return active === 'pending'
    ? pendingSection()
    : moduleSection(modules.find(({ key }) => key === active));
}

function coverageCell(cell) {
  if (cell == null) return h('td', { class: 'muted' }, '—');
  if (typeof cell === 'string')
    return h('td', { class: 'waiting' }, t('⏳ รอตอบ ', '⏳ Waiting for '), caseLink(cell));
  return h('td', {}, cell.map(caseLink));
}

function matrix() {
  return h(
    'main',
    { class: 'matrix' },
    h(
      'h2',
      {},
      t(
        '🧩 Field Coverage — แต่ละช่องบนหน้าจอเทสครบหรือยัง',
        '🧩 Field coverage — is every field on the screen tested?',
      ),
    ),
    h(
      'div',
      { class: 'scroll', tabIndex: 0, role: 'group', 'aria-label': 'Field Coverage' },
      h(
        'table',
        { class: 'grid' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { scope: 'col' }, t('ช่อง', 'Field')),
            coverage.types.map((type) => h('th', { scope: 'col' }, tx(type))),
          ),
        ),
        h(
          'tbody',
          {},
          coverage.fields.map(({ name, cells }) =>
            h('tr', {}, h('th', { scope: 'row' }, name), cells.map(coverageCell)),
          ),
        ),
      ),
    ),
    h('h2', {}, t('📊 Test Matrix — ภาพรวมเทสเคสทั้งหมด', '📊 Test matrix — every case at a glance')),
    h(
      'div',
      { class: 'scroll', tabIndex: 0, role: 'group', 'aria-label': 'Test Matrix' },
      h(
        'table',
        { class: 'grid' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            [
              'Case',
              t('ชื่อเทสเคส', 'Name'),
              'Expected',
              t('เทคนิค', 'Technique'),
              ...requirements.map(({ id }) => id),
            ].map((name) => h('th', { scope: 'col' }, name)),
          ),
        ),
        modules.map(({ key, label }) =>
          h(
            'tbody',
            {},
            h(
              'tr',
              { class: 'group' },
              h(
                'td',
                { colSpan: 4 + requirements.length },
                `${tx(label)} · ${inModule(key).length} ${t('เคส', 'cases')}`,
              ),
            ),
            inModule(key).map((item) =>
              h(
                'tr',
                {},
                h(
                  'td',
                  {},
                  caseLink(item.ref),
                  state.decisions[item.ref] &&
                    h(
                      'div',
                      { class: `chip ${state.decisions[item.ref]}` },
                      state.decisions[item.ref],
                    ),
                ),
                h('td', { class: 'wide' }, tx(item.title)),
                h(
                  'td',
                  { class: 'wide muted' },
                  item.steps
                    .flatMap(({ expected }) => expected)
                    .map(({ text }, i, all) =>
                      h('div', {}, all.length > 1 ? `${i + 1}. ${tx(text)}` : tx(text)),
                    ),
                ),
                h('td', {}, h('span', { class: 'chip normal' }, item.technique)),
                requirements.map(({ id }) =>
                  item.requirements.includes(id) ? h('td', { class: 'on' }, '✓') : h('td'),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
    h(
      'dl',
      {},
      requirements.map(({ id, text }) => [h('dt', {}, id), h('dd', {}, tx(text))]),
    ),
  );
}

const drawContent = () => document.querySelector('main').replaceChildren(...content());

function draw() {
  const focused = document.activeElement?.getAttribute('aria-label');
  document
    .querySelector('#app')
    .replaceChildren(
      topbar(),
      view === 'matrix'
        ? matrix()
        : h('div', { class: 'layout' }, sidebar(), h('main', {}, content())),
    );
  if (focused)
    document.querySelector(`[aria-label="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  measure();
}
/** The side list sticks right below the top bar, whose height depends on the window. */
function measure() {
  document.documentElement.style.setProperty(
    '--top',
    `${document.querySelector('header').offsetHeight}px`,
  );
}
window.addEventListener('resize', measure);
draw();
if (location.hash) jump(location.hash.slice(1));
