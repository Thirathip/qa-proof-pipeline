import { data, h, homeLink, languageButton, load, locale, save, t, tx } from './ui.js';

const cases = data.results.map(({ testCase, evidence, verdict }) => ({
  ...testCase,
  evidence,
  ...verdict,
  notes: data.notes.filter(({ ref }) => ref === testCase.ref),
}));
/** ref → every decision made on the case, oldest first. The last one counts. */
let history = load('proof', {});

const GROUPS = {
  todo: [() => t('รอตัดสิน', 'To decide'), 'mid'],
  retest: [() => t('รอ retest', 'To retest'), 'bad'],
  fix: [() => t('รอแก้', 'To fix'), 'neutral'],
  pass: [() => 'Pass', 'ok'],
};
const REASONS = {
  app: [
    () => t('แอปทำงานผิด', 'The app is wrong'),
    () => t('เปิด bug แล้วรอ retest หลังแก้', 'Open a bug, then retest after the fix'),
  ],
  expected: [
    () => t('Expected ผิด', 'The expected result is wrong'),
    () => t('ส่งกลับไปแก้ test case', 'Send the case back to be corrected'),
  ],
  test: [
    () => t('เทสหรือข้อมูลผิด', 'The test or its data is wrong'),
    () => t('แก้เทสแล้วรันใหม่', 'Fix the test and run it again'),
  ],
};

const last = ({ ref }) => history[ref]?.at(-1);
function groupOf(item) {
  const decision = last(item);
  if (!decision) return 'todo';
  if (decision.result === 'pass') return 'pass';
  return decision.reason === 'app' ? 'retest' : 'fix';
}
const checkOf = (item, id) => item.evidence?.checks.find((check) => check.id === id);
const noteOf = (item, id) => item.notes.find(({ expected }) => expected === id);

function stateOf(item, id) {
  const check = checkOf(item, id);
  if (item.status === 'rerun') return 'old';
  if (!check) return 'missing';
  if (!check.ok) return 'fail';
  return noteOf(item, id) ? 'judge' : 'pass';
}
const STATES = {
  pass: [() => t('ผ่าน', 'Passed'), 'ok'],
  fail: [() => t('ไม่ผ่าน', 'Failed'), 'bad'],
  judge: [() => t('ต้องดู', 'Look'), 'mid'],
  missing: [() => t('ไม่มีเทส', 'No check'), 'mid'],
  old: [() => t('ยังไม่รัน', 'Not run'), 'neutral'],
};

/** Opens a case at the step that needs a look. */
function firstStep(item) {
  const has = (state) =>
    item.steps.findIndex(({ expected }) => expected.some(({ id }) => stateOf(item, id) === state));
  return Math.max(0, has('fail') >= 0 ? has('fail') : has('judge'));
}

let current = cases.find(({ ref }) => `#${ref}` === location.hash) ?? cases[0];
let screen = location.hash ? 'case' : 'list';
let step = firstStep(current);
let filter = 'all';
let query = '';
let zoomed = false;
let asking = false;
let confirmBulk = false;
let toastTimer;

function need(item) {
  const group = groupOf(item);
  if (group === 'pass') return t('ตัดสินแล้ว', 'Decided');
  if (group === 'retest') return t('retest หลังแก้ bug', 'Retest after the bug is fixed');
  if (group === 'fix')
    return tx({
      th: `${REASONS[last(item).reason][0]()} รอแก้`,
      en: `Waiting: ${REASONS[last(item).reason][0]().toLowerCase()}`,
    });
  const count = (state) =>
    item.steps.flatMap(({ expected }) => expected).filter(({ id }) => stateOf(item, id) === state)
      .length;
  return {
    ready: t('ผ่านครบทุกข้อ', 'Every expected result passed'),
    failed: t(`automate ไม่ผ่าน ${count('fail')} ข้อ`, `${count('fail')} expected result failed`),
    review: count('judge')
      ? t(`ดู ${count('judge')} ข้อที่ AI ไม่แน่ใจ`, `Look at ${count('judge')} AI doubt`)
      : t('ดูเหตุผลใน "รายละเอียดการรัน"', 'See the reason in "Run details"'),
    rerun: t('ผล automate เก่าแล้ว ต้องรันใหม่', 'The result is outdated, run it again'),
  }[item.status];
}

const tag = (label, tone) => h('span', { class: `tag ${tone}` }, label);
const groupTag = (item) => {
  const [label, tone] = GROUPS[groupOf(item)];
  return tag(label(), tone);
};
const button = (label, onclick, props = {}) =>
  h('button', { type: 'button', onclick, ...props }, label);
const when = (time) =>
  new Date(time).toLocaleString(locale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

const shown = () =>
  cases.filter(
    (item) =>
      (filter === 'all' || groupOf(item) === filter) &&
      `${item.ref} ${item.title.th} ${item.title.en}`.toLowerCase().includes(query),
  );

/* Deciding */

function decide(items, decision, label) {
  for (const { ref } of items)
    history[ref] = [...(history[ref] ?? []), { ...decision, at: Date.now() }];
  save('proof', history);
  asking = false;
  confirmBulk = false;
  const start = cases.indexOf(items.at(-1));
  const next = [...cases.slice(start + 1), ...cases.slice(0, start)].find(
    (item) => groupOf(item) === 'todo',
  );
  if (next) open(next, screen);
  else draw();
  toast(items, label);
}

function undo(items) {
  for (const { ref } of items) {
    history[ref] = (history[ref] ?? []).slice(0, -1);
    if (!history[ref].length) delete history[ref];
  }
  save('proof', history);
  document.querySelector('#toast').hidden = true;
  asking = false;
  open(items[0], screen);
}

function toast(items, label) {
  const name = items.length > 1 ? t(`${items.length} เคส`, `${items.length} cases`) : items[0].ref;
  const box = document.querySelector('#toast');
  box.replaceChildren(
    h('span', {}, `${name} ${label}`),
    button(t('เลิกทำ', 'Undo'), () => undo(items)),
  );
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 8000);
}

/* Moving around */

function open(item, to = 'case') {
  current = item;
  step = firstStep(item);
  zoomed = false;
  asking = false;
  screen = to;
  window.history.replaceState(null, '', `#${item.ref}`);
  draw();
  document.querySelector('main').scrollTop = 0;
  document.querySelector('.case[aria-current]')?.scrollIntoView({ block: 'nearest' });
}
function move(by) {
  const list = shown().includes(current) ? shown() : cases;
  open(list[(list.indexOf(current) + by + list.length) % list.length]);
}

/* Drawing */

function draw() {
  document.body.dataset.screen = screen;
  const done = cases.filter((item) => groupOf(item) !== 'todo').length;
  document.querySelector('#top').replaceChildren(
    h('h1', {}, `${data.feature} · Proof`),
    homeLink(),
    languageButton(() => {
      drawFrame();
      draw();
    }),
    button(
      t('เริ่มใหม่', 'Start over'),
      () => {
        history = {};
        save('proof', history);
        filter = 'all';
        document.querySelector('#toast').hidden = true;
        open(cases[0], screen);
      },
      { class: 'link' },
    ),
    h(
      'div',
      { class: 'progress' },
      h(
        'span',
        { role: 'status' },
        t('ตัดสินแล้ว ', 'Decided '),
        h('b', {}, String(done)),
        ` / ${cases.length}`,
      ),
      h('div', { class: 'bar' }, h('i', { style: `width:${(done / cases.length) * 100}%` })),
    ),
  );
  drawList();
  drawMain();
  drawSide();
}

function drawList() {
  const count = (key) =>
    (key === 'all' ? cases : cases.filter((item) => groupOf(item) === key)).length;
  document.querySelector('#filters').replaceChildren(
    ...['all', ...Object.keys(GROUPS)].map((key) =>
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': String(filter === key),
          onclick: () => {
            filter = key;
            drawList();
          },
        },
        `${key === 'all' ? t('ทั้งหมด', 'All') : GROUPS[key][0]()} `,
        h('b', {}, String(count(key))),
      ),
    ),
  );
  const rows = shown();
  const ready = rows.filter((item) => item.status === 'ready' && groupOf(item) === 'todo');
  document.querySelector('#list').replaceChildren(
    ...rows.map((item) =>
      h(
        'button',
        {
          type: 'button',
          class: 'case',
          'aria-current': item === current ? 'true' : null,
          onclick: () => open(item),
        },
        h('span', { class: 'between' }, h('b', {}, item.ref), groupTag(item)),
        h('span', { class: 'name' }, tx(item.title)),
        h('small', {}, need(item)),
      ),
    ),
    rows.length ? '' : h('p', { class: 'empty' }, t('ไม่มีเคสในกลุ่มนี้', 'No cases in this group')),
    ready.length > 1
      ? h(
          'div',
          { class: 'bulk' },
          button(
            confirmBulk
              ? t(
                  `กดอีกครั้งเพื่อ Pass ${ready.length} เคส`,
                  `Press again to pass ${ready.length} cases`,
                )
              : t(
                  `Pass ${ready.length} เคสที่ผ่านครบทุกข้อ`,
                  `Pass the ${ready.length} cases without doubts`,
                ),
            () => {
              if (confirmBulk) decide(ready, { result: 'pass' }, 'Pass');
              else {
                confirmBulk = true;
                drawList();
              }
            },
          ),
        )
      : '',
  );
}

function drawMain() {
  const item = current;
  const list = shown().includes(item) ? shown() : cases;
  const { action, data: used } = item.steps[step];
  const shot = item.evidence?.steps.find(({ number }) => number === step + 1)?.screenshot;
  document.querySelector('main').replaceChildren(
    h(
      'div',
      { class: 'between' },
      h(
        'div',
        { class: 'row' },
        button(
          t('‹ รายการเคส', '‹ Cases'),
          () => {
            screen = 'list';
            draw();
          },
          { class: 'link back' },
        ),
        h('b', {}, item.ref),
        groupTag(item),
      ),
      h(
        'div',
        { class: 'row' },
        button('‹', () => move(-1), { 'aria-label': t('เคสก่อนหน้า', 'Previous case') }),
        h('small', {}, `${list.indexOf(item) + 1} / ${list.length}`),
        button('›', () => move(1), { 'aria-label': t('เคสถัดไป', 'Next case') }),
      ),
    ),
    h('h2', {}, tx(item.title)),
    h(
      'div',
      { class: 'row' },
      item.steps.map(({ expected }, index) => {
        const states = expected.map(({ id }) => stateOf(item, id));
        const flag = states.includes('fail')
          ? t(' ไม่ผ่าน', ' failed')
          : states.includes('judge')
            ? t(' ต้องดู', ' look')
            : '';
        return h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(index === step),
            onclick: () => {
              step = index;
              zoomed = false;
              drawMain();
              drawSide();
            },
          },
          h('b', {}, `S${index + 1}`),
          flag,
        );
      }),
    ),
    h(
      'p',
      {},
      h('b', {}, tx(action)),
      used !== '-' && h('span', { class: 'muted' }, t(` · ใช้ ${used}`, ` · with ${used}`)),
    ),
    shot
      ? h(
          'div',
          { class: `picture${zoomed ? ' zoomed' : ''}` },
          h(
            'button',
            {
              type: 'button',
              'aria-label': zoomed ? t('ย่อรูป', 'Shrink picture') : t('ขยายรูป', 'Enlarge picture'),
              onclick: () => {
                zoomed = !zoomed;
                drawMain();
              },
            },
            h('img', {
              src: `evidence/${shot}`,
              alt: t(
                `หน้าจอหลังทำ step ${step + 1} ของ ${item.ref}`,
                `Screen after step ${step + 1} of ${item.ref}`,
              ),
            }),
          ),
        )
      : h('p', { class: 'nothing' }, t('ไม่มีรูปของ step นี้', 'No picture of this step')),
  );
}

function drawSide() {
  const item = current;
  const runTag = {
    ready: ['ok', t('ผ่าน', 'Passed')],
    review: ['ok', t('ผ่าน', 'Passed')],
    failed: ['bad', t('ไม่ผ่าน', 'Failed')],
    rerun: ['neutral', t('ผลเก่า', 'Outdated')],
  }[item.status];
  document.querySelector('#side').replaceChildren(
    h(
      'div',
      { class: 'history' },
      h(
        'div',
        {},
        h('span', { class: 'muted' }, t('รันเทส', 'Test run')),
        tag(runTag[1], runTag[0]),
        h('span', {}, item.evidence ? `automate ${when(item.evidence.finishedAt)}` : '-'),
      ),
      (history[item.ref] ?? []).map(({ result, reason, bug, at }, index) =>
        h(
          'div',
          {},
          h('span', { class: 'muted' }, t(`รอบ ${index + 1}`, `Round ${index + 1}`)),
          tag(result === 'pass' ? 'Pass' : 'Fail', result === 'pass' ? 'ok' : 'bad'),
          h(
            'span',
            {},
            [reason && REASONS[reason][0](), bug, when(at)].filter(Boolean).join(' · '),
          ),
        ),
      ),
    ),
    ...(asking ? whyForm() : expectedList(item)),
  );
  drawActions(item);
}

function expectedList(item) {
  return [
    h('h3', {}, t('Expected และผลจาก automate', 'Expected results and what the test found')),
    ...item.steps[step].expected.map(({ id, text }) => {
      const state = stateOf(item, id);
      const [label, tone] = STATES[state];
      const { expected, received } = checkOf(item, id) ?? {};
      return h(
        'div',
        { class: 'item' },
        h('div', {}, tag(label(), tone), h('small', {}, `E${id}`)),
        h(
          'div',
          {},
          h('p', {}, tx(text)),
          state === 'fail' &&
            received &&
            h(
              'p',
              { class: 'found bad-text' },
              t(`คาดว่า ${expected}`, `Expected ${expected}`),
              h('br'),
              t(`ได้ ${received}`, `Received ${received}`),
            ),
          state === 'judge' &&
            h('p', { class: 'found mid-text' }, h('b', {}, 'AI: '), tx(noteOf(item, id).note)),
        ),
      );
    }),
    h('details', {}, h('summary', {}, 'Precondition'), h('p', {}, tx(item.precondition))),
    h(
      'details',
      {},
      h('summary', {}, t('รายละเอียดการรัน', 'Run details')),
      item.reasons.length > 0 &&
        h(
          'ul',
          {},
          item.reasons.map((reason) => h('li', {}, tx(reason))),
        ),
      item.evidence &&
        h(
          'p',
          {},
          `${item.evidence.browser} · ${t('รันซ้ำ', 'retries')} ${item.evidence.retry} · ${t('รุ่นของเคส', 'case version')} ${item.evidence.fingerprint}`,
        ),
    ),
  ];
}

function whyForm() {
  let bug = current.knownBug ?? '';
  return [
    h('h3', {}, t('Fail เพราะอะไร', 'Why does it fail?')),
    ...Object.entries(REASONS).map(([reason, [title, hint]]) =>
      h(
        'button',
        {
          type: 'button',
          class: 'why',
          onclick: () =>
            decide(
              [current],
              {
                result: 'fail',
                reason,
                ...(reason === 'app' && bug.trim() && { bug: bug.trim() }),
              },
              `Fail · ${title()}`,
            ),
        },
        h('b', {}, title()),
        h('span', {}, hint()),
      ),
    ),
    h('label', { for: 'bug' }, t('เลข bug (ใส่เมื่อแอปทำงานผิด)', 'Bug id (when the app is wrong)')),
    h('input', { id: 'bug', value: bug, oninput: ({ target }) => (bug = target.value) }),
  ];
}

function drawActions(item) {
  const group = groupOf(item);
  const area = document.querySelector('#actions');
  if (asking) {
    area.replaceChildren(
      button(t('กลับ', 'Back'), () => {
        asking = false;
        drawSide();
      }),
    );
    return;
  }
  const outdated = item.status === 'rerun';
  const canDecide = (group === 'todo' && !outdated) || group === 'retest';
  const retest = group === 'retest' ? 'Retest ' : '';
  area.replaceChildren(
    ...[
      h('p', { class: 'need' }, need(item)),
      item.knownBug &&
        h(
          'a',
          { href: 'https://github.com/Thirathip/playwright-e2e-demo/blob/main/docs/BUGS.md' },
          t(`ดู ${item.knownBug}`, `See ${item.knownBug}`),
        ),
      h(
        'div',
        { class: 'buttons' },
        canDecide &&
          button(`${retest}Pass`, () => decide([item], { result: 'pass' }, 'Pass'), {
            class: 'ok-button',
          }),
        canDecide &&
          button(
            `${retest}Fail`,
            () => {
              asking = true;
              drawSide();
              document.querySelector('#side').scrollTop = 0;
            },
            { class: 'bad-button' },
          ),
        group !== 'todo' && button(t('ย้อนผลล่าสุด', 'Undo last result'), () => undo([item])),
      ),
    ].filter(Boolean),
  );
}

function drawFrame() {
  document.querySelector('#app').replaceChildren(
    h('header', { id: 'top' }),
    h(
      'div',
      { class: 'columns' },
      h(
        'nav',
        { 'aria-label': t('คิวเคส', 'Case queue') },
        h(
          'div',
          { class: 'find' },
          h('input', {
            type: 'search',
            value: query,
            'aria-label': t('ค้นหาเคส', 'Find a case'),
            placeholder: t('ค้นหารหัสหรือชื่อเคส', 'Find by id or name'),
            oninput: ({ target }) => {
              query = target.value.trim().toLowerCase();
              drawList();
            },
          }),
          h('div', { id: 'filters' }),
        ),
        h('div', { id: 'list', tabIndex: 0, role: 'group', 'aria-label': t('รายการเคส', 'Cases') }),
      ),
      h('main', { tabIndex: 0 }),
      h(
        'aside',
        { 'aria-label': t('ผลของเคส', 'Result of the case') },
        h('div', { id: 'side', tabIndex: 0, role: 'group', 'aria-label': 'Expected' }),
        h('div', { id: 'actions' }),
      ),
    ),
    h('div', { id: 'toast', role: 'status', hidden: true }),
  );
}

window.addEventListener('hashchange', () => {
  const item = cases.find(({ ref }) => `#${ref}` === location.hash);
  if (item && item !== current) open(item);
});
drawFrame();
draw();
