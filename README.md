# 台股即時看盤 PWA（tw-stock-pwa）

免登入、免註冊、無須任何 API Key 的台灣股市即時看盤 PWA，支援上市（TWSE）與上櫃（TPEx）股票與 ETF，專為手機深色看盤體驗設計，可部署至 Vercel 並加入手機主畫面全螢幕開啟。

## 功能特色

- **免登入即開即用**：無須註冊帳號，開啟即內建台積電、鴻海、聯發科、0050、元太（上櫃）、環球晶（上櫃）等預設自選。
- **自選股管理**：即時搜尋全市場上市（TWSE）與上櫃（TPEx）股票代號或名稱；清單存於 `localStorage`，支援拖曳排序與刪除管理。
- **即時看盤**：顯示即時價、漲跌、漲跌幅與成交量（張），遵循台灣「紅漲綠跌」與漲跌停色塊標示；台股盤中（週一至週五 09:00–13:35）每 10 秒自動更新。
- **個股詳情頁**：完整顯示開盤、最高、最低、收盤／現價、成交量（張）、昨收、漲停價、跌停價與當日價位區間條。
- **TradingView 技術分析圖**：使用 `lightweight-charts` v5 多副圖架構，支援**日 K / 週 K / 月 K** 切換，內建 **MA5 / MA20 / MA60**、**成交量柱**、**KD（9, 3, 3）** 與 **RSI（6 / 14）**。
- **Vercel Serverless 代理與抗限流快取**：透過 `/api/stocks`、`/api/quotes`、`/api/history` 代理證交所（TWSE）與櫃買中心（TPEx）公開資料，解決 CORS 並內建多層快取與限流／休市退回最後一筆資料的保護機制。

## 部署至 Vercel

1. 登入 [Vercel](https://vercel.com) → 點擊 **Add New... → Project**。
2. 選擇 **Import Git Repository**，匯入本專案 `tw-stock-pwa`。
3. Framework Preset 會自動偵測為 **Vite**，直接點擊 **Deploy** 即可完成部署（`vercel.json` 已設定好 `/api/*` Serverless Functions 與 SPA 路由）。

## 手機加入主畫面（全螢幕 PWA）

- **iPhone（iOS Safari）**：用 Safari 開啟部署後的網址 → 點底部「分享」圖示（方框向上箭頭）→ 選擇「加入主畫面」→ 點「新增」。
- **Android（Chrome）**：用 Chrome 開啟網址 → 點右上角 `⋮` 選單 → 選擇「安裝應用程式」或「加到主畫面」→ 確認安裝。

## 本地開發

```bash
npm install
npm run dev
```

執行單元測試與建置：

```bash
npx vitest run
npm run build
```
