// Ridge Runner — keyboard and mouse. Arrows or WASD fly the plane (up climbs,
// down descends, left/right bank), Shift/Ctrl work the throttle, Space is the
// afterburner, and the mouse steers too: hold the button and the plane follows
// the pointer. Enter/Space confirms on menus, P pauses, M mutes, R restarts.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, active: false };
  let actions = 0;

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.key.toLowerCase());
    if (event.key === ' ' || event.key === 'Enter') actions |= ACTION_CONFIRM;
    if (event.key.toLowerCase() === 'p') actions |= ACTION_PAUSE;
    if (event.key.toLowerCase() === 'm') actions |= ACTION_MUTE;
    if (event.key.toLowerCase() === 'r') actions |= ACTION_RESTART;
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / rect.width - 0.5;
    mouse.y = (event.clientY - rect.top) / rect.height - 0.5;
    mouse.active = true;
  }

  function onMouseDown(event) {
    mouse.down = true;
    onMouseMove(event);
    actions |= ACTION_CONFIRM;
  }

  function onMouseUp() {
    mouse.down = false;
  }

  function onBlur() {
    keys.clear();
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', onBlur);

  // Pitch and roll in -1..1, from the keys or from the held mouse.
  function controls() {
    let pitch = 0;
    let roll = 0;
    if (keys.has('arrowup') || keys.has('w')) pitch += 1;
    if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
    if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
    if (keys.has('arrowright') || keys.has('d')) roll += 1;
    if (mouse.down && mouse.active) {
      roll = Math.max(-1, Math.min(1, mouse.x * 2.4));
      pitch = Math.max(-1, Math.min(1, -mouse.y * 2.4));
    }
    let throttleDelta = 0;
    if (keys.has('shift')) throttleDelta += 1;
    if (keys.has('control')) throttleDelta -= 1;
    if (keys.has('=')) throttleDelta += 1;
    if (keys.has('-')) throttleDelta -= 1;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta: throttleDelta * 0.55,
      afterburner: keys.has(' '),
    };
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { controls, takeActions, mouse };
}
