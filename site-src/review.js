import { data, h, homeLink, languageButton, load, save, t, tx } from './ui.js';

const { cases, modules, questions, coverage, requirements, feature } = data;
const byRef = Object.fromEntries(cases.map((item) => [item.ref, item]));
/** Cases in the order the queue shows them. */
const queue = modules.flatMap(({ key }) => cases.filter(({ module }) => module === key));
const empty = () => ({ decisions: {}, remarks: {}, answers: {}, edits: {}, extra: [] });
let state = { ...empty(), ...load('review', {}) };
const ui = {
  view: 'cases',
  screen: 'list',
  ref: null,
  extra: null,
  filter: 'all',
  query: '',
  open: {},
  picking: false,
  picked: new Set(),
  draft: null,
};

const persist = () => save('review', state);
const $ = (selector) => document.querySelector(selector);
const button = (label, onclick, props = {}) =>
  h('button', { type: 'button', onclick, ...props }, label);
const tag = (label, tone = '') => h('span', { class: `tag ${tone}` }, label);

/* Cases */

const isTodo = ({ ref }) => !state.decisions[ref];
const isAnswered = ({ id }) => Boolean(state.answers[id]?.trim());
const remarkOf = ({ ref }) => state.remarks[ref]?.trim() ?? '';
const numbered = (texts) =>
  texts.length > 1 ? texts.map((text, i) => `${i + 1}. ${text}`).join('\n') : texts[0];
/** The case as plain text in the current language, with the reviewer's edit when there is one. */
const shown = (item) =>
  state.edits[item.ref] ?? {
    name: tx(item.title),
    precondition: tx(item.precondition),
    steps: item.steps.map(({ action, data: input, expected }) => [
      tx(action),
      input,
      numbered(expected.map(({ text }) => tx(text))),
    ]),
  };

const DECISIONS = {
  agree: () => [t('เห็นด้วย', 'Agreed'), 't-ok'],
  disagree: () => [t('ต้องแก้', 'Needs a fix'), 't-bad'],
};
const statusTag = ({ ref }) => {
  const decision = state.decisions[ref];
  return decision && tag(...DECISIONS[decision]());
};

const FILTERS = {
  all: [() => t('ทั้งหมด', 'All'), () => true],
  todo: [() => t('ต้องรีวิว', 'To review'), isTodo],
  fix: [() => t('ต้องแก้', 'Needs a fix'), ({ ref }) => state.decisions[ref] === 'disagree'],
  note: [
    () => t('มีโน้ต', 'With a note'),
    (item) => Boolean(remarkOf(item) || state.edits[item.ref]),
  ],
};
const visible = () => {
  const words = ui.query.trim().toLowerCase();
  return queue.filter(
    (item) =>
      FILTERS[ui.filter][1](item) &&
      (!words ||
        JSON.stringify([item.ref, item.technique, shown(item)])
          .toLowerCase()
          .includes(words)),
  );
};

/* Text */

/** "1. a 2. b" becomes ["a", "b"]. Splits only on numbers that continue the sequence. */
function parts(text) {
  if (!/^1\.\s/.test(text)) return [text];
  const found = [];
  let rest = text.replace(/^1\.\s+/, '');
  for (let n = 2; ; n++) {
    const next = new RegExp(`\\s${n}\\.\\s+`).exec(rest);
    if (!next) return [...found, rest];
    found.push(rest.slice(0, next.index));
    rest = rest.slice(next.index + next[0].length);
  }
}
/** Wording from the screen, in quotes, stands out. */
const rich = (text) =>
  text.split(/(".+?")/g).map((piece) => (/^".+"$/.test(piece) ? h('b', {}, piece) : piece));
function list(text) {
  const all = parts(text);
  return all.length < 2
    ? h('span', {}, rich(all[0]))
    : h(
        'ol',
        { class: 'l' },
        all.map((piece) => h('li', {}, rich(piece))),
      );
}

/* Header */

function header() {
  const fix = cases.filter(FILTERS.fix[1]).length;
  const done = cases.filter((item) => !isTodo(item)).length;
  const waiting = questions.filter((question) => !isAnswered(question)).length;
  const width = (count) => h('i', { style: `width:${(count / cases.length) * 100}%` });
  const tab = (view, ...label) =>
    h(
      'button',
      {
        type: 'button',
        'data-view': view,
        'aria-current': ui.view === view ? 'page' : null,
        onclick: () => go(view),
      },
      label,
    );
  return h(
    'header',
    {},
    h(
      'div',
      { class: 'head' },
      h(
        'div',
        {},
        h('h1', {}, `${feature} — Test Case Review`),
        h(
          'p',
          {},
          t(
            'Demo บนเว็บฝึกเทส Sauce Demo · สิ่งที่กดเก็บใน browser นี้เท่านั้น',
            'Demo on the practice shop Sauce Demo · your choices stay in this browser',
          ),
        ),
      ),
      h('div', { class: 'demo' }, homeLink(), languageButton(changeLanguage)),
      h(
        'div',
        { class: 'prog' },
        t('รีวิวแล้ว ', 'Reviewed '),
        h('b', {}, String(done)),
        t(` จาก ${cases.length} เคส`, ` of ${cases.length} cases`),
        h('div', { class: 'bar' }, width(done - fix), width(fix)),
      ),
    ),
    h(
      'div',
      { class: 'tabs' },
      tab('cases', t('เคส', 'Cases')),
      tab(
        'questions',
        t('คำถาม ', 'Questions '),
        waiting > 0 && tag(t(`${waiting} ข้อ`, String(waiting)), 't-mid'),
      ),
      tab('table', t('ตารางรวม', 'All cases')),
      tab('fields', 'Field Coverage'),
      h('span', { class: 'grow' }),
      button(t('ดาวน์โหลด CSV', 'Download CSV'), downloadCsv, { class: 'do' }),
      button(
        t('เริ่มใหม่', 'Start over'),
        () => {
          state = empty();
          persist();
          Object.assign(ui, {
            filter: 'all',
            query: '',
            open: {},
            picking: false,
            draft: null,
            extra: null,
          });
          openCase(queue[0].ref, 'list');
        },
        { class: 'do' },
      ),
    ),
  );
}
function changeLanguage() {
  ui.draft = null;
  draw();
}

/* Queue */

function filters() {
  return Object.entries(FILTERS).map(([key, [label, test]]) => {
    const count = cases.filter(test).length;
    return (
      (count > 0 || key === ui.filter || key === 'todo') &&
      button(
        `${label()} ${count}`,
        () => {
          ui.filter = key;
          ui.open = {};
          drawQueue();
        },
        { 'aria-pressed': String(ui.filter === key), 'data-key': `filter-${key}` },
      )
    );
  });
}

function queueEntry(item) {
  const { ref } = item;
  const current = ref === ui.ref && ui.extra === null;
  return h(
    'div',
    { class: `it${current ? ' on' : ''}` },
    ui.picking &&
      h('input', {
        type: 'checkbox',
        checked: ui.picked.has(ref),
        'aria-label': t(`เลือก ${ref}`, `Select ${ref}`),
        onchange: ({ target }) => {
          if (target.checked) ui.picked.add(ref);
          else ui.picked.delete(ref);
          $('#foot').replaceChildren(foot());
        },
      }),
    h(
      'button',
      {
        type: 'button',
        class: 'case',
        'aria-current': current ? 'true' : null,
        'data-key': `case-${ref}`,
        onclick: () => openCase(ref),
      },
      h('span', { class: 'row' }, h('span', {}, ref), statusTag(item)),
      h('span', { class: 'nm' }, shown(item).name),
    ),
  );
}

function group({ key, label }, found) {
  const all = queue.filter(({ module }) => module === key);
  const items = found.filter(({ module }) => module === key);
  if (!items.length) return null;
  const narrowed = ui.filter !== 'all' || Boolean(ui.query.trim());
  const done = all.filter((item) => !isTodo(item)).length;
  const open = ui.open[key] ?? narrowed;
  const count = narrowed
    ? t(`${items.length} เคส`, `${items.length} found`)
    : done === all.length
      ? t(`ครบ ${done}`, `All ${done}`)
      : `${done} / ${all.length}`;
  return [
    h(
      'button',
      {
        type: 'button',
        class: `mod${done === all.length ? ' done' : ''}`,
        'aria-expanded': String(open),
        'data-key': `mod-${key}`,
        onclick: () => {
          ui.open[key] = !open;
          drawQueue();
        },
      },
      h('span', {}, tx(label)),
      h('small', {}, count),
    ),
    open &&
      ui.picking &&
      h(
        'div',
        { class: 'addx' },
        button(
          t('เลือกทั้งหมวด', 'Select this group'),
          () => {
            for (const { ref } of items) ui.picked.add(ref);
            drawQueue();
          },
          { class: 'link', 'data-key': `pick-${key}` },
        ),
      ),
    open && items.map(queueEntry),
    open &&
      !narrowed &&
      !ui.picking && [
        state.extra.map(
          (extra, index) =>
            extra.module === key &&
            h(
              'div',
              { class: `it${ui.extra === index ? ' on' : ''}` },
              h(
                'button',
                { type: 'button', class: 'case', onclick: () => openExtra(index) },
                h('span', { class: 'row' }, t('เคสที่เสนอเพิ่ม', 'Suggested case')),
                h('span', { class: 'nm' }, extra.condition || t('ยังไม่ได้เขียน', 'Not written yet')),
              ),
            ),
        ),
        h(
          'div',
          { class: 'addx' },
          button(
            t('เสนอเคสเพิ่มในหมวดนี้', 'Suggest a case in this group'),
            () => {
              state.extra.push({ module: key, condition: '', expected: '' });
              persist();
              openExtra(state.extra.length - 1);
              $('#x-condition').focus();
            },
            { class: 'link' },
          ),
        ),
      ],
  ];
}

function foot() {
  const toggle = () => {
    ui.picking = !ui.picking;
    ui.picked.clear();
    drawQueue();
  };
  if (!ui.picking)
    return button(t('เลือกหลายเคส', 'Select several'), toggle, { 'data-key': 'picking' });
  const bulk = (decision, tone) =>
    button(
      decision === 'agree' ? t('เห็นด้วย', 'Agree') : t('ต้องแก้', 'Needs a fix'),
      () => {
        const refs = [...ui.picked];
        const before = { ...state.decisions };
        for (const ref of refs) state.decisions[ref] = decision;
        persist();
        ui.picking = false;
        ui.picked.clear();
        draw();
        toast(`${DECISIONS[decision]()[0]} ${refs.length} ${t('เคส', 'cases')}`, () => {
          state.decisions = before;
          persist();
          draw();
        });
      },
      { class: tone, disabled: !ui.picked.size },
    );
  return h(
    'div',
    { class: 'row' },
    h('b', { class: 'grow' }, t(`เลือกแล้ว ${ui.picked.size} เคส`, `${ui.picked.size} selected`)),
    bulk('agree', 'd-ok'),
    bulk('disagree', 'd-bad'),
    button(t('ยกเลิก', 'Cancel'), toggle, { 'data-key': 'picking' }),
  );
}

function groups() {
  const found = visible();
  if (found.length) return modules.map((module) => group(module, found));
  const words = ui.query.trim();
  return h(
    'p',
    { class: 'empty' },
    words
      ? t(`ไม่พบเคสที่มีคำว่า "${words}"`, `No case contains "${words}"`)
      : ui.filter === 'todo'
        ? t('รีวิวครบทุกเคสแล้ว', 'Every case is reviewed')
        : t('ไม่มีเคสในตัวกรองนี้', 'No case matches this filter'),
  );
}

/** Redraws the queue only, so typing in the search box is not interrupted. */
function drawQueue() {
  keepFocus(() => {
    $('#chips').replaceChildren(...h('div', {}, filters()).childNodes);
    $('#list').replaceChildren(...h('div', {}, groups()).childNodes);
    $('#foot').replaceChildren(foot());
  });
}

/* One case */

const field = (id, label, value, oninput, rows = 2) =>
  h(
    'div',
    { class: 'fld' },
    h('label', { htmlFor: id }, label),
    h('textarea', { id, rows, value, oninput: ({ target }) => oninput(target.value) }),
  );
const moduleName = (key) => tx(modules.find((module) => module.key === key).label);

function backRow() {
  return h(
    'div',
    { class: 'back' },
    button(
      t('รายการเคส', 'All cases'),
      () => {
        ui.screen = 'list';
        ui.draft = null;
        draw();
      },
      { class: 'link' },
    ),
    h('span', { class: 'grow' }),
    ui.extra === null &&
      !ui.draft && [
        button(t('ก่อนหน้า', 'Previous'), () => move(-1)),
        button(t('ถัดไป', 'Next'), () => move(1)),
      ],
  );
}

function caseView(item) {
  const { ref, priority, technique } = item;
  const view = shown(item);
  const sources = requirements.filter(({ id }) => item.requirements.includes(id));
  return [
    h(
      'div',
      {},
      h('small', {}, moduleName(item.module)),
      h(
        'div',
        { class: 'row' },
        h('b', {}, ref),
        priority !== 'Normal' && tag(priority, 't-bad'),
        tag(t('ยืนยันจากต้นทางแล้ว', 'Checked against the source'), 't-ok'),
        h('span', { class: 'grow' }),
        button(t('แก้เนื้อเคส', 'Edit case'), () => {
          ui.draft = structuredClone(view);
          draw();
          $('main').scrollTop = 0;
        }),
      ),
    ),
    h('h2', {}, view.name),
    state.edits[ref] &&
      h(
        'div',
        { class: 'box ed row' },
        h('span', { class: 'grow' }, t('เนื้อเคสนี้แก้ในหน้านี้แล้ว', 'This case was edited on this page')),
        button(t('ใช้เนื้อเดิม', 'Use the original'), () => {
          delete state.edits[ref];
          persist();
          draw();
        }),
      ),
    h(
      'dl',
      { class: 'pre' },
      h('dt', {}, t('ก่อนเริ่ม', 'Before')),
      h('dd', {}, list(view.precondition)),
      h('dt', {}, t('ที่มา', 'Source')),
      h(
        'dd',
        {},
        sources.map(({ id, text }) => h('div', {}, `${id}: ${tx(text)}`)),
      ),
      h('dt', {}, t('เทคนิค', 'Technique')),
      h('dd', {}, technique),
    ),
    h(
      'div',
      { class: 'steps' },
      h(
        'div',
        { class: 'step hd' },
        h('span', { class: 'n' }),
        h('span', {}, t('ทำอะไร', 'Do')),
        h('span', { class: 'exp' }, t('ต้องเห็นอะไร', 'Expect')),
      ),
      view.steps.map(([action, input, expected], index) =>
        h(
          'div',
          { class: 'step' },
          h('span', { class: 'n' }, String(index + 1)),
          h(
            'div',
            {},
            list(action),
            input && input !== '-' && h('div', { class: 'data' }, `${t('ข้อมูล', 'Data')}: ${input}`),
          ),
          h(
            'div',
            { class: 'exp' },
            h('span', { class: 'lb' }, t('ต้องเห็น', 'Expect')),
            list(expected),
          ),
        ),
      ),
    ),
  ];
}

function remarkLabel(item) {
  const need = state.decisions[item.ref] === 'disagree' && !remarkOf(item);
  return h(
    'label',
    { htmlFor: 'remark', class: need ? 'need' : '' },
    need
      ? t('บอกว่าต้องแก้เรื่องอะไร', 'Say what needs a fix')
      : t('ความเห็น (ไม่บังคับ)', 'Remark (optional)'),
  );
}
function actions(item) {
  const choice = (decision, label, tone) =>
    button(label, () => decide(item, decision), {
      class: tone,
      'aria-pressed': String(state.decisions[item.ref] === decision),
      'data-key': `decide-${decision}`,
    });
  return h(
    'div',
    { class: 'in' },
    h(
      'div',
      { class: 'fld' },
      remarkLabel(item),
      h('textarea', {
        id: 'remark',
        rows: 1,
        value: state.remarks[item.ref] ?? '',
        oninput: ({ target }) => {
          state.remarks[item.ref] = target.value;
          persist();
          $('label[for=remark]').replaceWith(remarkLabel(item));
        },
        onchange: drawQueue,
      }),
    ),
    h(
      'div',
      { class: 'dec' },
      button(t('ก่อนหน้า', 'Previous'), () => move(-1), { class: 'sm', 'data-key': 'previous' }),
      choice('agree', t('เห็นด้วย', 'Agree'), 'd-ok'),
      choice('disagree', t('ต้องแก้', 'Needs a fix'), 'd-bad'),
      button(t('ถัดไป', 'Next'), () => move(1), { class: 'sm', 'data-key': 'next' }),
    ),
  );
}

function editor({ ref }) {
  const { draft } = ui;
  const labels = [t('ทำอะไร', 'Do'), t('ข้อมูล', 'Data'), t('ต้องเห็นอะไร', 'Expect')];
  return [
    h('h2', {}, t(`แก้เนื้อเคส ${ref}`, `Edit ${ref}`)),
    field('ed-name', t('ชื่อเคส', 'Name'), draft.name, (value) => (draft.name = value), 1),
    field(
      'ed-before',
      t('ก่อนเริ่ม (Precondition)', 'Before (precondition)'),
      draft.precondition,
      (value) => (draft.precondition = value),
    ),
    draft.steps.map((step, index) =>
      h(
        'div',
        { class: 'fld' },
        h('b', {}, t(`ขั้นที่ ${index + 1}`, `Step ${index + 1}`)),
        h(
          'div',
          { class: 'es' },
          labels.map((label, column) =>
            field(
              `ed-${index}-${column}`,
              label,
              step[column],
              (value) => (step[column] = value),
              3,
            ),
          ),
          draft.steps.length > 1 &&
            button(
              t('ลบขั้นนี้', 'Remove step'),
              () => {
                draft.steps.splice(index, 1);
                draw();
              },
              { class: 'link' },
            ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'row' },
      button(
        t('เพิ่มขั้น', 'Add a step'),
        () => {
          draft.steps.push(['', '', '']);
          draw();
          $(`#ed-${draft.steps.length - 1}-0`).focus();
        },
        { class: 'link' },
      ),
      h('span', { class: 'grow' }),
      button(t('ยกเลิก', 'Cancel'), () => {
        ui.draft = null;
        draw();
      }),
      button(
        t('บันทึกการแก้', 'Save the edit'),
        () => {
          const steps = draft.steps.filter((step) => step.join('').trim());
          state.edits[ref] = { ...draft, steps: steps.length ? steps : [['', '', '']] };
          persist();
          ui.draft = null;
          draw();
        },
        { class: 'ac' },
      ),
    ),
  ];
}

function extraView(extra) {
  const write = (name) => (value) => {
    extra[name] = value;
    persist();
  };
  return [
    h('small', {}, moduleName(extra.module)),
    h('h2', {}, t('เสนอเคสเพิ่ม', 'Suggest a case')),
    field(
      'x-condition',
      t('เงื่อนไขและขั้นตอน', 'Condition and steps'),
      extra.condition,
      write('condition'),
      4,
    ),
    field('x-expected', t('ผลที่ต้องเห็น', 'Expected result'), extra.expected, write('expected'), 3),
    h(
      'div',
      { class: 'row' },
      button(t('ลบเคสที่เสนอ', 'Remove this suggestion'), () => {
        state.extra.splice(ui.extra, 1);
        persist();
        ui.extra = null;
        ui.screen = 'list';
        draw();
      }),
    ),
  ];
}

/* Other tabs */

const caseLink = (ref) => button(ref, () => openCase(ref), { class: 'link' });

function questionsView() {
  return questions.map((question) => {
    const { id, requirement, text } = question;
    const status = () =>
      isAnswered(question)
        ? tag(t('ตอบแล้ว', 'Answered'), 't-ok')
        : tag(t('รอคำตอบ', 'Waiting for an answer'), 't-mid');
    const row = h(
      'div',
      { class: 'row' },
      h('b', {}, `${t('คำถาม', 'Question')} ${id} · ${requirement}`),
      status(),
    );
    return h(
      'div',
      { class: 'q' },
      row,
      h('p', { class: 't' }, tx(text)),
      h('textarea', {
        id,
        rows: 2,
        value: state.answers[id] ?? '',
        'aria-label': t(`คำตอบ ${id}`, `Answer ${id}`),
        placeholder: t('พิมพ์คำตอบ', 'Type the answer'),
        oninput: ({ target }) => {
          state.answers[id] = target.value;
          persist();
          row.lastChild.replaceWith(status());
        },
        onchange: () => $('header').replaceWith(header()),
      }),
    );
  });
}

const heads = (names) =>
  h(
    'thead',
    {},
    h(
      'tr',
      {},
      names.map((name, index) => h('th', { scope: 'col', class: index ? '' : 'first' }, name)),
    ),
  );
const scroller = (label, tall, ...content) =>
  h(
    'div',
    { class: `scroll${tall ? ' tall' : ''}`, tabIndex: 0, role: 'group', 'aria-label': label },
    h('table', {}, content),
  );

function tableView() {
  const names = [
    t('เคส', 'Case'),
    t('รีวิว', 'Review'),
    t('ชื่อเคส', 'Name'),
    t('ต้องเห็นอะไร', 'Expect'),
    t('เทคนิค', 'Technique'),
    ...requirements.map(({ id }) => id),
  ];
  const row = (item) => {
    const { name, steps } = shown(item);
    return h(
      'tr',
      {},
      h('td', { class: 'first' }, caseLink(item.ref)),
      h('td', {}, statusTag(item) || h('span', { class: 'mut' }, t('ยังไม่รีวิว', 'Not reviewed'))),
      h('td', { class: 'c-name' }, name),
      h(
        'td',
        { class: 'c-exp' },
        steps.map(([, , expected], index) =>
          h(
            'div',
            {},
            steps.length > 1 && h('small', {}, t(`ขั้นที่ ${index + 1}`, `Step ${index + 1}`)),
            list(expected),
          ),
        ),
      ),
      h('td', {}, item.technique),
      requirements.map(({ id }) =>
        h('td', { class: 'x' }, item.requirements.includes(id) ? '✓' : ''),
      ),
    );
  };
  return scroller(
    t('ตารางรวม', 'All cases'),
    true,
    heads(names),
    modules.map(({ key, label }) => {
      const items = queue.filter(({ module }) => module === key);
      return h(
        'tbody',
        {},
        h(
          'tr',
          { class: 'g' },
          h(
            'td',
            { colSpan: names.length },
            `${tx(label)} · ${items.length} ${t('เคส', items.length === 1 ? 'case' : 'cases')}`,
          ),
        ),
        items.map(row),
      );
    }),
  );
}

function fieldsView() {
  const cell = (value) => {
    if (value == null) return h('td', { class: 'na' }, t('ไม่เกี่ยว', 'Not relevant'));
    if (typeof value !== 'string') return h('td', {}, value.map(caseLink));
    return h(
      'td',
      { class: 'wait' },
      button(
        t(`รอคำถาม ${value}`, `Waiting for ${value}`),
        () => {
          go('questions');
          $(`#${value}`).focus();
        },
        { class: 'link' },
      ),
    );
  };
  const waiting = coverage.fields
    .flatMap(({ cells }) => cells)
    .filter((value) => typeof value === 'string').length;
  return [
    h(
      'div',
      { class: 'row' },
      h('h3', {}, t('ฟอร์มข้อมูลผู้ซื้อ', 'Buyer details form')),
      tag(t(`รอคำตอบ ${waiting} ช่อง`, `${waiting} waiting for an answer`), 't-mid'),
    ),
    scroller(
      'Field Coverage',
      false,
      heads([t('ช่องบนหน้าจอ', 'Field on the screen'), ...coverage.types.map(tx)]),
      h(
        'tbody',
        {},
        coverage.fields.map(({ name, cells }) =>
          h('tr', {}, h('td', { class: 'c-name' }, h('b', {}, name)), cells.map(cell)),
        ),
      ),
    ),
  ];
}

/* Moving around */

const setHash = (hash) => history.replaceState(null, '', `#${hash}`);
const reveal = () => $('.it.on')?.scrollIntoView({ block: 'nearest' });

function go(view) {
  ui.view = view;
  ui.draft = null;
  draw();
  setHash(view === 'cases' ? ui.ref : view);
}
function openCase(ref, screen = 'case') {
  Object.assign(ui, { view: 'cases', ref, extra: null, draft: null, screen });
  ui.open[byRef[ref].module] = true;
  draw();
  $('main').scrollTop = 0;
  setHash(ref);
  reveal();
}
function openExtra(index) {
  Object.assign(ui, { extra: index, draft: null, screen: 'case' });
  draw();
}
function move(direction) {
  let items = visible();
  if (!items.includes(byRef[ui.ref])) items = queue;
  const next = items[items.indexOf(byRef[ui.ref]) + direction];
  if (next) openCase(next.ref);
}

function decide(item, decision) {
  const { ref } = item;
  const before = state.decisions[ref];
  const set = (value) => {
    if (value) state.decisions[ref] = value;
    else delete state.decisions[ref];
    persist();
  };
  // Pressing the chosen answer again clears it.
  set(before === decision ? undefined : decision);
  if (before === decision || decision === 'disagree') {
    draw();
    if (before !== decision) $('#remark').focus();
    return;
  }
  const at = queue.indexOf(item);
  const next = [...queue.slice(at + 1), ...queue.slice(0, at)].find(isTodo);
  if (next) openCase(next.ref);
  else draw();
  toast(
    t(`${ref} เห็นด้วยแล้ว`, `${ref} agreed`) +
      (next ? '' : t(' · รีวิวครบทุกเคส', ' · every case is reviewed')),
    () => {
      set(before);
      openCase(ref);
    },
  );
}

let toastTimer;
function toast(message, undo) {
  clearTimeout(toastTimer);
  const box = $('#toast');
  box.replaceChildren(
    h('span', {}, message),
    button(t('เลิกทำ', 'Undo'), () => {
      box.hidden = true;
      undo();
    }),
  );
  box.hidden = false;
  toastTimer = setTimeout(() => (box.hidden = true), 6000);
}

function downloadCsv() {
  const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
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
  const rows = queue.flatMap((item) => {
    const { name, precondition, steps } = shown(item);
    return steps.map((step, index) => [
      item.ref,
      name,
      item.priority,
      precondition,
      index + 1,
      ...step,
    ]);
  });
  const csv = `\ufeff${[head, ...rows].map((row) => row.map(quote).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  h('a', { href: url, download: 'checkout-test-cases.csv' }).click();
  URL.revokeObjectURL(url);
}

/* Drawing */

/** Runs a redraw without losing the keyboard position. */
function keepFocus(redraw) {
  const key = document.activeElement?.dataset?.key;
  redraw();
  if (key) $(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

function casesView() {
  const extra = ui.extra === null ? null : state.extra[ui.extra];
  const item = byRef[ui.ref];
  const reading = !extra && !ui.draft;
  return h(
    'div',
    { class: 'cases' },
    h(
      'nav',
      { 'aria-label': t('รายการเคส', 'Cases') },
      h(
        'div',
        { class: 'find' },
        h('input', {
          type: 'search',
          value: ui.query,
          autocomplete: 'off',
          'aria-label': t('ค้นหาเคส', 'Find a case'),
          placeholder: t('ค้นหารหัส ชื่อ หรือขั้นตอน', 'Find by id, name or step'),
          oninput: ({ target }) => {
            ui.query = target.value;
            ui.open = {};
            drawQueue();
          },
        }),
        h('div', { class: 'chips', id: 'chips' }, filters()),
      ),
      h('div', { id: 'list' }, groups()),
      h('div', { class: 'foot', id: 'foot' }, foot()),
    ),
    h(
      'main',
      {},
      h(
        'div',
        { class: 'in' },
        backRow(),
        extra ? extraView(extra) : ui.draft ? editor(item) : caseView(item),
      ),
    ),
    reading && h('section', { id: 'act', 'aria-label': t('ผลรีวิว', 'Your review') }, actions(item)),
  );
}

const PAGES = { questions: questionsView, table: tableView, fields: fieldsView };

function draw() {
  const scroll = ['#list', 'main'].map((selector) => [selector, $(selector)?.scrollTop ?? 0]);
  document.body.dataset.screen = ui.view === 'cases' ? ui.screen : 'page';
  keepFocus(() =>
    $('#app').replaceChildren(
      header(),
      ui.view === 'cases'
        ? casesView()
        : h(
            'main',
            { class: 'page' },
            h('div', { class: ui.view === 'questions' ? 'in' : 'in wide' }, PAGES[ui.view]()),
          ),
    ),
  );
  for (const [selector, top] of scroll) if ($(selector)) $(selector).scrollTop = top;
}

function openHash() {
  const hash = decodeURIComponent(location.hash.slice(1));
  if (byRef[hash]) openCase(hash);
  else if (PAGES[hash]) go(hash);
  else return false;
  return true;
}

document.body.append(h('div', { id: 'toast', role: 'status', hidden: true }));
document.addEventListener('keydown', (event) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(event.target.tagName);
  if (ui.view !== 'cases' || ui.draft || ui.extra !== null || typing) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  move(direction);
});
window.addEventListener('hashchange', openHash);
if (!openHash()) openCase((queue.find(isTodo) ?? queue[0]).ref, 'list');
