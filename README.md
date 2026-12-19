# ⛵ 心嶼晴雨表 — EQ 情緒探索島（Mood Harbor）

專為**國小中高年級**與**成年人**雙軌設計的互動式 EQ 情緒素養網頁遊戲，純靜態前端架構（無需後端與資料庫），可直接推上 GitHub 並透過 **GitHub Pages** 免費部署分享。

---

## ✨ 專案核心特色

1. **🧒 國小校園篇 ／ 🧑 成人生活篇 雙軌一鍵切換**：頂部隨時切換模式，五大島嶼情境題、冰山案例、呼吸引導語、非暴力溝通對話與 16 張情緒圖鑑生活舉例皆會即時切換。
2. **五大 EQ 核心歷程互動島嶼**：
   - **01 認識島（情緒雷達）**：從身體緊繃、心跳與胃部訊號辨識細膩情緒，搭配情緒小百科。
   - **02 面對島（浪潮觀察室）**：透過「📷 客觀事實 vs. 💭 大腦腦補」分類器與溫柔接納句型練習，減少反芻內耗。
   - **03 理解島（薩提爾冰山透視鏡）**：搭配互動式 SVG 冰山，依序下潛揭開外顯行為底下的表層情緒、深層感受與核心渴望。
   - **04 穩定島（呼吸燈塔）**：內建 **4-4-4-4 方塊呼吸法** 動畫光圈與 **5-4-3-2-1 感官著陸法** 互動清單。
   - **05 溝通島（非暴力對話屋）**：實戰演練「觀察＋感受＋需要＋請求（NVC）」，即時顯示對方 **防備值／信任值** 儀表與 **內心 OS**。
3. **📖 情緒詞典（16 種情緒 3D 翻轉卡）**：涵蓋喜悅陽光、憂傷細雨、憤怒雷陣雨、恐懼迷霧四大情緒家族，支援即時搜尋與台灣國語（`zh-TW`）語音朗讀。
4. **溫潤音效與本機存檔**：內建 Web Audio API 溫柔提示音、Web Speech API 朗讀與 `localStorage` 自動紀錄平靜水晶（XP）與各島嶼星星數。

---

## 📂 專案檔案結構

```text
mood-harbor/
├── index.html   # 網頁主骨架與五大島嶼、情緒詞典視圖
├── style.css    # 晨曦海岸療癒配色、響應式版面、3D 翻轉卡與呼吸動畫
├── data.js      # 獨立雙軌情境題庫與 16 種情緒詞典資料（window.MOOD_HARBOR_DATA）
├── app.js       # 互動引擎、SVG 冰山聯動、計分存檔、音效與語音朗讀邏輯
└── README.md    # 專案說明、GitHub Pages 部署與題庫擴充教學
```

---

## 🚀 部署到 GitHub Pages（3 步驟）

1. 在 GitHub 建立新的 **Public** 儲存庫（例如 `mood-harbor`）。
2. 將解壓縮後的 5 個檔案（`index.html`、`style.css`、`data.js`、`app.js`、`README.md`）直接上傳至儲存庫**最外層根目錄**，點擊 **Commit changes**。
3. 前往 **Settings > Pages**，將 **Branch** 設為 `main`（`/ (root)`）並按 **Save**，約 1 分鐘後即可取得免費線上遊玩網址。

### 使用終端機 Git 指令推送

```bash
git init
git add .
git commit -m "Initial commit: 心嶼晴雨表 EQ 情緒探索島"
git branch -M main
git remote add origin https://github.com/<你的帳號>/mood-harbor.git
git push -u origin main
```

---

## ➕ 如何在 GitHub 直接擴充情境題或情緒卡？

只需在 GitHub 網頁點開 **`data.js`** 並按右上角鉛筆圖示（Edit），即可直接新增內容，完全不需修改 `index.html` 或 `app.js`：

### 1. 新增認識島情緒情境（加入 `recognize.kids` 或 `recognize.adult`）

```javascript
{
  "id": "rec-k-5",
  "scene": "這裡填寫生活或校園情境描述…",
  "bodySignals": ["身體訊號一", "身體訊號二", "身體訊號三"],
  "question": "這個時候心裡最貼近哪一種情緒？",
  "options": ["正確細膩情緒", "干擾選項二", "干擾選項三", "干擾選項四"],
  "answerIndex": 0,
  "encyclopediaTitle": "情緒小百科｜標題",
  "encyclopedia": "這份情緒背後的心理學解釋…",
  "tip": "給自己的 EQ 小撇步…"
}
```

### 2. 新增情緒詞典 3D 翻轉卡（加入 `dictionary` 陣列末端）

```javascript
{
  "id": "emo-17",
  "name": "好奇",
  "en": "Curious",
  "family": "喜悅陽光",
  "emoji": "🔭",
  "color": "#E5A93C",
  "body": "眼睛睜亮、身體微微前傾、腦袋冒出許多問號。",
  "message": "對世界保持探索欲的訊號，也是化解恐懼的好幫手。",
  "kidsEx": "發現公園樹幹上有一隻從沒見過的甲蟲！",
  "adultEx": "聽到完全不同領域的觀點，想進一步了解對方怎麼思考。",
  "coping": "帶著好奇心觀察自己的情緒，就像科學家觀察天氣一樣不急著批判。"
}
```
