// The board page's only script: it keeps the conversation scrolled to the newest message and reloads the page when
// /api/version says something changed, unless the operator is writing or was just scrolling or tapping (then it
// shows a "new" pill instead). An answer button is sent in the background so only its card changes.
(() => {
  const POLL_MS = 10_000;
  const LIVE_MS = 30_000;
  const BUSY_MS = 30_000;
  let version = document.querySelector('meta[name="board-version"]')?.getAttribute("content") ?? "";
  // A 문서 tab page asks only about what it shows (the opened document, or the list), not every board change.
  const scope = document.querySelector('meta[name="board-scope"]')?.getAttribute("content");
  const versionUrl = scope ? `/api/version?scope=${encodeURIComponent(scope)}` : "/api/version";
  const news = document.getElementById("news");
  const box = document.querySelector(".composer textarea");
  let touched = 0;
  // The operator's own input only: a scroll the script makes (opening a record at its end) is not someone reading.
  for (const t of ["wheel", "touchstart", "touchmove", "pointerdown", "keydown", "input"])
    addEventListener(t, () => (touched = Date.now()), { capture: true, passive: true });
  const writing = () =>
    (box !== null && box.value.trim() !== "") ||
    document.activeElement?.matches?.("input:not([type=hidden]):not([readonly]),textarea:not([readonly]),select") ===
      true ||
    Date.now() - touched < BUSY_MS;

  // Only a record opens at its newest message; the list stays at its top, a document (문서 tab) opens at its title, and a
  // #anchor (an ask card) is left to the browser.
  if (document.body.classList.contains("has-c") && !location.hash && !document.querySelector(".doc"))
    window.scrollTo(0, document.body.scrollHeight);

  // A request the board could not send comes back as ?c=<its conversation>&sent=failed: its text is put back in that
  // conversation's composer to send again. Any other answer to a write drops the kept text.
  const DRAFT = "dori-board-draft";
  try {
    const params = new URL(location.href).searchParams;
    // A 채널 composer names its channel in `d` and comes back as ?d=<key>&sent=cfailed.
    const d = box?.form?.elements.namedItem("d")?.value;
    const c = d !== undefined ? `d:${d}` : (box?.form?.elements.namedItem("c")?.value ?? "");
    const failedHere =
      (params.get("sent") === "failed" && params.get("c") === c) ||
      (params.get("sent") === "cfailed" && `d:${params.get("d")}` === c);
    const kept = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null");
    if (box && failedHere && kept?.c === c && box.value === "") box.value = kept.text ?? "";
    else if (params.has("sent")) sessionStorage.removeItem(DRAFT);
    box?.form?.addEventListener("submit", () => sessionStorage.setItem(DRAFT, JSON.stringify({ c, text: box.value })));
  } catch {
    // no sessionStorage (a private window): the failure notice still shows, only the text is not put back
  }

  // A channel's new-message badge counts only what arrived after the channel was last opened on this device.
  const SEEN = "dori-board-seen";
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN) ?? "{}") ?? {};
    const open = document.querySelector("[data-seen]");
    const key = open?.getAttribute("data-seen");
    if (key) {
      seen[key] = Math.max(Number(seen[key]) || 0, Number(open.getAttribute("data-at")) || 0);
      localStorage.setItem(SEEN, JSON.stringify(seen));
    }
    for (const b of document.querySelectorAll(".unr[data-d]")) {
      const after = Number(seen[b.getAttribute("data-d")]) || 0;
      const n = (b.getAttribute("data-ats") || "").split(",").filter((a) => a !== "" && Number(a) > after).length;
      b.textContent = n > 99 ? "99+" : String(n);
      b.hidden = n === 0;
    }
  } catch {
    // no localStorage: the badge keeps the server's count (new since the operator last wrote there)
  }

  // A tablet's detail panel (a checkbox the 미션 button toggles) closes on Escape too.
  const panel = document.getElementById("dt");
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panel?.checked) panel.checked = false;
  });

  // A wide screen shows a long path or id short (.lt: its full form in title, .lf full, .ls short). Copying a selection
  // that touches one copies the full form: the selection is widened to whole folds and read while body.copying shows
  // the full forms, then put back. A selection without a fold is left to the browser.
  document.addEventListener("copy", (e) => {
    const sel = getSelection();
    if (!e.clipboardData || !sel || sel.rangeCount !== 1 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const foldOf = (n) => (n instanceof Element ? n : n?.parentElement)?.closest(".lt") ?? null;
    const first = foldOf(range.startContainer);
    const last = foldOf(range.endContainer);
    if (!first && !last && !range.cloneContents().querySelector(".lt")) return;
    const kept = range.cloneRange();
    const whole = range.cloneRange();
    if (first) whole.setStartBefore(first);
    if (last) whole.setEndAfter(last);
    sel.removeAllRanges();
    sel.addRange(whole);
    document.body.classList.add("copying");
    const text = sel.toString();
    document.body.classList.remove("copying");
    sel.removeAllRanges();
    sel.addRange(kept);
    e.clipboardData.setData("text/plain", text);
    e.preventDefault();
  });

  // The 쿠파스 tab: a copy button copies its card's text box exactly. Where the clipboard is refused, the box is
  // selected (and copied the old way when the browser still allows it) so a long press copies it.
  const shown = new WeakMap();
  // A copied button turns its copy icon into a check and rolls its word up to 복사됨, then back with the status line.
  // Rebuilt from DesignBookmark's Copy button (designbookmark.com/motion#db-copy-button) with its springs, "stiffness
  // damping": the word 260 20, the icons 420 18. With prefers-reduced-motion each state is shown at once.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const springs = new WeakMap();
  const moving = new Set();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const paint = (b, { r, i }) => {
    const w = b.querySelector(".cpw");
    const [icon, ok] = b.querySelectorAll(".cpi svg");
    if (!w || !icon || !ok) return;
    w.style.transform = `translateY(${(-w.firstElementChild.offsetHeight * r.x).toFixed(2)}px)`;
    const x = clamp(i.x, -0.2, 1.2);
    const y = clamp(i.x, 0, 1);
    icon.style.opacity = clamp(1 - x * 1.6, 0, 1).toFixed(3);
    icon.style.transform = `scale(${(1 - 0.5 * y).toFixed(3)}) rotate(${(-40 * y).toFixed(1)}deg)`;
    ok.style.opacity = clamp(x * 1.6 - 0.4, 0, 1).toFixed(3);
    ok.style.transform = `scale(${(0.4 + 0.6 * x).toFixed(3)})`;
  };
  let last = 0;
  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, 1 / 30) / 4;
    last = now;
    for (const b of moving) {
      const s = springs.get(b);
      for (let k = 0; k < 4; k++)
        for (const p of [s.r, s.i]) {
          p.v += (-p.k * (p.x - p.t) - p.c * p.v) * dt;
          p.x += p.v * dt;
        }
      if ([s.r, s.i].every((p) => Math.abs(p.x - p.t) < 1e-3 && Math.abs(p.v) < 1e-3)) {
        for (const p of [s.r, s.i]) [p.x, p.v] = [p.t, 0];
        moving.delete(b);
      }
      paint(b, s);
    }
    if (moving.size) requestAnimationFrame(frame);
  };
  const turn = (b, on) => {
    const s = springs.get(b) ?? { r: { x: 0, v: 0, t: 0, k: 260, c: 20 }, i: { x: 0, v: 0, t: 0, k: 420, c: 18 } };
    springs.set(b, s);
    for (const p of [s.r, s.i]) p.t = on ? 1 : 0;
    if (still.matches) {
      for (const p of [s.r, s.i]) [p.x, p.v] = [p.t, 0];
      moving.delete(b);
      paint(b, s);
      return;
    }
    if (!moving.size)
      requestAnimationFrame((now) => {
        last = now;
        requestAnimationFrame(frame);
      });
    moving.add(b);
  };
  document.addEventListener("click", async (e) => {
    const b = e.target instanceof Element ? e.target.closest("button[data-copy]") : null;
    const text = b?.closest(".cpf")?.querySelector("textarea");
    const tip = b?.parentElement?.querySelector(".cpok");
    if (!b || !text || !tip) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text.value);
      ok = true;
    } catch {
      text.focus();
      text.select();
      text.setSelectionRange(0, text.value.length);
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
    }
    tip.textContent = ok ? "복사했어요" : "선택했어요. 길게 눌러 복사해 주세요";
    tip.hidden = false;
    turn(b, ok);
    clearTimeout(shown.get(tip));
    shown.set(
      tip,
      setTimeout(() => {
        tip.hidden = true;
        turn(b, false);
      }, 1500),
    );
  });

  // 확인 필요's answer buttons (POST /decide), 쿠파스's [올렸음] (POST /coupas) and a task's buttons on 할 일 (POST /backlog:
  // priority, drop, decision) go by fetch with the same body, csrf included; the board answers such a request with the
  // card's new state, which replaces every copy of that card. On a refusal or no network the card says so and its
  // buttons can be pressed again; a held answer keeps them off. Without this script the form posts.
  const CARD = {
    "/decide": ["article.ask", (c) => c.id],
    "/coupas": ["article.cpc, div.cpbr", (c) => c.dataset.post],
    "/backlog": ["div.tk", (c) => c.id],
  };
  const target = (f) => {
    // The attribute, not f.action: a /backlog form's <input name="action"> shadows that property.
    const to = f instanceof HTMLFormElement ? new URL(f.getAttribute("action") ?? "", location.href) : null;
    const kind = to ? CARD[to.pathname] : undefined;
    const card = kind ? f.closest(kind[0]) : null;
    return kind && card ? { to, kind, card } : null;
  };
  document.addEventListener("submit", (e) => {
    if (!target(e.target)) return;
    e.preventDefault();
    send(e.target, e.submitter);
  });
  // Sends one card's form in the background; true when the board took it (the card then shows its new state).
  async function send(f, submitter) {
    const { to, kind, card } = target(f);
    const body = new URLSearchParams(new FormData(f));
    if (submitter?.name) body.append(submitter.name, submitter.value);
    body.append("v", version);
    const set = f.querySelector("fieldset");
    const say = (where, text, bad) => {
      where.querySelector(".fnote")?.remove();
      if (!text) return;
      const p = Object.assign(document.createElement("p"), {
        className: bad ? "fnote bad" : "fnote",
        textContent: text,
      });
      p.setAttribute("role", "status");
      where.append(p);
    };
    if (set) set.disabled = true;
    let why = "연결이 끊겨 보내지 못했어요. 다시 눌러 주세요.";
    try {
      const res = await fetch(to, {
        method: "POST",
        body,
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      if (res.ok) {
        const j = await res.json();
        // Something else changed before this answer: the page keeps its version and shows the "new" pill.
        if (j.v) version = j.v;
        else if (news) news.hidden = false;
        if (j.card || j.gone) {
          const key = kind[1](card);
          for (const old of document.querySelectorAll(kind[0])) {
            if (kind[1](old) !== key) continue;
            let next = old;
            if (j.card) {
              const t = document.createElement("template");
              // A 쿠파스 upload-table line takes its own new line, the cards the card.
              t.innerHTML = j.row && old.matches("div.cpbr") ? j.row : j.card;
              next = t.content.firstElementChild;
              if (old.id) next.id = old.id;
              // A read-only copy (an ask another person answers) stays without buttons.
              if (!old.querySelector("form")) for (const x of next.querySelectorAll("form, .tka")) x.remove();
              old.replaceWith(next);
            } else for (const x of old.querySelectorAll("form, .tka")) x.remove();
            if (old === card) say(next, j.note, j.bad);
          }
          return !j.bad;
        }
        // Held (the lead's pane may have it): the note says not to press again, so the buttons stay off.
        if (set && !j.held) set.disabled = false;
        say(card, j.note, j.bad);
        return !j.bad;
      }
      why =
        res.status === 403
          ? "보내지 못했어요: 허용된 계정·기기가 아니거나 화면이 오래됐어요. 새로 불러와 주세요."
          : `보내지 못했어요 (${res.status} ${(await res.text()).trim()}). 다시 눌러 주세요.`;
    } catch {
      // no network: `why` says so
    }
    if (set) set.disabled = false;
    say(card, why, true);
    return false;
  }

  // 확인 필요's 전체 추천대로: its dialog lists what it sends; on 보내기 each shown ask of jaeil's with a recommendation is
  // answered through its own card's form, one after another, as if its 추천대로 button were pressed.
  document.addEventListener("click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("button[data-bulk]") : null;
    const dlg = b && document.getElementById(b.dataset.bulk);
    if (!dlg) return;
    dlg.returnValue = "";
    dlg.showModal();
    dlg.addEventListener(
      "close",
      async () => {
        if (dlg.returnValue !== "ok") return;
        const note = b.parentElement.querySelector(".bnote");
        b.disabled = true;
        let ok = 0;
        let bad = 0;
        for (const row of b.closest("section").querySelectorAll(".arow[data-rec]")) {
          const f = row.querySelector('form[action="/decide"]');
          const pick = f && [...f.querySelectorAll('button[name="choice"]')].find((x) => x.value === row.dataset.rec);
          if (!pick || f.querySelector("fieldset")?.disabled) continue;
          note.hidden = false;
          note.textContent = `보내는 중… ${ok + bad + 1}`;
          if (await send(f, pick)) ok++;
          else bad++;
        }
        note.textContent = bad ? `${ok}개 보냄, ${bad}개 실패 (그 카드에서 다시 눌러 주세요)` : `${ok}개 보냄`;
      },
      { once: true },
    );
  });

  // 확인 필요's area chips: the picked one is kept on this device and opened again when the tab comes without one.
  const AREA = "dori-board-area";
  const chips = document.querySelector('nav[aria-label="영역"]');
  try {
    chips?.addEventListener("click", (e) => {
      const a = e.target instanceof Element ? e.target.closest("a[data-area]") : null;
      if (a) localStorage.setItem(AREA, a.dataset.area);
    });
    const kept = localStorage.getItem(AREA);
    const back =
      chips && kept && !new URL(location.href).searchParams.has("proj")
        ? [...chips.querySelectorAll("a[data-area]")].find((a) => a.dataset.area === kept)
        : null;
    if (back) location.replace(back.href);
  } catch {
    // no localStorage: the chip stays in the address only
  }

  box?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) box.form?.requestSubmit();
  });

  async function poll() {
    // An open sheet (시트 tab) saves itself and is never reloaded under the operator's edits.
    if (document.hidden || document.querySelector("[data-sheet]")) return;
    let next = version;
    try {
      const res = await fetch(versionUrl, { cache: "no-store" });
      if (res.ok) next = (await res.json()).v ?? version;
    } catch {
      return; // offline for a moment: the next tick tries again
    }
    if (next === version) return;
    if (writing()) {
      if (news) news.hidden = false;
      version = next;
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete("sent");
    location.replace(url.pathname + url.search);
  }
  // The small button by the title: 자동 (the system's scheme) -> 라이트 -> 다크, kept in this browser only. The head's
  // inline script puts the saved choice on <html> before the first paint; this only cycles it. An ```openui frame is drawn
  // in the board's colors on a clear background, so it asks for the choice and is told each change (doc-openui.js).
  const THEMES = [null, "light", "dark"];
  const THEME_NAMES = { light: "라이트", dark: "다크" };
  const DARK_BG = "#12181a";
  const LIGHT_BG = "#fbfbfa";
  const root = document.documentElement;
  const themeButton = document.querySelector(".thm");
  const tellFrame = (w) => w?.postMessage({ doriTheme: root.dataset.theme ?? null }, "*");
  const nameTheme = () => {
    const name = `화면 테마: ${THEME_NAMES[root.dataset.theme] ?? "자동(기기 따름)"}`;
    themeButton?.setAttribute("aria-label", `${name} · 눌러서 바꾸기`);
    themeButton?.setAttribute("title", name);
  };
  nameTheme();
  addEventListener("message", (e) => {
    if (e.data?.doriThemeAsk === true) tellFrame(e.source);
  });
  themeButton?.addEventListener("click", () => {
    const next = THEMES[(THEMES.indexOf(root.dataset.theme ?? null) + 1) % THEMES.length];
    for (const m of document.querySelectorAll('meta[name="theme-color"]'))
      m.setAttribute(
        "content",
        next === "light" ? LIGHT_BG : next === "dark" ? DARK_BG : m.media.includes("light") ? LIGHT_BG : DARK_BG,
      );
    try {
      if (next) localStorage.setItem("board-theme", next);
      else localStorage.removeItem("board-theme");
    } catch {}
    if (next) root.dataset.theme = next;
    else delete root.dataset.theme;
    nameTheme();
    for (const f of document.querySelectorAll("iframe.oui")) tellFrame(f.contentWindow);
  });

  // 앱으로 설치: the service worker (/sw.js, caches nothing) makes the board installable. Chrome on Android hands over
  // beforeinstallprompt and the button opens its install sheet. Without that event (iPhone Safari, Samsung Internet, a
  // first visit, a browser inside Discord or KakaoTalk) the button still shows and toggles the steps for that browser.
  // Only an already installed board (display-mode: standalone) hides it.
  navigator.serviceWorker?.register("/sw.js").catch((e) => console.warn("service worker not registered", e));
  const installButton = document.querySelector(".ins");
  const installNote = document.querySelector(".ins-ios");
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const ua = navigator.userAgent;
  const installSteps = /Discord|KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER|; wv\)/.test(ua)
    ? "앱 안 브라우저에서는 설치가 안 돼요.<br>오른쪽 위 메뉴 → '다른 브라우저(크롬)로 열기'로 연 뒤<br>'앱으로 설치'를 다시 눌러 주세요."
    : ios
      ? "Safari 아래 공유 버튼을 누르고<br>'홈 화면에 추가'를 고르면 앱처럼 열려요."
      : /SamsungBrowser/.test(ua)
        ? "아래 ≡ 메뉴 → '현재 페이지 추가' →<br>'홈 화면'을 고르면 앱처럼 열려요."
        : "오른쪽 위 ⋮ 메뉴 → '앱 설치'<br>(또는 '홈 화면에 추가')를 고르면 앱처럼 열려요.";
  let installPrompt = null;
  if (installButton && !installed) {
    installButton.hidden = false;
    if (installNote) installNote.innerHTML = installSteps;
    addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      installPrompt = e;
    });
    addEventListener("appinstalled", () => {
      installButton.hidden = true;
      if (installNote) installNote.hidden = true;
    });
    installButton.addEventListener("click", async () => {
      if (!installPrompt) {
        if (installNote) installNote.hidden = !installNote.hidden;
        return;
      }
      // An event prompts once: the next press, after the sheet was dismissed, shows the steps instead.
      const prompt = installPrompt;
      installPrompt = null;
      prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") installButton.hidden = true;
    });
  }

  setInterval(poll, POLL_MS);
  document.addEventListener("visibilitychange", poll);

  // The 지금 and 사무실 tabs read the clock (방금 끝남 turns into 대기, a run past its timeout into 상태 확인 안 됨), which
  // /api/version does not see: it reloads on its own, unless the operator is writing.
  if (document.querySelector("[data-live]"))
    setInterval(() => {
      if (document.hidden || writing()) return;
      const url = new URL(location.href);
      url.searchParams.delete("sent");
      location.replace(url.pathname + url.search);
    }, LIVE_MS);

  const quotas = document.querySelector("details.quotas");
  if (quotas instanceof HTMLDetailsElement) {
    // A click comes before the toggle it causes (and the parser's own open fires toggle too), so the choice saved is the
    // state the click flips to, and only the operator's click saves one. The cookie lets the server draw it; localStorage
    // keeps it where there is no Cookie Store API.
    quotas.querySelector("summary")?.addEventListener("click", () => {
      const open = quotas.open ? "0" : "1";
      document.documentElement.classList.add("qset");
      localStorage.setItem("board-quotas", open);
      globalThis.cookieStore?.set({
        name: "board-quotas",
        value: open,
        path: "/",
        expires: Date.now() + 31_536_000_000,
        sameSite: "lax",
      });
    });
    const chosen = localStorage.getItem("board-quotas");
    if (!/(?:^|;\s*)board-quotas=/.test(document.cookie) && chosen !== null) {
      document.documentElement.classList.add("qset");
      quotas.open = chosen === "1";
    } else if (
      quotas.open &&
      !/(?:^|;\s*)board-quotas=/.test(document.cookie) &&
      matchMedia("(max-width:767px)").matches
    )
      quotas.open = false;
  }
})();
