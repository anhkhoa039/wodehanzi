/**
 * srs.js — Lịch ôn tập ngắt quãng theo thuật toán FSRS-5 (19 tham số mặc định đã công bố).
 * Không đụng tới giao diện; app.js gọi qua window.SRS.
 *
 * Mỗi từ có một bản ghi trong localStorage "tocfl_srs":
 *   { s: độ ổn định (ngày), d: độ khó (1–10), due: hạn ôn (ms), last: lần ôn cuối (ms), reps, lapses }
 * Điểm chấm: 1 = Quên, 2 = Khó, 3 = Được, 4 = Dễ.
 * Hạn ôn tính theo ngày lịch: khoảng cách 1 ngày = đến hạn từ 0 giờ ngày hôm sau (giờ máy).
 */
(function () {
  "use strict";

  const STORE_KEY = "tocfl_srs";
  const BACKUP_KEY = "tocfl_srs_backup";
  const SETTINGS_KEY = "tocfl_srs_settings";
  const DAILY_KEY = "tocfl_srs_daily";
  const NEW_PER_DAY = [5, 10, 15, 20, 30, 50];
  const DAY = 86400000;
  const RELEARN_MS = 10 * 60000; // chấm "Quên" thì gặp lại sau 10 phút
  const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
             1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  const DECAY = -0.5;
  const FACTOR = 19 / 81; // để R = 90% đúng vào ngày t = S
  const RETENTION = 0.9;
  const MAX_INTERVAL = 365 * 3;

  const clampD = (d) => Math.min(10, Math.max(1, d));
  const initStability = (g) => Math.max(0.1, W[g - 1]);
  const initDifficulty = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
  const retrievability = (t, s) => Math.pow(1 + FACTOR * t / s, DECAY);
  const intervalDays = (s) => Math.min(MAX_INTERVAL, Math.max(1, Math.round(s / FACTOR * (Math.pow(RETENTION, 1 / DECAY) - 1))));

  function nextDifficulty(d, g) {
    const delta = -W[6] * (g - 3);
    const damped = d + delta * (10 - d) / 9;           // càng gần 10 càng tăng chậm
    return clampD(W[7] * initDifficulty(4) + (1 - W[7]) * damped); // kéo dần về mức "Dễ"
  }

  function nextStability(s, d, r, g) {
    if (g === 1) {
      const forget = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
      return Math.min(forget, s / Math.exp(W[17] * W[18]));
    }
    const hard = g === 2 ? W[15] : 1;
    const easy = g === 4 ? W[16] : 1;
    return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
  }

  const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const dueAfterDays = (now, days) => { const d = new Date(startOfDay(now)); d.setDate(d.getDate() + days); return d.getTime(); };

  /** Trạng thái sau khi chấm điểm g lúc now (không lưu). */
  function schedule(card, g, now) {
    let s, d;
    if (!card) {
      s = initStability(g);
      d = initDifficulty(g);
    } else {
      const elapsed = Math.max(0, (now - card.last) / DAY);
      s = startOfDay(now) === startOfDay(card.last)
        ? card.s * Math.exp(W[17] * (g - 3 + W[18]))   // ôn lại trong cùng ngày
        : nextStability(card.s, card.d, retrievability(elapsed, card.s), g);
      d = nextDifficulty(card.d, g);
    }
    s = Math.max(0.1, s);
    return { s, d, last: now, reps: (card ? card.reps : 0) + 1,
             lapses: (card ? card.lapses : 0) + (g === 1 ? 1 : 0),
             due: g === 1 ? now + RELEARN_MS : dueAfterDays(now, intervalDays(s)) };
  }

  const isNum = (v) => typeof v === "number" && isFinite(v);
  function validCard(c) {
    return !!c && typeof c === "object" && isNum(c.s) && c.s > 0 && isNum(c.d) && isNum(c.due) && isNum(c.last)
      && isNum(c.reps) && isNum(c.lapses);
  }

  function load(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      return v && typeof v === "object" ? v : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { console.warn("Không lưu được tiến độ:", e); return false; }
  }

  // Đọc lại từ localStorage trước mỗi lần ghi để hai tab cùng mở không xoá lượt ôn của nhau.
  let store = load(STORE_KEY, {});
  window.addEventListener("storage", (e) => { if (e.key === STORE_KEY) store = load(STORE_KEY, {}); });

  function todayKey(now) {
    const d = new Date(now);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }
  function daily(now) {
    const v = load(DAILY_KEY, {});
    return v.date === todayKey(now) ? v : { date: todayKey(now), newCount: 0, reviewCount: 0 };
  }

  function formatInterval(ms) {
    const min = Math.round(ms / 60000);
    if (min < 60) return `${Math.max(1, min)} phút`;
    const days = Math.round(ms / DAY);
    if (days < 1) return `${Math.round(ms / 3600000)} giờ`;
    if (days < 30) return `${days} ngày`;
    if (days < 365) return `${Math.round(days / 30)} tháng`;
    return `${(days / 365).toFixed(1)} năm`;
  }

  window.SRS = {
    get(id) { return validCard(store[id]) ? store[id] : null; },
    isNew(id) { return !validCard(store[id]); },
    isDue(id, now = Date.now()) { return validCard(store[id]) && store[id].due <= now; },

    /**
     * Ghi một lượt ôn. Trả về bản ghi mới.
     * countNew: true khi từ mới được học từ tab Ôn tập (tính vào hạn mức từ mới mỗi ngày).
     */
    review(id, g, now = Date.now(), { countNew = false } = {}) {
      store = load(STORE_KEY, {});
      const card = validCard(store[id]) ? store[id] : null;
      store[id] = schedule(card, g, now);
      write(STORE_KEY, store);
      const day = daily(now);
      if (!card && countNew) day.newCount++;
      day.reviewCount++;
      write(DAILY_KEY, day);
      return store[id];
    },

    /**
     * Lượt luyện ngoài tab Ôn tập (Flashcard, Kiểm tra): chỉ ghi khi từ còn mới, đã đến hạn
     * hoặc trả lời sai — luyện đi luyện lại một từ chưa đến hạn không đẩy lịch ra xa.
     */
    practice(id, g, now = Date.now()) {
      if (this.isNew(id) || this.isDue(id, now) || g === 1) return this.review(id, g, now);
      return null;
    },

    /** Nhãn khoảng cách cho 4 nút chấm điểm, ví dụ ["10 phút", "1 ngày", "3 ngày", "16 ngày"]. */
    preview(id, now = Date.now()) {
      const card = this.get(id);
      return [1, 2, 3, 4].map((g) => {
        const due = schedule(card, g, now).due;
        return formatInterval(g === 1 ? due - now : due - startOfDay(now));
      });
    },

    today(now = Date.now()) { return daily(now); },

    settings() {
      const s = Object.assign({ newPerDay: 15 }, load(SETTINGS_KEY, {}));
      if (!NEW_PER_DAY.includes(s.newPerDay)) s.newPerDay = 15;
      return s;
    },
    setSettings(patch) { write(SETTINGS_KEY, Object.assign(this.settings(), patch)); },

    /** Xuất toàn bộ tiến độ (lịch ôn + đánh dấu đã thuộc) để sao lưu. */
    exportAll() {
      return { app: "tocfl-hanzi", version: 1, exportedAt: new Date().toISOString(),
               srs: load(STORE_KEY, {}), mastered: load("tocfl_mastered", []), settings: this.settings() };
    },

    /** Kiểm tra file sao lưu; trả về số từ hợp lệ, ném lỗi nếu file không dùng được. */
    validateImport(obj) {
      if (!obj || typeof obj !== "object" || obj.app !== "tocfl-hanzi"
          || !obj.srs || typeof obj.srs !== "object" || Array.isArray(obj.srs)) {
        throw new Error("file không phải bản sao lưu tiến độ của app này");
      }
      const valid = Object.values(obj.srs).filter(validCard).length;
      if (!valid && Object.keys(obj.srs).length) throw new Error("file không có dữ liệu ôn tập hợp lệ");
      return valid;
    },

    /** Ghi đè tiến độ bằng file sao lưu; bản hiện tại được giữ trong tocfl_srs_backup. */
    importAll(obj) {
      this.validateImport(obj);
      write(BACKUP_KEY, this.exportAll());
      store = Object.fromEntries(Object.entries(obj.srs).filter(([, c]) => validCard(c)));
      write(STORE_KEY, store);
      if (Array.isArray(obj.mastered)) write("tocfl_mastered", obj.mastered.filter((x) => typeof x === "string"));
      if (obj.settings && NEW_PER_DAY.includes(obj.settings.newPerDay)) write(SETTINGS_KEY, { newPerDay: obj.settings.newPerDay });
    },

    _schedule: schedule, // để kiểm thử
  };
})();
