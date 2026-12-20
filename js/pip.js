/* Focus Nook - a small window that stays on top of everything, with the buddy
   and the clock. Works in Chrome and Edge on the desktop. */
(function () {
  'use strict';
  const NS = window.FN;
  const supported = 'documentPictureInPicture' in window;
  let win = null;
  let lastError = '';

  function isOpen() {
    return !!win && !win.closed;
  }

  async function open() {
    if (!supported || isOpen()) return isOpen();
    try {
      win = await window.documentPictureInPicture.requestWindow({ width: 268, height: 262 });
    } catch (e) {
      // named so the app can explain: most often the window was asked for without a click
      lastError = e && e.name ? e.name : String(e);
      win = null;
      return false;
    }
    // the new window starts empty, so the app's styles are copied across
    const style = win.document.createElement('style');
    for (const sheet of document.styleSheets) {
      try {
        style.textContent += Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
      } catch (e) {
        // a stylesheet from another site cannot be read; this app has none
      }
    }
    style.textContent += 'body{margin:0;overflow:hidden}';
    // the small window takes the appearance the main page has
    win.document.documentElement.dataset.theme = document.documentElement.dataset.theme || 'light';
    win.document.head.appendChild(style);
    win.document.body.className = 'pip';
    win.document.body.innerHTML = '<div class="pip-card"><canvas id="pipStage"></canvas><div class="pip-time" id="pipTime"></div></div>';
    const canvas = win.document.getElementById('pipStage');
    fit();
    NS.Scene.mount(canvas);
    win.addEventListener('pagehide', () => {
      NS.Scene.unmount(canvas);
      win = null;
      if (NS.app) NS.app.onPipChange();
    });
    if (NS.app) NS.app.onPipChange();
    return true;
  }

  function fit() {
    if (!isOpen()) return;
    const canvas = win.document.getElementById('pipStage');
    NS.Scene.fit(canvas, 256, 196);
  }

  function close() {
    if (isOpen()) win.close();
  }

  function toggle() {
    if (isOpen()) close();
    else open();
  }

  function tick(text) {
    if (isOpen()) win.document.getElementById('pipTime').textContent = text;
  }

  NS.pip = { supported, open, close, toggle, isOpen, fit, tick, lastError: () => lastError };
})();
