// background.js — 背景執行支援（繁中版新增，不改遊戲邏輯）
//
// 問題：分頁切到背景後，瀏覽器會節流 setInterval（Chrome 甚至壓到
// 每分鐘一次），遊戲主迴圈（10ms）幾乎停擺，切回來也不補算。
//
// 作法：
// 1. 攔截 window.setInterval/clearInterval，登記每個 callback 與 delay。
// 2. 用 Blob URL 建立 Web Worker，Worker 的 timer 不受分頁節流影響，
//    每 50ms postMessage 心跳回主執行緒。Worker 建立失敗時 fallback
//    用原生 setInterval 驅動同一套排程器（前景仍有補算，背景仍會被節流）。
// 3. 排程器維護虛擬時間：收到心跳時，依實際流逝時間逐 tick 補跑所有
//    到期的 interval（各迴圈依時間順序交錯執行，與前景行為一致）。
// 4. 補算量大時（lag > 300ms 或分頁隱藏）抑制純 DOM 更新函式
//    （refresh/buttonUpdate/updateStats/displayMessage/save），
//    補算分片執行（每片最多約 40ms）避免卡死畫面，結束後還原並
//    呼叫一次 refresh()。save 抑制是為了避免補算中反覆寫 localStorage，
//    結束後補存一次。
// 5. 動畫類迴圈（delay < 50ms 且非主迴圈 10ms，如 combat 16ms、
//    閃爍 30/32ms）背景補跑無意義：每次心跳最多跑一次，錯過的直接跳過。
// 6. 離線補算：每 5 秒把時間戳存 localStorage；載入完成後若有存檔且
//    離線超過 60 秒，把虛擬時間往回撥離線時長，由排程器補算。
//    補算上限 CAP_MS（見下），超過的部分直接捨棄。
(function () {
    'use strict';

    var CAP_MS = 2 * 60 * 60 * 1000;      // 補算上限：2 小時（實測後定，見回報）
    var HEARTBEAT_MS = 50;
    var CHUNK_BUDGET_MS = 40;             // 每片補算最多佔用主執行緒時間
    var SUPPRESS_LAG_MS = 300;            // lag 超過此值就抑制 DOM 更新
    var OFFLINE_MIN_MS = 60 * 1000;       // 離線超過 60 秒才補算
    var LAST_SEEN_KEY = 'upcZhLastSeen';
    var SUPPRESS_FNS = ['refresh', 'buttonUpdate', 'updateStats', 'displayMessage', 'save'];

    var nativeSetInterval = window.setInterval.bind(window);
    var nativeClearInterval = window.clearInterval.bind(window);

    var registry = new Map(); // id -> {cb, delay, args, nextDue, animation}
    var nextId = 1;
    var virtualNow = Date.now();
    var processing = false;
    var workerActive = false;
    var stats = {
        heartbeats: 0,
        runsByDelay: {},
        catchupRuns: 0,
        lastCatchupSimMs: 0,
        lastCatchupWallMs: 0,
        suppressedChunks: 0,
        offlineSimMs: 0
    };

    function isAnimation(delay) {
        // 主迴圈 10ms 是遊戲邏輯，要補算；其餘 <50ms 是動畫/閃爍，不補
        return delay < 50 && delay !== 10;
    }

    window.setInterval = function (cb, delay) {
        if (typeof cb !== 'function') {
            return nativeSetInterval.apply(null, arguments);
        }
        delay = Math.max(1, delay | 0);
        var id = nextId++;
        registry.set(id, {
            cb: cb,
            delay: delay,
            args: Array.prototype.slice.call(arguments, 2),
            nextDue: virtualNow + delay,
            animation: isAnimation(delay)
        });
        return id;
    };

    window.clearInterval = function (id) {
        if (registry.has(id)) {
            registry.delete(id);
        } else {
            nativeClearInterval(id);
        }
    };

    function suppressDom() {
        var saved = {};
        SUPPRESS_FNS.forEach(function (name) {
            if (typeof window[name] === 'function') {
                saved[name] = window[name];
                window[name] = function () {};
            }
        });
        return saved;
    }

    function restoreDom(saved) {
        Object.keys(saved).forEach(function (name) {
            window[name] = saved[name];
        });
    }

    function runDue(entry) {
        stats.runsByDelay[entry.delay] = (stats.runsByDelay[entry.delay] || 0) + 1;
        entry.cb.apply(null, entry.args);
    }

    // 處理到 target（真實現在）為止的所有到期 tick；分片避免卡死。
    function process(target) {
        if (processing) return;
        processing = true;
        try {
            var lag = target - virtualNow;
            if (lag > CAP_MS) {
                // 超過上限：捨棄多出來的時間，虛擬時間與到期時間一起往前跳
                var discard = lag - CAP_MS;
                virtualNow += discard;
                registry.forEach(function (entry) { entry.nextDue += discard; });
                lag = CAP_MS;
            }
            if (lag <= 0) return;

            var suppress = lag > SUPPRESS_LAG_MS || document.hidden;
            var saved = suppress ? suppressDom() : null;
            if (suppress) stats.suppressedChunks++;
            var wallStart = performance.now();
            var steps = 0;
            var catchup = lag > SUPPRESS_LAG_MS;
            try {
                while (virtualNow < target) {
                    // 找下一個到期時間
                    var minDue = Infinity;
                    registry.forEach(function (entry) {
                        if (entry.nextDue < minDue) minDue = entry.nextDue;
                    });
                    if (minDue === Infinity || minDue > target) {
                        virtualNow = target;
                        break;
                    }
                    virtualNow = Math.max(virtualNow, minDue);
                    // 跑所有在 virtualNow 到期的（snapshot，避免執行中增刪影響本輪）
                    var due = [];
                    registry.forEach(function (entry, id) {
                        if (entry.nextDue <= virtualNow) due.push([id, entry]);
                    });
                    for (var i = 0; i < due.length; i++) {
                        var id = due[i][0], entry = due[i][1];
                        if (!registry.has(id)) continue; // 已被 clear
                        if (entry.animation) {
                            entry.nextDue = virtualNow + entry.delay; // 跳過錯過的
                        } else {
                            entry.nextDue += entry.delay;
                        }
                        if (catchup) stats.catchupRuns++;
                        runDue(entry);
                    }
                    steps++;
                    if ((steps & 1023) === 0 && performance.now() - wallStart > CHUNK_BUDGET_MS) {
                        break; // 本片額度用完，剩下的等下一次心跳
                    }
                }
            } finally {
                if (saved) restoreDom(saved);
            }
            if (catchup) {
                stats.lastCatchupSimMs = lag;
                stats.lastCatchupWallMs = performance.now() - wallStart;
            }
            if (suppress) {
                // 補算後畫面與存檔各同步一次
                if (typeof window.refresh === 'function') {
                    try { window.refresh(); } catch (e) { /* 遊戲尚未載入完成時忽略 */ }
                }
                if (virtualNow >= target && typeof window.save === 'function') {
                    try { window.save(); } catch (e) { /* 同上 */ }
                }
            }
        } finally {
            processing = false;
        }
    }

    function heartbeat() {
        stats.heartbeats++;
        process(Date.now());
    }

    // --- Worker 心跳（失敗 fallback 原生 timer） ---
    try {
        var workerSrc = 'setInterval(function(){postMessage(1);},' + HEARTBEAT_MS + ');';
        var worker = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })));
        worker.onmessage = heartbeat;
        worker.onerror = function () {
            if (!workerActive) return;
            workerActive = false;
            nativeSetInterval(heartbeat, HEARTBEAT_MS);
        };
        workerActive = true;
    } catch (e) {
        workerActive = false;
        nativeSetInterval(heartbeat, HEARTBEAT_MS);
    }

    // --- 離線補算 ---
    function stampLastSeen() {
        try { localStorage.setItem(LAST_SEEN_KEY, String(Date.now())); } catch (e) {}
    }
    nativeSetInterval(stampLastSeen, 5000);
    document.addEventListener('visibilitychange', function () {
        stampLastSeen();
        if (!document.hidden) heartbeat(); // 切回前景立即補算
    });
    window.addEventListener('beforeunload', stampLastSeen);

    window.addEventListener('load', function () {
        // load 事件在 main.js 執行完（含 load() 讀檔）之後才觸發
        var last = 0;
        try { last = parseInt(localStorage.getItem(LAST_SEEN_KEY), 10) || 0; } catch (e) {}
        stampLastSeen();
        if (!last) return;
        var offline = Date.now() - last;
        if (offline < OFFLINE_MIN_MS) return;
        var hasSave = false;
        try { hasSave = localStorage.getItem('saveGame') != null; } catch (e) {}
        if (!hasSave) return; // 沒存檔的新遊戲不補算
        var sim = Math.min(offline, CAP_MS);
        stats.offlineSimMs = sim;
        virtualNow -= sim;
        registry.forEach(function (entry) {
            if (!entry.animation) entry.nextDue -= sim;
        });
        heartbeat();
    });

    // 測試/除錯介面
    window.__upcBackground = {
        stats: stats,
        get workerActive() { return workerActive; },
        get registrySize() { return registry.size; },
        get pendingMs() { return Math.max(0, Date.now() - virtualNow); },
        capMs: CAP_MS,
        // 模擬心跳延遲：把虛擬時間往回撥 ms，之後由心跳補算
        simulateLag: function (ms) {
            virtualNow -= ms;
            registry.forEach(function (entry) {
                if (!entry.animation) entry.nextDue -= ms;
            });
        },
        processNow: heartbeat
    };
})();
