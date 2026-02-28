/**
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║  MindGuardian — Digital Behavior API Client                         ║
 * ║  Dán đoạn này vào <script> của file HTML chính (trước </body>)     ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 *
 * Cách dùng:
 *   1. Chạy backend: python mindguardian_backend.py
 *   2. Thêm script này vào HTML
 *   3. Gọi  BehaviorClient.startPolling()  sau khi user đăng nhập
 */

const BehaviorClient = (() => {
  const API_BASE   = "http://localhost:5000/api";
  const POLL_MS    = 60_000;
  let   _pollTimer = null;
  let   _lastSnap  = null;

  async function _get(path) {
    const res = await fetch(API_BASE + path, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function _post(path, body) {
    const res = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return res.json();
  }

  async function fetchSnapshot()          { return (await _get("/snapshot")).data; }
  async function fetchMoodScore()         { return _get("/mood-score"); }
  async function fetchHistory()           { return (await _get("/history")).history; }
  async function fetchBootHistory(days=7) { return (await _get(`/boot-history?days=${days}`)).events; }
  async function logManual(mood, note="") { return _post("/manual-log", { mood, note }); }

  function updateDashboard(snap) {
    const t = snap.today;
    _setEl("devStatScore",    t.mood_score?.toFixed(1));
    _setEl("devStatHours",    t.total_hours?.toFixed(1) + " giờ");
    _setEl("devStatSessions", t.session_count + " phiên");
    _setEl("devStatLate",     t.late_night_minutes?.toFixed(0) + " phút");

    const labelEl = document.getElementById("devMoodLabel");
    if (labelEl) {
      labelEl.textContent = t.mood_label || "—";
      const s = t.mood_score || 0;
      labelEl.style.color = s >= 7 ? "#5cb88a" : s >= 5 ? "#e8c860" : "#e07080";
    }

    const bar = document.getElementById("devScoreBar");
    if (bar) bar.style.width = (t.mood_score * 10) + "%";

    if (t.total_minutes > 0) {
      const lateRatio = Math.min(t.late_night_minutes / t.total_minutes * 100, 100);
      const stressProxy = Math.round(30 + lateRatio * 0.7);
      if (typeof updateStress === "function") updateStress(stressProxy);
    }

    _renderFlags(t.mood_flags || []);
    _injectInsight(snap);

    const sys = snap.system;
    _setEl("devUptime",  sys.uptime_minutes?.toFixed(0) + " phút");
    _setEl("devCPU",     sys.cpu_percent + "%");
    _setEl("devRAM",     sys.memory_percent + "%");
    _setEl("devBoot",    sys.boot_time);
    if (sys.battery?.percent >= 0) {
      _setEl("devBattery", sys.battery.percent + "%" + (sys.battery.plugged ? " 🔌" : " 🔋"));
    }

    if (snap.alerts?.length > 0) _setEl("alertBadgeCount", snap.alerts.length + " cảnh báo");
    _lastSnap = snap;
  }

  function _setEl(id, value) {
    const el = document.getElementById(id);
    if (el && value !== undefined) el.textContent = value;
  }

  function _renderFlags(flags) {
    const c = document.getElementById("devFlagsList");
    if (!c || !flags.length) return;
    c.innerHTML = flags.map(f =>
      `<div style="padding:6px 10px;margin-bottom:6px;background:rgba(240,191,202,.15);
       border-left:3px solid #e07080;border-radius:6px;font-size:12px;color:var(--text)">${f}</div>`
    ).join("");
  }

  function _injectInsight(snap) {
    const t = snap.today;
    const dot = t.mood_score >= 7 ? "green" : t.mood_score >= 5 ? "yellow" : "red";
    const msg = snap.alerts?.[0]?.msg
      || `Hành vi kỹ thuật số: dùng ${t.total_hours?.toFixed(1)}h hôm nay, điểm tâm trạng ${t.mood_score}/10`;
    const id = "devDynamicInsight";
    const html = `<div class="insight-item" id="${id}">
      <div class="insight-dot ${dot}"></div>
      <div>
        <div class="insight-text">🖥️ ${msg}</div>
        <div class="insight-time">Phân tích hành vi máy tính · vừa xong</div>
      </div></div>`;
    const el = document.getElementById(id);
    if (el) el.outerHTML = html;
    else {
      const panel = [...document.querySelectorAll(".card-title")]
        .find(e => e.textContent.includes("Insights"))?.closest(".card");
      if (panel) panel.insertAdjacentHTML("beforeend", html);
    }
  }

  async function _poll() {
    try {
      const snap = await fetchSnapshot();
      updateDashboard(snap);
      const high = snap.alerts?.filter(a => a.level === "HIGH");
      if (high?.length && typeof showAlert === "function") {
        const mb = document.querySelector("#alertModal .modal-body");
        if (mb) mb.innerHTML = high.map(a=>`<strong>${a.icon} ${a.msg}</strong>`).join("<br><br>")
          + "<br><br>Bạn có muốn nói chuyện với Guardian AI không? 💙";
        showAlert();
      }
    } catch (err) {
      console.warn("[BehaviorClient] Backend offline:", err.message);
      _showOfflineBanner();
    }
  }

  function _showOfflineBanner() {
    if (document.getElementById("devOfflineBanner")) return;
    const b = document.createElement("div");
    b.id = "devOfflineBanner";
    b.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:9999;background:#2a2535;color:#fff;" +
      "padding:12px 18px;border-radius:12px;font-size:13px;box-shadow:0 4px 20px rgba(0,0,0,.3);" +
      "border-left:3px solid #e07080;max-width:280px;";
    b.innerHTML = `⚠️ Backend chưa kết nối<br>
      <span style="font-size:11px;opacity:.7">Chạy: <code>python mindguardian_backend.py</code></span>
      <button onclick="this.parentElement.remove()" style="float:right;background:none;border:none;
        color:#fff;cursor:pointer;font-size:16px;margin-left:8px">×</button>`;
    document.body.appendChild(b);
    setTimeout(() => b?.remove(), 8000);
  }

  function startPolling() {
    _poll();
    _pollTimer = setInterval(_poll, POLL_MS);
    console.log("[BehaviorClient] ▶ Bắt đầu theo dõi hành vi số.");
  }

  function stopPolling() {
    clearInterval(_pollTimer);
    console.log("[BehaviorClient] ■ Dừng theo dõi.");
  }

  function renderBehaviorPanel(containerId) {
    const c = document.getElementById(containerId);
    if (!c) return;
    c.innerHTML = `
    <div style="background:#fff;border-radius:20px;padding:28px;
      box-shadow:0 8px 40px rgba(100,80,160,.08);border:1px solid rgba(100,80,160,.06);margin-bottom:28px">
      <div style="font-family:'Cormorant Garamond',serif;font-size:20px;font-weight:600;
        color:var(--dark);margin-bottom:20px;display:flex;align-items:center;gap:8px">
        🖥️ Hành vi Kỹ thuật số — Hôm nay
        <span style="font-size:11px;font-family:'Space Mono',monospace;color:var(--text-muted);
          background:var(--mint-pale);padding:3px 10px;border-radius:20px;margin-left:auto">LIVE</span>
      </div>

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:20px">
        ${[["devStatScore","🧠","Điểm tâm trạng"],["devStatHours","⏱️","Thời gian dùng"],
           ["devStatSessions","🔄","Số phiên"],["devStatLate","🌙","Thức khuya"]].map(([id,icon,label])=>
          `<div style="text-align:center;padding:16px 8px;background:var(--cream);border-radius:12px">
            <div style="font-size:22px">${icon}</div>
            <div style="font-family:'Space Mono',monospace;font-size:18px;font-weight:700;
              color:var(--dark);margin:6px 0" id="${id}">—</div>
            <div style="font-size:11px;color:var(--text-muted)">${label}</div>
          </div>`).join("")}
      </div>

      <div style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <span style="font-size:13px;color:var(--text)">Tâm trạng hôm nay</span>
          <span id="devMoodLabel" style="font-size:13px;font-weight:600">—</span>
        </div>
        <div style="height:8px;background:rgba(100,80,160,.1);border-radius:4px;overflow:hidden">
          <div id="devScoreBar" style="height:100%;width:0%;
            background:linear-gradient(90deg,#a8d8c8,#5cb88a);border-radius:4px;transition:width 1s ease"></div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px;
        font-size:12px;color:var(--text-light)">
        <div>🕒 Boot: <strong id="devBoot">—</strong></div>
        <div>⚡ CPU: <strong id="devCPU">—</strong></div>
        <div>💻 Uptime: <strong id="devUptime">—</strong></div>
        <div>🧠 RAM: <strong id="devRAM">—</strong></div>
        <div>🔋 Pin: <strong id="devBattery">—</strong></div>
      </div>

      <div id="devFlagsList"></div>

      <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap">
        <button onclick="BehaviorClient.fetchSnapshot().then(s=>BehaviorClient.updateDashboard(s))"
          style="padding:9px 18px;background:var(--dark);color:#fff;border:none;border-radius:10px;
          font-family:'DM Sans',sans-serif;font-size:12px;cursor:pointer;transition:opacity .2s"
          onmouseover="this.style.opacity=.8" onmouseout="this.style.opacity=1">
          🔄 Cập nhật ngay</button>
        <button onclick="BehaviorClient.logManual('good','Tự báo cáo')"
          style="padding:9px 18px;background:var(--mint-pale);color:var(--dark-mid);
          border:1.5px solid var(--mint);border-radius:10px;font-family:'DM Sans',sans-serif;
          font-size:12px;cursor:pointer">😊 Tôi đang ổn</button>
        <button onclick="BehaviorClient.logManual('anxious','Tự báo cáo lo âu')"
          style="padding:9px 18px;background:#fff5f8;color:#c0405a;
          border:1.5px solid #f0bfca;border-radius:10px;font-family:'DM Sans',sans-serif;
          font-size:12px;cursor:pointer">😟 Đang lo lắng</button>
      </div>
    </div>`;
  }

  return { startPolling, stopPolling, fetchSnapshot, fetchMoodScore,
           fetchHistory, fetchBootHistory, logManual, updateDashboard, renderBehaviorPanel };
})();

/* ── Tự động hook vào enterApp() ────────────────────────────────────────────
 * Tìm hàm enterApp() trong HTML gốc và thêm 2 dòng vào cuối:
 *
 *   BehaviorClient.renderBehaviorPanel("behaviorPanelContainer");
 *   BehaviorClient.startPolling();
 *
 * Và thêm vào cuối section Dashboard (#page-dashboard):
 *
 *   <div id="behaviorPanelContainer"></div>
 * ──────────────────────────────────────────────────────────────────────────*/
