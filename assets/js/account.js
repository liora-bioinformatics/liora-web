/* =========================================================
   Liora Bioinformatics — downloads sign-in handler
   Runs on /downloads (full flow) and on the PhyloTrace page
   (sign-in form only: no #dl-account there).
   Talks to the liora-accounts API (separate repo) with a
   session cookie. There are no stored accounts: the server
   keeps the email only for the session (max 30 days). Sign-in is by email link: the link opens
   /downloads#token=…, which is in the fragment so it never
   reaches a server log, and is redeemed here with a POST so
   email link scanners can't use it up.
   ========================================================= */
(function () {
  "use strict";

  // GitHub Pages can't send frame-ancestors, so refuse to run framed
  // (clickjacking).
  if (window.top !== window.self) {
    document.documentElement.innerHTML = "";
    return;
  }

  var host = location.hostname;
  var API = (host === "127.0.0.1" || host === "localhost")
    ? "http://127.0.0.1:5000"
    : "https://account.liora-bioinformatics.com";

  function lang() {
    return document.documentElement.getAttribute("lang") === "de" ? "de" : "en";
  }

  var T = {
    en: {
      sending: "Sending…",
      required: "Please fill in this field.",
      email: "Please enter a valid email address, e.g. jane.doe@example.com.",
      tooMany: "Too many attempts. Please wait a minute and try again.",
      err: "Something went wrong. Please try again, or email us at info@liora-bioinformatics.com.",
      offline: "The download server can't be reached right now. Please try again later.",
      badLink: "This sign-in link has expired or was already used. Enter your email to get a new one.",
      none: "There are no downloads for you yet.",
      groupAll: "Downloads",
      groupOther: "Exclusive: ",
      download: "Download",
      anyPlatform: "All platforms"
    },
    de: {
      sending: "Wird gesendet…",
      required: "Bitte füllen Sie dieses Feld aus.",
      email: "Bitte geben Sie eine gültige E-Mail-Adresse ein, z. B. max.mustermann@example.com.",
      tooMany: "Zu viele Versuche. Bitte warten Sie eine Minute und versuchen Sie es erneut.",
      err: "Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut oder schreiben Sie uns an info@liora-bioinformatics.com.",
      offline: "Der Download-Server ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.",
      badLink: "Dieser Anmeldelink ist abgelaufen oder wurde bereits verwendet. Geben Sie Ihre E-Mail-Adresse ein, um einen neuen zu erhalten.",
      none: "Für Sie gibt es noch keine Downloads.",
      groupAll: "Downloads",
      groupOther: "Exklusiv: ",
      download: "Herunterladen",
      anyPlatform: "Alle Plattformen"
    }
  };
  function t(key) { return (T[lang()] || T.en)[key]; }

  function api(method, path, body) {
    var opts = { method: method, credentials: "include", headers: { "Accept": "application/json" } };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(API + path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data };
      });
    });
  }

  function formatSize(bytes) {
    var units = ["B", "KB", "MB", "GB"];
    var i = 0;
    while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
    return (i ? bytes.toFixed(1) : bytes) + " " + units[i];
  }

  // Installer type first, then a hint in the name (for archives); "darwin" before "win".
  var PLATFORMS = [
    [/\.(exe|msi|msix)$/, "Windows"], [/\.(dmg|pkg)$/, "macOS"], [/\.(appimage|deb|rpm)$/, "Linux"],
    [/mac|darwin|osx/, "macOS"], [/(^|[^a-z])win/, "Windows"], [/linux/, "Linux"]
  ];
  function platform(name) {
    var n = name.toLowerCase();
    for (var i = 0; i < PLATFORMS.length; i++) {
      if (PLATFORMS[i][0].test(n)) return PLATFORMS[i][1];
    }
    return t("anyPlatform");
  }

  // sha256sums.txt is published on this site (GitHub Pages) by checksums.sh in
  // liora-accounts, out of reach of the download server. Lines: "<hash>  <name>".
  function parseSums(text) {
    var map = {};
    text.split("\n").forEach(function (line) {
      var m = line.match(/^([0-9a-f]{64}) [ *](.+)$/);
      if (m) map[m[2]] = m[1];
    });
    return map;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  document.addEventListener("DOMContentLoaded", function () {
    var $ = function (id) { return document.getElementById(id); };
    var views = { signin: $("dl-signin"), sent: $("dl-sent"), account: $("dl-account"), offline: $("dl-offline") };
    var retry = $("dl-retry");
    var form = $("login-form");
    var loginBtn = $("login-btn");
    var filesData = null;
    var sums = {};

    function show(name) {
      Object.keys(views).forEach(function (k) { if (views[k]) views[k].hidden = k !== name; });
    }

    function status(id, msg, kind) {
      var s = $(id);
      s.textContent = msg || "";
      s.className = "form-status" + (msg ? " show " + (kind || "") : "");
    }

    function signin(msg, kind) {
      show("signin");
      status("login-status", msg, kind);
    }

    // Server down (network error, or nginx answering 502/503/504 because the
    // app is stopped): hide the sign-in form rather than let people fill it in.
    function offline() {
      show("offline");
      retry.disabled = false;
    }

    // ---- copy a checksum ----
    // Strings live in i18n.js (German) with the English fallback here.
    function i18n(key, fallback, file) {
      var s = window.lioraI18n ? window.lioraI18n.t(key, fallback) : fallback;
      return s.replace("{file}", file || "");
    }

    // Older browsers, or a page not served over HTTPS: copy via a selection.
    function copyText(text, node) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
      }
      return new Promise(function (resolve, reject) {
        var range = document.createRange();
        range.selectNodeContents(node);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { }
        if (ok) { sel.removeAllRanges(); resolve(); } else reject();
      });
    }

    function copyButton(code, file) {
      var btn = el("button", "dl-copy");
      btn.type = "button";
      var label = el("span", null, i18n("dl.copy", "Copy"));
      btn.appendChild(label);
      btn.setAttribute("aria-label", i18n("dl.copy.label", "Copy SHA-256 checksum of {file}", file));
      var timer;
      btn.addEventListener("click", function () {
        copyText(code.textContent, code).then(function () {
          btn.classList.add("copied");
          label.textContent = i18n("dl.copied", "Copied");
          $("dl-copy-status").textContent = i18n("dl.copied.status", "SHA-256 checksum of {file} copied.", file);
          clearTimeout(timer);
          timer = setTimeout(function () {
            btn.classList.remove("copied");
            label.textContent = i18n("dl.copy", "Copy");
            $("dl-copy-status").textContent = "";
          }, 2000);
        }).catch(function () {
          // Copying was refused: the checksum stays selected for Ctrl+C.
          var range = document.createRange();
          range.selectNodeContents(code);
          window.getSelection().removeAllRanges();
          window.getSelection().addRange(range);
        });
      });
      return btn;
    }

    // ---- file list (rebuilt on language switch) ----
    // Checksum table: every visible file that has an entry in sha256sums.txt.
    function renderSums() {
      var body = $("dl-sums-body");
      if (!body) return;
      body.textContent = "";
      (filesData || []).forEach(function (group) {
        group.files.forEach(function (f) {
          var name = f.path.split("/").pop();
          if (!sums[name]) return;
          var tr = el("tr");
          tr.appendChild(el("td", null, platform(name)));
          tr.appendChild(el("td", "dl-sum-file", f.path));
          tr.appendChild(el("td", "dl-sum-size", formatSize(f.size)));
          var td = el("td", "dl-sum-hash");
          var code = el("code", null, sums[name]);
          td.appendChild(code);
          td.appendChild(copyButton(code, f.path));
          tr.appendChild(td);
          body.appendChild(tr);
        });
      });
      $("dl-sums").hidden = !body.children.length;
    }

    function renderFiles() {
      var box = $("dl-files");
      box.textContent = "";
      renderSums();
      if (!filesData) return;
      if (!filesData.length) {
        box.appendChild(el("p", "dl-empty", t("none")));
        return;
      }
      filesData.forEach(function (group) {
        var card = el("div", "form-card dl-group");
        card.appendChild(el("h3", null, group.group === "all" ? t("groupAll") : t("groupOther") + group.group));
        var list = el("ul", "dl-list");
        group.files.forEach(function (f) {
          var li = el("li");
          var info = el("div", "dl-info");
          info.appendChild(el("span", "dl-name", f.path));
          info.appendChild(el("span", "dl-meta",
            formatSize(f.size) + " · " + new Date(f.modified * 1000).toLocaleDateString(lang())));
          var a = el("a", "btn btn-primary", t("download"));
          a.href = API + f.url;
          a.setAttribute("download", "");
          li.appendChild(info);
          li.appendChild(a);
          list.appendChild(li);
        });
        card.appendChild(list);
        box.appendChild(card);
      });
    }
    if (views.account) document.addEventListener("liora:langchange", renderFiles);

    function showAccount(user) {
      $("dl-user").textContent = user.email;
      status("account-status", "");
      show("account");
      // No list (not published yet, or offline): the table just stays hidden.
      fetch("/sha256sums.txt", { cache: "no-cache" }).then(function (res) {
        return res.ok ? res.text() : "";
      }).then(function (text) {
        sums = parseSums(text);
        renderSums();
      }).catch(function () {});
      api("GET", "/api/files").then(function (r) {
        if (r.status === 401) return signin();
        filesData = r.data.groups || [];
        renderFiles();
      }).catch(function () { status("account-status", t("offline"), "err"); });
    }

    // ---- start: redeem a link, or check for an existing session ----
    function redeem() {
      if (!views.account) return false;
      var m = location.hash.match(/token=([A-Za-z0-9_-]+)/);
      if (!m) return false;
      api("POST", "/api/verify", { token: m[1] }).then(function (r) {
        // Server down: keep the token in the URL so "Try again" can still use it.
        if (r.status >= 500) return offline();
        history.replaceState(null, "", location.pathname + location.search);
        if (r.status === 200) return showAccount(r.data);
        // A used or expired link is only an error if there's no session
        // either; clicking the link again while signed in just shows the files.
        return api("GET", "/api/me").then(function (me) {
          if (me.status === 200) showAccount(me.data);
          else signin(t("badLink"), "err");
        });
      }).catch(offline);
      return true;
    }

    function start() {
      retry.disabled = true;
      if (redeem()) return;
      api("GET", "/api/me").then(function (r) {
        if (r.status >= 500) offline();
        else if (r.status === 200 && views.account) showAccount(r.data);
        else signin();
      }).catch(offline);
    }

    // The link pasted into a tab already showing /downloads only changes the
    // fragment, which doesn't reload the page.
    window.addEventListener("hashchange", redeem);
    retry.addEventListener("click", start);
    start();

    // ---- sign-in form ----
    // Validation messages in the page language, as on the contact form.
    form.addEventListener("invalid", function (e) {
      var f = e.target;
      f.setCustomValidity("");
      if (f.validity.valueMissing) f.setCustomValidity(t("required"));
      else if (f.validity.typeMismatch) f.setCustomValidity(t("email"));
    }, true);
    form.addEventListener("input", function (e) { e.target.setCustomValidity(""); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      var email = $("dl-email").value.trim();
      loginBtn.disabled = true;
      status("login-status", t("sending"), "ok");
      api("POST", "/api/login", { email: email, lang: lang() }).then(function (r) {
        if (r.status === 200) {
          $("dl-sent-email").textContent = email;
          status("login-status", "");
          show("sent");
        } else if (r.status === 400) {
          status("login-status", t("email"), "err");
        } else if (r.status === 429) {
          status("login-status", t("tooMany"), "err");
        } else if (r.status >= 500) {
          offline();
        } else {
          status("login-status", t("err"), "err");
        }
      }).catch(offline).then(function () { loginBtn.disabled = false; });
    });

    $("dl-restart").addEventListener("click", function () {
      form.reset();
      signin();
      $("dl-email").focus();
    });

    if (!views.account) return;

    // ---- sign out: deletes the session, and with it the email, on the server ----
    $("dl-logout").addEventListener("click", function () {
      api("POST", "/api/logout", {}).then(function () {
        filesData = null;
        renderFiles();
        signin();
      }).catch(function () { status("account-status", t("offline"), "err"); });
    });
  });
})();
