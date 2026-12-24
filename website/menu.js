// The menu on narrow screens opens and closes by itself (a <details> element). This closes it once a link was chosen,
// on Escape, and when something else is tapped or the Tab key moves on past its last link.
const menu = document.getElementById("menu");
if (menu) {
  const button = menu.querySelector("summary");
  const close = () => (menu.open = false);
  menu.addEventListener("click", (e) => e.target.closest("a") && close());
  document.addEventListener("click", (e) => menu.contains(e.target) || close());
  menu.addEventListener("focusout", (e) => e.relatedTarget && !menu.contains(e.relatedTarget) && close());
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !menu.open) return;
    close();
    button.focus();
  });
}
