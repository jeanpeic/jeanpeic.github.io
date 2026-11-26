// TaleStream interactive board: drag cards anywhere on the page (mouse, touch or keyboard)
// and remove them. Cards are plain HTML positioned in percentages of the board, so the board
// renders without this script; links (search / info / category) work either way.
(() => {
  const board = document.querySelector('.board');
  if (!board) return;

  const cards = Array.from(board.querySelectorAll('.card'));
  // Must match the CSS breakpoints: <= 1000px uses --mx/--my, <= 600px uses --sx/--sy
  const compactLayout = window.matchMedia('(max-width: 1000px)');
  const smallLayout = window.matchMedia('(max-width: 600px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const EDGE = 48; // px from the top/bottom of the window where dragging scrolls the page
  let topZ = cards.length;

  const isShown = (card) => !card.hidden && card.offsetParent !== null;
  const raise = (card) => { card.style.zIndex = ++topZ; };

  // Box covered by a card, its poster and its buttons, relative to the card's top-left corner.
  function footprint(card) {
    const c = card.getBoundingClientRect();
    let left = c.left, top = c.top, right = c.right, bottom = c.bottom;
    card.querySelectorAll('.poster, .card-tools').forEach((el) => {
      const r = el.getBoundingClientRect();
      left = Math.min(left, r.left);
      top = Math.min(top, r.top);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    });
    return { left: left - c.left, top: top - c.top, right: right - c.left, bottom: bottom - c.top };
  }

  // Allowed range for a card's position (in board pixels): anywhere on the page, never off it.
  function limits(card, pageHeight) {
    const b = board.getBoundingClientRect();
    const boardLeft = b.left + window.scrollX;
    const boardTop = b.top + window.scrollY;
    const f = footprint(card);
    const pageWidth = document.documentElement.clientWidth;
    return {
      minX: -boardLeft - f.left,
      maxX: pageWidth - boardLeft - f.right,
      minY: -boardTop - f.top,
      maxY: pageHeight - boardTop - f.bottom,
    };
  }

  // Store positions in the units the active layout uses, so they scale with the board.
  function place(card, left, top, lim) {
    const x = Math.min(Math.max(left, lim.minX), lim.maxX);
    const y = Math.min(Math.max(top, lim.minY), lim.maxY);
    if (compactLayout.matches) {
      // Smaller layouts: x between the board's left (0) and right (100) edges, y in em
      const [xVar, yVar] = smallLayout.matches ? ['--sx', '--sy'] : ['--mx', '--my'];
      const span = board.clientWidth - card.offsetWidth;
      const em = parseFloat(getComputedStyle(board).fontSize);
      card.style.setProperty(xVar, (span > 0 ? x / span * 100 : 0).toFixed(3));
      card.style.setProperty(yVar, (y / em).toFixed(3));
    } else {
      card.style.setProperty('--x', (x / board.clientWidth * 100).toFixed(3));
      card.style.setProperty('--y', (y / board.clientHeight * 100).toFixed(3));
    }
  }

  function remove(card) {
    const shown = cards.filter(isShown);
    const index = shown.indexOf(card);
    const next = shown[index + 1] || shown[index - 1];
    const hadFocus = card.contains(document.activeElement);
    const hide = () => {
      card.hidden = true;
      if (hadFocus && next) next.focus();
    };
    if (reducedMotion.matches || !card.animate) return hide();
    card.animate(
      [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.95)' }],
      { duration: 160, easing: 'ease-out' }
    ).onfinish = hide;
  }

  // Dragging (with auto-scroll near the top/bottom of the window)
  board.addEventListener('pointerdown', (event) => {
    const card = event.target.closest('.card');
    if (!card || event.target.closest('.tool')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    raise(card);

    const start = {
      x: event.clientX, y: event.clientY,
      left: card.offsetLeft, top: card.offsetTop,
      scrollX: window.scrollX, scrollY: window.scrollY,
    };
    const pageHeight = document.documentElement.scrollHeight;
    let pointer = { x: event.clientX, y: event.clientY };
    let moved = false;
    let frame = 0;

    const update = () => {
      const lim = limits(card, pageHeight);
      place(
        card,
        start.left + pointer.x - start.x + window.scrollX - start.scrollX,
        start.top + pointer.y - start.y + window.scrollY - start.scrollY,
        lim
      );
    };
    const autoScroll = () => {
      const h = window.innerHeight;
      let speed = 0;
      if (pointer.y < EDGE) speed = -(EDGE - pointer.y) / 3;
      else if (pointer.y > h - EDGE) speed = (pointer.y - (h - EDGE)) / 3;
      if (speed) window.scrollBy(0, Math.max(-20, Math.min(20, speed)));
      frame = requestAnimationFrame(autoScroll);
    };

    card.setPointerCapture(event.pointerId);
    card.classList.add('is-dragging');

    const onMove = (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      if (!moved && Math.hypot(pointer.x - start.x, pointer.y - start.y) < 3) return;
      if (!moved) {
        moved = true;
        frame = requestAnimationFrame(autoScroll);
      }
      update();
    };
    const onEnd = () => {
      cancelAnimationFrame(frame);
      card.classList.remove('is-dragging');
      card.removeEventListener('pointermove', onMove);
      card.removeEventListener('pointerup', onEnd);
      card.removeEventListener('pointercancel', onEnd);
      window.removeEventListener('scroll', update);
    };
    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerup', onEnd);
    card.addEventListener('pointercancel', onEnd);
    window.addEventListener('scroll', update, { passive: true });
  });

  // Remove buttons
  board.addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove]');
    if (button) remove(button.closest('.card'));
  });

  // Keyboard: arrow keys move the focused card (Shift for bigger steps), Delete removes it.
  board.addEventListener('keydown', (event) => {
    const card = event.target;
    if (!card.classList || !card.classList.contains('card')) return;
    const step = event.shiftKey ? 40 : 10;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      raise(card);
      const lim = limits(card, document.documentElement.scrollHeight);
      place(card, card.offsetLeft + move[0], card.offsetTop + move[1], lim);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(card);
    }
  });
})();
