(() => {
  const bar = document.querySelector('.film-keywords');
  if (!bar) return;
  const buttons = [...bar.querySelectorAll('button')];
  const notes = buttons.map(button => document.getElementById(button.getAttribute('aria-controls')));
  let pinned = -1;
  function show(index) {
    notes.forEach((note,i) => {note.hidden = index !== i;});
    buttons.forEach((button,i) => button.setAttribute('aria-pressed', String(pinned === i)));
  }
  for (const [i, button] of buttons.entries()) {
    button.addEventListener('pointerenter', e => {if (e.pointerType !== 'touch') show(i);});
    button.addEventListener('pointerleave', () => show(pinned));
    button.addEventListener('focus', () => show(i));
    button.addEventListener('blur', () => show(pinned));
    button.addEventListener('click', () => {pinned = i; show(pinned);});
    button.addEventListener('keydown', e => {if(e.key === 'Escape'){pinned = -1;show(pinned);}});
  }
  show(pinned);
})();
