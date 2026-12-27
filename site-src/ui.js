/** Small helpers shared by the two pages. Text is always set as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'class') node.className = value;
    else if (name in node) node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat(9).filter((child) => child != null && child !== false));
  return node;
}

export const data = JSON.parse(document.querySelector('#data').textContent);

/** Keeps choices in this browser. Works without storage too, for one visit. */
export function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`qa-proof-pipeline:${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(`qa-proof-pipeline:${key}`, JSON.stringify(value));
  } catch {
    // Storage is blocked: the copy in memory still works.
  }
}

let lang = load('lang', 'th') === 'en' ? 'en' : 'th';
document.documentElement.lang = lang;
export const t = (th, en) => (lang === 'th' ? th : en);
/** Picks the current language of a { th, en } text. */
export const tx = (text) => text[lang];
export const locale = () => t('th-TH', 'en-GB');

export const languageButton = (redraw) =>
  h(
    'button',
    {
      type: 'button',
      class: 'lang',
      onclick: () => {
        lang = lang === 'th' ? 'en' : 'th';
        document.documentElement.lang = lang;
        save('lang', lang);
        redraw();
      },
    },
    t('English', 'ภาษาไทย'),
  );

export const homeLink = () => h('a', { href: 'index.html' }, t('เกี่ยวกับ demo นี้', 'About this demo'));
