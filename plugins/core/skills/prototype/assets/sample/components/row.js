const item = (name, more) => ({ id: name, name, done: false, waiting: false, ...more });

// 一覧の1行。extra には行の右端に足す物を渡す
const itemRow = (i, { meets, extra } = {}) => html`
  <li data-key="${i.id}" class="${i.done ? "done" : ""} ${i.waiting ? "waiting" : ""}">
    <button data-do="toggle" data-arg="${i.id}" data-meets="${meets}" aria-pressed="${String(i.done)}"><span class="box"></span><span class="name">${i.name}</span>${extra}</button>
  </li>`;
