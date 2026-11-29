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

  document.addEventListener('click', event => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const button = event.target.closest('button[data-website-auth-popup]');
    if (!button) return;
    if (popup && !popup.closed) {
      popup.focus();
      return;
    }

    const target = new URL(button.dataset.websiteAuthPopup, location.href);
    if (!['http:', 'https:'].includes(target.protocol)) return;
    if (target.origin === location.origin) target.searchParams.set('popup', '1');

    const width = Math.min(480, screen.availWidth);
    const height = Math.min(680, screen.availHeight);
    const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
    const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
    popup = window.open('', '_blank', ['popup=yes', 'width=' + width, 'height=' + height, 'left=' + left, 'top=' + top].join(','));
    if (!popup) {
      window.alert(document.documentElement.lang.startsWith('en')
        ? 'Allow popups for this site, then try signing in again.'
        : 'Permití las ventanas emergentes para este sitio y volvé a intentar el ingreso.');
      return;
    }

    // The provider runs in a separate window with no access to the original page.
    popup.opener = null;
    popup.location.replace(target.href);
    popup.focus();
  });
})();
