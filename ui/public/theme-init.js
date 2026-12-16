/* Apply the view and saved theme before first paint (no flash). Mirrors
   ui-version/storage.ts: the new view unless the build sets the kill switch.
   Loaded as a plain blocking script from index.html (not inline), so the page
   works under a content policy without 'unsafe-inline' scripts. The build's
   VITE_NEW_VIEW value arrives on the script tag's data-new-view attribute. */
(function () {
  try {
    var root = document.documentElement;
    var script = document.currentScript;
    var newView = script ? script.getAttribute("data-new-view") : "";
    if (newView !== "off") {
      var theme = localStorage.getItem("hl.ui.theme");
      if (theme !== "light" && theme !== "system") theme = "dark";
      if (theme === "system") theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      root.dataset.ui = "new";
      root.dataset.theme = theme;
    } else {
      root.dataset.ui = "classic";
    }
  } catch (e) {}
})();
