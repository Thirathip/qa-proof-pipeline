/** Keeps the visitor's choices in this browser. Works without storage too, for one visit. */
export function createStore(key) {
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    // Storage is blocked or holds something unreadable: start empty.
  }
  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Keep going with the copy in memory.
    }
  };
  return {
    get: (ref) => data[ref] ?? {},
    set(ref, changes) {
      data[ref] = { ...data[ref], ...changes };
      save();
    },
    clear() {
      data = {};
      save();
    },
  };
}

export async function copyText(button, text) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Could not copy';
  }
  setTimeout(() => (button.textContent = label), 1500);
}
