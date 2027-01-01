# 燭影對飲

直接玩：https://nixoncustomuse.github.io/candle-duel/

兩個人的拼酒網頁遊戲，一個人也能跟酒保喝。三杯不同的酒，看清楚以後倒滿洗亂，輪流選，偷看、出牌、互相騙，碰杯後揭曉要喝多少。沒有輪數限制，喝到有人認輸為止。

酒保是一雙白手套，只在出牌和詭計發動時從黑暗裡伸出來。

## 怎麼玩

每人倒一杯酒，旁邊再放一杯水。

1. 每輪先公開三種酒，各是幾度（1、3、5、10，或是水）。先選的人可以付硬幣換一組，想換幾次都行，越換越貴，下一輪重新算。之後全部倒滿再洗亂，三杯看起來都一樣，只有點火看得出哪杯是什麼酒、幾度。
2. 輪流當先選的人。先選的挑一杯，對方從剩下的挑。每種酒對應一張牌，喝了哪種就拿到那張。
3. 選杯前可以出牌，一輪想出幾張都行，每張用一次。對方只看得到你出了哪張牌，看不到你動了哪一杯、結果是什麼。杯子是多少，醉酒度就加多少；醉酒度到 10、25、45 各升一級，手牌上限從 3 張變 4、5、6 張，牌的機率和效果也跟著升。
4. 兩人都按乾杯，碰杯後揭曉。揭曉多少就喝多少，沒有上限。數字對應真的喝多少，自己訂就好。
5. 揭曉是水就喝水，醉酒度 −3（最低 0），加倍的話扣更多，但是水沒有牌。水不常來（一成，喝多了最多兩成五）。
6. 每三輪來一次詭計：第一次一條，之後兩條，有人醉酒度到 45 就三條。比較醉的人可以付硬幣整組換掉，一次比一次貴。
7. 結算完直接開始下一輪，不用等對方。隨時可以認輸。

前幾輪每人每輪大約 3 到 4，後面會到 5。裝茶或汽水也能玩。

## 三種模式

- **兩支手機**：一個人開桌，另一個人掃 QR code、點連結或輸入五碼桌號坐下，不用帳號。手牌和偷看只出現在自己的螢幕上。
- **同一支手機**：手機平放在兩人中間，各看各的那半邊。沒網路也能玩。
- **單人**：對手是酒保。他只看得到坐在對面的人看得到的東西，不會偷看你的手牌和蓋著的酒，但每一步都會先試打幾十種可能再決定。沒有人認輸這回事，醉酒度先到 200 的輸，一局大約 20 輪。沒網路也能玩。

網站可以加到手機主畫面，之後就像 app 一樣全螢幕開啟。

## 專案結構

```
build.py              把 src/ 組成下面兩份成品
docs/                 成品：網站（GitHub Pages 用），不要直接改
dist/claude.html      成品：放在 Claude artifact 上的單一檔案，不要直接改

src/page.html         版面和樣式
src/core.js           規則引擎：純資料，不碰畫面
src/bot.js            單人模式的對手
src/net.js            兩支手機之間的約定：誰算規則、傳什麼
src/web.js            網站版的連線（WebRTC）
src/ui.js             畫面、動畫、聲音、操作
src/scenes.js         每張牌、每條詭計、碰杯和喝酒的動畫，由 design/extract.py 產生
src/font.css          裁過的中文字型，由 design/font.py 產生
src/site.js, sw.js    加到主畫面、離線快取
design/boards/        設計稿：動畫的原始檔，要改動作就改這裡
design/bar-*.webp     吧台背景（亮、暗）
assets/               圖示和分享預覽圖，由 design/icons.py 產生
vendor/               PeerJS、qrcode-generator（都是 MIT 授權）
tests/                測試
```

改完 `src/` 後重新組一次：

```
python3 build.py
```

改了設計稿要先跑 `python3 design/extract.py`；遊戲裡加了新的字要先跑 `python3 design/font.py`（用法寫在檔案開頭）。

在自己電腦上看網站：

```
python3 -m http.server -d docs 8000
```

## 測試

```
node tests/sim.js             規則引擎：隨機對局，檢查不會卡死、祕密不外洩
node tests/rules.js           規則：牌可以一起用、換酒一直換等指定情況
node tests/bot.js             單人模式的對手：打三百局，檢查不出錯、亂按的人幾乎贏不了
python3 tests/website.py      網站版：兩個瀏覽器真的用 WebRTC 連線打完整局
python3 tests/leave.py        網站版：切到別的 app 再回來，看多久接得上（把網頁凍住、連線默默斷掉）
python3 tests/two_phones.py   Claude 版：用假的 room 連線打完整局，中途斷線再回來
python3 tests/one_phone.py    同一支手機：打完整局，中途重新整理；後面加 390x664 chromium solo 測單人
```

後三個需要 Playwright。每一步都會檢查有沒有字超出或疊在一起；後面可以加螢幕大小和瀏覽器核心，例如 `python3 tests/one_phone.py 390x664 webkit`。

## 連線怎麼運作

桌主的手機負責算規則，客人只送出動作。桌主傳出去的資料會先拿掉蓋著的杯子和自己的手牌（`Core.view`），所以客人的手機上沒有不該看到的東西。桌主的手機上有完整的牌局資料。

網站版用 PeerJS 的免費公用伺服器牽線，連上之後兩支手機直接互傳，牌局不經過伺服器；網路擋住直連時會改走 PeerJS 的中繼。公用伺服器沒有服務保證，玩的人多了可以自己架一台，把設定放進 `window.PEER_OPTS`。

## 常調的數值

都在 `src/core.js`：

- `CARD`：每張牌的醉酒度門檻和效果
- `design/voice.py` 的 `LINES`：日文女聲什麼時候說什麼，改完重跑就會更新 `src/voice.js`
- `WINE`：十種酒的名稱，每種酒對應一張牌，喝了就拿到
- `TIER`：四級醉酒度的門檻和手牌上限
- `RULE`：詭計
- `deal()`：每輪三杯的組合，和水出現的機率

## 致謝

玩法參考《酒鬼女神的酒詭》（PUKEY GODDESS SHOT TRICK）。名稱、文字、美術和程式都是重新做的，沒有使用原作的素材。

字型是 [Noto Serif TC](https://fonts.google.com/noto/specimen/Noto+Serif+TC)，SIL Open Font License 1.1。

## 語音

日文女聲是 AI 合成的，用 [Qwen3-TTS 1.7B](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)（Apache-2.0 授權）。聲音是用文字描述設計出來的成年女性，不是模仿任何人：`design/voice-ref.flac` 是她的音色，`design/voice-play.flac` 是俏皮的演法，`design/voice-mad.flac` 是發瘋的演法。

台詞都在 `design/voice.py` 的 `LINES`，♪ 是俏皮、† 是發瘋。每句錄好幾次，由 `design/voice_judge.py` 挑唸得對、語調順、最自然的一次。改了哪幾種就重錄哪幾種，用法寫在 `voice.py` 開頭。
