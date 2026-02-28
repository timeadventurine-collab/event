"""
╔══════════════════════════════════════════════════════════════════════════════╗
║          MindGuardian AI — Digital Behavior Backend v1.0                    ║
║                                                                              ║
║  Thu thập & phân tích hành vi kỹ thuật số để đánh giá tâm trạng người dùng  ║
║                                                                              ║
║  TÍNH NĂNG:                                                                  ║
║   ✅ Giờ bật/tắt máy tính                                                   ║
║   ✅ Tổng thời gian sử dụng máy mỗi ngày                                    ║
║   ✅ Phát hiện giờ cao điểm bất thường (23:00 – 03:00)                      ║
║   ✅ Theo dõi thời gian hoạt động liên tục                                   ║
║   ✅ So sánh với baseline thói quen của người dùng                           ║
║   ✅ Tự động tính điểm & đánh giá mức độ tâm trạng                          ║
║                                                                              ║
║  INSTALL:  pip install flask flask-cors psutil                               ║
║  RUN:      python mindguardian_backend.py                                    ║
║  API:      http://localhost:5000                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
"""

import json
import os
import platform
import subprocess
import threading
import time
from collections import defaultdict
from dataclasses import dataclass, field, asdict
from datetime import datetime, timedelta, date
from typing import Optional

import psutil

# ─────────────────────────────────────────────────────────────────────────────
# TRY IMPORT FLASK  (optional – falls back to pure data-collection mode)
# ─────────────────────────────────────────────────────────────────────────────
try:
    from flask import Flask, jsonify, request
    from flask_cors import CORS
    FLASK_AVAILABLE = True
except ImportError:
    FLASK_AVAILABLE = False
    print("⚠️  Flask / flask-cors chưa cài. Chạy: pip install flask flask-cors psutil")
    print("    Đang chạy ở chế độ console demo...\n")


# ══════════════════════════════════════════════════════════════════════════════
#  DATA MODELS
# ══════════════════════════════════════════════════════════════════════════════

@dataclass
class SessionRecord:
    """Một phiên làm việc: từ lúc bật đến lúc tắt (hoặc hiện tại)."""
    start_time: datetime
    end_time: Optional[datetime] = None
    duration_minutes: float = 0.0
    is_late_night: bool = False          # 23:00 – 05:00
    is_very_late: bool = False           # 00:00 – 04:00 (cảnh báo cao)
    peak_hour: int = 0                   # giờ bắt đầu session

    def close(self):
        self.end_time = datetime.now()
        delta = (self.end_time - self.start_time).total_seconds() / 60
        self.duration_minutes = round(delta, 2)

    def to_dict(self):
        return {
            "start": self.start_time.strftime("%Y-%m-%d %H:%M:%S"),
            "end": self.end_time.strftime("%Y-%m-%d %H:%M:%S") if self.end_time else None,
            "duration_minutes": self.duration_minutes,
            "is_late_night": self.is_late_night,
            "is_very_late": self.is_very_late,
            "peak_hour": self.peak_hour,
        }


@dataclass
class DailyStats:
    """Thống kê sử dụng máy trong một ngày."""
    date: str
    total_minutes: float = 0.0
    session_count: int = 0
    late_night_minutes: float = 0.0      # phút dùng 23:00 – 05:00
    very_late_minutes: float = 0.0       # phút dùng 00:00 – 04:00
    first_boot: Optional[str] = None     # giờ bật máy đầu tiên
    last_shutdown: Optional[str] = None  # giờ tắt máy cuối cùng
    longest_session_min: float = 0.0     # session dài nhất (phút)
    hourly_usage: dict = field(default_factory=lambda: {str(h): 0 for h in range(24)})
    mood_score: float = 0.0              # 0-10
    mood_label: str = "Chưa tính"
    mood_flags: list = field(default_factory=list)  # danh sách cảnh báo


@dataclass
class UserBaseline:
    """Baseline thói quen bình thường (tự động học từ dữ liệu 7-14 ngày)."""
    avg_daily_minutes: float = 240.0         # TB 4h/ngày
    avg_session_count: float = 3.0
    typical_start_hour: float = 8.0          # thường bắt đầu 08:00
    typical_end_hour: float = 22.0           # thường kết thúc 22:00
    avg_late_night_minutes: float = 10.0     # TB thức khuya 10p
    sample_days: int = 0

    def update_from_history(self, daily_list: list):
        if len(daily_list) < 3:
            return
        self.avg_daily_minutes = sum(d.total_minutes for d in daily_list) / len(daily_list)
        self.avg_session_count = sum(d.session_count for d in daily_list) / len(daily_list)
        self.avg_late_night_minutes = sum(d.late_night_minutes for d in daily_list) / len(daily_list)
        self.sample_days = len(daily_list)


# ══════════════════════════════════════════════════════════════════════════════
#  COLLECTOR: THU THẬP DỮ LIỆU TỪ HỆ THỐNG
# ══════════════════════════════════════════════════════════════════════════════

class SystemCollector:
    """Thu thập thông tin sử dụng máy tính từ OS."""

    # -----------------------------------------------------------------
    # 1. Lấy thời gian bật máy hiện tại (boot time)
    # -----------------------------------------------------------------
    @staticmethod
    def get_boot_time() -> datetime:
        return datetime.fromtimestamp(psutil.boot_time())

    # -----------------------------------------------------------------
    # 2. Lấy uptime hiện tại (giây)
    # -----------------------------------------------------------------
    @staticmethod
    def get_uptime_seconds() -> float:
        return (datetime.now() - SystemCollector.get_boot_time()).total_seconds()

    # -----------------------------------------------------------------
    # 3. Đọc lịch sử bật/tắt máy từ system logs
    # -----------------------------------------------------------------
    @staticmethod
    def get_boot_shutdown_history(days: int = 14) -> list[dict]:
        """
        Trả về list { event, timestamp } từ system log.
        Hỗ trợ Linux (journalctl / last) và Windows (Event Log).
        """
        events = []
        system = platform.system()

        # ── LINUX ─────────────────────────────────────────────────────
        if system == "Linux":
            try:
                result = subprocess.run(
                    ["journalctl", "--list-boots", "--no-pager", "--output=short"],
                    capture_output=True, text=True, timeout=5
                )
                for line in result.stdout.splitlines():
                    parts = line.split()
                    if len(parts) >= 5:
                        try:
                            dt_str = " ".join(parts[2:6])
                            dt = datetime.strptime(dt_str, "%a %Y-%m-%d %H:%M:%S")
                            events.append({"event": "boot", "timestamp": dt})
                        except Exception:
                            pass
            except Exception:
                pass

            # Dùng `last reboot` nếu journalctl không khả dụng
            if not events:
                try:
                    result = subprocess.run(
                        ["last", "reboot", "--time-format", "iso"],
                        capture_output=True, text=True, timeout=5
                    )
                    for line in result.stdout.splitlines():
                        if "reboot" in line:
                            parts = line.split()
                            for p in parts:
                                try:
                                    dt = datetime.fromisoformat(p[:19])
                                    events.append({"event": "boot", "timestamp": dt})
                                    break
                                except Exception:
                                    pass
                except Exception:
                    pass

        # ── WINDOWS ───────────────────────────────────────────────────
        elif system == "Windows":
            try:
                cmd = (
                    'Get-WinEvent -LogName System | '
                    'Where-Object { $_.Id -in @(6005,6006,41,1074) } | '
                    'Select-Object -First 100 TimeCreated, Id | '
                    'ConvertTo-Json'
                )
                result = subprocess.run(
                    ["powershell", "-Command", cmd],
                    capture_output=True, text=True, timeout=10
                )
                data = json.loads(result.stdout)
                if isinstance(data, dict):
                    data = [data]
                for item in data:
                    event_id = item.get("Id")
                    ts_str = item.get("TimeCreated", "")
                    try:
                        dt = datetime.fromisoformat(ts_str[:19])
                        event_type = "boot" if event_id in (6005, 41) else "shutdown"
                        events.append({"event": event_type, "timestamp": dt})
                    except Exception:
                        pass
            except Exception:
                pass

        # ── macOS ─────────────────────────────────────────────────────
        elif system == "Darwin":
            try:
                result = subprocess.run(
                    ["last", "reboot"],
                    capture_output=True, text=True, timeout=5
                )
                for line in result.stdout.splitlines():
                    if "reboot" in line or "shutdown" in line:
                        parts = line.split()
                        if len(parts) >= 5:
                            try:
                                # Format: "reboot    ~    Wed Nov 20 08:12"
                                month_map = {m: i+1 for i, m in enumerate(
                                    ["Jan","Feb","Mar","Apr","May","Jun",
                                     "Jul","Aug","Sep","Oct","Nov","Dec"]
                                )}
                                month = month_map.get(parts[-3], 1)
                                day = int(parts[-2])
                                t = parts[-1].split(":")
                                hour, minute = int(t[0]), int(t[1])
                                year = datetime.now().year
                                dt = datetime(year, month, day, hour, minute)
                                events.append({"event": "boot", "timestamp": dt})
                            except Exception:
                                pass
            except Exception:
                pass

        # Lọc trong khoảng days ngày gần nhất
        cutoff = datetime.now() - timedelta(days=days)
        events = [e for e in events if e["timestamp"] >= cutoff]
        events.sort(key=lambda x: x["timestamp"])
        return events

    # -----------------------------------------------------------------
    # 4. Lấy hoạt động chuột/bàn phím (Linux idle time)
    # -----------------------------------------------------------------
    @staticmethod
    def get_idle_seconds() -> float:
        """Thời gian idle (không có input) – giây. Trả -1 nếu không lấy được."""
        system = platform.system()
        if system == "Linux":
            try:
                result = subprocess.run(
                    ["xprintidle"], capture_output=True, text=True, timeout=2
                )
                return float(result.stdout.strip()) / 1000
            except Exception:
                pass
        elif system == "Windows":
            try:
                import ctypes
                class LASTINPUTINFO(ctypes.Structure):
                    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]
                lii = LASTINPUTINFO()
                lii.cbSize = ctypes.sizeof(lii)
                ctypes.windll.user32.GetLastInputInfo(ctypes.byref(lii))
                millis = ctypes.windll.kernel32.GetTickCount() - lii.dwTime
                return millis / 1000.0
            except Exception:
                pass
        elif system == "Darwin":
            try:
                result = subprocess.run(
                    ["ioreg", "-c", "IOHIDSystem"],
                    capture_output=True, text=True, timeout=2
                )
                for line in result.stdout.splitlines():
                    if "HIDIdleTime" in line:
                        ns = int(line.split("=")[-1].strip())
                        return ns / 1e9
            except Exception:
                pass
        return -1

    # -----------------------------------------------------------------
    # 5. CPU + Memory snapshot
    # -----------------------------------------------------------------
    @staticmethod
    def get_resource_snapshot() -> dict:
        return {
            "cpu_percent": psutil.cpu_percent(interval=0.5),
            "memory_percent": psutil.virtual_memory().percent,
            "battery": SystemCollector._get_battery(),
        }

    @staticmethod
    def _get_battery() -> dict:
        batt = psutil.sensors_battery()
        if batt:
            return {
                "percent": batt.percent,
                "plugged": batt.power_plugged,
                "secs_left": batt.secsleft if batt.secsleft != psutil.POWER_TIME_UNLIMITED else -1,
            }
        return {"percent": -1, "plugged": True, "secs_left": -1}


# ══════════════════════════════════════════════════════════════════════════════
#  ANALYZER: PHÂN TÍCH & TÍNH ĐIỂM TÂM TRẠNG
# ══════════════════════════════════════════════════════════════════════════════

class BehaviorAnalyzer:
    """
    Tính điểm tâm trạng (0-10) dựa trên các tín hiệu hành vi số.
    Thuật toán: Weighted Behavioral Signal Scoring
    """

    # Trọng số tín hiệu
    W = {
        "late_night_ratio": -2.0,   # % thời gian thức khuya → âm
        "very_late_penalty": -1.5,  # thức qua 00:00 → âm thêm
        "usage_deviation": -1.0,    # lệch xa baseline → âm
        "over_usage": -0.5,         # dùng quá lâu 1 session → âm
        "irregular_start": -0.5,    # bắt đầu bất thường → âm
        "base_score": 7.5,          # điểm nền
    }

    MOOD_LEVELS = [
        (8.5, "😊 Rất tốt",       "green"),
        (7.0, "🙂 Tốt",           "green"),
        (5.5, "😐 Bình thường",   "yellow"),
        (4.0, "😔 Hơi lo ngại",   "orange"),
        (2.5, "😟 Đáng lo",       "red"),
        (0.0, "🚨 Nguy hiểm",     "red"),
    ]

    @classmethod
    def score_daily(cls, stats: DailyStats, baseline: UserBaseline) -> DailyStats:
        score = cls.W["base_score"]
        flags = []

        # ── 1. Tỷ lệ thức khuya (23:00 – 05:00) ─────────────────────
        if stats.total_minutes > 0:
            late_ratio = stats.late_night_minutes / max(stats.total_minutes, 1)
        else:
            late_ratio = 0

        if late_ratio > 0.5:
            score += cls.W["late_night_ratio"] * 1.5
            flags.append("🌙 Thức khuya rất nhiều (>50% thời gian dùng máy)")
        elif late_ratio > 0.25:
            score += cls.W["late_night_ratio"]
            flags.append("🌙 Thức khuya đáng kể (>25% thời gian)")

        # ── 2. Phạt thêm nếu dùng máy qua nửa đêm ───────────────────
        if stats.very_late_minutes > 30:
            score += cls.W["very_late_penalty"]
            flags.append(f"⚠️ Sử dụng máy {stats.very_late_minutes:.0f} phút sau 00:00")
        elif stats.very_late_minutes > 10:
            score += cls.W["very_late_penalty"] * 0.5
            flags.append(f"⚠️ Thức khuya qua nửa đêm ({stats.very_late_minutes:.0f} phút)")

        # ── 3. Lệch xa baseline ───────────────────────────────────────
        if baseline.avg_daily_minutes > 0:
            deviation = (stats.total_minutes - baseline.avg_daily_minutes) / baseline.avg_daily_minutes
            if deviation > 0.5:
                score += cls.W["usage_deviation"] * min(deviation, 2)
                flags.append(f"📈 Dùng máy lâu hơn thường lệ {deviation*100:.0f}%")
            elif deviation < -0.6 and stats.session_count > 0:
                score += cls.W["usage_deviation"] * 0.3
                flags.append("📉 Dùng máy ít bất thường — có thể đang mệt mỏi")

        # ── 4. Session quá dài ────────────────────────────────────────
        if stats.longest_session_min > 360:
            score += cls.W["over_usage"] * 2
            flags.append(f"⏰ Phiên làm việc liên tục {stats.longest_session_min:.0f} phút (>6h)")
        elif stats.longest_session_min > 240:
            score += cls.W["over_usage"]
            flags.append(f"⏰ Phiên làm việc dài {stats.longest_session_min:.0f} phút (>4h)")

        # ── 5. Bắt đầu lúc bất thường ────────────────────────────────
        if stats.first_boot:
            try:
                boot_hour = int(stats.first_boot.split(":")[0])
                if boot_hour < 5:
                    score += cls.W["irregular_start"]
                    flags.append(f"🌑 Bật máy lúc {stats.first_boot} (giữa đêm)")
            except Exception:
                pass

        # ── Clamp & Gán nhãn ─────────────────────────────────────────
        score = round(max(0, min(10, score)), 1)
        label, color = cls._get_label(score)
        stats.mood_score = score
        stats.mood_label = label
        stats.mood_flags = flags
        return stats

    @classmethod
    def _get_label(cls, score: float):
        for threshold, label, color in cls.MOOD_LEVELS:
            if score >= threshold:
                return label, color
        return "🚨 Nguy hiểm", "red"

    @classmethod
    def compare_with_baseline(cls, today: DailyStats, baseline: UserBaseline) -> dict:
        """Trả về bảng so sánh hôm nay vs. baseline."""
        def pct_diff(a, b):
            if b == 0:
                return 0
            return round((a - b) / b * 100, 1)

        return {
            "daily_usage": {
                "today_min": today.total_minutes,
                "baseline_min": round(baseline.avg_daily_minutes, 1),
                "diff_pct": pct_diff(today.total_minutes, baseline.avg_daily_minutes),
            },
            "session_count": {
                "today": today.session_count,
                "baseline": round(baseline.avg_session_count, 1),
                "diff_pct": pct_diff(today.session_count, baseline.avg_session_count),
            },
            "late_night_usage": {
                "today_min": today.late_night_minutes,
                "baseline_min": round(baseline.avg_late_night_minutes, 1),
                "diff_pct": pct_diff(today.late_night_minutes, baseline.avg_late_night_minutes),
            },
        }


# ══════════════════════════════════════════════════════════════════════════════
#  TRACKER: THEO DÕI REAL-TIME & LƯU LỊCH SỬ
# ══════════════════════════════════════════════════════════════════════════════

class BehaviorTracker:
    """Vòng lặp nền: cứ 60s thu thập + tổng hợp dữ liệu."""

    DATA_FILE = "mindguardian_data.json"      # lưu trên đĩa
    POLL_INTERVAL = 60                         # giây

    def __init__(self):
        self.baseline = UserBaseline()
        self.history: list[DailyStats] = []   # tối đa 30 ngày
        self.current_session: Optional[SessionRecord] = None
        self.today_stats: DailyStats = self._new_day_stats()
        self.lock = threading.Lock()
        self._running = False
        self._load_data()

    # -----------------------------------------------------------------
    # Helpers
    # -----------------------------------------------------------------
    def _new_day_stats(self) -> DailyStats:
        return DailyStats(date=date.today().isoformat())

    def _is_late_night(self, dt: datetime) -> bool:
        return dt.hour >= 23 or dt.hour < 5

    def _is_very_late(self, dt: datetime) -> bool:
        return 0 <= dt.hour < 4

    # -----------------------------------------------------------------
    # Persistence
    # -----------------------------------------------------------------
    def _save_data(self):
        payload = {
            "baseline": asdict(self.baseline),
            "history": [asdict(d) for d in self.history[-30:]],
        }
        try:
            with open(self.DATA_FILE, "w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, default=str, indent=2)
        except Exception as e:
            print(f"[SAVE ERROR] {e}")

    def _load_data(self):
        if not os.path.exists(self.DATA_FILE):
            return
        try:
            with open(self.DATA_FILE, "r", encoding="utf-8") as f:
                payload = json.load(f)
            bl = payload.get("baseline", {})
            self.baseline = UserBaseline(**{k: v for k, v in bl.items() if k in UserBaseline.__dataclass_fields__})
            for d in payload.get("history", []):
                try:
                    self.history.append(DailyStats(**{k: v for k, v in d.items() if k in DailyStats.__dataclass_fields__}))
                except Exception:
                    pass
            print(f"[LOAD] Đã tải {len(self.history)} ngày lịch sử.")
        except Exception as e:
            print(f"[LOAD ERROR] {e}")

    # -----------------------------------------------------------------
    # Core collection tick (chạy mỗi POLL_INTERVAL giây)
    # -----------------------------------------------------------------
    def _tick(self):
        now = datetime.now()
        today_str = date.today().isoformat()

        with self.lock:
            # Ngày mới → lưu hôm qua, reset
            if self.today_stats.date != today_str:
                if self.today_stats.session_count > 0:
                    scored = BehaviorAnalyzer.score_daily(self.today_stats, self.baseline)
                    self.history.append(scored)
                    if len(self.history) > 30:
                        self.history.pop(0)
                    self.baseline.update_from_history(self.history[-14:])
                    self._save_data()
                self.today_stats = self._new_day_stats()

            # Cập nhật session hiện tại
            if self.current_session is None:
                # Mới mở tracker → tạo session từ boot time
                boot = SystemCollector.get_boot_time()
                self.current_session = SessionRecord(
                    start_time=boot,
                    is_late_night=self._is_late_night(boot),
                    is_very_late=self._is_very_late(boot),
                    peak_hour=boot.hour,
                )
                if self.today_stats.first_boot is None:
                    self.today_stats.first_boot = boot.strftime("%H:%M")

            # Tích lũy phút thức khuya trong interval này
            if self._is_late_night(now):
                self.today_stats.late_night_minutes += self.POLL_INTERVAL / 60
            if self._is_very_late(now):
                self.today_stats.very_late_minutes += self.POLL_INTERVAL / 60

            self.today_stats.total_minutes += self.POLL_INTERVAL / 60
            hour_key = str(now.hour)
            self.today_stats.hourly_usage[hour_key] = (
                self.today_stats.hourly_usage.get(hour_key, 0) + self.POLL_INTERVAL / 60
            )

            # Cập nhật session dài nhất
            cur_len = (now - self.current_session.start_time).total_seconds() / 60
            if cur_len > self.today_stats.longest_session_min:
                self.today_stats.longest_session_min = round(cur_len, 1)

            # Tính điểm nhanh cho hôm nay
            tmp = DailyStats(**{k: v for k, v in asdict(self.today_stats).items()})
            BehaviorAnalyzer.score_daily(tmp, self.baseline)
            self.today_stats.mood_score = tmp.mood_score
            self.today_stats.mood_label = tmp.mood_label
            self.today_stats.mood_flags = tmp.mood_flags

    # -----------------------------------------------------------------
    # Background thread
    # -----------------------------------------------------------------
    def start(self):
        self._running = True
        self.today_stats.session_count += 1
        t = threading.Thread(target=self._loop, daemon=True)
        t.start()
        print(f"[TRACKER] Đã bắt đầu theo dõi (interval={self.POLL_INTERVAL}s)")

    def _loop(self):
        while self._running:
            try:
                self._tick()
            except Exception as e:
                print(f"[TICK ERROR] {e}")
            time.sleep(self.POLL_INTERVAL)

    def stop(self):
        self._running = False
        self._save_data()
        print("[TRACKER] Đã dừng.")

    # -----------------------------------------------------------------
    # Public snapshot (dùng bởi API)
    # -----------------------------------------------------------------
    def get_snapshot(self) -> dict:
        with self.lock:
            now = datetime.now()
            uptime_sec = SystemCollector.get_uptime_seconds()
            idle_sec = SystemCollector.get_idle_seconds()
            resources = SystemCollector.get_resource_snapshot()
            today = self.today_stats
            comparison = BehaviorAnalyzer.compare_with_baseline(today, self.baseline)

            # Trạng thái session hiện tại
            session_info = None
            if self.current_session:
                minutes_active = (now - self.current_session.start_time).total_seconds() / 60
                session_info = {
                    "started_at": self.current_session.start_time.strftime("%H:%M:%S"),
                    "duration_minutes": round(minutes_active, 1),
                    "is_late_night": self._is_late_night(self.current_session.start_time),
                    "peak_hour": self.current_session.peak_hour,
                }

            # Cảnh báo bất thường
            alerts = []
            if self._is_very_late(now):
                alerts.append({
                    "level": "HIGH",
                    "icon": "🚨",
                    "msg": f"Đang sử dụng máy lúc {now.strftime('%H:%M')} — giờ ngủ quan trọng!",
                })
            elif self._is_late_night(now):
                alerts.append({
                    "level": "MEDIUM",
                    "icon": "⚠️",
                    "msg": f"Thức khuya ({now.strftime('%H:%M')}). Hãy nghỉ ngơi sớm.",
                })
            if today.total_minutes > self.baseline.avg_daily_minutes * 1.5 and self.baseline.avg_daily_minutes > 0:
                alerts.append({
                    "level": "MEDIUM",
                    "icon": "📊",
                    "msg": f"Dùng máy {today.total_minutes:.0f} phút hôm nay — nhiều hơn thường lệ 50%+",
                })
            if uptime_sec > 14400:  # 4h không tắt
                alerts.append({
                    "level": "LOW",
                    "icon": "💻",
                    "msg": f"Máy đã chạy liên tục {uptime_sec/3600:.1f}h. Hãy nghỉ 5-10 phút.",
                })

            # Đề xuất hành động
            recommendations = cls_recommend(today, self.baseline)

            return {
                "timestamp": now.isoformat(),
                "current_time": now.strftime("%H:%M:%S"),
                "today": {
                    "date": today.date,
                    "total_minutes": round(today.total_minutes, 1),
                    "total_hours": round(today.total_minutes / 60, 2),
                    "session_count": today.session_count,
                    "first_boot": today.first_boot,
                    "late_night_minutes": round(today.late_night_minutes, 1),
                    "very_late_minutes": round(today.very_late_minutes, 1),
                    "longest_session_min": today.longest_session_min,
                    "hourly_usage": today.hourly_usage,
                    "mood_score": today.mood_score,
                    "mood_label": today.mood_label,
                    "mood_flags": today.mood_flags,
                },
                "current_session": session_info,
                "system": {
                    "uptime_minutes": round(uptime_sec / 60, 1),
                    "idle_seconds": round(idle_sec, 1) if idle_sec >= 0 else "N/A",
                    "cpu_percent": resources["cpu_percent"],
                    "memory_percent": resources["memory_percent"],
                    "battery": resources["battery"],
                    "boot_time": SystemCollector.get_boot_time().strftime("%H:%M:%S"),
                },
                "baseline": {
                    "avg_daily_hours": round(self.baseline.avg_daily_minutes / 60, 2),
                    "avg_session_count": round(self.baseline.avg_session_count, 1),
                    "avg_late_night_min": round(self.baseline.avg_late_night_minutes, 1),
                    "sample_days": self.baseline.sample_days,
                },
                "comparison": comparison,
                "alerts": alerts,
                "recommendations": recommendations,
                "history_7d": [
                    {
                        "date": d.date,
                        "total_hours": round(d.total_minutes / 60, 2),
                        "mood_score": d.mood_score,
                        "mood_label": d.mood_label,
                        "late_night_min": d.late_night_minutes,
                    }
                    for d in self.history[-7:]
                ],
            }


# ══════════════════════════════════════════════════════════════════════════════
#  RECOMMENDER
# ══════════════════════════════════════════════════════════════════════════════

def cls_recommend(today: DailyStats, baseline: UserBaseline) -> list[dict]:
    recs = []
    now = datetime.now()

    if today.very_late_minutes > 20:
        recs.append({
            "priority": 1,
            "icon": "😴",
            "action": "Nghỉ ngơi ngay",
            "detail": "Thức khuya ảnh hưởng nghiêm trọng đến tâm trạng ngày hôm sau. Hãy tắt máy và ngủ.",
        })
    if today.longest_session_min > 240:
        recs.append({
            "priority": 2,
            "icon": "🧘",
            "action": "Tập Zen Zone 5 phút",
            "detail": f"Bạn đã làm việc liên tục {today.longest_session_min:.0f} phút. Vào Zen Zone để thiền hoặc hít thở sâu.",
        })
    if today.late_night_minutes > 30:
        recs.append({
            "priority": 3,
            "icon": "📝",
            "action": "Ghi nhật ký cảm xúc",
            "detail": "Việc thức khuya thường đi kèm lo âu. Ghi lại cảm xúc vào Emotion Tracker có thể giúp bạn hiểu bản thân hơn.",
        })
    if today.mood_score < 5.0:
        recs.append({
            "priority": 1,
            "icon": "💬",
            "action": "Nói chuyện với Guardian AI",
            "detail": "Điểm tâm trạng hôm nay thấp. Guardian AI sẵn sàng lắng nghe bạn chia sẻ.",
        })
    if not recs:
        recs.append({
            "priority": 5,
            "icon": "✅",
            "action": "Duy trì thói quen tốt",
            "detail": "Hôm nay bạn sử dụng máy khá lành mạnh! Tiếp tục giữ thói quen ngủ đúng giờ.",
        })
    return recs


# ══════════════════════════════════════════════════════════════════════════════
#  FLASK API
# ══════════════════════════════════════════════════════════════════════════════

tracker = BehaviorTracker()


def create_app():
    app = Flask(__name__)
    try:
        from flask_cors import CORS
        CORS(app)
    except ImportError:
        # Thêm CORS header thủ công nếu flask-cors chưa cài
        @app.after_request
        def add_cors(response):
            response.headers["Access-Control-Allow-Origin"] = "*"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type"
            response.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
            return response

    # ── GET /api/snapshot ─────────────────────────────────────────────
    @app.route("/api/snapshot", methods=["GET"])
    def snapshot():
        """
        Snapshot toàn bộ dữ liệu hành vi hiện tại.
        Frontend poll endpoint này mỗi 60s để cập nhật dashboard.
        """
        data = tracker.get_snapshot()
        return jsonify({"success": True, "data": data})

    # ── GET /api/today ────────────────────────────────────────────────
    @app.route("/api/today", methods=["GET"])
    def today():
        """Chỉ trả về thống kê hôm nay + điểm tâm trạng."""
        snap = tracker.get_snapshot()
        return jsonify({
            "success": True,
            "today": snap["today"],
            "alerts": snap["alerts"],
            "recommendations": snap["recommendations"],
        })

    # ── GET /api/history ──────────────────────────────────────────────
    @app.route("/api/history", methods=["GET"])
    def history():
        """Lịch sử 30 ngày gần nhất."""
        with tracker.lock:
            hist = [asdict(d) for d in tracker.history[-30:]]
        return jsonify({"success": True, "history": hist, "count": len(hist)})

    # ── GET /api/mood-score ───────────────────────────────────────────
    @app.route("/api/mood-score", methods=["GET"])
    def mood_score():
        """Điểm tâm trạng hôm nay + so sánh baseline — dùng để cập nhật widget."""
        snap = tracker.get_snapshot()
        return jsonify({
            "success": True,
            "mood_score": snap["today"]["mood_score"],
            "mood_label": snap["today"]["mood_label"],
            "mood_flags": snap["today"]["mood_flags"],
            "comparison": snap["comparison"],
            "alerts": snap["alerts"],
        })

    # ── GET /api/boot-history ─────────────────────────────────────────
    @app.route("/api/boot-history", methods=["GET"])
    def boot_history():
        """Lịch sử bật/tắt máy từ system logs."""
        days = int(request.args.get("days", 7))
        events = SystemCollector.get_boot_shutdown_history(days)
        return jsonify({
            "success": True,
            "events": [
                {"event": e["event"], "timestamp": e["timestamp"].isoformat()}
                for e in events
            ],
            "count": len(events),
        })

    # ── POST /api/manual-log ──────────────────────────────────────────
    @app.route("/api/manual-log", methods=["POST"])
    def manual_log():
        """
        Nhận dữ liệu bổ sung từ frontend (e.g. người dùng tự báo cáo tâm trạng).
        Body JSON: { "mood": "happy|sad|anxious", "note": "..." }
        """
        body = request.get_json(silent=True) or {}
        mood = body.get("mood", "")
        note = body.get("note", "")
        manual_adjustments = {"happy": 0.5, "good": 0.3, "neutral": 0, "sad": -0.5, "anxious": -0.8}
        adj = manual_adjustments.get(mood, 0)
        with tracker.lock:
            old = tracker.today_stats.mood_score
            tracker.today_stats.mood_score = round(max(0, min(10, old + adj)), 1)
            if note:
                tracker.today_stats.mood_flags.append(f"📝 Ghi chú: {note}")
        return jsonify({"success": True, "new_score": tracker.today_stats.mood_score})

    # ── GET /api/health ───────────────────────────────────────────────
    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok", "version": "1.0", "tracker_running": tracker._running})

    # ── GET / ─────────────────────────────────────────────────────────
    @app.route("/", methods=["GET"])
    def index():
        return jsonify({
            "service": "MindGuardian Digital Behavior Backend",
            "version": "1.0",
            "endpoints": [
                "GET  /api/snapshot      — Toàn bộ dữ liệu thời gian thực",
                "GET  /api/today         — Thống kê hôm nay + cảnh báo",
                "GET  /api/mood-score    — Điểm tâm trạng + flags",
                "GET  /api/history       — Lịch sử 30 ngày",
                "GET  /api/boot-history  — Lịch sử bật/tắt máy",
                "POST /api/manual-log    — Ghi nhật ký thủ công",
                "GET  /api/health        — Health check",
            ],
        })

    return app


# ══════════════════════════════════════════════════════════════════════════════
#  CONSOLE DEMO (khi Flask không khả dụng)
# ══════════════════════════════════════════════════════════════════════════════

def run_console_demo():
    """In snapshot ra console, hữu ích để test không cần Flask."""
    print("=" * 70)
    print("  MindGuardian Digital Behavior Tracker — CONSOLE MODE")
    print("=" * 70)
    tracker.today_stats.session_count += 1
    tracker._tick()

    snap = tracker.get_snapshot()
    today = snap["today"]

    print(f"\n📅  Ngày: {today['date']}")
    print(f"🖥️  Thời gian dùng máy hôm nay : {today['total_hours']:.2f} giờ  ({today['total_minutes']:.0f} phút)")
    print(f"🔄  Số phiên làm việc           : {today['session_count']}")
    print(f"🌙  Thời gian thức khuya         : {today['late_night_minutes']:.1f} phút")
    print(f"🌑  Thời gian qua nửa đêm        : {today['very_late_minutes']:.1f} phút")
    print(f"⏰  Phiên dài nhất               : {today['longest_session_min']:.1f} phút")
    print(f"🕰️  Bật máy lần đầu              : {today['first_boot'] or 'Chưa ghi nhận'}")

    sys_info = snap["system"]
    print(f"\n💻  Uptime máy tính : {sys_info['uptime_minutes']:.1f} phút")
    print(f"🕒  Boot lúc         : {sys_info['boot_time']}")
    print(f"⚡  CPU              : {sys_info['cpu_percent']}%")
    print(f"🧠  RAM              : {sys_info['memory_percent']}%")
    if sys_info["battery"]["percent"] >= 0:
        batt = sys_info["battery"]
        print(f"🔋  Pin              : {batt['percent']}%  {'🔌 Đang sạc' if batt['plugged'] else '🔋 Pin'}")

    bl = snap["baseline"]
    print(f"\n📊  BASELINE ({bl['sample_days']} ngày mẫu):")
    print(f"    TB hàng ngày   : {bl['avg_daily_hours']:.2f} h")
    print(f"    TB số session  : {bl['avg_session_count']}")
    print(f"    TB thức khuya  : {bl['avg_late_night_min']} phút")

    print(f"\n🧠  ĐÁNH GIÁ TÂM TRẠNG:")
    print(f"    Điểm : {today['mood_score']} / 10")
    print(f"    Nhãn : {today['mood_label']}")
    if today["mood_flags"]:
        print(f"    Cảnh báo:")
        for f in today["mood_flags"]:
            print(f"      • {f}")

    if snap["alerts"]:
        print(f"\n⚠️  CẢNH BÁO:")
        for a in snap["alerts"]:
            print(f"    {a['icon']} [{a['level']}] {a['msg']}")

    print(f"\n💡  ĐỀ XUẤT:")
    for r in snap["recommendations"]:
        print(f"    {r['icon']}  {r['action']}: {r['detail']}")

    if snap["history_7d"]:
        print(f"\n📈  LỊCH SỬ 7 NGÀY GẦN NHẤT:")
        for d in snap["history_7d"]:
            print(f"    {d['date']}  {d['total_hours']:.1f}h  điểm={d['mood_score']}  {d['mood_label']}")

    print("\n" + "=" * 70)
    tracker._save_data()


# ══════════════════════════════════════════════════════════════════════════════
#  ENTRY POINT
# ══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="MindGuardian Behavior Backend")
    parser.add_argument("--host", default="0.0.0.0", help="Host (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=5000, help="Port (default: 5000)")
    parser.add_argument("--demo", action="store_true", help="Chạy console demo (không cần Flask)")
    parser.add_argument("--interval", type=int, default=60, help="Poll interval giây (default: 60)")
    args = parser.parse_args()

    BehaviorTracker.POLL_INTERVAL = args.interval

    if args.demo or not FLASK_AVAILABLE:
        run_console_demo()
    else:
        tracker.start()
        app = create_app()
        print(f"""
╔══════════════════════════════════════════════════════╗
║   MindGuardian Behavior Backend đang chạy           ║
║   http://{args.host}:{args.port}                              ║
║                                                      ║
║   Endpoints chính:                                   ║
║     GET  /api/snapshot    — Realtime data            ║
║     GET  /api/mood-score  — Điểm tâm trạng          ║
║     GET  /api/today       — Hôm nay + cảnh báo      ║
║     GET  /api/history     — Lịch sử                 ║
║     GET  /api/boot-history— Bật/tắt máy             ║
║   Nhấn Ctrl+C để dừng.                              ║
╚══════════════════════════════════════════════════════╝
        """)
        try:
            app.run(host=args.host, port=args.port, debug=False, use_reloader=False)
        except KeyboardInterrupt:
            tracker.stop()
