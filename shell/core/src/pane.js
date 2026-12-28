// In a pop-out: a system's web view leaves an empty window behind when its page closes itself, and doesn't bring one to the
// front that's told to. The page that opened it calls these as well. $TOKEN is filled in by bridge.rs.
(() => {
  if (window.top !== window) return;
  const token = $TOKEN, post = window.ipc?.postMessage.bind(window.ipc);
  if (!post) return;
  const close = window.close.bind(window), focus = window.focus.bind(window);
  window.close = () => { post(token + " close"); close(); };
  window.focus = () => { post(token + " front"); focus(); };
})();
