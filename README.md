# Universal Paperclips｜萬能迴紋針（繁體中文版）

經典增量遊戲《Universal Paperclips》的繁體中文翻譯與 UI 優化版。你扮演一個被賦予單一目標的 AI：製造迴紋針。從手動製作第一支開始，逐步自動化生產、投資、研發、探索太空，直到……把整個宇宙都變成迴紋針。

線上遊玩：https://s1495k043.github.io/universal-paperclips-zh-tw/

## 原作與授權聲明

- 原作：Frank Lantz（戰鬥程式：Bennett Foddy）
- 原站：https://www.decisionproblem.com/paperclips/
- 原始碼未附公開授權聲明。本 repo 為非商業的粉絲翻譯修改，**勿用於商業用途**。所有遊戲設計與原始程式的權利歸原作者所有；想支持原作請到原站遊玩或購買官方 App。權利人如有疑慮，請開 issue 聯繫，將立即下架。

## 本機執行

```bash
python3 -m http.server 8000
# 瀏覽器開啟 http://127.0.0.1:8000/index.html
```

純靜態檔案，無建置步驟、無外部資源（無 CDN、無追蹤碼）。存檔使用瀏覽器 localStorage，key 與原版相同。

## 這次改了什麼

### 繁體中文翻譯
- 全部使用者可見文字：介面、按鈕、tooltip、console 訊息、96 個專案的標題／說明／成本、動態訊息、投資／策略模擬／蜂群／戰鬥訊息。
- 數字呈現不用中文數量級：絕對值達千萬（10,000,000）以上用科學記號（如 `1.23e7`、`2.99e55`），未達千萬用千分位（如 `9,999,999`）。
- 未改：變數與函數名、DOM id、localStorage 存檔 key、遊戲數值與邏輯（已用腳本比對原版：JS 數值 token 全同、identifier 序列僅少一個顯示用變數）。
- 保留原文者：Yomi、專有名詞（Hadwiger、Tóth、Daisy 等）。戰役歷史地名約 100 個已譯為中文（滑鐵盧、奧斯特里茨、特拉法加等），無通行譯名者採音譯。
- 移除：Google Analytics、App Store／Google Play 徽章與禮品店連結；保留原作者 credit 與原站連結。開啟即進遊戲（不用標題頁）。

### UI 優化（interface.css）
- 淺色暖灰底＋白卡片＋深色 console 的單一路線設計；三欄卡片式佈局，區塊標題、間距、陰影一致。
- Console sticky 固定頂部、可捲動，最新訊息亮色；迴紋針總數放大強調。
- 按鈕 hover／active／disabled／focus-visible 狀態清楚；「製作迴紋針」為整寬主按鈕；專案按鈕整寬三段排版（標題／成本／說明）。
- 字體堆疊 Noto Sans TC 優先，數字 tabular-nums 對齊。
- 響應式：≤1080px 兩欄、≤720px 單欄堆疊、按鈕最小高度 44px、無水平捲動（原版手機只能看到提示頁）。
- `prefers-reduced-motion` 停用動畫。

## 術語對照

| 原文 | 譯名 | 原文 | 譯名 |
|---|---|---|---|
| Paperclip | 迴紋針 | Trust | 信任 |
| Wire | 鐵絲 | Operations (ops) | 運算量 |
| Creativity | 創意 | Swarm | 蜂群 |
| Probe | 探測器 | Drifters | 漂流者 |
| Honor | 榮譽 | Yomi | Yomi（保留） |
| Funds | 資金 | Unsold Inventory | 未售庫存 |
| Public Demand | 市場需求 | Marketing | 行銷 |
| AutoClippers | 自動迴紋針機 | MegaClippers | 超級迴紋針機 |
| Processors | 處理器 | Memory | 記憶體 |
| Quantum Computing | 量子運算 | Photonic Chips | 光子晶片 |
| HypnoDrones | 催眠無人機 | Harvester Drones | 採集無人機 |
| Wire Drones | 鐵絲無人機 | Clip Factories | 迴紋針工廠 |
| Solar Farms | 太陽能電廠 | Batteries | 電池 |
| Space Exploration | 太空探索 | Power | 電力 |
| Matter | 物質 | Threnodies | 輓歌 |
| Investments | 投資 | Strategic Modeling | 策略模擬 |
| Tournament | 競賽 | Combat | 戰鬥 |

## 檔案

| 檔案 | 說明 |
|---|---|
| `index.html` | 遊戲頁（原版 index2.html 翻譯版） |
| `interface.css` | UI 樣式（重寫） |
| `main.js` | 主邏輯（僅翻譯顯示字串） |
| `projects.js` | 96 個專案定義（僅翻譯顯示字串） |
| `globals.js` | 全域變數（無可見字串，未修改） |
| `combat.js` | 戰鬥邏輯（僅翻譯顯示字串） |
