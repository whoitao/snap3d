## 1 入門

### 1.1 快速上手

<ol class="steps"><li>左鍵拖曳旋轉視角，右鍵拖曳平移，滾輪縮放；Shift + 左鍵拖曳也可臨時平移。</li><li>從左側「素材庫」點擊或拖曳幾何體/素材到畫布；燈光在「場景」頁籤裡新增。</li><li>點擊物件後，用 W / E / R 切換移動、旋轉、縮放，或在檢視工具列點對應圖示。</li><li>右側「屬性」面板精確調整位置、旋轉、縮放、幾何參數與材質；右側「階層」管理父子關係與顯示/鎖定。</li><li>雲端專案每 10 秒自動儲存一次，也可以 Ctrl / ⌘ + S 手動儲存。</li></ol>

<div class="callout"><p><strong>先記住三件事：</strong>單字母工具鍵只在<strong>非輸入狀態</strong>生效；畫布上的 Shift + 左鍵是<strong>平移視角</strong>，不是框選；本專案<strong>沒有右鍵選單</strong>。</p></div>

### 1.2 介面總覽

<figure class="diagram is-wide"><svg viewBox="0 0 920 620" role="img" aria-labelledby="layout-diagram-title layout-diagram-desc"><title id="layout-diagram-title">Snap3D 編輯器介面版面配置示意</title><desc id="layout-diagram-desc">頂部為專案與操作欄，左側為素材庫，中間為 3D 畫布與檢視工具列，右側為階層和屬性停靠區，底部為狀態列。</desc><rect x="8" y="8" width="904" height="604" rx="12" fill="currentColor" fill-opacity=".02" stroke="currentColor" stroke-opacity=".38"></rect><rect x="8" y="8" width="904" height="68" fill="currentColor" fill-opacity=".03"></rect><rect x="8" y="556" width="904" height="56" fill="currentColor" fill-opacity=".03"></rect><rect x="8" y="76" width="162" height="480" fill="currentColor" fill-opacity=".025"></rect><rect x="570" y="76" width="342" height="480" fill="currentColor" fill-opacity=".025"></rect><path d="M8 76 H912 M8 556 H912 M170 76 V556 M570 76 V556 M716 76 V556" stroke="currentColor" stroke-opacity=".32" fill="none"></path><path d="M170 110 H570 M570 110 H716 M720 110 H908" stroke="currentColor" stroke-opacity=".14" fill="none"></path><g fill="none" stroke="currentColor" stroke-opacity=".35"><rect x="44" y="24" width="126" height="36" rx="6"></rect><rect x="404" y="24" width="112" height="36" rx="18" fill="currentColor" fill-opacity=".05"></rect><rect x="698" y="24" width="68" height="36" rx="6" fill="currentColor" fill-opacity=".035"></rect><rect x="776" y="24" width="42" height="36" rx="6" fill="currentColor" fill-opacity=".035"></rect><rect x="828" y="24" width="44" height="36" rx="6" fill="currentColor" fill-opacity=".035"></rect><circle cx="892" cy="42" r="13" fill="currentColor" fill-opacity=".08"></circle></g><circle cx="26" cy="42" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><circle cx="435" cy="42" r="4" fill="currentColor" opacity=".55"></circle><g fill="currentColor" font-size="12"><text x="26" y="47" text-anchor="middle" font-weight="600">1</text><text x="56" y="47">專案名</text><text x="182" y="47" opacity=".82">← 返回</text><text x="447" y="47" opacity=".82">已儲存</text><text x="705" y="47" opacity=".88">版本歷史</text><text x="783" y="47" opacity=".88">儲存</text><text x="835" y="47" opacity=".88">匯出</text><text x="892" y="47" text-anchor="middle" font-weight="600">W</text></g><circle cx="24" cy="94" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="24" y="99" text-anchor="middle" font-weight="600">2</text><text x="42" y="100" font-weight="600">素材庫</text><text x="158" y="100" text-anchor="middle" opacity=".55">‹</text><text x="33" y="133" text-anchor="middle" opacity=".72">幾何</text><text x="71" y="133" text-anchor="middle" opacity=".72">素材</text><text x="109" y="133" text-anchor="middle" font-weight="600">材質</text><text x="147" y="133" text-anchor="middle" opacity=".72">場景</text><text x="24" y="171" opacity=".55">搜尋</text><text x="50" y="212">胡桃木</text><text x="50" y="252">橡木</text><text x="50" y="292">大理石</text><text x="50" y="332">黑色塑膠</text></g><g fill="none" stroke="currentColor"><rect x="14" y="112" width="152" height="30" rx="5" stroke-opacity=".25"></rect><path d="M52 112 V142 M90 112 V142 M128 112 V142" stroke-opacity=".14"></path><rect x="90" y="112" width="38" height="30" fill="currentColor" fill-opacity=".08" stroke="none"></rect><rect x="14" y="150" width="152" height="32" rx="5" stroke-opacity=".22" fill="currentColor" fill-opacity=".025"></rect><g stroke-opacity=".16" fill="currentColor" fill-opacity=".025"><rect x="14" y="190" width="152" height="34" rx="4"></rect><rect x="14" y="230" width="152" height="34" rx="4"></rect><rect x="14" y="270" width="152" height="34" rx="4"></rect><rect x="14" y="310" width="152" height="34" rx="4"></rect></g><g stroke-opacity=".2" fill="currentColor" fill-opacity=".06"><rect x="20" y="196" width="22" height="22" rx="3"></rect><rect x="20" y="236" width="22" height="22" rx="3"></rect><rect x="20" y="276" width="22" height="22" rx="3"></rect><rect x="20" y="316" width="22" height="22" rx="3"></rect></g></g><rect x="182" y="88" width="229" height="40" rx="8" fill="currentColor" fill-opacity=".06" stroke="currentColor" stroke-opacity=".28"></rect><g stroke="currentColor" stroke-opacity=".18"><path d="M230 96 V120 M276 96 V120 M322 96 V120"></path></g><g fill="currentColor" font-size="12" opacity=".88"><text x="192" y="114">變換</text><text x="240" y="114">座標</text><text x="284" y="114">對焦</text><text x="331" y="114">對齊/分佈</text></g><g stroke="currentColor" stroke-opacity=".07"><path d="M200 270 H550 M200 350 H550 M200 430 H550"></path><path d="M260 240 V510 M340 240 V510 M420 240 V510 M500 240 V510"></path></g><circle cx="188" cy="156" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="188" y="161" text-anchor="middle" font-weight="600">3</text><text x="206" y="161" font-weight="600">3D 畫布</text><text x="206" y="186" opacity=".58">檢視導航 / 點擊 / 拖放</text><text x="206" y="210" opacity=".58">選取後顯示變換手柄</text></g><rect x="546" y="146" width="18" height="30" rx="4" fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-opacity=".25"></rect><text x="555" y="166" text-anchor="middle" font-size="12" fill="currentColor" opacity=".55">›</text><circle cx="585" cy="94" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="585" y="99" text-anchor="middle" font-weight="600">4</text><text x="600" y="100" font-weight="600">階層</text><text x="730" y="100" font-weight="600">屬性</text><text x="582" y="134" opacity=".8">環境 · 晴日</text><text x="582" y="166" opacity=".95">群組 · 新增群組</text><text x="594" y="198" opacity=".72">網格 · 桌面</text><text x="582" y="230" opacity=".72">相機 · 主相機</text><text x="582" y="262" opacity=".45">更多節點…</text><text x="736" y="142" font-weight="600">變換</text><text x="888" y="138" text-anchor="middle" opacity=".55">⌄</text><text x="736" y="178" opacity=".65">位置</text><text x="736" y="210" opacity=".65">旋轉</text><text x="736" y="250" font-weight="600">幾何參數</text><text x="888" y="250" text-anchor="middle" opacity=".55">›</text><text x="736" y="290" font-weight="600">材質</text><text x="888" y="290" text-anchor="middle" opacity=".55">›</text></g><g fill="none" stroke="currentColor"><rect x="574" y="148" width="138" height="28" rx="4" stroke="none" fill="currentColor" fill-opacity=".055"></rect><rect x="726" y="122" width="178" height="30" rx="4" stroke-opacity=".2" fill="currentColor" fill-opacity=".04"></rect><rect x="726" y="230" width="178" height="30" rx="4" stroke-opacity=".2" fill="currentColor" fill-opacity=".04"></rect><rect x="726" y="270" width="178" height="30" rx="4" stroke-opacity=".2" fill="currentColor" fill-opacity=".04"></rect><g stroke-opacity=".22" fill="currentColor" fill-opacity=".025"><rect x="790" y="160" width="34" height="26" rx="3"></rect><rect x="828" y="160" width="34" height="26" rx="3"></rect><rect x="866" y="160" width="34" height="26" rx="3"></rect><rect x="790" y="192" width="34" height="26" rx="3"></rect><rect x="828" y="192" width="34" height="26" rx="3"></rect><rect x="866" y="192" width="34" height="26" rx="3"></rect></g></g><g fill="currentColor" font-size="12" text-anchor="middle" opacity=".62"><text x="807" y="178">X</text><text x="845" y="178">Y</text><text x="883" y="178">Z</text><text x="807" y="210">X°</text><text x="845" y="210">Y°</text><text x="883" y="210">Z°</text></g><circle cx="25" cy="583" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="25" y="588" text-anchor="middle" font-weight="600">5</text><text x="42" y="589" opacity=".72">目前使用者</text><text x="460" y="589" text-anchor="middle" opacity=".55">© 2026-現在 @ whoitao</text><text x="904" y="589" text-anchor="end" opacity=".72">物件數 / 三角面數 · rev 8 · ?</text></g></svg><figcaption>登入後的雲端專案版面配置（寬屏比例）。左欄只有素材庫；「階層 + 屬性」在右側停靠區，中間是可拖曳的分隔線。</figcaption></figure>

<p class="area-legend-title">區域說明</p>

<ul class="area-legend"><li><span class="area-no">1</span><span><strong>頂欄</strong>：專案名稱與返回在左，儲存狀態置中，版本歷史、儲存、匯出和帳號在右。</span></li><li><span class="area-no">2</span><span><strong>素材庫</strong>：頁面左側單欄，四個頁籤（幾何 / 素材 / 材質 / 場景）、統一搜尋框和列表。</span></li><li><span class="area-no">3</span><span><strong>畫布</strong>：中間主區域；頂部浮著檢視工具列，右側有收起停靠區的按鈕。</span></li><li><span class="area-no">4</span><span><strong>右側停靠區</strong>：左列階層、右列屬性，中間有可拖曳分隔線；兩欄可分別收起。</span></li><li><span class="area-no">5</span><span><strong>底欄</strong>：左側目前使用者，中間版權，右側物件數 / 三角面數、rev 和快速鍵說明。</span></li></ul>

<div class="table-wrap"><table class="area-table"><thead><tr><th>區域</th><th>位置</th><th>主要內容</th></tr></thead><tbody><tr><td><strong>頂欄</strong></td><td>頁面頂部</td><td>專案名稱輸入框與返回連結在左；儲存狀態<strong>置中</strong>；右側依次是復原/重做、版本歷史、儲存、匯出選單和帳號大頭貼。</td></tr><tr><td><strong>素材庫</strong></td><td>左側</td><td>單欄面板，預設停在<strong>材質</strong>頁籤；四個頁籤為<strong>幾何</strong>、<strong>素材</strong>、<strong>材質</strong>、<strong>場景</strong>（環境 + 燈光）。四個頁籤共用同一個搜尋框；支援點擊或拖曳新增。</td></tr><tr><td><strong>3D 畫布</strong></td><td>中央</td><td>檢視導航、點擊、拖放落點、單選/多選變換手柄；可見畫布右上、緊鄰右側停靠區的位置有收起按鈕。</td></tr><tr><td><strong>檢視工具列</strong></td><td>畫布頂部</td><td>移動/旋轉/縮放、世界/區域座標、對焦選取物件，以及對齊、分佈按鈕。</td></tr><tr><td><strong>右側停靠區</strong></td><td>右側</td><td>「階層」在左、「屬性」在右，中間可拖曳分隔線；兩欄都能單獨收起。</td></tr><tr><td><strong>底欄</strong></td><td>頁面底部</td><td>左側目前使用者，中間版權 © 2026-現在 @ whoitao，右側物件數 / 三角面數、專案 rev 和 <strong>?</strong> 快速鍵提示。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>訪客模式</strong>：頂欄顯示「訪客模式 · 本機儲存」；主操作只剩「登入並儲存」和「匯出」，沒有版本歷史、貼圖上傳與「存為素材」。作品先儲存在目前瀏覽器。</p></div>

## 2 檢視與選取

### 2.1 檢視導航

檢視導航由畫布的 `OrbitControls` 提供，環繞目前觀察目標旋轉、平移和縮放。導航只改變視角，不改變物件變換。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>作用</th><th>條件 / 限制</th></tr></thead><tbody><tr><td><strong>環繞旋轉</strong></td><td>在畫布空白處按住<strong>滑鼠左鍵</strong>拖曳</td><td>繞觀察目標旋轉視角</td><td>俯仰角被限制在水平面以上，不能鑽到地面下方看。</td></tr><tr><td><strong>平移視角</strong></td><td><strong>滑鼠右鍵</strong>拖曳；或按住 Shift 再用左鍵拖曳</td><td>沿螢幕平面移動相機與觀察目標</td><td>Shift 臨時生效，鬆開後左鍵恢復旋轉。</td></tr><tr><td><strong>縮放</strong></td><td>滑鼠滾輪 / 觸控板縱向滾動</td><td>拉近或推遠視角</td><td>帶阻尼，滾動停止後逐漸穩定。</td></tr><tr><td><strong>觸控板橫向平移</strong></td><td>雙指橫向滑動（橫向位移大於縱向）</td><td>沿相機右方向平移</td><td>縱向滾動仍用於縮放。</td></tr><tr><td><strong>對焦選取物件</strong></td><td>按 F，或點檢視工具列的「對焦選取物件」準星按鈕</td><td>把觀察目標移到所選物件包圍盒中心，並按包圍盒尺寸調整距離</td><td>只在有選取物件時有效；對群組按整體包圍盒計算。</td></tr><tr><td><strong>使用活動相機視角</strong></td><td>在屬性面板選取相機節點，點「相機」按鈕</td><td>把該相機設為活動相機，按它的 FOV、位置和觀察目標切換視角</td><td>按鈕文案只寫「相機」，不容易看出這是「設為活動相機」。</td></tr><tr><td><strong>視角寫回活動相機</strong></td><td>旋轉/平移/縮放結束（<code>onEnd</code>）時自動執行</td><td>把目前相機位置、朝向、觀察目標寫進活動相機節點</td><td>場景中存在活動相機節點時生效；此寫入不進入復原歷史，但會把專案標記為有未儲存修改。</td></tr></tbody></table></div>

<div class="callout"><p><strong>拖放預覽：</strong>從素材庫拖曳物件進入畫布時，落點會顯示一個藍色圓環。落點先取模型表面（帶 <code>snapSurface</code> 的網格），沒有命中再投到地面；落點都會按「位置步長」取整，且高度不低於 0。</p></div>

### 2.2 選取物件

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>結果 / 說明</th></tr></thead><tbody><tr><td><strong>選取單個物件</strong></td><td>在畫布上點擊模型，或點擊階層裡的節點列</td><td>替換目前選擇；選取模型顯示藍色描邊/輪廓。</td></tr><tr><td><strong>畫布追加 / 取消選擇</strong></td><td>按住 Ctrl（Windows/Linux）或 ⌘（macOS）點擊模型</td><td>把該物件加入選擇，或從選擇中移除；macOS 上優先用 ⌘，Ctrl + 點擊可能被系統當作輔助點擊。</td></tr><tr><td><strong>階層追加 / 取消選擇</strong></td><td>按住 Ctrl / ⌘ 點擊階層列</td><td>切換該節點的選取狀態。</td></tr><tr><td><strong>階層區間選擇</strong></td><td>按住 Shift 點擊階層列</td><td>從上次錨點到目前列，選取之間<strong>目前可見</strong>的整段節點；摺疊群組內的隱藏列不參與。</td></tr><tr><td><strong>階層鍵盤選擇</strong></td><td>對焦階層列後按 Enter 或 Space</td><td>與滑鼠規則一致：普通選取、Ctrl/⌘ 切換、Shift 區間。</td></tr><tr><td><strong>選取環境</strong></td><td>點擊階層頂部的「環境」行，或對焦後按 Enter / Space</td><td>屬性面板切換到環境表單，可編輯背景、曝光、色調對應。</td></tr><tr><td><strong>清空選擇</strong></td><td>按 Esc；或點擊畫布空白處 / 地面</td><td>取消全部選擇；階層與屬性面板回到空狀態。</td></tr><tr><td><strong>多選編輯</strong></td><td>已有 2 個及以上物件被選取</td><td>屬性面板顯示「已選取 N 個物件」，修改名稱、可見、鎖定、變換、材質等會套用到全部選取物件；混合值顯示「多個值」。</td></tr><tr><td><strong>框選 / 套索</strong></td><td>按 B 後在畫布拖曳矩形；按 Shift + B 切換套索</td><td>拖曳框內的物件進入選取；拖曳中按住 Ctrl 追加、Alt 減去。關閉 X-Ray 時跳過被遮擋物件。</td></tr><tr><td><strong>選取過濾</strong></td><td>工具列選取過濾選單</td><td>按型別（網格 / 群組 / 燈光 / 相機）過濾可選物件，並可跳過鎖定或隱藏物件；框選、全選、反選都遵循同一規則。</td></tr><tr><td><strong>X-Ray 穿透選取</strong></td><td>按 Z，或工具列 X-Ray 按鈕</td><td>開啟後點擊/框選忽略遮擋，可以選取被擋住的物件；狀態儲存在本機偏好。</td></tr><tr><td><strong>孤立選取</strong></td><td>按 /</td><td>只顯示並選取選取的節點及其後代，再按一次退出；孤立不寫入場景。</td></tr><tr><td><strong>全選 / 取消選取 / 反選</strong></td><td>A / Alt + A / Ctrl 或 ⌘ + I</td><td>在全場景範圍內按目前選取過濾執行；孤立狀態下只在孤立集合內生效。</td></tr><tr><td><strong>測量</strong></td><td>按 M 後在兩點間點擊</td><td>顯示地面距離（公尺/公分），Esc 退出並清除；測量結果不寫入場景。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>畫布上的 Shift + 左鍵是平移視角</strong>，不是框選；框選請用 B，區間選擇請到階層面板用 Shift 點擊。階層拖曳排序/改上層也不會檢查物件鎖定。</p></div>

## 3 物件編輯

### 3.1 變換物件

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>作用 / 說明</th></tr></thead><tbody><tr><td><strong>移動工具</strong></td><td>W，或點工具列移動圖示</td><td>顯示三軸移動手柄；拖曳軸或平面手柄改變位置。</td></tr><tr><td><strong>旋轉工具</strong></td><td>E，或點工具列旋轉圖示</td><td>顯示三軸旋轉環；拖曳旋轉。</td></tr><tr><td><strong>縮放工具</strong></td><td>R，或點工具列縮放圖示</td><td>顯示三軸縮放柄；縮放值最低到 0.001。</td></tr><tr><td><strong>世界 / 區域座標</strong></td><td>按 Q，或點工具列地球圖示</td><td>切換手柄使用世界座標或物件區域座標；按鈕高亮表示區域座標。</td></tr><tr><td><strong>手柄拖曳復原</strong></td><td>拖曳開始到鬆手</td><td>一次拖曳合併為一條復原記錄；“拖曳中”的場景每影格更新。</td></tr><tr><td><strong>屬性精確變換</strong></td><td>屬性面板「變換」：位置 (m)、旋轉 (°)、縮放</td><td>數字輸入框；旋轉以角度顯示，內部轉四元數。對焦後修改，失焦時合併為一條復原記錄。</td></tr><tr><td><strong>多選變換</strong></td><td>選取 2 個及以上未鎖定物件</td><td>在整體包圍盒中心出現一個手柄；只驅動最上層的未鎖定節點，子節點跟隨祖先，不會重複移動。</td></tr><tr><td><strong>鎖定物件</strong></td><td>屬性面板頭部鎖圖示，或多選時「鎖定」三態勾選</td><td>鎖定的物件<strong>不顯示</strong>畫布手柄，也不參與對齊/分佈/多選手柄計算；鎖定群組會同步鎖定全部後代。</td></tr><tr><td><strong>模態變換</strong></td><td>按 G / R / S，再按 X / Y / Z 約束軸（Shift + 軸為排除該軸）</td><td>移動滑鼠即時變換，輸入數字後 Enter 確認、Esc 取消；一次模態操作合併為一條復原記錄。</td></tr><tr><td><strong>吸附步長</strong></td><td>屬性面板「吸附」區塊</td><td>預設開啟；位置 0.01 m、旋轉 15°、縮放 0.1，可依需求修改。手柄拖曳與模態變換都按步長取整，關閉後自由拖曳。</td></tr><tr><td><strong>樞軸與座標系</strong></td><td>檢視工具列樞軸選單、座標系選單</td><td>樞軸支援中位點 / 各自中心 / 3D 游標 / 活動物件；座標系支援世界 / 區域 / 法線 / 檢視。設定只影響手柄計算，不寫入場景。</td></tr><tr><td><strong>3D 游標與比例編輯</strong></td><td>樞軸選單裡的「3D 游標」與比例編輯開關、半徑</td><td>3D 游標作為樞軸或對齊參考，可一鍵重設；比例編輯依球體半徑對鄰近頂點平滑衰減。</td></tr><tr><td><strong>重複上次 / 調整上次</strong></td><td>Shift + R / F9</td><td>Shift + R 原樣重複上一次變換；F9 開啟「調整上次」，修改數值後重新套用，不會疊加。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>鎖定的實際範圍比提示更窄。</strong>提示寫著「物件已鎖定，解鎖後可編輯」，但屬性面板的數字輸入、名稱、材質、刪除按鈕以及階層拖曳目前都不會被鎖攔截；Delete 也會刪除鎖定物件。使用前請留意。</p></div>

### 3.2 對齊、分佈與群組

這三組操作都在**檢視工具列右側**。對齊和分佈只統計**最上層、未鎖定**的選取節點：父子同時選取時只把上層算作一項，子節點跟隨上層移動。它們只改節點位置，不改旋轉和縮放。

下文把「選擇範圍」定義為這些可參與項的世界包圍盒並集；對齊以這個範圍的邊緣為基準。

#### 3.2.1 對齊

把各項的一條邊排到選擇範圍的同側。左/右沿 X 軸，底/頂沿 Y 軸，後/前沿 Z 軸；只移動目標軸座標，其餘座標不變。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>按鈕 / 快速鍵</th><th>需要選取</th><th>效果</th></tr></thead><tbody><tr><td><strong>左對齊</strong><br><span class="tag">X 軸最小邊</span></td><td>檢視工具列「左對齊」按鈕；無快速鍵</td><td>≥ 2 個可參與項</td><td>把各項左邊緣（最小 X）對齊到選擇範圍左邊。</td></tr><tr><td><strong>右對齊</strong><br><span class="tag">X 軸最大邊</span></td><td>檢視工具列「右對齊」按鈕；無快速鍵</td><td>≥ 2 個可參與項</td><td>把各項右邊緣（最大 X）對齊到選擇範圍右邊。</td></tr><tr><td><strong>底對齊</strong><br><span class="tag">Y 軸最小邊</span></td><td>檢視工具列「底對齊」按鈕；無快速鍵</td><td>≥ 2 個可參與項</td><td>把各項底邊（最小 Y）對齊到選擇範圍底邊。</td></tr><tr><td><strong>頂對齊</strong><br><span class="tag">Y 軸最大邊</span></td><td>檢視工具列「頂對齊」按鈕；無快速鍵</td><td>≥ 2 個可參與項</td><td>把各項頂邊（最大 Y）對齊到選擇範圍頂邊。</td></tr><tr><td><strong>後對齊</strong><br><span class="tag">Z 軸最小邊</span></td><td>檢視工具列「後對齊」按鈕；無快速鍵</td><td>≥ 2 個可參與項</td><td>把各項後側（最小 Z）對齊到選擇範圍後側。</td></tr><tr><td><strong>前對齊</strong><br><span class="tag">Z 軸最大邊</span></td><td>檢視工具列「前對齊」按鈕；無快速鍵</td><td>≥ 2 個可參與項</td><td>把各項前側（最大 Z）對齊到選擇範圍前側。</td></tr></tbody></table></div>

<figure class="diagram"><svg viewBox="0 0 560 200" role="img" aria-labelledby="align-example-title"><title id="align-example-title">三個錯落方塊左對齊前後對比：左邊緣齊平到選擇範圍左邊</title><text x="16" y="24" font-size="13" fill="currentColor" opacity=".72">對齊前</text><rect x="58" y="50" width="148" height="126" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><text x="58" y="44" font-size="11" fill="currentColor" opacity=".62">選擇範圍</text><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="58" y="96" width="38" height="38" rx="4"></rect><rect x="104" y="138" width="38" height="38" rx="4"></rect><rect x="168" y="54" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="77" y="120">A</text><text x="123" y="162">B</text><text x="187" y="78">C</text></g><text x="258" y="100" font-size="12" fill="currentColor" text-anchor="middle" opacity=".7">左對齊</text><path d="M238 112 H276" stroke="currentColor" stroke-width="1.5" fill="none"></path><path d="M276 112 l-7 -4 v8 z" fill="currentColor"></path><text x="318" y="24" font-size="13" fill="currentColor" opacity=".72">對齊後</text><rect x="328" y="50" width="38" height="126" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><path d="M328 44 V190" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 3"></path><text x="334" y="44" font-size="11" fill="currentColor" opacity=".62">選擇範圍左邊</text><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="328" y="96" width="38" height="38" rx="4"></rect><rect x="328" y="138" width="38" height="38" rx="4"></rect><rect x="328" y="54" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="347" y="120">A</text><text x="347" y="162">B</text><text x="347" y="78">C</text></g></svg><figcaption>左對齊把 A/B/C 的左邊緣（最小 X）一起移到選擇範圍左邊；Y 座標、旋轉和縮放不變。</figcaption></figure>

#### 3.2.2 分佈

把 3 項以上沿 X 或 Y 軸排成等距。先按目前中心座標排序，固定首尾項的中心，再把中間各項的中心均勻插入；首尾中心之間的間隔因此被等分。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>按鈕 / 快速鍵</th><th>需要選取</th><th>效果</th></tr></thead><tbody><tr><td><strong>水平等距</strong><br><span class="tag">X 軸</span></td><td>檢視工具列「水平等距」按鈕；無快速鍵</td><td>≥ 3 個可參與項</td><td>沿 X 軸固定首尾中心，把其餘各項中心按等間距排開。</td></tr><tr><td><strong>垂直等距</strong><br><span class="tag">Y 軸</span></td><td>檢視工具列「垂直等距」按鈕；無快速鍵</td><td>≥ 3 個可參與項</td><td>沿 Y 軸固定首尾中心，把其餘各項中心按等間距排開。</td></tr></tbody></table></div>

<figure class="diagram"><svg viewBox="0 0 560 170" role="img" aria-labelledby="distribute-example-title"><title id="distribute-example-title">三個方塊水平等距前後對比：首尾中心固定，中間中心均勻插入</title><text x="16" y="24" font-size="13" fill="currentColor" opacity=".72">分佈前</text><rect x="46" y="84" width="198" height="38" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><text x="46" y="76" font-size="11" fill="currentColor" opacity=".62">選擇範圍</text><g stroke="currentColor" stroke-opacity=".28" stroke-dasharray="3 3"><path d="M65 66 V138"></path><path d="M125 66 V138"></path><path d="M225 66 V138"></path></g><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="46" y="84" width="38" height="38" rx="4"></rect><rect x="106" y="84" width="38" height="38" rx="4"></rect><rect x="206" y="84" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="65" y="108">A</text><text x="125" y="108">B</text><text x="225" y="108">C</text></g><text x="46" y="154" font-size="11" fill="currentColor" opacity=".62">中心間距不等</text><text x="280" y="96" font-size="12" fill="currentColor" text-anchor="middle" opacity=".7">水平等距</text><path d="M248 108 H304" stroke="currentColor" stroke-width="1.5" fill="none"></path><path d="M304 108 l-7 -4 v8 z" fill="currentColor"></path><text x="318" y="24" font-size="13" fill="currentColor" opacity=".72">等距後</text><text x="318" y="58" font-size="11" fill="currentColor" opacity=".62">首尾中心固定</text><rect x="346" y="84" width="198" height="38" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><g stroke="currentColor" stroke-opacity=".28" stroke-dasharray="3 3"><path d="M365 66 V138"></path><path d="M445 66 V138"></path><path d="M525 66 V138"></path></g><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="346" y="84" width="38" height="38" rx="4"></rect><rect x="426" y="84" width="38" height="38" rx="4"></rect><rect x="506" y="84" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="365" y="108">A</text><text x="445" y="108">B</text><text x="525" y="108">C</text></g><text x="346" y="154" font-size="11" fill="currentColor" opacity=".62">三處中心間距相等</text></svg><figcaption>水平等距固定首尾 A/C 的中心，只移動中間 B；中間的虛線為中心位置。</figcaption></figure>

#### 3.2.3 群組 / 解散群組

群組把多個頂層物件收進新的父群組；解散群組把群組拆回上一級。兩者都保留物件的世界位置，不改變畫面擺放。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>入口 / 快速鍵</th><th>需要選取</th><th>效果</th></tr></thead><tbody><tr><td><strong>群組</strong></td><td>
                  Ctrl / ⌘ + G</td><td>≥ 2 個選取項，且至少 2 個是最上層節點</td><td>新增「新增群組」，把選取項收進群組內並保留世界位置；完成後改選新群組。</td></tr><tr><td><strong>解散群組</strong></td><td>
                  屬性面板頭部（選取的是群組時）<br>Ctrl / ⌘ + Shift + G</td><td>主選取項是未鎖定、含子節點的群組</td><td>刪除群組節點，把子節點按世界位置掛到群組原來的上層；完成後改選這些子節點。</td></tr></tbody></table></div>

<div class="callout"><p>對齊和分佈沒有快速鍵，條件不足時按鈕停用；群組、解散群組的快速鍵在輸入框、文字域、下拉或可編輯區域對焦時不觸發。群組會統計全部選取項，不排除鎖定項；對齊和分佈會排除鎖定項。</p>
<p>對齊選單還提供「對齊到作用中物件」與「依間隙等距」：前者以主選取項為基準，後者保持相鄰項之間的固定間隙，也可以用命令搜尋執行。</p></div>

### 3.3 階層面板

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>選取節點</strong></td><td>點擊行；或對焦行後 Enter / Space</td><td>選取單個物件；配合 Ctrl/⌘ 或 Shift 的規則見「選擇物件」。</td></tr><tr><td><strong>摺疊 / 展開群組</strong></td><td>雙擊群組列</td><td>只收起該群組下的子節點；摺疊後區間選擇會跳過隱藏列。</td></tr><tr><td><strong>上移 / 下移</strong></td><td>列尾的向上/向下小箭頭</td><td>在同一上層內交換兄弟順序；相機節點不顯示這兩個按鈕。</td></tr><tr><td><strong>拖曳改上層</strong></td><td>把節點列拖到某個<strong>群組</strong>行上</td><td>透過 <code>canReparent</code> 檢查，防止把群組拖進自己的後代；相機不能拖曳。</td></tr><tr><td><strong>新增群組</strong></td><td>面板頭部的資料夾加號按鈕</td><td>選取群組時建立子群組；選取普通節點時建立它的同級群組；沒有選擇時建立根群組。</td></tr><tr><td><strong>修改上層</strong></td><td>屬性面板「上層」下拉</td><td>只列出不會形成迴圈的群組；選擇「—」回到根階層。</td></tr><tr><td><strong>狀態標記</strong></td><td>列內標籤</td><td>「隱藏」表示不可見；鎖圖示表示鎖定；「相機」徽章表示目前活動相機。</td></tr><tr><td><strong>環境行</strong></td><td>階層最上方固定行</td><td>不是場景節點；選取後屬性面板顯示環境表單。</td></tr></tbody></table></div>

### 3.4 新增、複製、刪除與復原

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>結果 / 條件</th></tr></thead><tbody><tr><td><strong>新增幾何體</strong></td><td>「幾何」頁籤點擊形狀，或拖曳到畫布</td><td>點擊預設落在原點，並按幾何體高度抬到地面以上；拖曳落在藍環位置。支援：方塊、三角牆、球體、圓柱、圓錐、圓環、平面、膠囊、圓角方塊。</td></tr><tr><td><strong>新增素材</strong></td><td>「素材」頁籤點擊或拖曳</td><td>點擊落在原點；組合素材會展開群組或直接複用單一根節點。素材尺寸按專案型別單位換算為米。列表上方「我的素材」包含待審/已透過/已駁回狀態與駁回理由。</td></tr><tr><td><strong>新增燈光</strong></td><td>「場景」頁籤 →「燈光」小節，點擊或拖曳</td><td>點擊預設落在 <code>[0, 2, 0]</code>；拖曳落在藍環位置。</td></tr><tr><td><strong>複製物件</strong></td><td>Ctrl/⌘ + D，或屬性面板頭部複製圖示</td><td>複製<strong>主選取項</strong>及其子樹；材質也複製成獨立快照；根節點名稱按數字遞增（如「桌子」→「桌子1」「桌子2」），位置在 X/Z 各偏移 0.1 m，並選取副本。</td></tr><tr><td><strong>刪除所選</strong></td><td>按 Delete 或 Backspace</td><td>刪除全部選取物件及其後代，<strong>沒有確認對話框</strong>；可透過復原回復。</td></tr><tr><td><strong>刪除單個物件</strong></td><td>屬性面板頭部垃圾桶圖示</td><td>彈出確認對話框「刪除後可透過復原回復，確認刪除？」；確認後刪除該節點及其後代。</td></tr><tr><td><strong>復原 / 重做</strong></td><td>Ctrl/⌘ + Z；Ctrl/⌘ + Shift + Z；或頂欄復原/重做按鈕</td><td>最多保留 100 步，並依記憶體上限（約 64 MB、至少保留 8 步）自動丟棄最舊步驟；復原會還原當時的選取狀態。手柄拖曳、屬性輸入對焦到失焦、群組/解散群組、關鍵影格新增刪除移動等各自合併為一條；「步驟歷史」面板可查看並跳轉到某一步。</td></tr><tr><td><strong>複製選取到內部剪貼簿</strong></td><td>Ctrl/⌘ + C</td><td>把最上層選取項及其子樹序列化，寫入瀏覽器 <code>localStorage</code>；不是系統剪貼簿，只在同一瀏覽器同一站點內可用。</td></tr><tr><td><strong>貼上</strong></td><td>Ctrl/⌘ + V</td><td>為節點和材質產生新 ID，根節點 X/Z 各偏移 0.1 m 並插入根階層；貼上後選取新根節點。</td></tr></tbody></table></div>

<div class="callout warn"><p>Delete/Backspace 屬於全域快速鍵：只要目前焦點不在輸入框、文字域、下拉或可編輯區域，就會直接刪除選取物件，即使正在彈出視窗中操作也可能命中背後的選擇。</p></div>

### 3.5 幾何參數

只有網格物件（mesh）會顯示「幾何參數」區塊；群組、燈光、相機沒有幾何參數。

<div class="table-wrap"><table><thead><tr><th>控制項</th><th>說明</th></tr></thead><tbody><tr><td><strong>形狀參數</strong></td><td>按形狀提供寬、高、深、半徑、頂部/底部半徑、管徑、長度、分段等。數值步長、最小值、最大值與是否取整由形狀定義決定。</td></tr><tr><td><strong>三角牆頂角 (°)</strong></td><td>僅三角牆。由目前寬/高推導顯示；修改頂角會反算高度，範圍 5°–175°。</td></tr><tr><td><strong>紋理角度 (°)</strong></td><td>僅三角牆。控制該形狀 UV 的旋轉，範圍 -180°–180°，與變換裡的材質貼圖旋轉不是同一項。</td></tr><tr><td><strong>復原粒度</strong></td><td>數字輸入對焦後連續修改，失焦時合併為一條復原記錄。</td></tr></tbody></table></div>

<div class="callout"><p>參數化幾何只提供形狀參數；頂點/邊/面級的自由建模需要先<strong>轉換為可編輯網格</strong>（見 3.7），布林、倒角與 UV 投影在 3.6，模型匯入在 5.1.4。仍然<strong>沒有</strong>雕刻、UV 接縫/重拓撲與獨立 UV 編輯器；貼圖的平鋪、偏移、旋轉在材質通道級別完成。</p></div>

### 3.6 硬表面：布林、倒角、UV 與材質槽

<ol class="steps"><li>選取目標網格，按住 Ctrl / ⌘ 再選另一個網格作為運算元。</li><li>在屬性面板「修改器」點「新增布林」，選擇差集、聯集或交集；運算元會自動隱藏。</li><li>點「新增倒角」設定尺寸、分段與角度閾值。倒角只對盒子生效；布林結果或自由網格會保留原邊並提示。</li><li>在「材質」選擇盒式/三平面投影並調整投影平鋪；雙材質用「材質槽」按幾何分組分配。GLB 匯出會產生多 primitive，三平面降級為盒式 UV。</li></ol>

<p>「修改器」區塊依由上而下的順序求值：布林、盒子倒角以及 3.7 的 Mirror / Array / Solidify / Subdivision 都可單獨開關、拖曳排序、刪除，刪除後立即恢復原幾何。匯出 GLB / glTF 時會先烘焙修改器；求值失敗會<strong>阻止匯出</strong>並提示，而不是靜默匯出未修改的幾何。</p>

<div class="callout warn"><p><strong>限制：</strong>布林與倒角都在目前操作中即時求值，複雜模型會有短暫卡頓；倒角只支援盒子的受控凸邊，布林開孔邊緣暫不支援倒角。布林運算元必須是網格（群組、燈光、相機不可作為運算元），運算元會自動隱藏。三平面投影在匯出時降級為盒式 UV；材質槽按幾何分組分配，面級分配見 3.7。</p></div>

### 3.7 網格修補：編輯模式、修改器與樞軸

<ol class="steps"><li>選取<strong>單一</strong>網格，在屬性面板點「轉換為可編輯網格」（參數化物件的來源參數會遺失，可撤銷一次）；匯入模型可直接點「進入編輯模式」。</li><li>按 1 / 2 / 3 切換頂點/邊/面，用點選或框選選取元素，再用移動/旋轉/縮放編輯；Esc 結束編輯模式。</li><li>在「網格編輯」中執行擠出（預設 0.2 m）、內插（0.05 m）、邊倒角（2 mm）、依距離合併、分離選取面與細分；每步一筆撤銷。</li><li>面級材質：選取面後指定材質槽，物件模式與匯出 GLB 都會保留多材質。</li><li>修改器：Mirror / Array / Solidify / Subdivision 與布林、倒角共用同一個修改器堆疊，可排序、單獨開關並在匯出時烘焙。</li><li>樞軸與座標系：與 3.1 共用同一組設定；編輯模式下同樣依樞軸位置與比例編輯半徑生效。</li></ol>

<div class="callout warn"><p><strong>限制：</strong>編輯模式僅支援單一物件、最多 20,000 三角面；達到上限後增面操作會被拒絕。不提供 UV 接縫、重拓撲與頂點組/形態鍵；新產生的面使用平面/盒式 UV，操作後統一重算法線。Subdivision 為簡單細分加平滑，不是 Catmull-Clark；邊環/環切為近似實作。接近 20k 面時，單邊倒角可能需要數個影格才能完成。</p></div>

### 3.8 品質、視口與集合

<ol class="steps"><li><strong>視口工具列</strong>：畫布左上依序是視角選單、樞軸、渲染品質（Auto / Low / Medium / High）、投影（自動 / 透視 / 正交）、顯示模式（實體 / 線框 / X-Ray）、剖面裁切、漫遊/飛行、自動實例化與效能面板。</li><li><strong>品質檔</strong>：Low 關閉 SSAO 與軟陰影（1024 陰影貼圖）、透射材質降級為透明度近似；Medium 開啟 SSAO（16 取樣）+ VSM 2048 軟陰影 + 輕微泛光；High 使用 SSAO 32 取樣、更柔陰影、環境 GI-lite 增強與真實透射。Auto 依裝置能力建議檔位，手動選擇會覆蓋建議值，全部只存在本機瀏覽器。</li><li><strong>集合</strong>：層級標頭「新建集合」建立；把節點列拖到集合上即可加入；集合列的的眼睛/鎖控制顯示與鎖定（寫入場景），點擊集合名可依集合過濾層級，再點一次取消。刪除集合會遞迴刪除子集合並清空節點歸屬。</li><li><strong>批次改名</strong>：層級標頭標籤按鈕，對選取節點（未選取時對目前過濾結果）套用前綴、後綴與起始序號；結果為「前綴+序號+後綴」，一次一步撤銷。</li><li><strong>進階燈光</strong>：屬性面板「燈光」可切換類型（含面光）、設定色溫（0 表示關閉）、IES 預設與面光寬高；燈光連結勾選集合或節點後只照亮這些物件。</li><li><strong>Physical 材質</strong>：材質類型選 physical 後可用玻璃/清漆/織物/拉絲預設，或展開「進階參數」調 clearcoat、transmission、thickness、ior、sheen、iridescence、anisotropy。</li><li><strong>效能面板</strong>：顯示節點/三角面、實例化前後 draw call、LOD 候選與紋理記憶體估算；超過預算會提示降級。</li></ol>

<div class="callout warn"><p><strong>限制：</strong>SSAO、GI-lite 與泛光均為即時近似，不做路徑追蹤；品質檔只影響視口，不改場景資料。匯出 GLB 時面光降級為點光、IES 只保留近似強度、燈光連結不匯出、physical 不支援的特性會提示近似。四視圖、三平面烘焙與遮蔽剔除暫未提供。</p></div>

## 4 外觀

### 4.1 材質與貼圖

#### 4.1.1 從素材庫套用材質

- 要求**主選取項是網格**（多選時看主選取項）；主選取項是群組、燈光或相機時材質卡片停用，並提示「請先在 3D 畫布上選取一個模型」。
- 點擊材質卡片會把它套用到主選取網格。每次套用產生獨立的場景材質快照，後續調整參數不會影響其他物件；同一網格重複套用同一來源且未共享時會更新快照參數。
- 目前網格所用材質與目錄來源一致時，卡片會高亮。

#### 4.1.2 屬性面板中的材質操作

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>位置 / 觸發</th><th>說明</th></tr></thead><tbody><tr><td><strong>切換目前材質</strong></td><td>「材質」區塊 →「目前材質」下拉</td><td>列出場景內全部材質和「預設材質」；選擇「預設材質」會回落到場景預設材質。</td></tr><tr><td><strong>新增材質</strong></td><td>「新增材質」下拉</td><td>可選「複製目前」或從目錄模板新增；新材質名稱追加「 副本」，多選時套用到全部選取網格。</td></tr><tr><td><strong>刪除目前材質</strong></td><td>「目前材質」右側垃圾桶</td><td>彈確認對話框；刪除後引用它的網格回落到預設材質。</td></tr><tr><td><strong>修改共享材質</strong></td><td>任意材質參數</td><td>如果該材質被多個網格共用，修改會自動為目前物件克隆一份，避免影響其他網格。</td></tr><tr><td><strong>投射 / 接收陰影</strong></td><td>材質區塊底部核取方塊</td><td>按網格節點儲存，不是材質參數。</td></tr><tr><td><strong>平面著色</strong></td><td>材質區塊底部核取方塊</td><td>關閉平滑法線插值，呈現硬邊。</td></tr><tr><td><strong>渲染面</strong></td><td>材質區塊底部下拉</td><td>正面 / 背面 / 雙面。</td></tr></tbody></table></div>

#### 4.1.3 材質參數

<div class="table-wrap"><table><thead><tr><th>參數</th><th>範圍 / 步長</th><th>說明</th></tr></thead><tbody><tr><td>金屬度 / 粗糙度 / 不透明度</td><td>0–1，步長 0.02</td><td>多選時混合值顯示為「多個值」。</td></tr><tr><td>基礎色 / 自發光顏色</td><td>顏色選擇器</td><td>即時寫入材質。</td></tr><tr><td>自發光強度</td><td>0–20，步長 0.1</td><td>配合自發光顏色。</td></tr><tr><td>法線強度 X / Y</td><td>-10–10，步長 0.1</td><td>僅對法線貼圖生效。</td></tr><tr><td>透明裁切</td><td>0–1，步長 0.01</td><td>對應 <code>alphaTest</code>。</td></tr></tbody></table></div>

#### 4.1.4 貼圖通道與 UV 變換

- 七個可獨立設定/變換的通道：基礎貼圖、法線貼圖、粗糙度貼圖、環境光遮蔽貼圖、金屬度貼圖、自發光貼圖、透明貼圖。
- 點貼圖槽開啟選擇器：可選「無」、素材庫目錄中出現過的貼圖（按路徑去重），或上傳自己的貼圖。
- 有貼圖的通道才會出現「貼圖變換」摺疊項，可分別設定平鋪 X/Y、旋轉（-360°–360°，步長 15°）和偏移 X/Y（-100–100，步長 0.1）。
- 貼圖選擇器透過點擊外部、視窗尺寸變化或頁面滾動關閉；**按 Esc 不會關閉它**，反而會清空目前選擇。

<div class="callout warn"><p><strong>上傳限制：</strong>僅登入使用者、在雲端專案中可用。檔案型別限 PNG / JPEG / WebP，單個檔案 ≤ 2 MB；每個專案配額為 50 個檔案 / 總計 20 MB（伺服器端驗證）。上傳後只記錄儲存路徑，介面沒有刪除已上傳貼圖的入口。</p></div>

### 4.2 燈光與相機

#### 4.2.1 燈光

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>新增燈光</strong></td><td>「場景」頁籤 →「燈光」小節，點擊或拖曳</td><td>預設落點 <code>[0, 2, 0]</code>；支援環境光、半球光、平行光、點光、聚光。</td></tr><tr><td><strong>編輯燈光</strong></td><td>選取燈光節點 → 屬性面板「燈光」</td><td>可改顏色、強度（0–50）、目標點、是否投射陰影；可在燈光型別之間切換（環境光 / 半球光 / 平行光 / 點光 / 聚光 / 面光），切換會保留能複用的參數。</td></tr><tr><td><strong>選取提示</strong></td><td>畫布中選取的燈光</td><td>顯示一個黃色線框球標示位置。</td></tr><tr><td><strong>距離 / 角度 / 半影</strong></td><td>選取燈光 → 屬性面板「燈光」</td><td>點光/聚光提供距離，聚光額外提供角度與半影；平行光/環境光沒有這些欄位。資料層始終保留這些值。</td></tr><tr><td><strong>色溫 / IES / 面光</strong></td><td>選取燈光 → 屬性面板「燈光」進階項</td><td>色溫 0 表示關閉；IES 提供預設曲線（近似強度，不匯出精確光度檔）；面光可設寬高，視口按面光源渲染，匯出 GLB 時降級為點光。</td></tr><tr><td><strong>燈光連結</strong></td><td>屬性面板「燈光連結」勾選集合或節點</td><td>開啟後該燈只照亮被勾選的物件；燈光連結是編輯器內效果，<strong>不寫入 GLB/glTF</strong>。</td></tr></tbody></table></div>

#### 4.2.2 相機

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>編輯相機</strong></td><td>選取相機節點 → 屬性面板「相機」</td><td>可改視野 FOV（10–120）、近裁切面、遠裁切面、觀察目標；通用變換區塊和畫布手柄也可改相機位置。</td></tr><tr><td><strong>設為活動相機</strong></td><td>相機塊底部的「相機」按鈕</td><td>設為場景目前活動相機，視角按該相機參數切換；階層列顯示「相機」徽章。</td></tr><tr><td><strong>新增相機</strong></td><td>檢視工具列的相機選單；或階層頭部的新增相機按鈕</td><td>可新增、複製、刪除相機；素材庫仍沒有相機頁籤，相機從畫布/階層進入。</td></tr><tr><td><strong>視角與相機同步</strong></td><td>環繞/平移/縮放結束</td><td>自動把視角寫回活動相機；此操作不進入復原歷史，但會標記專案為未儲存。</td></tr><tr><td><strong>相機切換</strong></td><td>選取相機 → 時間軸頂部「在播放頭切換至此相機」</td><td>在目前播放頭插入相機切換；播放時依切換點更換相機。GLB 中會烘焙成一條專用相機軌跡，分享頁播放時暫時接管視角（詳見 5.5）。</td></tr></tbody></table></div>

### 4.3 環境與背景

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>套用環境預設</strong></td><td>「場景」頁籤 →「環境」小節，點擊環境卡片</td><td>立即寫入環境 ID、背景、曝光和色調對應，並提示「環境已套用」；目前環境卡片高亮。</td></tr><tr><td><strong>編輯環境</strong></td><td>點擊階層頂部「環境」行</td><td>屬性面板顯示「環境（預設名）」表單。</td></tr><tr><td><strong>背景型別</strong></td><td>單色 / 漸變分段按鈕</td><td>單色顯示背景色選擇器；漸變顯示起點色、終點色和即時預覽。</td></tr><tr><td><strong>曝光</strong></td><td>數字輸入</td><td>0.1–5，步長 0.05。</td></tr><tr><td><strong>色調對應</strong></td><td>下拉</td><td>來自目前支援的色調對應列表。</td></tr></tbody></table></div>

<div class="callout"><p>環境修改會寫進場景並參與儲存；介面只提供預設背景（單色/漸變）、曝光與色調對應，沒有 HDRI / 天空盒上傳入口。</p></div>

## 5 專案與交付

### 5.1 檔案與專案

#### 5.1.1 專案名稱與返回

- 頂欄專案名稱可直接編輯，最長 120 字元；輸入後隨下一次儲存寫入。清空後失焦會恢復原名稱。
- 「返回工作區」（訪客為「返回首頁」）離開編輯器；有未儲存修改時瀏覽器會彈出離開提醒。

#### 5.1.2 儲存與自動儲存

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>手動儲存</strong></td><td>頂欄「儲存」，或 Ctrl/⌘ + S</td><td>儲存專案名稱與整個場景；成功後彈出「已儲存」確認對話框，rev 更新。</td></tr><tr><td><strong>本機草稿</strong></td><td>修改後約 700 ms 自動寫入</td><td>狀態顯示「已儲存到本機草稿」；重新整理時若草稿基於同一 rev 且不早於雲端更新時間，會恢復草稿。</td></tr><tr><td><strong>雲端自動儲存</strong></td><td>每 10 秒檢查一次</td><td>有未儲存修改且不在衝突狀態時靜默儲存；與手動儲存共用同一介面。</td></tr><tr><td><strong>離開頁面備援</strong></td><td><code>pagehide</code></td><td>再寫一次本機草稿，並嘗試用 <code>keepalive</code> 傳送一次雲端儲存。</td></tr><tr><td><strong>儲存狀態</strong></td><td>頂欄狀態點和文字</td><td>已儲存 / 有未儲存修改 / 儲存中… / 已儲存到本機草稿 / 雲端版本已更新 / 儲存失敗。</td></tr></tbody></table></div>

#### 5.1.3 版本衝突

如果專案在別處被儲存過，雲端返回 409，頂欄出現衝突橫幅，並暫停自動儲存：

<div class="table-wrap"><table><thead><tr><th>選項</th><th>行為</th></tr></thead><tbody><tr><td><strong>覆寫雲端</strong></td><td>先取雲端最新 rev，再用目前本機場景覆寫儲存；儲存按鈕在衝突時也顯示為「覆寫雲端」。</td></tr><tr><td><strong>另存副本</strong></td><td>以「原名稱 副本」建立一個專案並跳轉過去。這是編輯器裡唯一的「另存」入口，正常頂欄沒有另存新檔。</td></tr><tr><td><strong>捨棄本機變更</strong></td><td>取得雲端最新場景替換目前編輯內容，並清除本機草稿。</td></tr></tbody></table></div>

#### 5.1.4 匯入與匯出

**匯入模型**：素材庫頭部的上傳圖示開啟「匯入模型」對話框，選擇檔案後先解析並顯示網格/材質/三角面摘要，確認後插入場景。僅登入使用者、在雲端專案中可用；訪客模式沒有匯入入口。

<div class="table-wrap"><table><thead><tr><th>格式</th><th>說明</th></tr></thead><tbody><tr><td><strong>GLB / glTF</strong></td><td>解析為標準場景素材，貼圖隨檔案讀取；可選擇「保留匯入材質參數」或「使用目前預設材質」。</td></tr><tr><td><strong>OBJ</strong></td><td>依 MTL 還原材質名與顏色；沒有貼圖與階層，單位為檔案原單位再按專案型別換算。</td></tr><tr><td><strong>STL</strong></td><td>只含三角面，統一使用預設材質。</td></tr><tr><td><strong>FBX</strong></td><td>支援 ASCII 與二進位；在瀏覽器內解析為<strong>自訂幾何</strong>節點直接進場景，動畫、骨骼與蒙皮不匯入，解析結果會逐項提示。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>匯入限制：</strong>單一檔案 ≤ 25 MB、三角面 ≤ 20,000；FBX 的動畫/骨骼會被丟棄並提示，超過面數上限或解析失敗會直接報錯、不會插入半成品。FBX 目前<strong>不會進入素材庫</strong>，只存在於目前場景。</p></div>

**匯出**：頂欄「匯出」開啟匯出對話框。

<div class="table-wrap"><table><thead><tr><th>格式 / 操作</th><th>輸出</th><th>說明</th></tr></thead><tbody><tr><td><strong>匯出 GLB</strong></td><td><code>.glb</code></td><td>按目前渲染配置匯出場景與貼圖；匯出期間按鈕顯示「正在匯出…」並停用。</td></tr><tr><td><strong>匯出 glTF</strong></td><td><code>.gltf</code></td><td>文字 glTF，便於檢查材質/節點結構；貼圖內嵌。</td></tr><tr><td><strong>匯出 OBJ</strong></td><td><code>.zip</code>（OBJ + MTL）</td><td>通用交換格式；會遺失階層、燈光、相機等資訊。</td></tr><tr><td><strong>匯出 STL</strong></td><td><code>.stl</code></td><td>只保留三角面，適合 3D 列印/快速交換；材質與階層遺失。</td></tr><tr><td><strong>匯出 PNG</strong></td><td><code>.png</code></td><td>擷取目前畫布並裁成 16:9 封面，輸出 1920 × 1080。</td></tr><tr><td><strong>匯出場景 JSON</strong></td><td><code>.snap3d.json</code></td><td>下載完整場景 JSON，用於備份/排查；Web 編輯器沒有匯入入口，桌面端可透過 <code>.snap3d</code> 檔案開啟。</td></tr><tr><td><strong>匯出 USDZ</strong></td><td><code>.usdz</code></td><td>面向 iOS AR Quick Look 的靜態包；只包含幾何與材質，不含燈光、相機與動畫。</td></tr><tr><td><strong>匯出影片</strong></td><td><code>.mp4</code>，不支援時 <code>.webm</code></td><td>逐影格渲染目前場景；可設解析度（960×540 / 1280×720 / 1920×1080）、影格率（24/30/60）、時長（≤ 30 秒）與位元率，支援進度與取消。</td></tr><tr><td><strong>匯出預設集</strong></td><td>網頁／一般、AR（USDZ）、3D 列印（STL）</td><td>一鍵切換格式與該用途的常用選項，切換後仍可手動修改。</td></tr><tr><td><strong>匯出預先檢查</strong></td><td>匯出對話框下方</td><td>列出目前格式與場景會觸發的降級項（材質物性近似、燈光連結、IES、面光、材質動畫、動效預設、USDZ 動畫等）；未命中時顯示「未偵測到不支援的功能」。</td></tr><tr><td><strong>包含關鍵影格動畫 / Draco</strong></td><td>匯出對話框選項</td><td>「包含關鍵影格動畫」僅對 GLB / glTF 生效；「Draco 網格壓縮」僅對 GLB 生效，失敗會自動回退未壓縮並提示。</td></tr></tbody></table></div>

<p>匯出對話框依次是：用途預設集 → 格式 / 單位 / 檔名 → 燈光、相機、僅選取、動畫、Draco 選項 → 預先檢查 → 影片區 → 匯出按鈕。PNG 是目前畫布的靜態截圖，不包含動畫；影片匯出與 3D 檔案匯出互不影響，可分別執行。</p>

<div class="callout"><p>匯出是模態對話框：點遮罩、右上角 × 或「取消」關閉；對話框<strong>沒有綁定 Esc</strong>，按 Esc 只會清空目前選取。影片匯出進行中可以「取消匯出」，其餘按鈕在匯出期間停用。</p></div>

#### 5.1.5 訪客儲存

訪客模式只寫瀏覽器本機草稿，頂欄按鈕為「登入並儲存」。登入後可以把目前作品轉成雲端專案；未登入時會先去登入頁，再回到工作區領取作品。訪客仍可使用匯出。

### 5.2 發佈與分享

編輯器頂欄提供「發佈」按鈕（登入使用者可見）。發佈會產生**不可變快照**；之後繼續編輯草稿不會改變已發佈內容，直到再次發佈。

<p>動畫與相機切換會隨快照一起發佈，分享頁依發佈時的關鍵影格播放；修改動畫後需要<strong>重新發佈</strong>才會生效。</p>

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>發佈前體檢</strong></td><td>開啟彈出視窗時自動計算</td><td>按節點、三角面、陰影燈、場景體積、未知幾何等指標檢查；超限時列出數值與相關節點，可點節點名定位並對焦。超限會停用發佈。</td></tr><tr><td><strong>選擇可見性</strong></td><td>「可見性」下拉</td><td>未列出（持連結可看）/ 公開（可被發現）。</td></tr><tr><td><strong>發佈</strong></td><td>「發佈目前版本」</td><td>先嘗試離屏渲染並上傳封面；封面失敗只提示「已跳過」，不阻擋發佈。成功後顯示分享地址與「開啟展示頁」。</td></tr><tr><td><strong>取消發佈</strong></td><td>已發佈時出現的「取消發佈」</td><td>把專案從發佈狀態下線。</td></tr><tr><td><strong>建立分享連結</strong></td><td>「建立分享連結」</td><td>建立一個長期有效的連結並嘗試複製到系統剪貼簿；每個專案最多 5 個有效分享連結。</td></tr><tr><td><strong>複製連結</strong></td><td>每條連結旁的「複製連結」</td><td>複製完整 URL；失敗時會顯示 URL 文字。</td></tr><tr><td><strong>撤銷分享連結</strong></td><td>「撤銷」</td><td>刪除該分享連結；已開啟的頁面是否立即失效取決於展示端，介面不做額外提示。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>該彈出視窗沒有綁定 Esc，也不能點遮罩關閉</strong>；請用右上角 × 或「取消」退出。發佈彈出視窗內仍可觸發全域刪除/復原等快速鍵，操作前先確認畫布選擇。</p></div>

### 5.3 版本歷史

頂欄「版本歷史」開啟右側抽屜。每次**發佈**或**還原**都會產生不可變快照，舊版本一直保留。

<div class="table-wrap"><table class="versions-table op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>瀏覽版本</strong></td><td>抽屜列表，每頁 20 條</td><td>顯示封面（無圖時佔位）、版本號/標籤、時間、作者、節點數、三角面數；分頁按鈕翻頁。</td></tr><tr><td><strong>檢視差異</strong></td><td>點擊某個版本</td><td>下方預覽該快照，並對比目前場景與快照的節點、三角面、材質數量。</td></tr><tr><td><strong>還原版本</strong></td><td>預覽區「確認還原」</td><td>用快照覆寫目前場景；請求帶目前 rev 做 <code>If-Match</code>，雲端已更新時會失敗並提示。還原後清空選擇、更新 rev、關閉抽屜，並提示「已還原至 vN」。</td></tr><tr><td><strong>復原還原</strong></td><td>還原後 Ctrl/⌘ + Z</td><td>還原動作會寫入復原歷史；但未儲存的目前修改在還原時已經被覆寫，復原只能回到還原前的編輯器歷史快照。</td></tr><tr><td><strong>關閉抽屜</strong></td><td>按 Esc（還原中除外）、點遮罩、右上角 ×</td><td>還原請求進行中時 Esc 不關閉；遮罩點擊不受 busy 限制。</td></tr><tr><td><strong>說明</strong></td><td>標題欄問號圖示</td><td>滑過/對焦顯示版本機制說明；Esc 可先收起提示。</td></tr></tbody></table></div>

### 5.4 存為素材

屬性面板頭部「存為素材」按鈕（包裹加號圖示）把目前物件儲存到「我的素材」，提交後等待管理員稽核。

<div class="table-wrap"><table><thead><tr><th>項目</th><th>說明</th></tr></thead><tbody><tr><td><strong>可用物件</strong></td><td>網格或群組；燈光、相機不提供。多選時以<strong>主選取項</strong>為根。</td></tr><tr><td><strong>可用模式</strong></td><td>僅登入使用者、雲端專案、且物件能成功序列化為組合素材。</td></tr><tr><td><strong>名稱</strong></td><td>預設取根節點名，最長 120 字元，必填。</td></tr><tr><td><strong>分類</strong></td><td>專案型別配置了分類時用下拉（預設選第一項）；否則為自由輸入，最長 40 字元，必填。</td></tr><tr><td><strong>預覽</strong></td><td>開啟時在瀏覽器離屏渲染 180 × 120 縮圖；失敗會提示「預覽產生失敗，儲存時不會附帶縮圖」，不阻止儲存。</td></tr><tr><td><strong>提交結果</strong></td><td>成功後自動切到「素材」頁籤、素材庫展開，新素材插入「我的素材」頂部，狀態為「待審」。</td></tr><tr><td><strong>關閉</strong></td><td>按 Esc、點遮罩、點 × 或取消；儲存請求進行中時不能關閉。</td></tr></tbody></table></div>

### 5.5 動畫與交付

<ol class="steps"><li><strong>開啟時間軸</strong>：點檢視工具列的膠捲圖示、按 Space，或在命令搜尋裡執行「時間軸」。底部面板分為頭部控制區、左側軌道名、右側標尺與關鍵影格區；再點一次膠捲圖示收起。</li><li><strong>新增關鍵影格</strong>：選取物件後，在時間軸頭部點「位置 / 旋轉 / 縮放 / 基礎色 / 不透明度」在目前播放頭寫入一格；按 K 會一次寫入位置、旋轉、縮放三條軌道。材質通道只有綁定了材質的網格可用。</li><li><strong>編輯關鍵影格</strong>：拖曳關鍵影格方塊改時間（預設吸附 1/30 秒，可用「對齊影格」關閉）；雙擊刪除；選取後點「刪除關鍵影格」。所有新增刪除移動都是命令，可用 Ctrl / ⌘ + Z 復原。</li><li><strong>播放與循環</strong>：Space 播放/暫停，<code>↻</code> 切換循環，「回到開頭」把播放頭歸零。暫停時拖曳標尺或關鍵影格會按播放頭即時預覽；頁面切到背景時自動暫停。</li><li><strong>時長與軌道上限</strong>：頭部輸入時長 0.1–600 秒；縮短時長會截斷超出的關鍵影格，並合併成一筆可復原記錄。場景上限為 200 條軌道、每條 500 個關鍵影格、全場景 20,000 個關鍵影格、100 個相機切換。</li><li><strong>相機切換</strong>：選取相機節點，點「在播放頭切換至此相機」；時間軸出現相機切換列，點擊標記即刪除。播放時依切換點更換相機，分享頁在有關鍵影格時暫時接管視角。</li><li><strong>分享頁播放</strong>：有關鍵影格時分享頁提供播放/暫停與進度條，並依系統「減少動態」偏好決定是否自動播放；同一節點同時有動效預設與關鍵影格時，關鍵影格優先，預設暫停。</li><li><strong>匯出</strong>：在匯出對話框勾選「包含關鍵影格動畫」（僅 GLB / glTF）、選擇 USDZ 格式或按需勾選 Draco；影片區可選解析度、影格率、時長與位元率，優先以 WebCodecs 輸出 MP4，瀏覽器不支援時自動改出 WebM 並提示。</li><li><strong>FBX 匯入</strong>：素材庫頭部上傳圖示 →「匯入模型」，支援 <code>.fbx</code>（ASCII / 二進位），在瀏覽器內解析為自訂幾何直接進場景；動畫與骨骼不匯入，超限或解析失敗會明確報錯。</li></ol>

<div class="table-wrap"><table><thead><tr><th>交付物</th><th>包含動畫</th><th>說明與限制</th></tr></thead><tbody><tr><td><strong>GLB / glTF</strong></td><td>是（節點變換）</td><td>相機切換烘焙為一條專用相機軌跡；材質顏色/不透明度軌道與程序化動效預設<strong>不匯出</strong>，匯出預先檢查會列出。</td></tr><tr><td><strong>USDZ</strong></td><td>否</td><td>只包含靜態幾何與材質；AR Quick Look 的實機表現未在 iOS 上驗證。</td></tr><tr><td><strong>MP4 / WebM</strong></td><td>是（逐影格渲染）</td><td>上限 30 秒、1920×1080、60 fps；離屏渲染期間請保持頁面可見。Safari 等不支援 WebCodecs 的環境會自動改出 WebM。</td></tr><tr><td><strong>OBJ / STL</strong></td><td>否</td><td>靜態交換格式，遺失階層、燈光、相機與動畫；STL 不含材質。</td></tr></tbody></table></div>

<div class="callout"><p><strong>時間軸上的兩種「動」：</strong>關鍵影格是儲存在場景裡的動畫資料，可在分享頁與匯出的動畫格式中播放；動效預設（motion）只是編輯器/分享頁的執行時效果，不寫入 GLB。兩者同時存在時以關鍵影格為準，時間軸會用黃字提示衝突。</p></div>

<div class="callout warn"><p><strong>限制：</strong>時間軸只做關鍵影格級編輯，不提供 NLA、曲線編輯器與影片剪輯；關鍵影格優先於動效預設。GLB 中相機切換烘焙為專用相機軌跡（播放器不會切換「活動相機」），材質顏色/不透明度動畫與動效預設不寫入；USDZ 只包含靜態幾何與材質。影片匯出上限為 30 秒 / 1920×1080 / 60 fps。瀏覽器端 Draco 壓縮會回退為未壓縮，KTX2 貼圖壓縮暫未提供，詳見第 7 章。</p></div>

## 6 介面與速查

### 6.1 面板與版面配置

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>觸發方式</th><th>說明</th></tr></thead><tbody><tr><td><strong>收起 / 展開素材庫</strong></td><td>素材庫頭部左箭頭；收起後點畫布左側出現的展開箭頭</td><td>收起後畫布獲得更多寬度。</td></tr><tr><td><strong>切換素材庫頁籤</strong></td><td>幾何 / 素材 / 材質 / 場景</td><td>頁籤文字過長會截斷，滑過顯示完整名稱；四個頁籤共用同一個搜尋關鍵詞，切換頁籤不會自動清空。</td></tr><tr><td><strong>摺疊場景小節</strong></td><td>「環境」或「燈光」標題按鈕</td><td>標題右側顯示數量；摺疊狀態只影響列表顯示。</td></tr><tr><td><strong>收起右側停靠區</strong></td><td>畫布右邊緣的收起按鈕</td><td>同時收起階層與屬性，畫布變寬。</td></tr><tr><td><strong>單獨收起階層 / 屬性</strong></td><td>各面板頭部的箭頭</td><td>收起的欄變成 40 px 直條，點直條重新展開。</td></tr><tr><td><strong>調整階層寬度</strong></td><td>拖曳階層與屬性之間的分隔線</td><td>範圍 176–320 px，預設 200 px；雙擊分隔線恢復 200 px。</td></tr><tr><td><strong>開啟匯出對話框</strong></td><td>頂欄「匯出」</td><td>模態對話框；點遮罩、右上角 × 或「取消」關閉，Esc 不會關閉（只會清空目前選取）。</td></tr><tr><td><strong>快速鍵提示</strong></td><td>底欄右下角「?」</td><td>依命令登錄表產生完整快速鍵表，與命令搜尋、實際鍵位一致。</td></tr></tbody></table></div>

### 6.2 鍵盤快速鍵總表

程式碼使用 `event.metaKey || event.ctrlKey`，因此 Windows/Linux 的 Ctrl 與 macOS 的 ⌘ 都可用。單字母鍵按小寫 `event.key` 判斷，**Shift 或 CapsLock 產生大寫字母時不會觸發**。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>Windows / Linux</th><th>macOS</th><th>條件與備註</th></tr></thead><tbody><tr><td><strong>移動工具</strong></td><td>W</td><td>W</td><td>焦點不在輸入框/下拉/可編輯區域。</td></tr><tr><td><strong>旋轉工具</strong></td><td>E</td><td>E</td><td>同上。</td></tr><tr><td><strong>縮放工具</strong></td><td>R</td><td>R</td><td>同上。</td></tr><tr><td><strong>世界 / 區域座標</strong></td><td>Q</td><td>Q</td><td>說明面板未列出此鍵。</td></tr><tr><td><strong>對焦選取物件</strong></td><td>F</td><td>F</td><td>需要有選取物件。</td></tr><tr><td><strong>清空選擇</strong></td><td>Esc</td><td>Esc</td><td>輸入狀態下不觸發；貼圖選擇器開啟時也會清空選擇。</td></tr><tr><td><strong>刪除所選</strong></td><td>Delete / Backspace</td><td>Delete / Backspace</td><td>無確認；輸入狀態下不觸發。</td></tr><tr><td><strong>復原</strong></td><td>Ctrl + Z</td><td>⌘ + Z</td><td>在輸入框內也會復原<strong>場景</strong>，不是文字。</td></tr><tr><td><strong>重做</strong></td><td>Ctrl + Shift + Z</td><td>⌘ + Shift + Z</td><td>沒有實作 Ctrl + Y。</td></tr><tr><td><strong>儲存</strong></td><td>Ctrl + S</td><td>⌘ + S</td><td>輸入框、彈出視窗內也會觸發場景儲存。</td></tr><tr><td><strong>複製物件</strong></td><td>Ctrl + D</td><td>⌘ + D</td><td>複製主選取項及子樹；輸入框內也會觸發。</td></tr><tr><td><strong>群組</strong></td><td>Ctrl + G</td><td>⌘ + G</td><td>至少 2 個選擇；輸入狀態下不觸發。</td></tr><tr><td><strong>解散群組</strong></td><td>Ctrl + Shift + G</td><td>⌘ + Shift + G</td><td>主選取項須是未鎖定群組。</td></tr><tr><td><strong>複製到內部剪貼簿</strong></td><td>Ctrl + C</td><td>⌘ + C</td><td>有選擇且非輸入狀態；不寫入系統剪貼簿。</td></tr><tr><td><strong>貼上內部剪貼簿</strong></td><td>Ctrl + V</td><td>⌘ + V</td><td>非輸入狀態；剪貼簿無有效場景時不動作。</td></tr><tr><td><strong>動畫播放 / 暫停</strong></td><td>Space</td><td>Space</td><td>僅當場景已有動畫時生效，並自動展開時間軸；輸入狀態下不觸發。</td></tr><tr><td><strong>新增變換關鍵影格</strong></td><td>K</td><td>K</td><td>為選取物件在目前播放頭寫入位置、旋轉、縮放三條軌道；需要選取物件且非輸入狀態。</td></tr></tbody></table></div>

### 6.3 滑鼠操作速查

<div class="table-wrap"><table><thead><tr><th>滑鼠操作</th><th>位置</th><th>效果</th></tr></thead><tbody><tr><td>左鍵拖曳</td><td>畫布空白</td><td>環繞旋轉視角。</td></tr><tr><td>右鍵拖曳</td><td>畫布</td><td>平移視角。</td></tr><tr><td>Shift + 左鍵拖曳</td><td>畫布</td><td>臨時平移視角，鬆開後恢復旋轉。</td></tr><tr><td>滾輪 / 觸控板縱向</td><td>畫布</td><td>縮放視角。</td></tr><tr><td>觸控板橫向</td><td>畫布</td><td>沿相機右方向平移。</td></tr><tr><td>點擊模型</td><td>畫布</td><td>單選。</td></tr><tr><td>Ctrl/⌘ + 點擊模型</td><td>畫布</td><td>追加/取消選擇。</td></tr><tr><td>點擊空白 / 地面</td><td>畫布</td><td>清空選擇。</td></tr><tr><td>拖曳手柄軸 / 平面</td><td>選取物件的 gizmo</td><td>按目前工具移動/旋轉/縮放。</td></tr><tr><td>點擊節點列</td><td>階層</td><td>選取；配合 Ctrl/⌘、Shift 多選。</td></tr><tr><td>雙擊群組列</td><td>階層</td><td>摺疊/展開該群組。</td></tr><tr><td>拖曳節點列到群組列</td><td>階層</td><td>改上層（不能形成迴圈）。</td></tr><tr><td>拖曳幾何/素材/燈光卡片</td><td>左側素材庫 → 畫布</td><td>在藍環落點新增物件。</td></tr><tr><td>拖曳分隔線</td><td>階層與屬性之間</td><td>調整階層寬度 176–320 px。</td></tr><tr><td>雙擊分隔線</td><td>階層與屬性之間</td><td>恢復預設 200 px。</td></tr><tr><td>右鍵點擊</td><td>任意位置</td><td><strong>沒有自訂右鍵選單</strong>；只會出現瀏覽器原生選單。</td></tr></tbody></table></div>

### 6.4 沒有快速鍵的操作

<div class="grid-2"><div class="card"><h4>只能點按鈕 / 選單</h4><ul><li>對齊到作用中物件、依間隙等距（可在命令搜尋中執行）</li><li>步驟歷史面板、面板寬度與偏好持久化</li><li>對齊（左/右/底/頂/後/前）與水平/垂直等距</li><li>世界/區域座標按鈕、樞軸與座標系選單</li><li>新增群組、階層上移/下移、摺疊/展開群組</li><li>版本歷史、存為素材、發佈</li><li>匯出 GLB / glTF / OBJ / STL / USDZ / PNG / JSON、匯出影片、匯出預設集與預先檢查、Draco 勾選</li><li>時間軸開關、關鍵影格新增刪除、相機切換</li><li>套用環境預設、設為活動相機</li><li>面板收起/展開、分隔線調整</li><li>素材庫搜尋、頁籤切換、匯入模型</li></ul></div><div class="card"><h4>滑鼠專屬 / 快速鍵未涵蓋</h4><ul><li>階層 Shift 區間選擇（畫布已支援框選/套索）</li><li>拖曳改上層、拖曳新增素材</li><li>右鍵選單（完全未實作）</li><li>匯入模型（支援 GLB/glTF/OBJ/STL/FBX）；匯入場景 JSON（Web 端無入口，桌面端可開啟 .snap3d）</li><li>常規「另存新檔」（僅衝突時可另存副本）</li><li>相機新增/複製/刪除（在檢視工具列相機選單或階層頭部）</li><li>進階燈光參數（色溫 / IES / 面光 / 燈光連結）</li><li>曲線編輯、雕刻、UV 接縫/重拓撲、NLA 與曲線編輯器、影片剪輯</li></ul></div></div>

## 7 已知限制

本章依主題彙整目前版本的邊界。若介面表現與本章不一致，以匯出預先檢查與底欄「?」快速鍵表為準。

### 7.1 建模與網格

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>項目</th><th>目前表現</th><th>建議做法</th></tr></thead><tbody><tr><td><strong>編輯模式範圍</strong></td><td>僅支援單一物件、最多 20,000 三角面；達到上限後增面操作被拒絕。</td><td>超高面數模型先在外部減面；需要同時編輯多個物件時逐個處理。</td></tr><tr><td><strong>細分與拓撲工具</strong></td><td>Subdivision 為簡單細分加平滑，不是 Catmull-Clark；邊環/環切為近似實作；不提供雕刻、UV 接縫、重拓撲、頂點組與形態鍵。</td><td>複雜曲面與角色拓撲建議在外部建模軟體完成後再匯入。</td></tr><tr><td><strong>布林與倒角</strong></td><td>布林與倒角即時求值，複雜模型會有短暫卡頓；倒角只支援盒子的受控凸邊，布林開孔邊緣暫不支援倒角。</td><td>把布林放在修改器堆疊靠前位置，倒角只用於盒子；需要開孔邊緣圓角時先在外部處理。</td></tr></tbody></table></div>

### 7.2 渲染與視口

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>項目</th><th>目前表現</th><th>建議做法</th></tr></thead><tbody><tr><td><strong>即時近似效果</strong></td><td>SSAO、GI-lite 與泛光為即時近似，不做路徑追蹤；品質檔只影響視口，不改變場景資料。</td><td>需要最終出圖時使用匯出的 GLB 或 MP4，依目標平台再校色。</td></tr><tr><td><strong>暫未提供的視口能力</strong></td><td>四視圖、三平面烘焙與遮蔽剔除尚未提供；KTX2 貼圖壓縮未實作。</td><td>使用單視圖與盒式/三平面投影觀察；貼圖按 PNG/JPEG/WebP 匯出，控制解析度與數量。</td></tr><tr><td><strong>實機影格率</strong></td><td>桌面端 WebView2 / WKWebView 與行動端尚未驗證；無 GPU 的軟體渲染環境不能代表真實影格率。</td><td>在目標裝置上開啟「效能面板」複測，必要時降低品質檔或減少陰影燈。</td></tr></tbody></table></div>

### 7.3 動畫與時間軸

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>項目</th><th>目前表現</th><th>建議做法</th></tr></thead><tbody><tr><td><strong>編輯能力</strong></td><td>只做關鍵影格級編輯，不提供 NLA、曲線編輯器、影片剪輯與批次關鍵影格操作；相機切換為瞬時切換，沒有過場。</td><td>需要複雜運鏡時拆成多個相機切換；需要漸變過場時用 MP4 在外部剪輯。</td></tr><tr><td><strong>數量上限</strong></td><td>場景最多 200 條軌道、每條 500 個關鍵影格、全場景 20,000 個關鍵影格、100 個相機切換，時長 0.1–600 秒。</td><td>盡量用一條軌道驅動一個屬性；超限時拆分場景或降低取樣密度。</td></tr><tr><td><strong>匯出範圍</strong></td><td>GLB/glTF 只寫入節點變換動畫；材質顏色/不透明度動畫與動效預設不寫入。相機切換在 GLB 中烘焙為專用相機軌跡，播放器不會切換「活動相機」。</td><td>需要材質動畫時改用 MP4 交付；需要在播放器中切換相機時，在應用層依軌跡驅動。</td></tr></tbody></table></div>

### 7.4 匯入與匯出

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>項目</th><th>目前表現</th><th>建議做法</th></tr></thead><tbody><tr><td><strong>Draco 網格壓縮</strong></td><td>瀏覽器匯出不可用：編碼器只有伺服器版本，勾選後會回退為未壓縮 GLB 並在提示中說明。</td><td>需要小體積時先減少面數與貼圖尺寸；Draco 結果可在伺服器管線產生。</td></tr><tr><td><strong>KTX2 貼圖壓縮</strong></td><td>未實作，介面不提供開關。</td><td>貼圖按原始格式匯出，控制解析度與數量。</td></tr><tr><td><strong>USDZ 與 iOS AR</strong></td><td>只包含靜態幾何與材質；iOS AR Quick Look 實機未驗證。</td><td>用 iPhone/iPad 的「檔案」或 Safari 開啟 USDZ，檢查比例、朝向與材質。</td></tr><tr><td><strong>FBX 匯入</strong></td><td>支援 ASCII 與二進位，但動畫、骨骼與蒙皮不匯入；FBX 不會進入素材庫，只存在於目前場景；單一檔案最多 25 MB、20,000 三角面。</td><td>需要重用 FBX 時重新匯入；需要動畫時轉為關鍵影格或改用 GLB。</td></tr><tr><td><strong>影片匯出</strong></td><td>上限 30 秒 / 1920×1080 / 60 fps；不支援 WebCodecs 的瀏覽器輸出 WebM。</td><td>長影片分段匯出後在外部拼接；匯出期間保持頁面可見。</td></tr><tr><td><strong>OBJ / STL</strong></td><td>OBJ 遺失階層、燈光、相機；STL 只保留三角面且不含材質。</td><td>需要完整結構時使用 GLB/glTF。</td></tr></tbody></table></div>

### 7.5 協作與發佈

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>項目</th><th>目前表現</th><th>建議做法</th></tr></thead><tbody><tr><td><strong>發佈頁播放</strong></td><td>發佈與分享連結需要寫入雲端資料庫；目前版本未完成發佈→分享頁播放的端到端驗證。</td><td>對外發佈前先在可寫入環境發佈一次，用分享連結確認動畫、相機切換與封面正常。</td></tr><tr><td><strong>分享連結</strong></td><td>每個專案最多 5 個有效連結；撤銷後已開啟的頁面是否立即失效取決於展示端。</td><td>失效連結請同時取消發佈專案；重要場合使用最新連結。</td></tr><tr><td><strong>素材審核</strong></td><td>「存為素材」提交後需管理員審核，待審素材不會出現在公共素材庫。</td><td>提交前在「我的素材」確認狀態與駁回理由。</td></tr></tbody></table></div>

### 7.6 裝置與瀏覽器

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>項目</th><th>目前表現</th><th>建議做法</th></tr></thead><tbody><tr><td><strong>桌面用戶端</strong></td><td>WebView2（Windows）與 WKWebView（macOS）尚未驗證，快速鍵與檔案儲存行為可能不同。</td><td>遇到差異時先用 Chrome / Edge / Safari 瀏覽器版對照。</td></tr><tr><td><strong>影片編碼</strong></td><td>支援 WebCodecs 的瀏覽器輸出 MP4，其餘輸出 WebM；兩者在部分播放器上的相容性不同。</td><td>對外交付優先 MP4；WebM 可用支援 VP8/VP9 的播放器開啟。</td></tr></tbody></table></div>

<div class="callout"><p>本章隨版本更新；若介面表現與手冊不一致，以<strong>匯出預先檢查</strong>與底欄「?」快速鍵表為準，並回饋給維護者。</p></div>
