'use strict';

// This receiver is passive. It reads no text, forms or member data from the editor.
(() => {
  const destination = 'https://the-ancestry.vercel.app/admin#clip';
  if (location.href !== destination || window !== window.top) return;
  let used = false;
  chrome.runtime.onMessage.addListener((message,sender,respond) => {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html') ||
        used || location.href !== destination) return;
    if (message?.type === 'ready') {
      respond(document.readyState === 'complete');
    } else if (message?.type === 'deliver' && document.readyState === 'complete') {
      used = true;
      const event = new CustomEvent('ancestors-clip', {
        cancelable: true,
        detail: JSON.stringify(message.clip)
      });
      respond(!document.dispatchEvent(event));
    }
  });
})();
