/* Service worker registration and the "Install App" button. */
(function () {
  "use strict";

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(error => console.warn("Offline support unavailable:", error));
    });
  }

  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (installed) return;

  let promptEvent = null;
  let button = null;

  function showButton() {
    const nav = document.querySelector(".nav");
    if (button || !nav) return;
    button = document.createElement("button");
    button.type = "button";
    button.className = "install-button";
    button.textContent = "Install App";
    button.addEventListener("click", install);
    nav.appendChild(button);
  }
  function hideButton() {
    if (button) button.remove();
    button = null;
  }

  async function install() {
    if (!promptEvent) return showIosHelp();
    const event = promptEvent;
    promptEvent = null; // a prompt can only be used once
    hideButton();
    await event.prompt();
  }

  function showIosHelp() {
    const dialog = document.createElement("dialog");
    dialog.className = "story-dialog install-dialog";
    dialog.setAttribute("aria-labelledby", "install-title");
    dialog.innerHTML = `<button class="dialog-close" aria-label="Close">×</button><p class="eyebrow">KEEP THE ARCHIVES CLOSE</p><h2 id="install-title">Install the app</h2><ol><li>Open your browser's <b>Share</b> menu.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>`;
    dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    promptEvent = event;
    showButton();
  });
  window.addEventListener("appinstalled", () => { promptEvent = null; hideButton(); });

  // iPhone and iPad browsers have no install prompt, so explain the manual steps.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) showButton(); // this script is deferred, so the nav is already parsed
})();
