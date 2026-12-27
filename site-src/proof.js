import { copyText, createStore } from './store.js';

const store = createStore('qa-proof-pipeline:proof');
const cases = [...document.querySelectorAll('article')];
const decidable = cases.filter((card) => card.querySelector('[data-choice]'));

function render() {
  const count = { Pass: 0, Fail: 0 };
  for (const card of decidable) {
    const { choice, reason = '' } = store.get(card.dataset.ref);
    // A Fail counts only once it says why.
    const complete = choice === 'Pass' || (choice === 'Fail' && reason);
    if (complete) count[choice]++;
    card.dataset.decided = complete ? choice : '';
    for (const button of card.querySelectorAll('[data-choice]'))
      button.setAttribute('aria-pressed', String(button.dataset.choice === choice));
    card.querySelector('[data-why]').hidden = choice !== 'Fail';
    card.querySelector('[data-reason]').value = reason;
  }
  const left = cases.length - count.Pass - count.Fail;
  document.querySelector('#progress').textContent =
    `${count.Pass} passed, ${count.Fail} failed, ${left} to decide`;
}

for (const card of decidable) {
  const { ref } = card.dataset;
  card.addEventListener('click', ({ target }) => {
    const choice = target.dataset?.choice;
    if (!choice) return;
    const next = store.get(ref).choice === choice ? undefined : choice;
    store.set(ref, { choice: next, reason: '' });
    render();
  });
  card.querySelector('[data-reason]').addEventListener('change', ({ target }) => {
    store.set(ref, { reason: target.value });
    render();
  });
}

document.querySelector('#approve-ready')?.addEventListener('click', () => {
  for (const { dataset } of decidable)
    // Never replaces a decision someone already made.
    if (dataset.status === 'ready' && !store.get(dataset.ref).choice)
      store.set(dataset.ref, { choice: 'Pass' });
  render();
});

const filters = [...document.querySelectorAll('[data-filter]')];
function show(filter) {
  for (const button of filters)
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  for (const card of cases) card.hidden = filter !== 'all' && card.dataset.status !== filter;
}
for (const button of filters) button.addEventListener('click', () => show(button.dataset.filter));

document.querySelector('#copy').addEventListener('click', ({ target }) => {
  const lines = cases.map(({ dataset: { ref } }) => {
    const { choice, reason } = store.get(ref);
    if (!choice || (choice === 'Fail' && !reason)) return `${ref}: Not decided`;
    return `${ref}: ${choice}${reason ? ` (${reason})` : ''}`;
  });
  copyText(target, lines.join('\n'));
});
document.querySelector('#reset').addEventListener('click', () => {
  store.clear();
  show('all');
  render();
});
render();
