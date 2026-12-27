import { copyText, createStore } from './store.js';

const store = createStore('qa-proof-pipeline:review');
const cases = [...document.querySelectorAll('article')];

function render() {
  let agreed = 0;
  let disagreed = 0;
  for (const card of cases) {
    const { choice, remark = '' } = store.get(card.dataset.ref);
    if (choice === 'Agree') agreed++;
    if (choice === 'Disagree') disagreed++;
    card.dataset.decided = choice ?? '';
    for (const button of card.querySelectorAll('[data-choice]'))
      button.setAttribute('aria-pressed', String(button.dataset.choice === choice));
    const input = card.querySelector('[data-remark]');
    if (input.value !== remark) input.value = remark;
  }
  const left = cases.length - agreed - disagreed;
  document.querySelector('#progress').textContent =
    `${agreed} agreed, ${disagreed} to change, ${left} left`;
}

for (const card of cases) {
  const { ref } = card.dataset;
  card.addEventListener('click', ({ target }) => {
    const choice = target.dataset?.choice;
    if (!choice) return;
    store.set(ref, { choice: store.get(ref).choice === choice ? undefined : choice });
    render();
  });
  card.querySelector('[data-remark]').addEventListener('input', ({ target }) => {
    store.set(ref, { remark: target.value });
  });
}

document.querySelector('#copy').addEventListener('click', ({ target }) => {
  const lines = cases.map(({ dataset: { ref } }) => {
    const { choice = 'Not reviewed', remark } = store.get(ref);
    return `${ref}: ${choice}${remark ? ` (${remark})` : ''}`;
  });
  copyText(target, lines.join('\n'));
});
document.querySelector('#reset').addEventListener('click', () => {
  store.clear();
  render();
});
render();
