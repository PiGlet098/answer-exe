# answer-exe
Answer.exe — 解答資料室


## 從 LINE 保存教材

在 LINE 的 PDF 到期前，先下載並分享至自己的 Google Drive。用一般瀏覽器開啟資料室，點「Google Drive → 登入 Google → 選取 PDF」，選取要匯入的檔案。也能先用「收錄」開啟手機已下載的 PDF，不必登入。

## 第一次設定私人 Drive

1. 在 [Google Cloud Console](https://console.cloud.google.com/) 建立個人專案。到「API 和服務 → 程式庫」啟用 Google Drive API 和 Google Picker API。
2. 在 Google Auth Platform 設定品牌、聯絡信箱和目標對象。個人 Gmail 可選外部、測試中，把自己的 Gmail 加入測試使用者。資料存取範圍加入 https://www.googleapis.com/auth/drive.file 。
3. 在「用戶端」建立網頁應用程式 OAuth ID。正式 GitHub Pages 的授權 JavaScript 來源填 https://piglet098.github.io ，不要加路徑。若用其他網域測試，填實際來源。只在信任的網站使用。
4. 同一專案建立 API 金鑰，網站限制填 https://piglet098.github.io/* ，API 限制選 Google Picker API。只有選檔需要金鑰。
5. 在網頁的 Google Drive 設定填入 OAuth 用戶端 ID 和選檔金鑰。每個瀏覽器需設定一次。不要貼上 OAuth 用戶端密鑰。登入授權只在記憶體，過期請重新登入。

## 閱讀與同步

- 例如搜尋「翰林 一上 國作 12」。掃描檔若沒有文字層，請在編輯頁碼與資料中輸入 2:11-12，表示 PDF 第 2 頁對應教材 11、12 頁。規律的頁碼可用快速設定產生，儲存前請核對。
- 目錄可開啟縮圖和書籤。編輯書籤時清空名稱可刪除。
- 換裝置前按「同步教材」，另一台登入同一帳號再同步。程式會在「安親解答資料室」另外保存 PDF 和 JSON 索引，可能比原始檔多佔一份空間。請勿分享該資料夾。相同 PDF 按內容雜湊合併，請避免收錄多份相同內容的不同分類版本。
- 同步會處理本機全部教材。兩端資料有差異時需選擇保留哪一份。請勿同時在兩台裝置操作。刪除僅限本機，搜尋紀錄不跨裝置。登入前請先匯出本機備份。
- 本機資料仍在目前瀏覽器中，登出不會清除。使用私人裝置。程式需連網載入 PDF.js。沒有背景同步或 LINE 群組存取權。
