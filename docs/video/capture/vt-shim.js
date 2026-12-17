// Virtual time for frame-exact capture of the production page (injected before any page script).
// Until freeze() the page runs normally. After it, timers, requestAnimationFrame, Date.now,
// performance.now and every CSS/Web animation follow a virtual clock that capture.mjs advances
// one frame (1/30 s) at a time, so each screenshot is exactly one frame of real-speed playback.
// /api/check responses are the real production stream: each NDJSON line is released at the same
// offset (from the request) at which it actually arrived, measured on the real clock.
// The page's own scrolling is disabled while frozen: the capture script moves the camera.
(() => {
  const W = window;
  const real = {
    setTimeout: W.setTimeout.bind(W),
    clearTimeout: W.clearTimeout.bind(W),
    setInterval: W.setInterval.bind(W),
    clearInterval: W.clearInterval.bind(W),
    raf: W.requestAnimationFrame.bind(W),
    caf: W.cancelAnimationFrame.bind(W),
    now: performance.now.bind(performance),
    dateNow: Date.now.bind(Date),
    fetch: W.fetch.bind(W),
    scrollTo: W.scrollTo.bind(W),
    focus: HTMLElement.prototype.focus,
  };
  const vt = { frozen: false, now: 0, base: 0, dateBase: 0, timers: new Map(), rafs: new Map(), nextId: 1e7, anims: new WeakMap() };
  Object.defineProperty(W, "__vt", { value: vt });
  Object.defineProperty(W, "__real", { value: real });

  W.setTimeout = function (fn, ms, ...args) {
    if (!vt.frozen) return real.setTimeout(fn, ms, ...args);
    const id = vt.nextId++;
    vt.timers.set(id, { at: vt.now + Math.max(0, Number(ms) || 0), fn, args, every: 0 });
    return id;
  };
  W.setInterval = function (fn, ms, ...args) {
    if (!vt.frozen) return real.setInterval(fn, ms, ...args);
    const id = vt.nextId++;
    const every = Math.max(1, Number(ms) || 0);
    vt.timers.set(id, { at: vt.now + every, fn, args, every });
    return id;
  };
  W.clearTimeout = W.clearInterval = function (id) {
    if (vt.timers.has(id)) vt.timers.delete(id);
    else {
      real.clearTimeout(id);
      real.clearInterval(id);
    }
  };
  W.requestAnimationFrame = function (cb) {
    if (!vt.frozen) return real.raf(cb);
    const id = vt.nextId++;
    vt.rafs.set(id, cb);
    return id;
  };
  W.cancelAnimationFrame = function (id) {
    if (vt.rafs.has(id)) vt.rafs.delete(id);
    else real.caf(id);
  };
  performance.now = function () {
    return vt.frozen ? vt.base + vt.now : real.now();
  };
  Date.now = function () {
    return vt.frozen ? vt.dateBase + vt.now : real.dateNow();
  };

  // The camera belongs to the capture script while frozen.
  const noScroll = (orig) =>
    function (...a) {
      if (!vt.frozen) return orig.apply(this, a);
    };
  W.scrollTo = noScroll(W.scrollTo);
  W.scroll = noScroll(W.scroll);
  W.scrollBy = noScroll(W.scrollBy);
  Element.prototype.scrollIntoView = noScroll(Element.prototype.scrollIntoView);
  HTMLElement.prototype.focus = function (o) {
    return real.focus.call(this, { ...(o || {}), preventScroll: vt.frozen ? true : o?.preventScroll });
  };

  vt.freeze = () => {
    vt.base = real.now();
    vt.dateBase = real.dateNow();
    vt.now = 0;
    vt.frozen = true;
    for (const a of document.getAnimations()) {
      vt.anims.set(a, -(Number(a.currentTime) || 0));
      try {
        a.pause();
      } catch {}
    }
  };

  vt.advance = (ms) => {
    const target = vt.now + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let best = null;
      for (const entry of vt.timers) if (entry[1].at <= target && (!best || entry[1].at < best[1].at)) best = entry;
      if (!best) break;
      const [id, t] = best;
      vt.now = Math.max(vt.now, t.at);
      if (t.every) t.at += t.every;
      else vt.timers.delete(id);
      try {
        typeof t.fn === "function" ? t.fn(...t.args) : (0, eval)(String(t.fn));
      } catch (e) {
        console.error(e);
      }
    }
    vt.now = target;
    if (ms > 0) {
      const cbs = [...vt.rafs.values()];
      vt.rafs.clear();
      for (const cb of cbs) {
        try {
          cb(vt.base + vt.now);
        } catch (e) {
          console.error(e);
        }
      }
    }
  };

  vt.syncAnims = () => {
    for (const a of document.getAnimations()) {
      let s = vt.anims.get(a);
      if (s === undefined) {
        s = vt.now;
        vt.anims.set(a, s);
      }
      try {
        if (a.playState !== "paused") a.pause();
        a.currentTime = Math.max(0, vt.now - s);
      } catch {}
    }
  };

  vt.camera = (y) => real.scrollTo({ top: y, behavior: "instant" });

  const sleepUntil = (t) =>
    new Promise((r) => {
      const d = t - vt.now;
      if (d <= 0) r();
      else W.setTimeout(r, d);
    });

  W.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url ?? String(input);
    if (!vt.frozen || !url.includes("/api/check")) return real.fetch(input, init);
    const T0 = vt.now;
    const r0 = real.now();
    const res = await real.fetch(input, init);
    const headersAt = real.now() - r0;
    vt.stream = { headersAt, lines: [] };
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const enc = new TextEncoder();
    let ctrl;
    const body = new ReadableStream({ start: (c) => (ctrl = c) });
    (async () => {
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        const at = real.now() - r0;
        if (value) {
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i + 1);
            buf = buf.slice(i + 1);
            vt.stream.lines.push(Math.round(at));
            sleepUntil(T0 + at).then(() => ctrl.enqueue(enc.encode(line)));
          }
        }
        if (done) {
          const tail = buf;
          sleepUntil(T0 + at).then(() => {
            if (tail) ctrl.enqueue(enc.encode(tail));
            ctrl.close();
          });
          break;
        }
      }
    })();
    await sleepUntil(T0 + headersAt);
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
})();
