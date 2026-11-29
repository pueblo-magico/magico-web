(() => {
  const complete = 'magico-website-auth-complete';
  let channel;
  try {
    if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel(complete);
  } catch { /* An embedded view may block access to its broadcast channel. */ }

  if (document.body.hasAttribute('data-website-auth-completed')) {
    channel?.postMessage(complete);
    channel?.close();
    window.close();
    return;
  }

  let popup;
  const refresh = () => window.dispatchEvent(new Event(complete));
  channel?.addEventListener('message', event => {
    if (event.data === complete) refresh();
  });
  window.addEventListener('focus', () => {
    if (!popup) return;
    if (popup.closed) popup = undefined;
    refresh();
  });

  async function signOut(target, signOutWindow) {
    try {
      const response = await fetch(target, { method: 'POST', credentials: 'same-origin', redirect: 'error' });
      refresh();
      if (!response.ok) throw new Error();
      const result = await response.json();
      const endSession = new URL(result.endSessionUrl);
      if (endSession.protocol !== 'https:' || endSession.username || endSession.password) throw new Error();
      if (signOutWindow && !signOutWindow.closed) signOutWindow.location.replace(endSession.href);
      else location.assign(endSession.href);
    } catch {
      signOutWindow?.close();
      window.alert(document.documentElement.lang.startsWith('en')
        ? 'We couldn’t complete sign-out. Try again.'
        : 'No pudimos completar el cierre de sesión. Volvé a intentarlo.');
    }
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const button = event.target.closest('button[data-website-auth-popup]');
    if (!button) return;
    const target = new URL(button.dataset.websiteAuthPopup, location.href);
    const hardLogout = button.dataset.websiteAuthPopupMethod === 'post';
    if (!['http:', 'https:'].includes(target.protocol) || (hardLogout && target.origin !== location.origin)) return;
    if (popup && !popup.closed) {
      if (hardLogout) popup.close();
      else { popup.focus(); return; }
    }
    if (!hardLogout && target.origin === location.origin) target.searchParams.set('popup', '1');

    const width = Math.min(480, screen.availWidth);
    const height = Math.min(680, screen.availHeight);
    const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
    const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
    popup = window.open('', '_blank', ['popup=yes', 'width=' + width, 'height=' + height, 'left=' + left, 'top=' + top].join(','));
    if (!popup && !hardLogout) {
      window.alert(document.documentElement.lang.startsWith('en')
        ? 'Allow popups for this site, then try signing in again.'
        : 'Permití las ventanas emergentes para este sitio y volvé a intentar el ingreso.');
      return;
    }

    // The provider runs in a separate window with no access to the original page.
    if (popup) popup.opener = null;
    if (hardLogout) void signOut(target, popup);
    else popup.location.replace(target.href);
    popup?.focus();
  });
})();
