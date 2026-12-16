## 1 入门

### 1.1 快速上手

<ol class="steps"><li>左键拖拽旋转视角，右键拖拽平移，滚轮缩放；Shift + 左键拖拽也可临时平移。</li><li>从左侧「素材库」点击或拖拽几何体/素材到画布；灯光在「场景」页签里添加。</li><li>点选对象后，用 W / E / R 切换移动、旋转、缩放，或在视图工具栏点对应图标。</li><li>右侧「属性」面板精确调整位置、旋转、缩放、几何参数与材质；右侧「层级」管理父子关系与显示/锁定。</li><li>云端项目每 10 秒自动保存一次，也可以 Ctrl / ⌘ + S 手动保存。</li></ol>

<div class="callout"><p><strong>先记住三件事：</strong>单字母工具键只在<strong>非输入状态</strong>生效；画布上的 Shift + 左键是<strong>平移视角</strong>，不是框选；本项目<strong>没有右键菜单</strong>。</p></div>

### 1.2 界面总览

<figure class="diagram is-wide"><svg viewBox="0 0 920 620" role="img" aria-labelledby="layout-diagram-title layout-diagram-desc"><title id="layout-diagram-title">Snap3D 编辑器界面布局示意</title><desc id="layout-diagram-desc">顶部为项目与操作栏，左侧为素材库，中间为 3D 画布与视图工具栏，右侧为层级和属性停靠区，底部为状态栏。</desc><rect x="8" y="8" width="904" height="604" rx="12" fill="currentColor" fill-opacity=".02" stroke="currentColor" stroke-opacity=".38"></rect><rect x="8" y="8" width="904" height="68" fill="currentColor" fill-opacity=".03"></rect><rect x="8" y="556" width="904" height="56" fill="currentColor" fill-opacity=".03"></rect><rect x="8" y="76" width="162" height="480" fill="currentColor" fill-opacity=".025"></rect><rect x="570" y="76" width="342" height="480" fill="currentColor" fill-opacity=".025"></rect><path d="M8 76 H912 M8 556 H912 M170 76 V556 M570 76 V556 M716 76 V556" stroke="currentColor" stroke-opacity=".32" fill="none"></path><path d="M170 110 H570 M570 110 H716 M720 110 H908" stroke="currentColor" stroke-opacity=".14" fill="none"></path><g fill="none" stroke="currentColor" stroke-opacity=".35"><rect x="44" y="24" width="126" height="36" rx="6"></rect><rect x="404" y="24" width="112" height="36" rx="18" fill="currentColor" fill-opacity=".05"></rect><rect x="698" y="24" width="68" height="36" rx="6" fill="currentColor" fill-opacity=".035"></rect><rect x="776" y="24" width="42" height="36" rx="6" fill="currentColor" fill-opacity=".035"></rect><rect x="828" y="24" width="44" height="36" rx="6" fill="currentColor" fill-opacity=".035"></rect><circle cx="892" cy="42" r="13" fill="currentColor" fill-opacity=".08"></circle></g><circle cx="26" cy="42" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><circle cx="435" cy="42" r="4" fill="currentColor" opacity=".55"></circle><g fill="currentColor" font-size="12"><text x="26" y="47" text-anchor="middle" font-weight="600">1</text><text x="56" y="47">项目名</text><text x="182" y="47" opacity=".82">← 返回</text><text x="447" y="47" opacity=".82">已保存</text><text x="705" y="47" opacity=".88">版本历史</text><text x="783" y="47" opacity=".88">保存</text><text x="835" y="47" opacity=".88">导出</text><text x="892" y="47" text-anchor="middle" font-weight="600">W</text></g><circle cx="24" cy="94" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="24" y="99" text-anchor="middle" font-weight="600">2</text><text x="42" y="100" font-weight="600">素材库</text><text x="158" y="100" text-anchor="middle" opacity=".55">‹</text><text x="33" y="133" text-anchor="middle" opacity=".72">几何</text><text x="71" y="133" text-anchor="middle" opacity=".72">素材</text><text x="109" y="133" text-anchor="middle" font-weight="600">材质</text><text x="147" y="133" text-anchor="middle" opacity=".72">场景</text><text x="24" y="171" opacity=".55">搜索</text><text x="50" y="212">胡桃木</text><text x="50" y="252">橡木</text><text x="50" y="292">大理石</text><text x="50" y="332">黑色塑料</text></g><g fill="none" stroke="currentColor"><rect x="14" y="112" width="152" height="30" rx="5" stroke-opacity=".25"></rect><path d="M52 112 V142 M90 112 V142 M128 112 V142" stroke-opacity=".14"></path><rect x="90" y="112" width="38" height="30" fill="currentColor" fill-opacity=".08" stroke="none"></rect><rect x="14" y="150" width="152" height="32" rx="5" stroke-opacity=".22" fill="currentColor" fill-opacity=".025"></rect><g stroke-opacity=".16" fill="currentColor" fill-opacity=".025"><rect x="14" y="190" width="152" height="34" rx="4"></rect><rect x="14" y="230" width="152" height="34" rx="4"></rect><rect x="14" y="270" width="152" height="34" rx="4"></rect><rect x="14" y="310" width="152" height="34" rx="4"></rect></g><g stroke-opacity=".2" fill="currentColor" fill-opacity=".06"><rect x="20" y="196" width="22" height="22" rx="3"></rect><rect x="20" y="236" width="22" height="22" rx="3"></rect><rect x="20" y="276" width="22" height="22" rx="3"></rect><rect x="20" y="316" width="22" height="22" rx="3"></rect></g></g><rect x="182" y="88" width="229" height="40" rx="8" fill="currentColor" fill-opacity=".06" stroke="currentColor" stroke-opacity=".28"></rect><g stroke="currentColor" stroke-opacity=".18"><path d="M230 96 V120 M276 96 V120 M322 96 V120"></path></g><g fill="currentColor" font-size="12" opacity=".88"><text x="192" y="114">变换</text><text x="240" y="114">坐标</text><text x="284" y="114">聚焦</text><text x="331" y="114">对齐/分布</text></g><g stroke="currentColor" stroke-opacity=".07"><path d="M200 270 H550 M200 350 H550 M200 430 H550"></path><path d="M260 240 V510 M340 240 V510 M420 240 V510 M500 240 V510"></path></g><circle cx="188" cy="156" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="188" y="161" text-anchor="middle" font-weight="600">3</text><text x="206" y="161" font-weight="600">3D 画布</text><text x="206" y="186" opacity=".58">视图导航 / 点选 / 拖放</text><text x="206" y="210" opacity=".58">选中后显示变换手柄</text></g><rect x="546" y="146" width="18" height="30" rx="4" fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-opacity=".25"></rect><text x="555" y="166" text-anchor="middle" font-size="12" fill="currentColor" opacity=".55">›</text><circle cx="585" cy="94" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="585" y="99" text-anchor="middle" font-weight="600">4</text><text x="600" y="100" font-weight="600">层级</text><text x="730" y="100" font-weight="600">属性</text><text x="582" y="134" opacity=".8">环境 · 晴日</text><text x="582" y="166" opacity=".95">组 · 新建组</text><text x="594" y="198" opacity=".72">网格 · 桌面</text><text x="582" y="230" opacity=".72">相机 · 主相机</text><text x="582" y="262" opacity=".45">更多节点…</text><text x="736" y="142" font-weight="600">变换</text><text x="888" y="138" text-anchor="middle" opacity=".55">⌄</text><text x="736" y="178" opacity=".65">位置</text><text x="736" y="210" opacity=".65">旋转</text><text x="736" y="250" font-weight="600">几何参数</text><text x="888" y="250" text-anchor="middle" opacity=".55">›</text><text x="736" y="290" font-weight="600">材质</text><text x="888" y="290" text-anchor="middle" opacity=".55">›</text></g><g fill="none" stroke="currentColor"><rect x="574" y="148" width="138" height="28" rx="4" stroke="none" fill="currentColor" fill-opacity=".055"></rect><rect x="726" y="122" width="178" height="30" rx="4" stroke-opacity=".2" fill="currentColor" fill-opacity=".04"></rect><rect x="726" y="230" width="178" height="30" rx="4" stroke-opacity=".2" fill="currentColor" fill-opacity=".04"></rect><rect x="726" y="270" width="178" height="30" rx="4" stroke-opacity=".2" fill="currentColor" fill-opacity=".04"></rect><g stroke-opacity=".22" fill="currentColor" fill-opacity=".025"><rect x="790" y="160" width="34" height="26" rx="3"></rect><rect x="828" y="160" width="34" height="26" rx="3"></rect><rect x="866" y="160" width="34" height="26" rx="3"></rect><rect x="790" y="192" width="34" height="26" rx="3"></rect><rect x="828" y="192" width="34" height="26" rx="3"></rect><rect x="866" y="192" width="34" height="26" rx="3"></rect></g></g><g fill="currentColor" font-size="12" text-anchor="middle" opacity=".62"><text x="807" y="178">X</text><text x="845" y="178">Y</text><text x="883" y="178">Z</text><text x="807" y="210">X°</text><text x="845" y="210">Y°</text><text x="883" y="210">Z°</text></g><circle cx="25" cy="583" r="10" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".35"></circle><g fill="currentColor" font-size="12"><text x="25" y="588" text-anchor="middle" font-weight="600">5</text><text x="42" y="589" opacity=".72">当前用户</text><text x="460" y="589" text-anchor="middle" opacity=".55">© 2026-现在 @ whoitao</text><text x="904" y="589" text-anchor="end" opacity=".72">对象数 / 三角面数 · rev 8 · ?</text></g></svg><figcaption>登录后的云端项目布局（宽屏比例）。左栏只有素材库；「层级 + 属性」在右侧停靠区，中间是可拖动的分隔条。</figcaption></figure>

<p class="area-legend-title">区域说明</p>

<ul class="area-legend"><li><span class="area-no">1</span><span><strong>顶栏</strong>：项目名与返回在左，保存状态居中，版本历史、保存、导出和账户在右。</span></li><li><span class="area-no">2</span><span><strong>素材库</strong>：页面左侧单栏，四个页签（几何 / 素材 / 材质 / 场景）、统一搜索框和列表。</span></li><li><span class="area-no">3</span><span><strong>画布</strong>：中间主区域；顶部浮着视图工具栏，右侧有收起停靠区的按钮。</span></li><li><span class="area-no">4</span><span><strong>右侧停靠区</strong>：左列层级、右列属性，中间有可拖动分隔条；两栏可分别收起。</span></li><li><span class="area-no">5</span><span><strong>底栏</strong>：左侧当前用户，中间版权，右侧对象数 / 三角面数、rev 和快捷键帮助。</span></li></ul>

<div class="table-wrap"><table class="area-table"><thead><tr><th>区域</th><th>位置</th><th>主要内容</th></tr></thead><tbody><tr><td><strong>顶栏</strong></td><td>页面顶部</td><td>项目名输入框与返回链接在左；保存状态<strong>居中</strong>；右侧依次是撤销/重做、版本历史、保存、导出和账户头像。</td></tr><tr><td><strong>素材库</strong></td><td>左侧</td><td>单栏面板，默认停在<strong>材质</strong>页签；四个页签为<strong>几何</strong>、<strong>素材</strong>、<strong>材质</strong>、<strong>场景</strong>（环境 + 灯光）。四个页签共用同一个搜索框；支持点击或拖拽添加。</td></tr><tr><td><strong>3D 画布</strong></td><td>中央</td><td>视图导航、点选、拖放落点、单选/多选变换手柄；可见画布右上、紧邻右侧停靠区的位置有收起按钮。</td></tr><tr><td><strong>视图工具栏</strong></td><td>画布顶部</td><td>移动/旋转/缩放、世界/局部坐标、聚焦所选、曲线管工具、相机菜单、胶片按钮（时间轴），以及 Top/Front/Right/Iso 视图、Fit All/Fit Selection、画中画、视角书签和对齐、分布按钮。</td></tr><tr><td><strong>右侧停靠区</strong></td><td>右侧</td><td>「层级」在左、「属性」在右，中间可拖拽分隔条；两栏都能单独收起。</td></tr><tr><td><strong>底栏</strong></td><td>页面底部</td><td>左侧当前用户，中间版权 © 2026-现在 @ whoitao，右侧对象数 / 三角面数、项目 rev 和 <strong>?</strong> 快捷键提示。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>访客模式</strong>：顶栏显示「访客模式 · 本地保存」；主操作只剩「登录并保存」和「导出」，没有版本历史、贴图上传与「存为素材」。作品先保存在当前浏览器。</p></div>

## 2 视图与选择

### 2.1 视图导航

视图导航由画布的 `OrbitControls` 提供，环绕当前观察目标旋转、平移和缩放。导航只改变视角，不改变对象变换。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>作用</th><th>条件 / 限制</th></tr></thead><tbody><tr><td><strong>环绕旋转</strong></td><td>在画布空白处按住<strong>鼠标左键</strong>拖拽</td><td>绕观察目标旋转视角</td><td>俯仰角被限制在水平面以上，不能钻到地面下方看。</td></tr><tr><td><strong>平移视角</strong></td><td><strong>鼠标右键</strong>拖拽；或按住 Shift 再用左键拖拽</td><td>沿屏幕平面移动相机与观察目标</td><td>Shift 临时生效，松开后左键恢复旋转。</td></tr><tr><td><strong>缩放</strong></td><td>鼠标滚轮 / 触控板纵向滚动</td><td>拉近或推远视角</td><td>带阻尼，滚动停止后逐渐稳定。</td></tr><tr><td><strong>触控板横向平移</strong></td><td>双指横向滑动（横向位移大于纵向）</td><td>沿相机右方向平移</td><td>纵向滚动仍用于缩放。</td></tr><tr><td><strong>聚焦所选</strong></td><td>按 F，或点视图工具栏的「聚焦所选」准星按钮</td><td>把观察目标移到所选对象包围盒中心，并按包围盒尺寸调整距离</td><td>只在有选中对象时有效；对组按整体包围盒计算。</td></tr><tr><td><strong>使用活动相机视角</strong></td><td>在属性面板选中相机节点，点「相机」按钮</td><td>把该相机设为活动相机，按它的 FOV、位置和观察目标切换视角</td><td>按钮文案只写「相机」，不容易看出这是「设为活动相机」。</td></tr><tr><td><strong>视角写回活动相机</strong></td><td>旋转/平移/缩放结束（<code>onEnd</code>）时自动执行</td><td>把当前相机位置、朝向、观察目标写进活动相机节点</td><td>场景中存在活动相机节点时生效；此写入不进入撤销历史，但会把项目标记为有未保存修改。</td></tr></tbody></table></div>

<div class="callout"><p><strong>拖放预览：</strong>从素材库拖拽对象进入画布时，落点会显示一个蓝色圆环。落点先取模型表面（带 <code>snapSurface</code> 的网格），没有命中再投到地面；落点都会按「位置步长」取整，且高度不低于 0。</p></div>

### 2.2 选择对象

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>结果 / 说明</th></tr></thead><tbody><tr><td><strong>选中单个对象</strong></td><td>在画布上单击模型，或单击层级里的节点行</td><td>替换当前选择；选中模型显示蓝色描边/轮廓。</td></tr><tr><td><strong>画布追加 / 取消选择</strong></td><td>按住 Ctrl（Windows/Linux）或 ⌘（macOS）单击模型</td><td>把该对象加入选择，或从选择中移除；macOS 上优先用 ⌘，Ctrl + 单击可能被系统当作辅助点击。</td></tr><tr><td><strong>层级追加 / 取消选择</strong></td><td>按住 Ctrl / ⌘ 单击层级行</td><td>切换该节点的选中状态。</td></tr><tr><td><strong>层级区间选择</strong></td><td>按住 Shift 单击层级行</td><td>从上次锚点到当前行，选中之间<strong>当前可见</strong>的整段节点；折叠组内的隐藏行不参与。</td></tr><tr><td><strong>层级键盘选择</strong></td><td>聚焦层级行后按 Enter 或 Space</td><td>与鼠标规则一致：普通选中、Ctrl/⌘ 切换、Shift 区间。</td></tr><tr><td><strong>选中环境</strong></td><td>单击层级顶部的「环境」行，或聚焦后按 Enter / Space</td><td>属性面板切换到环境表单，可编辑背景、曝光、色调映射。</td></tr><tr><td><strong>清空选择</strong></td><td>按 Esc；或单击画布空白处 / 地面</td><td>取消全部选择；层级与属性面板回到空状态。</td></tr><tr><td><strong>多选编辑</strong></td><td>已有 2 个及以上对象被选中</td><td>属性面板显示「已选择 N 个对象」，修改名称、可见、锁定、变换、材质等会应用到全部选中对象；混合值显示「多个值」。</td></tr><tr><td><strong>框选 / 套索</strong></td><td>按 B 后在画布拖拽矩形；按 Shift + B 切换套索</td><td>拖拽框内的对象进入选择；拖动中按住 Ctrl 追加、Alt 减去。关闭 X-Ray 时跳过被遮挡对象。</td></tr><tr><td><strong>选择过滤</strong></td><td>工具栏选择过滤菜单</td><td>按类型（网格 / 组 / 灯光 / 相机）过滤可选对象，并可跳过锁定或隐藏对象；框选、全选、反选都遵循同一规则。</td></tr><tr><td><strong>X-Ray 穿透选择</strong></td><td>按 Z，或工具栏 X-Ray 按钮</td><td>开启后点选/框选忽略遮挡，可以选中被挡住的对象；状态保存在本机偏好。</td></tr><tr><td><strong>孤立</strong></td><td>按 /</td><td>只显示并选中选中的节点及其后代，再按一次退出；孤立不写入场景。</td></tr><tr><td><strong>全选 / 取消选择 / 反选</strong></td><td>A / Alt + A / Ctrl / ⌘ + I</td><td>在全场景范围内按当前选择过滤执行；孤立状态下只在孤立集合内生效。</td></tr><tr><td><strong>测量</strong></td><td>按 M 后在两点间单击</td><td>显示地面距离（米/厘米），Esc 退出并清除；测量结果不写入场景。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>画布上的 Shift + 左键是平移视角</strong>，不是框选；框选请用 B，区间选择请到层级面板用 Shift 单击。层级拖拽排序/改父级不会检查对象锁定。</p></div>

## 3 对象编辑

### 3.1 变换对象

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>作用 / 说明</th></tr></thead><tbody><tr><td><strong>移动工具</strong></td><td>W，或点工具栏移动图标</td><td>显示三轴移动手柄；拖拽轴或平面手柄改变位置。</td></tr><tr><td><strong>旋转工具</strong></td><td>E，或点工具栏旋转图标</td><td>显示三轴旋转环；拖拽旋转。</td></tr><tr><td><strong>缩放工具</strong></td><td>R，或点工具栏缩放图标</td><td>显示三轴缩放柄；缩放值最低到 0.001。</td></tr><tr><td><strong>世界 / 局部坐标</strong></td><td>按 Q，或点工具栏地球图标</td><td>切换手柄使用世界坐标或对象局部坐标；按钮高亮表示局部坐标。</td></tr><tr><td><strong>手柄拖动撤销</strong></td><td>拖拽开始到松手</td><td>一次拖动合并为一条撤销记录；“拖动中”的场景每帧更新。</td></tr><tr><td><strong>属性精确变换</strong></td><td>属性面板「变换」：位置 (m)、旋转 (°)、缩放</td><td>数字输入框；旋转以角度显示，内部转四元数。聚焦后修改，失焦时合并为一条撤销记录。</td></tr><tr><td><strong>多选变换</strong></td><td>选中 2 个及以上未锁定对象</td><td>在整体包围盒中心出现一个手柄；只驱动最上层的未锁定节点，子节点跟随祖先，不会重复移动。</td></tr><tr><td><strong>锁定对象</strong></td><td>属性面板头部锁图标，或多选时「锁定」三态勾选</td><td>锁定的对象<strong>不显示</strong>画布手柄，也不参与对齐/分布/多选手柄计算；锁定组会同步锁定全部后代。</td></tr><tr><td><strong>模态变换</strong></td><td>按 G / R / S，再按 X / Y / Z 约束轴（Shift + 轴为排除该轴）</td><td>移动鼠标实时变换，输入数字后 Enter 确认、Esc 取消；一次模态操作合并为一条撤销记录。</td></tr><tr><td><strong>吸附步长</strong></td><td>属性面板「吸附」块</td><td>默认开启；位置 0.01 m、旋转 15°、缩放 0.1，可按需修改。手柄拖动与模态变换都按步长取整，关闭后自由拖动。</td></tr><tr><td><strong>枢轴与坐标系</strong></td><td>视图工具栏枢轴菜单、坐标系菜单</td><td>枢轴支持中位点 / 各自中心 / 3D 光标 / 活动对象；坐标系支持世界 / 局部 / 法线 / 视图。设置只影响手柄计算，不写入场景。</td></tr><tr><td><strong>3D 光标与比例编辑</strong></td><td>枢轴菜单里的「3D 光标」与比例编辑开关、半径</td><td>3D 光标作为枢轴或对齐参考，可一键重置；比例编辑按球体半径对邻近顶点平滑衰减。</td></tr><tr><td><strong>重复上次 / 调整上次</strong></td><td>Shift + R / F9</td><td>Shift + R 原样重复上一次变换；F9 打开「调整上次」，修改数值后重新应用，不会叠加。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>锁定的实际范围比提示更窄。</strong>提示写着「对象已锁定，解锁后可编辑」，但属性面板的数字输入、名称、材质、删除按钮以及层级拖拽目前都不会被锁拦截；Delete 也会删除锁定对象。使用前请留意。</p></div>

### 3.2 对齐、分布与成组

这三组操作都在**视图工具栏右侧**。对齐和分布只统计**最上层、未锁定**的选中节点：父子同时选中时只把父级算作一项，子节点跟随父级移动。它们只改节点位置，不改旋转和缩放。

下文把「选择范围」定义为这些可参与项的世界包围盒并集；对齐以这个范围的边缘为基准。

#### 3.2.1 对齐

把各项的一条边排到选择范围的同侧。左/右沿 X 轴，底/顶沿 Y 轴，后/前沿 Z 轴；只移动目标轴坐标，其余坐标不变。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>按钮 / 快捷键</th><th>需要选中</th><th>效果</th></tr></thead><tbody><tr><td><strong>左对齐</strong><br><span class="tag">X 轴最小边</span></td><td>视图工具栏「左对齐」按钮；无快捷键</td><td>≥ 2 个可参与项</td><td>把各项左边缘（最小 X）对齐到选择范围左边。</td></tr><tr><td><strong>右对齐</strong><br><span class="tag">X 轴最大边</span></td><td>视图工具栏「右对齐」按钮；无快捷键</td><td>≥ 2 个可参与项</td><td>把各项右边缘（最大 X）对齐到选择范围右边。</td></tr><tr><td><strong>底对齐</strong><br><span class="tag">Y 轴最小边</span></td><td>视图工具栏「底对齐」按钮；无快捷键</td><td>≥ 2 个可参与项</td><td>把各项底边（最小 Y）对齐到选择范围底边。</td></tr><tr><td><strong>顶对齐</strong><br><span class="tag">Y 轴最大边</span></td><td>视图工具栏「顶对齐」按钮；无快捷键</td><td>≥ 2 个可参与项</td><td>把各项顶边（最大 Y）对齐到选择范围顶边。</td></tr><tr><td><strong>后对齐</strong><br><span class="tag">Z 轴最小边</span></td><td>视图工具栏「后对齐」按钮；无快捷键</td><td>≥ 2 个可参与项</td><td>把各项后侧（最小 Z）对齐到选择范围后侧。</td></tr><tr><td><strong>前对齐</strong><br><span class="tag">Z 轴最大边</span></td><td>视图工具栏「前对齐」按钮；无快捷键</td><td>≥ 2 个可参与项</td><td>把各项前侧（最大 Z）对齐到选择范围前侧。</td></tr></tbody></table></div>

<figure class="diagram"><svg viewBox="0 0 560 200" role="img" aria-labelledby="align-example-title"><title id="align-example-title">三个错落方块左对齐前后对比：左边缘齐平到选择范围左边</title><text x="16" y="24" font-size="13" fill="currentColor" opacity=".72">对齐前</text><rect x="58" y="50" width="148" height="126" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><text x="58" y="44" font-size="11" fill="currentColor" opacity=".62">选择范围</text><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="58" y="96" width="38" height="38" rx="4"></rect><rect x="104" y="138" width="38" height="38" rx="4"></rect><rect x="168" y="54" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="77" y="120">A</text><text x="123" y="162">B</text><text x="187" y="78">C</text></g><text x="258" y="100" font-size="12" fill="currentColor" text-anchor="middle" opacity=".7">左对齐</text><path d="M238 112 H276" stroke="currentColor" stroke-width="1.5" fill="none"></path><path d="M276 112 l-7 -4 v8 z" fill="currentColor"></path><text x="318" y="24" font-size="13" fill="currentColor" opacity=".72">对齐后</text><rect x="328" y="50" width="38" height="126" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><path d="M328 44 V190" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 3"></path><text x="334" y="44" font-size="11" fill="currentColor" opacity=".62">选择范围左边</text><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="328" y="96" width="38" height="38" rx="4"></rect><rect x="328" y="138" width="38" height="38" rx="4"></rect><rect x="328" y="54" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="347" y="120">A</text><text x="347" y="162">B</text><text x="347" y="78">C</text></g></svg><figcaption>左对齐把 A/B/C 的左边缘（最小 X）一起移到选择范围左边；Y 坐标、旋转和缩放不变。</figcaption></figure>

#### 3.2.2 分布

把 3 项以上沿 X 或 Y 轴排成等距。先按当前中心坐标排序，固定首尾项的中心，再把中间各项的中心均匀插入；首尾中心之间的间隔因此被等分。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>按钮 / 快捷键</th><th>需要选中</th><th>效果</th></tr></thead><tbody><tr><td><strong>水平等距</strong><br><span class="tag">X 轴</span></td><td>视图工具栏「水平等距」按钮；无快捷键</td><td>≥ 3 个可参与项</td><td>沿 X 轴固定首尾中心，把其余各项中心按等间距排开。</td></tr><tr><td><strong>垂直等距</strong><br><span class="tag">Y 轴</span></td><td>视图工具栏「垂直等距」按钮；无快捷键</td><td>≥ 3 个可参与项</td><td>沿 Y 轴固定首尾中心，把其余各项中心按等间距排开。</td></tr></tbody></table></div>

<figure class="diagram"><svg viewBox="0 0 560 170" role="img" aria-labelledby="distribute-example-title"><title id="distribute-example-title">三个方块水平等距前后对比：首尾中心固定，中间中心均匀插入</title><text x="16" y="24" font-size="13" fill="currentColor" opacity=".72">分布前</text><rect x="46" y="84" width="198" height="38" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><text x="46" y="76" font-size="11" fill="currentColor" opacity=".62">选择范围</text><g stroke="currentColor" stroke-opacity=".28" stroke-dasharray="3 3"><path d="M65 66 V138"></path><path d="M125 66 V138"></path><path d="M225 66 V138"></path></g><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="46" y="84" width="38" height="38" rx="4"></rect><rect x="106" y="84" width="38" height="38" rx="4"></rect><rect x="206" y="84" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="65" y="108">A</text><text x="125" y="108">B</text><text x="225" y="108">C</text></g><text x="46" y="154" font-size="11" fill="currentColor" opacity=".62">中心间距不等</text><text x="280" y="96" font-size="12" fill="currentColor" text-anchor="middle" opacity=".7">水平等距</text><path d="M248 108 H304" stroke="currentColor" stroke-width="1.5" fill="none"></path><path d="M304 108 l-7 -4 v8 z" fill="currentColor"></path><text x="318" y="24" font-size="13" fill="currentColor" opacity=".72">等距后</text><text x="318" y="58" font-size="11" fill="currentColor" opacity=".62">首尾中心固定</text><rect x="346" y="84" width="198" height="38" rx="6" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="5 4"></rect><g stroke="currentColor" stroke-opacity=".28" stroke-dasharray="3 3"><path d="M365 66 V138"></path><path d="M445 66 V138"></path><path d="M525 66 V138"></path></g><g fill="currentColor" fill-opacity=".05" stroke="currentColor" stroke-width="1.5"><rect x="346" y="84" width="38" height="38" rx="4"></rect><rect x="426" y="84" width="38" height="38" rx="4"></rect><rect x="506" y="84" width="38" height="38" rx="4"></rect></g><g font-size="13" fill="currentColor" text-anchor="middle" opacity=".8"><text x="365" y="108">A</text><text x="445" y="108">B</text><text x="525" y="108">C</text></g><text x="346" y="154" font-size="11" fill="currentColor" opacity=".62">三处中心间距相等</text></svg><figcaption>水平等距固定首尾 A/C 的中心，只移动中间 B；中间的虚线为中心位置。</figcaption></figure>

#### 3.2.3 成组 / 解组

成组把多个顶层对象收进新的父组；解组把组拆回上一级。两者都保留对象的世界位置，不改变画面摆放。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>入口 / 快捷键</th><th>需要选中</th><th>效果</th></tr></thead><tbody><tr><td><strong>成组</strong></td><td>
                  Ctrl / ⌘ + G</td><td>≥ 2 个选中项，且至少 2 个是最上层节点</td><td>新建「新建组」，把选中项收进组内并保留世界位置；完成后改选新组。</td></tr><tr><td><strong>解组</strong></td><td>
                  属性面板头部（选中的是组时）<br>Ctrl / ⌘ + Shift + G</td><td>主选中项是未锁定、含子节点的组</td><td>删除组节点，把子节点按世界位置挂到组原来的父级；完成后改选这些子节点。</td></tr></tbody></table></div>

<div class="callout"><p>对齐和分布没有快捷键，条件不足时按钮禁用；成组、解组的快捷键在输入框、文本域、下拉或可编辑区域聚焦时不触发。成组会统计全部选中项，不排除锁定项；对齐和分布会排除锁定项。</p>
<p>对齐菜单还提供「对齐到活动对象」与「按间隙等距」：前者以主选中项为基准，后者保持相邻项之间的固定间隙，也可以用命令搜索执行。</p></div>

### 3.3 层级面板

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>选中节点</strong></td><td>单击行；或聚焦行后 Enter / Space</td><td>选中单个对象；配合 Ctrl/⌘ 或 Shift 的规则见「选择对象」。</td></tr><tr><td><strong>折叠 / 展开组</strong></td><td>双击组行</td><td>只收起该组下的子节点；折叠后区间选择会跳过隐藏行。</td></tr><tr><td><strong>上移 / 下移</strong></td><td>行尾的向上/向下小箭头</td><td>在同一父级内交换兄弟顺序；相机节点不显示这两个按钮。</td></tr><tr><td><strong>拖拽改父级</strong></td><td>把节点行拖到某个<strong>组</strong>行上</td><td>通过 <code>canReparent</code> 检查，防止把组拖进自己的后代；相机不能拖动。</td></tr><tr><td><strong>新建组</strong></td><td>面板头部的文件夹加号按钮</td><td>选中组时创建子组；选中普通节点时创建它的同级组；没有选择时创建根组。</td></tr><tr><td><strong>修改父级</strong></td><td>属性面板「父级」下拉</td><td>只列出不会形成循环的组；选择「—」回到根层级。</td></tr><tr><td><strong>状态标记</strong></td><td>行内标签</td><td>「隐藏」表示不可见；锁图标表示锁定；「相机」徽标表示当前活动相机。</td></tr><tr><td><strong>环境行</strong></td><td>层级最上方固定行</td><td>不是场景节点；选中后属性面板显示环境表单。</td></tr></tbody></table></div>

### 3.4 新增、复制、删除与撤销

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>结果 / 条件</th></tr></thead><tbody><tr><td><strong>添加几何体</strong></td><td>「几何」页签单击形状，或拖拽到画布</td><td>单击默认落在原点，并按几何体高度抬到地面以上；拖拽落在蓝环位置。支持：立方体、三角墙、球体、圆柱、圆锥、圆环、平面、胶囊、圆角盒。</td></tr><tr><td><strong>添加素材</strong></td><td>「素材」页签单击或拖拽</td><td>单击落在原点；组合素材会展开成组或直接复用单一根节点。素材尺寸按项目类型单位换算为米。列表上方「我的素材」包含待审/已通过/已驳回状态与驳回理由。</td></tr><tr><td><strong>添加灯光</strong></td><td>「场景」页签 →「灯光」小节，单击或拖拽</td><td>单击默认落在 <code>[0, 2, 0]</code>；拖拽落在蓝环位置。</td></tr><tr><td><strong>复制对象</strong></td><td>Ctrl/⌘ + D，或属性面板头部复制图标</td><td>复制<strong>主选中项</strong>及其子树；材质也复制成独立快照；根节点名称按数字递增（如「桌子」→「桌子1」「桌子2」），位置在 X/Z 各偏移 0.1 m，并选中副本。</td></tr><tr><td><strong>删除所选</strong></td><td>按 Delete 或 Backspace</td><td>删除全部选中对象及其后代，<strong>没有确认框</strong>；可通过撤销恢复。</td></tr><tr><td><strong>删除单个对象</strong></td><td>属性面板头部垃圾桶图标</td><td>弹出确认框「删除后可通过撤销恢复，确认删除？」；确认后删除该节点及其后代。</td></tr><tr><td><strong>撤销 / 重做</strong></td><td>Ctrl/⌘ + Z；Ctrl/⌘ + Shift + Z；或顶栏撤销/重做按钮</td><td>最多保留 100 步，并按内存上限（约 64 MB、至少保留 8 步）自动丢弃最旧步骤；撤销会恢复当时的选中状态。手柄拖动、属性输入聚焦到失焦、成组/解组、关键帧增删移动等各自合并为一条；「步骤历史」面板可查看并跳转到某一步。</td></tr><tr><td><strong>复制选中到内部剪贴板</strong></td><td>Ctrl/⌘ + C</td><td>把最上层选中项及其子树序列化，写入浏览器 <code>localStorage</code>；不是系统剪贴板，只在同一浏览器同一站点内可用。</td></tr><tr><td><strong>粘贴</strong></td><td>Ctrl/⌘ + V</td><td>为节点和材质生成新 ID，根节点 X/Z 各偏移 0.1 m 并插入根层级；粘贴后选中新根节点。</td></tr></tbody></table></div>

<div class="callout warn"><p>Delete/Backspace 属于全局快捷键：只要当前焦点不在输入框、文本域、下拉或可编辑区域，就会直接删除选中对象，即使正在弹窗中操作也可能命中背后的选择。</p></div>

### 3.5 几何参数

只有网格对象（mesh）会显示「几何参数」块；组、灯光、相机没有几何参数。

<div class="table-wrap"><table><thead><tr><th>控件</th><th>说明</th></tr></thead><tbody><tr><td><strong>形状参数</strong></td><td>按形状提供宽、高、深、半径、顶部/底部半径、管径、长度、分段等。数值步长、最小值、最大值与是否取整由形状定义决定。</td></tr><tr><td><strong>三角墙顶角 (°)</strong></td><td>仅三角墙。由当前宽/高推导显示；修改顶角会反算高度，范围 5°–175°。</td></tr><tr><td><strong>纹理角度 (°)</strong></td><td>仅三角墙。控制该形状 UV 的旋转，范围 -180°–180°，与变换里的材质贴图旋转不是同一项。</td></tr><tr><td><strong>撤销粒度</strong></td><td>数字输入聚焦后连续修改，失焦时合并为一条撤销记录。</td></tr></tbody></table></div>

<div class="callout"><p>参数化几何只提供形状参数；顶点/边/面级的自由建模需要先<strong>转换为可编辑网格</strong>（见 3.7），布尔、倒角与 UV 投影在 3.6，模型导入在 5.1.4。仍然<strong>没有</strong>雕刻、UV 缝合/重拓扑与独立 UV 编辑器；贴图的平铺、偏移、旋转在材质通道级别完成。</p></div>

### 3.6 硬表面：布尔、倒角、UV 与材质槽

<ol class="steps"><li>选中目标网格，按住 Ctrl / ⌘ 再选另一个网格作为操作数。</li><li>在属性面板「修改器」点「添加布尔」，选择差集、并集或交集；操作数会自动隐藏。</li><li>点「添加倒角」设置尺寸、分段与角度阈值。倒角只对盒子生效；布尔结果或自由网格会保留原边并提示。</li><li>在「材质」选择盒式/三平面投影并调整投影平铺；双材质用「材质槽」按几何分组分配。GLB 导出会生成多 primitive，三平面降级为盒式 UV。</li></ol>

<p>「修改器」块按从上到下的顺序求值：布尔、盒子倒角以及 3.7 的 Mirror / Array / Solidify / Subdivision 都可单独开关、拖动排序、删除，删除后立即恢复原几何。导出 GLB / glTF 时会先烘焙修改器；求值失败会<strong>阻止导出</strong>并提示，而不是静默导出未修改的几何。</p>

<div class="callout warn"><p><strong>约束：</strong>布尔与倒角都在当前操作中即时求值，复杂模型会有短暂卡顿；倒角只支持盒子的受控凸边，布尔开孔边缘暂不支持倒角。布尔操作数必须是网格（组、灯光、相机不可作为操作数），操作数会自动隐藏。三平面投影在导出时降级为盒式 UV；材质槽按几何分组分配，面级分配见 3.7。</p></div>

### 3.7 网格修补：编辑模式、修改器与枢轴

<ol class="steps"><li>选中<strong>单个</strong>网格，在属性面板点「转换为可编辑网格」（参数化对象的源参数会丢失，可撤销一次）；导入模型可直接点「进入编辑模式」。</li><li>按 1 / 2 / 3 切换顶点/边/面，用点选或框选选择元素，再用移动/旋转/缩放编辑；Esc 退出编辑模式。</li><li>在「网格编辑」中执行挤出（默认 0.2 m）、内插（0.05 m）、边倒角（2 mm）、按距离合并、分离选中面与细分；每步一条撤销。</li><li>面级材质：选中面后指定材质槽，对象模式与导出 GLB 都会保留多材质。</li><li>修改器：Mirror / Array / Solidify / Subdivision 与布尔、倒角共用同一个修改器栈，可排序、单独开关并在导出时烘焙。</li><li>枢轴与坐标系：与 3.1 共用同一套设置；编辑模式下同样按枢轴位置与比例编辑半径生效。</li></ol>

<div class="callout warn"><p><strong>约束：</strong>编辑模式仅支持单个对象、最多 20,000 三角面；达到上限后增面操作会被拒绝。不提供 UV 缝合、重拓扑与顶点组/形态键；新生成的面使用平面/盒式 UV，操作后统一重算法线。Subdivision 为简单细分加平滑，不是 Catmull-Clark；边环/环切为近似实现。接近 20k 面时，单边倒角可能需要数帧才能完成。</p></div>

### 3.8 质量、视口与集合

<ol class="steps"><li><strong>视口工具条</strong>：画布左上依次是视角菜单、枢轴、渲染质量（Auto / Low / Medium / High）、投影（自动 / 透视 / 正交）、显示模式（实体 / 线框 / X-Ray）、剖面裁剪、漫游/飞行、自动实例化与性能面板。</li><li><strong>质量档</strong>：Low 关闭 SSAO 与软阴影（1024 阴影贴图）、透射材质降级为透明度近似；Medium 开启 SSAO（16 采样）+ VSM 2048 软阴影 + 轻微泛光；High 使用 SSAO 32 采样、更柔阴影、环境 GI-lite 增强与真实透射。Auto 按设备能力建议档位，手动选择会覆盖建议值，全部只存在本机浏览器。</li><li><strong>集合</strong>：层级头部「新建集合」创建；把节点行拖到集合上即可加入；集合行的眼睛/锁控制显隐与锁定（写入场景），点击集合名按集合过滤层级，再点一次取消。删除集合会递归删除子集合并清空节点归属。</li><li><strong>批量改名</strong>：层级头部标签按钮，对选中节点（未选中时对当前过滤结果）应用前缀、后缀与起始序号；结果为「前缀+序号+后缀」，一次一条撤销。</li><li><strong>进阶灯光</strong>：属性面板「灯光」可切换类型（含面光）、设置色温（0 表示关闭）、IES 预设与面光宽高；灯光链接勾选集合或节点后只照亮这些对象。</li><li><strong>Physical 材质</strong>：材质类型选 physical 后可用玻璃/清漆/织物/拉丝预设，或展开「进阶参数」调 clearcoat、transmission、thickness、ior、sheen、iridescence、anisotropy。</li><li><strong>性能面板</strong>：显示节点/三角面、实例化前后 draw call、LOD 候选与纹理内存估算；超过预算会提示降级。</li></ol>

<div class="callout warn"><p><strong>约束：</strong>SSAO、GI-lite 与泛光都是实时近似，不进行路径追踪；质量档只影响视口，不改变场景数据。导出 GLB 时面光降级为点光、IES 只保留近似强度、灯光链接不导出，physical 材质不支持的特性会提示近似。四视图、三平面烘焙与遮挡剔除暂未提供。</p></div>

## 4 外观

### 4.1 材质与贴图

#### 4.1.1 从素材库应用材质

- 要求**主选中项是网格**（多选时看主选中项）；主选中项是组、灯光或相机时材质卡片禁用，并提示「请先在 3D 画布上选中一个模型」。
- 单击材质卡片会把它应用到主选中网格。每次应用生成独立的场景材质快照，后续调参不会影响其它对象；同一网格重复应用同一来源且未共享时会刷新快照参数。
- 当前网格所用材质与目录来源一致时，卡片会高亮。

#### 4.1.2 属性面板中的材质操作

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>位置 / 触发</th><th>说明</th></tr></thead><tbody><tr><td><strong>切换当前材质</strong></td><td>「材质」块 →「当前材质」下拉</td><td>列出场景内全部材质和「默认材质」；选择「默认材质」会回落到场景默认材质。</td></tr><tr><td><strong>新建材质</strong></td><td>「新建材质」下拉</td><td>可选「复制当前」或从目录模板新建；新材质名称追加「 副本」，多选时应用到全部选中网格。</td></tr><tr><td><strong>删除当前材质</strong></td><td>「当前材质」右侧垃圾桶</td><td>弹确认框；删除后引用它的网格回落到默认材质。</td></tr><tr><td><strong>修改共享材质</strong></td><td>任意材质参数</td><td>如果该材质被多个网格共用，修改会自动为当前对象克隆一份，避免影响其它网格。</td></tr><tr><td><strong>投射 / 接收阴影</strong></td><td>材质块底部勾选框</td><td>按网格节点保存，不是材质参数。</td></tr><tr><td><strong>平面着色</strong></td><td>材质块底部勾选框</td><td>关闭平滑法线插值，呈现硬边。</td></tr><tr><td><strong>渲染面</strong></td><td>材质块底部下拉</td><td>正面 / 背面 / 双面。</td></tr></tbody></table></div>

#### 4.1.3 材质参数

<div class="table-wrap"><table><thead><tr><th>参数</th><th>范围 / 步长</th><th>说明</th></tr></thead><tbody><tr><td>金属度 / 粗糙度 / 不透明度</td><td>0–1，步长 0.02</td><td>多选时混合值显示为「多个值」。</td></tr><tr><td>基础色 / 自发光颜色</td><td>颜色选择器</td><td>即时写入材质。</td></tr><tr><td>自发光强度</td><td>0–20，步长 0.1</td><td>配合自发光颜色。</td></tr><tr><td>法线强度 X / Y</td><td>-10–10，步长 0.1</td><td>仅对法线贴图生效。</td></tr><tr><td>透明裁剪</td><td>0–1，步长 0.01</td><td>对应 <code>alphaTest</code>。</td></tr></tbody></table></div>

#### 4.1.4 贴图通道与 UV 变换

- 七个可独立设置/变换的通道：基础贴图、法线贴图、粗糙度贴图、环境光遮蔽贴图、金属度贴图、自发光贴图、透明贴图。
- 点贴图槽打开选择器：可选「无」、素材库目录中出现过的贴图（按路径去重），或上传自己的贴图。
- 有贴图的通道才会出现「贴图变换」折叠项，可分别设置平铺 X/Y、旋转（-360°–360°，步长 15°）和偏移 X/Y（-100–100，步长 0.1）。
- 贴图选择器通过点击外部、窗口尺寸变化或页面滚动关闭；**按 `Esc` 不会关闭它**，反而会清空当前选择。

<div class="callout warn"><p><strong>上传限制：</strong>仅登录用户、在云端项目中可用。文件类型限 PNG / JPEG / WebP，单个文件 ≤ 2 MB；每个项目配额为 50 个文件 / 总计 20 MB（服务端校验）。上传后只记录存储路径，界面没有删除已上传贴图的入口。</p></div>

### 4.2 灯光与相机

#### 4.2.1 灯光

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>添加灯光</strong></td><td>「场景」页签 →「灯光」小节，单击或拖拽</td><td>默认落点 <code>[0, 2, 0]</code>；支持环境光、半球光、平行光、点光、聚光。</td></tr><tr><td><strong>编辑灯光</strong></td><td>选中灯光节点 → 属性面板「灯光」</td><td>可改颜色、强度（0–50）、目标点、是否投射阴影；可在灯光类型之间切换（环境光 / 半球光 / 平行光 / 点光 / 聚光 / 面光），切换会保留能复用的参数。</td></tr><tr><td><strong>选中提示</strong></td><td>画布中选中的灯光</td><td>显示一个黄色线框球标示位置。</td></tr><tr><td><strong>距离 / 角度 / 半影</strong></td><td>选中灯光 → 属性面板「灯光」</td><td>点光/聚光提供距离，聚光额外提供角度与半影；平行光/环境光没有这些字段。数据层始终保留这些值。</td></tr><tr><td><strong>色温 / IES / 面光</strong></td><td>选中灯光 → 属性面板「灯光」进阶项</td><td>色温 0 表示关闭；IES 提供预设曲线（近似强度，不导出精确光度文件）；面光可设宽高，视口按面光源渲染，导出 GLB 时降级为点光。</td></tr><tr><td><strong>灯光链接</strong></td><td>属性面板「灯光链接」勾选集合或节点</td><td>开启后该灯只照亮被勾选的对象；灯光链接是编辑器内效果，<strong>不写入 GLB/glTF</strong>。</td></tr></tbody></table></div>

#### 4.2.2 相机

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>编辑相机</strong></td><td>选中相机节点 → 属性面板「相机」</td><td>可改视野 FOV（10–120）、近裁剪面、远裁剪面、观察目标；通用变换块和画布手柄也可改相机位置。</td></tr><tr><td><strong>设为活动相机</strong></td><td>相机块底部的「相机」按钮</td><td>设为场景当前活动相机，视角按该相机参数切换；层级行显示「相机」徽标。</td></tr><tr><td><strong>新增相机</strong></td><td>视图工具栏相机菜单；或层级头部的新建相机按钮</td><td>可新建、复制、删除相机；素材库仍没有相机页签，相机从画布/层级进入。</td></tr><tr><td><strong>视角与相机同步</strong></td><td>环绕/平移/缩放结束</td><td>自动把视角写回活动相机；此操作不进入撤销历史，但会标记项目为未保存。</td></tr><tr><td><strong>相机切换</strong></td><td>选中相机 → 时间轴头部「在播放头切换到此相机」</td><td>在当前播放头插入相机切换；播放时按切换点换相机。GLB 中会烘焙为一条专用相机轨迹，分享页播放时暂时接管视角（详见 5.5）。</td></tr></tbody></table></div>

### 4.3 环境与背景

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>应用环境预设</strong></td><td>「场景」页签 →「环境」小节，单击环境卡片</td><td>立即写入环境 ID、背景、曝光和色调映射，并提示「环境已应用」；当前环境卡片高亮。</td></tr><tr><td><strong>编辑环境</strong></td><td>单击层级顶部「环境」行</td><td>属性面板显示「环境（预设名）」表单。</td></tr><tr><td><strong>背景类型</strong></td><td>单色 / 渐变分段按钮</td><td>单色显示背景色选择器；渐变显示起点色、终点色和实时预览。</td></tr><tr><td><strong>曝光</strong></td><td>数字输入</td><td>0.1–5，步长 0.05。</td></tr><tr><td><strong>色调映射</strong></td><td>下拉</td><td>来自当前支持的色调映射列表。</td></tr></tbody></table></div>

<div class="callout"><p>环境修改会写进场景并参与保存；界面只提供预设背景（单色/渐变）、曝光与色调映射，没有 HDRI / 天空盒上传入口。</p></div>

## 5 项目与交付

### 5.1 文件与项目

#### 5.1.1 项目名与返回

- 顶栏项目名可直接编辑，最长 120 字符；输入后随下一次保存写入。清空后失焦会恢复原名称。
- 「返回工作台」（访客为「返回首页」）离开编辑器；有未保存修改时浏览器会弹出离开提醒。

#### 5.1.2 保存与自动保存

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>手动保存</strong></td><td>顶栏「保存」，或 Ctrl/⌘ + S</td><td>保存项目名与整个场景；成功后弹出「已保存」确认框，rev 更新。</td></tr><tr><td><strong>本地草稿</strong></td><td>修改后约 700 ms 自动写入</td><td>状态显示「已保存到本地草稿」；刷新时若草稿基于同一 rev 且不早于云端更新时间，会恢复草稿。</td></tr><tr><td><strong>云端自动保存</strong></td><td>每 10 秒检查一次</td><td>有未保存修改且不在冲突状态时静默保存；与手动保存共用同一接口。</td></tr><tr><td><strong>离开页面兜底</strong></td><td><code>pagehide</code></td><td>再写一次本地草稿，并尝试用 <code>keepalive</code> 发送一次云端保存。</td></tr><tr><td><strong>保存状态</strong></td><td>顶栏状态点和文字</td><td>已保存 / 有未保存修改 / 保存中… / 已保存到本地草稿 / 云端版本已更新 / 保存失败。</td></tr></tbody></table></div>

#### 5.1.3 版本冲突

如果项目在别处被保存过，云端返回 409，顶栏出现冲突横幅，并暂停自动保存：

<div class="table-wrap"><table><thead><tr><th>选项</th><th>行为</th></tr></thead><tbody><tr><td><strong>覆盖云端</strong></td><td>先取云端最新 rev，再用当前本地场景覆盖保存；保存按钮在冲突时也显示为「覆盖云端」。</td></tr><tr><td><strong>另存副本</strong></td><td>以「原名称 副本」新建一个项目并跳转过去。这是编辑器里唯一的「另存」入口，正常顶栏没有另存为。</td></tr><tr><td><strong>放弃本地修改</strong></td><td>拉取云端最新场景替换当前编辑内容，并清除本地草稿。</td></tr></tbody></table></div>

#### 5.1.4 导入与导出

**导入模型**：素材库头部的上传图标打开「导入模型」对话框，选择文件后先解析并显示网格/材质/三角面摘要，确认后插入场景。仅登录用户、在云端项目中可用；访客模式没有导入入口。

<div class="table-wrap"><table><thead><tr><th>格式</th><th>说明</th></tr></thead><tbody><tr><td><strong>GLB / glTF</strong></td><td>解析为标准场景素材，贴图随文件读取；支持选择「保留原材质」或「替换为默认材质」。</td></tr><tr><td><strong>OBJ</strong></td><td>按 MTL 恢复材质名与颜色；没有贴图与层级，单位为文件原单位再按项目类型换算。</td></tr><tr><td><strong>STL</strong></td><td>只含三角面，统一使用默认材质。</td></tr><tr><td><strong>FBX</strong></td><td>支持 ASCII 与二进制；在浏览器内解析为<strong>自定义几何</strong>节点直接进场景，动画、骨骼与蒙皮不导入，解析结果会逐项提示。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>导入限制：</strong>单个文件 ≤ 25 MB、三角面 ≤ 20,000；FBX 的动画/骨骼会被丢弃并提示，超过面数上限或解析失败会直接报错、不会插入半成品。FBX 目前<strong>不会进入素材库</strong>，只存在于当前场景。</p></div>

**导出**：顶栏「导出」打开导出对话框。

<div class="table-wrap"><table><thead><tr><th>格式 / 操作</th><th>输出</th><th>说明</th></tr></thead><tbody><tr><td><strong>导出 GLB</strong></td><td><code>.glb</code></td><td>按当前渲染配置导出场景与贴图；导出期间按钮显示「正在导出…」并禁用。</td></tr><tr><td><strong>导出 glTF</strong></td><td><code>.gltf</code></td><td>文本 glTF，便于检查材质/节点结构；贴图内嵌。</td></tr><tr><td><strong>导出 OBJ</strong></td><td><code>.zip</code>（OBJ + MTL）</td><td>通用交换格式；会丢失层级、灯光、相机等信息。</td></tr><tr><td><strong>导出 STL</strong></td><td><code>.stl</code></td><td>只保留三角面，适合 3D 打印/快速交换；材质与层级丢失。</td></tr><tr><td><strong>导出 PNG</strong></td><td><code>.png</code></td><td>截取当前画布并裁成 16:9 封面，输出 1920 × 1080。</td></tr><tr><td><strong>导出场景 JSON</strong></td><td><code>.snap3d.json</code></td><td>下载完整场景 JSON，用于备份/排查；Web 编辑器没有导入入口，桌面端可通过 <code>.snap3d</code> 文件打开。</td></tr><tr><td><strong>导出 USDZ</strong></td><td><code>.usdz</code></td><td>面向 iOS AR Quick Look 的静态包；只包含几何与材质，不含灯光、相机与动画。</td></tr><tr><td><strong>导出视频</strong></td><td><code>.mp4</code>，不支持时 <code>.webm</code></td><td>逐帧渲染当前场景；可设分辨率（960×540 / 1280×720 / 1920×1080）、帧率（24/30/60）、时长（≤ 30 s）与码率，支持进度与取消。</td></tr><tr><td><strong>导出预设</strong></td><td>Web / 通用、AR（USDZ）、3D 打印（STL）</td><td>一键切换格式与该用途的常用选项，切换后仍可手动改。</td></tr><tr><td><strong>导出预检</strong></td><td>导出对话框下方</td><td>列出当前格式与场景会触发的降级项（材质物性近似、灯光链接、IES、面光、材质动画、动效预设、USDZ 动画等）；未命中时显示「未发现不支持的项」。</td></tr><tr><td><strong>包含关键帧动画 / Draco</strong></td><td>导出对话框选项</td><td>「包含关键帧动画」仅对 GLB / glTF 生效；「Draco 网格压缩」仅对 GLB 生效，失败会自动回退未压缩并提示。</td></tr></tbody></table></div>

<p>导出对话框依次是：用途预设 → 格式 / 单位 / 文件名 → 灯光、相机、仅选中、动画、Draco 选项 → 预检 → 视频区 → 导出按钮。PNG 是对当前画布的静态截图，不包含动画；视频导出与 3D 文件导出互不影响，可分别执行。</p>

<div class="callout"><p>导出是模态对话框：点遮罩、右上角 × 或「取消」关闭；弹窗<strong>没有绑定 Esc</strong>，按 Esc 只会清空当前选择。视频导出进行中可以「取消导出」，其余按钮在导出期间禁用。</p></div>

#### 5.1.5 访客保存

访客模式只写浏览器本地草稿，顶栏按钮为「登录并保存」。登录后可以把当前作品转成云端项目；未登录时会先去登录页，再回到工作台领取作品。访客仍可使用导出。

### 5.2 发布与分享

编辑器顶栏提供「发布」按钮（登录用户可见）。发布会生成**不可变快照**；之后继续编辑草稿不会改变已发布内容，直到再次发布。

<p>动画与相机切换会随快照一起发布，分享页按发布时的关键帧播放；修改动画后需要<strong>重新发布</strong>才会生效。</p>

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>发布前体检</strong></td><td>打开弹窗时自动计算</td><td>按节点、三角面、阴影灯、场景体积、未知几何等指标检查；超限时列出数值与相关节点，可点节点名定位并聚焦。超限会禁用发布。</td></tr><tr><td><strong>选择可见性</strong></td><td>「可见性」下拉</td><td>未列出（持链接可看）/ 公开（可被发现）。</td></tr><tr><td><strong>发布</strong></td><td>「发布当前版本」</td><td>先尝试离屏渲染并上传封面；封面失败只提示「已跳过」，不阻塞发布。成功后显示分享地址与「打开展示页」。</td></tr><tr><td><strong>下架</strong></td><td>已发布时出现的「下架」</td><td>把项目从发布状态下线。</td></tr><tr><td><strong>新建分享链接</strong></td><td>「新建分享链接」</td><td>创建一个长期有效的链接并尝试复制到系统剪贴板；每个项目最多 5 个有效分享链接。</td></tr><tr><td><strong>复制链接</strong></td><td>每条链接旁的「复制链接」</td><td>复制完整 URL；失败时会显示 URL 文本。</td></tr><tr><td><strong>撤销分享链接</strong></td><td>「撤销」</td><td>删除该分享链接；已打开的页面是否立即失效取决于展示端，界面不做额外提示。</td></tr></tbody></table></div>

<div class="callout warn"><p><strong>该弹窗没有绑定 Esc，也不能点遮罩关闭</strong>；请用右上角 × 或「取消」退出。发布弹窗内仍可触发全局删除/撤销等快捷键，操作前先确认画布选择。</p></div>

### 5.3 版本历史

顶栏「版本历史」打开右侧抽屉。每次**发布**或**恢复**都会生成不可变快照，旧版本一直保留。

<div class="table-wrap"><table class="versions-table op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>浏览版本</strong></td><td>抽屉列表，每页 20 条</td><td>显示封面（无图时占位）、版本号/标签、时间、作者、节点数、三角面数；分页按钮翻页。</td></tr><tr><td><strong>查看差异</strong></td><td>单击某个版本</td><td>下方预览该快照，并对比当前场景与快照的节点、三角面、材质数量。</td></tr><tr><td><strong>恢复版本</strong></td><td>预览区「确认恢复」</td><td>用快照覆盖当前场景；请求带当前 rev 做 <code>If-Match</code>，云端已更新时会失败并提示。恢复后清空选择、更新 rev、关闭抽屉，并提示「已恢复到 vN」。</td></tr><tr><td><strong>撤销恢复</strong></td><td>恢复后 Ctrl/⌘ + Z</td><td>恢复动作会写入撤销历史；但未保存的当前修改在恢复时已经被覆盖，撤销只能回到恢复前的编辑器历史快照。</td></tr><tr><td><strong>关闭抽屉</strong></td><td>按 Esc（恢复中除外）、点遮罩、右上角 ×</td><td>恢复请求进行中时 Esc 不关闭；遮罩点击不受 busy 限制。</td></tr><tr><td><strong>帮助</strong></td><td>标题栏问号图标</td><td>悬停/聚焦显示版本机制说明；Esc 可先收起提示。</td></tr></tbody></table></div>

### 5.4 存为素材

属性面板头部「存为素材」按钮（包裹加号图标）把当前对象保存到「我的素材」，提交后等待管理员审核。

<div class="table-wrap"><table><thead><tr><th>项目</th><th>说明</th></tr></thead><tbody><tr><td><strong>可用对象</strong></td><td>网格或组；灯光、相机不提供。多选时以<strong>主选中项</strong>为根。</td></tr><tr><td><strong>可用模式</strong></td><td>仅登录用户、云端项目、且对象能成功序列化为组合素材。</td></tr><tr><td><strong>名称</strong></td><td>默认取根节点名，最长 120 字符，必填。</td></tr><tr><td><strong>分类</strong></td><td>项目类型配置了分类时用下拉（默认选第一项）；否则为自由输入，最长 40 字符，必填。</td></tr><tr><td><strong>预览</strong></td><td>打开时在浏览器离屏渲染 180 × 120 缩略图；失败会提示「预览生成失败，保存时不会附带缩略图」，不阻止保存。</td></tr><tr><td><strong>提交结果</strong></td><td>成功后自动切到「素材」页签、素材库展开，新素材插入「我的素材」顶部，状态为「待审」。</td></tr><tr><td><strong>关闭</strong></td><td>按 Esc、点遮罩、点 × 或取消；保存请求进行中时不能关闭。</td></tr></tbody></table></div>

### 5.5 动画与交付

<ol class="steps"><li><strong>打开时间轴</strong>：点视图工具栏的胶片图标、按 Space，或在命令搜索里执行「时间轴」。底部面板分为头部控制区、左侧轨道名、右侧标尺与关键帧区；再点一次胶片图标收起。</li><li><strong>添加关键帧</strong>：选中对象后，在时间轴头部点「位置 / 旋转 / 缩放 / 基础色 / 不透明度」在当前播放头写入一帧；按 K 会一次写入位置、旋转、缩放三条轨道。材质通道只有绑定了材质的网格可用。</li><li><strong>编辑关键帧</strong>：拖动关键帧方块改时间（默认吸附 1/30 秒，可用 <code>⇥</code> 关闭）；双击删除；选中后点「删除关键帧」。所有增删移动都是命令，可用 Ctrl / ⌘ + Z 撤销。</li><li><strong>播放与循环</strong>：Space 播放/暂停，<code>↻</code> 切换循环，「回到开头」把播放头归零。暂停时拖动标尺或关键帧会按播放头实时预览；页面切到后台时自动暂停。</li><li><strong>时长与轨道上限</strong>：头部输入时长 0.1–600 秒；缩短时长会截断超出的关键帧，并合并成一条可撤销记录。场景上限为 200 条轨道、每条 500 个关键帧、全场景 20,000 个关键帧、100 个相机切换。</li><li><strong>相机切换</strong>：选中相机节点，点「在播放头切换到此相机」；时间轴出现相机切换行，点击标记即删除。播放时按切换点换相机，分享页在有关键帧时暂时接管视角。</li><li><strong>分享页播放</strong>：有关键帧时分享页提供播放/暂停与进度条，并按系统「减少动态」偏好决定是否自动播放；同一节点既有动效预设又有关键帧时，关键帧优先，预设暂停。</li><li><strong>导出</strong>：在导出对话框勾选「包含关键帧动画」（仅 GLB / glTF）、选择 USDZ 格式或按需勾选 Draco；视频区可选分辨率、帧率、时长与码率，优先 WebCodecs 输出 MP4，浏览器不支持时自动改出 WebM 并提示。</li><li><strong>FBX 导入</strong>：素材库头部上传图标 →「导入模型」，支持 <code>.fbx</code>（ASCII / 二进制），在浏览器内解析为自定义几何直接进场景；动画与骨骼不导入，超限或解析失败会明确报错。</li></ol>

<div class="table-wrap"><table><thead><tr><th>交付物</th><th>包含动画</th><th>说明与限制</th></tr></thead><tbody><tr><td><strong>GLB / glTF</strong></td><td>是（节点变换）</td><td>相机切换烘焙为一条专用相机轨迹；材质颜色/不透明度轨道与程序化动效预设<strong>不导出</strong>，导出预检会列出。</td></tr><tr><td><strong>USDZ</strong></td><td>否</td><td>只包含静态几何与材质；AR Quick Look 的实机表现未在 iOS 上验证。</td></tr><tr><td><strong>MP4 / WebM</strong></td><td>是（逐帧渲染）</td><td>上限 30 秒、1920×1080、60 fps；离屏渲染期间请保持页面可见。Safari 等不支持 WebCodecs 的环境会自动改出 WebM。</td></tr><tr><td><strong>OBJ / STL</strong></td><td>否</td><td>静态交换格式，丢失层级、灯光、相机与动画；STL 不含材质。</td></tr></tbody></table></div>

<div class="callout"><p><strong>时间轴上的两种「动」：</strong>关键帧是保存在场景里的动画数据，可在分享页与导出的动画格式中播放；动效预设（motion）只是编辑器/分享页的运行时效果，不写入 GLB。二者同时存在时以关键帧为准，时间轴会用黄字提示冲突。</p></div>

<div class="callout warn"><p><strong>约束：</strong>时间轴只做关键帧级编辑，不提供 NLA、曲线编辑器与视频剪辑；关键帧优先于动效预设。GLB 中相机切换烘焙为专用相机轨迹（播放器不会切换「活动相机」），材质颜色/不透明度动画与动效预设不写入；USDZ 只包含静态几何与材质。视频导出上限为 30 秒 / 1920×1080 / 60 fps。浏览器端 Draco 压缩会回退为未压缩，KTX2 纹理压缩暂未提供，详见第 7 章。</p></div>

## 6 界面与速查

### 6.1 面板与布局

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>触发方式</th><th>说明</th></tr></thead><tbody><tr><td><strong>收起 / 展开素材库</strong></td><td>素材库头部左箭头；收起后点画布左侧出现的展开箭头</td><td>收起后画布获得更多宽度。</td></tr><tr><td><strong>切换素材库页签</strong></td><td>几何 / 素材 / 材质 / 场景</td><td>页签文字过长会截断，悬停显示完整名称；四个页签共用同一个搜索关键词，切换页签不会自动清空。</td></tr><tr><td><strong>折叠场景小节</strong></td><td>「环境」或「灯光」标题按钮</td><td>标题右侧显示数量；折叠状态只影响列表显示。</td></tr><tr><td><strong>收起右侧停靠区</strong></td><td>画布右边缘的收起按钮</td><td>同时收起层级与属性，画布变宽。</td></tr><tr><td><strong>单独收起层级 / 属性</strong></td><td>各面板头部的箭头</td><td>收起的栏变成 40 px 竖条，点竖条重新展开。</td></tr><tr><td><strong>调整层级宽度</strong></td><td>拖拽层级与属性之间的分隔条</td><td>范围 176–320 px，默认 200 px；双击分隔条恢复 200 px。</td></tr><tr><td><strong>打开导出对话框</strong></td><td>顶栏「导出」</td><td>模态对话框；点遮罩、右上角 × 或「取消」关闭，Esc 不会关闭（只会清空当前选择）。</td></tr><tr><td><strong>快捷键提示</strong></td><td>底栏右下角「?」</td><td>按命令注册表生成完整快捷键表，与命令搜索、真实键位一致。</td></tr></tbody></table></div>

### 6.2 键盘快捷键总表

代码使用 `event.metaKey || event.ctrlKey`，因此 Windows/Linux 的 `Ctrl` 与 macOS 的 `⌘` 都可用。快捷键统一由命令注册表匹配；只有注册表声明了 Shift 的组合键才会在按住 Shift 时触发。

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>操作</th><th>Windows / Linux</th><th>macOS</th><th>条件与备注</th></tr></thead><tbody><tr><td><strong>移动工具</strong></td><td>W</td><td>W</td><td>焦点不在输入框/下拉/可编辑区域。</td></tr><tr><td><strong>旋转工具</strong></td><td>E</td><td>E</td><td>同上。</td></tr><tr><td><strong>缩放工具</strong></td><td>R</td><td>R</td><td>同上。</td></tr><tr><td><strong>世界 / 局部坐标</strong></td><td>Q</td><td>Q</td><td>也可在命令搜索中执行。</td></tr><tr><td><strong>聚焦所选</strong></td><td>F</td><td>F</td><td>需要有选中对象。</td></tr><tr><td><strong>清空选择</strong></td><td>Esc</td><td>Esc</td><td>输入状态下不触发；贴图选择器打开时也会清空选择。</td></tr><tr><td><strong>删除所选</strong></td><td>Delete / Backspace</td><td>Delete / Backspace</td><td>无确认；输入状态下不触发。</td></tr><tr><td><strong>撤销</strong></td><td>Ctrl + Z</td><td>⌘ + Z</td><td>输入框内只撤销文字，不会误撤销场景。</td></tr><tr><td><strong>重做</strong></td><td>Ctrl + Shift + Z</td><td>⌘ + Shift + Z</td><td>同时支持 Ctrl + Y；输入框内只重做文字。</td></tr><tr><td><strong>保存</strong></td><td>Ctrl + S</td><td>⌘ + S</td><td>输入框、弹窗内也会触发场景保存。</td></tr><tr><td><strong>复制对象</strong></td><td>Ctrl + D</td><td>⌘ + D</td><td>复制主选中项及子树；输入框内不触发。</td></tr><tr><td><strong>成组</strong></td><td>Ctrl + G</td><td>⌘ + G</td><td>至少 2 个选择；输入状态下不触发。</td></tr><tr><td><strong>解组</strong></td><td>Ctrl + Shift + G</td><td>⌘ + Shift + G</td><td>主选中项须是未锁定组。</td></tr><tr><td><strong>复制到内部剪贴板</strong></td><td>Ctrl + C</td><td>⌘ + C</td><td>有选择且非输入状态；不写入系统剪贴板。</td></tr><tr><td><strong>粘贴内部剪贴板</strong></td><td>Ctrl + V</td><td>⌘ + V</td><td>非输入状态；剪贴板无有效场景时不动作。</td></tr><tr><td><strong>模态移动 / 旋转 / 缩放</strong></td><td>G / R / S</td><td>G / R / S</td><td>有选择时进入模态变换；再按 X/Y/Z 约束轴，Shift + X/Y/Z 排除轴，输入数字后 Enter 确认、Esc 取消。</td></tr><tr><td><strong>全选 / 取消选择 / 反选</strong></td><td>A / Alt + A / Ctrl + I</td><td>A / ⌥ + A / ⌘ + I</td><td>遵循「选择过滤」的类型/锁定/隐藏设置与孤立模式。</td></tr><tr><td><strong>孤立选中 / 退出孤立</strong></td><td>/</td><td>/</td><td>有选择时进入，再次按下退出；孤立只影响显示与选择，不写入场景。</td></tr><tr><td><strong>隐藏选中 / 显示全部</strong></td><td>H / Alt + H</td><td>H / ⌥ + H</td><td>隐藏会写入节点可见性并生成一条历史；显示全部会恢复所有隐藏节点。</td></tr><tr><td><strong>框选 / 套索</strong></td><td>B / Shift + B</td><td>B / Shift + B</td><td>拖拽矩形或套索；Ctrl 追加、Alt 减去；关闭 X-Ray 时跳过被遮挡对象。</td></tr><tr><td><strong>X-Ray 穿透选择</strong></td><td>Z</td><td>Z</td><td>工具栏也可切换；状态保存在本地偏好。</td></tr><tr><td><strong>测量</strong></td><td>M</td><td>M</td><td>在两次点击间测量地面距离，显示米/厘米；Esc 退出并清除。</td></tr><tr><td><strong>命令搜索</strong></td><td>F3</td><td>F3</td><td>搜索并执行任意可用命令，记录最近使用。</td></tr><tr><td><strong>快捷键帮助</strong></td><td>Shift + /</td><td>Shift + /</td><td>打开完整快捷键表；底栏「?」也能查看。</td></tr><tr><td><strong>重复上次 / 调整上次</strong></td><td>Shift + R / F9</td><td>Shift + R / F9</td><td>重复上次变换；F9 修改数值后重新应用，不会叠加。</td></tr><tr><td><strong>动画播放 / 暂停</strong></td><td>Space</td><td>Space</td><td>仅当场景已有动画时生效，并自动展开时间轴；输入状态下不触发。</td></tr><tr><td><strong>添加变换关键帧</strong></td><td>K</td><td>K</td><td>为选中对象在当前播放头写入位置、旋转、缩放三条轨道；需要选中对象且非输入状态。</td></tr></tbody></table></div>

### 6.3 鼠标操作速查

<div class="table-wrap"><table><thead><tr><th>鼠标操作</th><th>位置</th><th>效果</th></tr></thead><tbody><tr><td>左键拖拽</td><td>画布空白</td><td>环绕旋转视角。</td></tr><tr><td>右键拖拽</td><td>画布</td><td>平移视角。</td></tr><tr><td>Shift + 左键拖拽</td><td>画布</td><td>临时平移视角，松开后恢复旋转。</td></tr><tr><td>滚轮 / 触控板纵向</td><td>画布</td><td>缩放视角。</td></tr><tr><td>触控板横向</td><td>画布</td><td>沿相机右方向平移。</td></tr><tr><td>单击模型</td><td>画布</td><td>单选；锁定对象也可以选中查看，但不会被变换或删除。</td></tr><tr><td>Ctrl/⌘ + 单击模型</td><td>画布</td><td>追加/取消选择。</td></tr><tr><td>单击空白 / 地面</td><td>画布</td><td>清空选择。</td></tr><tr><td>拖拽手柄轴 / 平面</td><td>选中对象的 gizmo</td><td>按当前工具移动/旋转/缩放。</td></tr><tr><td>单击节点行</td><td>层级</td><td>选中；配合 Ctrl/⌘、Shift 多选。</td></tr><tr><td>双击组行</td><td>层级</td><td>折叠/展开该组。</td></tr><tr><td>拖拽节点行到组行</td><td>层级</td><td>改父级（不能形成循环）。</td></tr><tr><td>拖拽几何/素材/灯光卡片</td><td>左侧素材库 → 画布</td><td>在蓝环落点添加对象。</td></tr><tr><td>拖拽分隔条</td><td>层级与属性之间</td><td>调整层级宽度 176–320 px。</td></tr><tr><td>双击分隔条</td><td>层级与属性之间</td><td>恢复默认 200 px。</td></tr><tr><td>右键单击</td><td>任意位置</td><td><strong>没有自定义右键菜单</strong>；只会出现浏览器原生菜单。</td></tr></tbody></table></div>

### 6.4 没有快捷键的操作

<div class="grid-2"><div class="card"><h4>只能点按钮 / 菜单</h4><ul><li>对齐到活动对象、按间隙等距（可在命令搜索中执行）</li><li>步骤历史面板、面板宽度与偏好持久化</li><li>对齐（左/右/底/顶/后/前）与水平/垂直等距</li><li>世界/局部坐标按钮、枢轴与坐标系菜单</li><li>新建组、层级上移/下移、折叠/展开组</li><li>版本历史、存为素材、发布</li><li>导出 GLB / glTF / OBJ / STL / USDZ / PNG / JSON、导出视频、导出预设与预检、Draco 勾选</li><li>时间轴开关、关键帧增删、相机切换</li><li>应用环境预设、设为活动相机</li><li>面板收起/展开、分隔条调整</li><li>素材库搜索、页签切换、导入模型</li></ul></div><div class="card"><h4>鼠标专属 / 快捷键未覆盖</h4><ul><li>层级 Shift 区间选择（画布已支持框选/套索）</li><li>拖拽改父级、拖拽添加素材</li><li>右键菜单（完全未实现）</li><li>导入模型（支持 GLB/glTF/OBJ/STL/FBX）；导入场景 JSON（Web 端无入口，桌面端可打开 .snap3d）</li><li>常规「另存为」（仅冲突时可另存副本）</li><li>相机新建/复制/删除（在视图工具栏相机菜单或层级头部）</li><li>进阶灯光参数（色温 / IES / 面光 / 灯光链接）</li><li>曲线编辑、雕刻、UV 缝合/重拓扑、NLA 与曲线编辑器、视频剪辑</li></ul></div></div>

## 7 已知限制

本章按主题汇总当前版本的边界。若界面表现与本章不一致，以导出预检与底栏「?」快捷键表为准。

### 7.1 建模与网格

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>项目</th><th>当前表现</th><th>建议做法</th></tr></thead><tbody><tr><td><strong>编辑模式范围</strong></td><td>仅支持单个对象、最多 20,000 三角面；达到上限后增面操作被拒绝。</td><td>超高面数模型先在外部减面；需要同时编辑多个对象时逐个处理。</td></tr><tr><td><strong>细分与拓扑工具</strong></td><td>Subdivision 为简单细分加平滑，不是 Catmull-Clark；边环/环切为近似实现；不提供雕刻、UV 缝合、重拓扑、顶点组与形态键。</td><td>复杂曲面与角色拓扑建议在外部建模软件完成后导入。</td></tr><tr><td><strong>布尔与倒角</strong></td><td>布尔与倒角即时求值，复杂模型会短暂卡顿；倒角只支持盒子的受控凸边，布尔开孔边缘暂不支持倒角。</td><td>把布尔放在修改器栈靠前位置，倒角只用于盒子；需要开孔边缘圆角时先在外部处理。</td></tr></tbody></table></div>

### 7.2 渲染与视口

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>项目</th><th>当前表现</th><th>建议做法</th></tr></thead><tbody><tr><td><strong>实时近似效果</strong></td><td>SSAO、GI-lite 与泛光为实时近似，不做路径追踪；质量档只影响视口，不改变场景数据。</td><td>需要最终出图时使用导出的 GLB 或 MP4，按目标平台再校色。</td></tr><tr><td><strong>暂未提供的视口能力</strong></td><td>四视图、三平面烘焙与遮挡剔除尚未提供；KTX2 纹理压缩未实现。</td><td>使用单视图与盒式/三平面投影观察；贴图按 PNG/JPEG/WebP 导出，控制分辨率与数量。</td></tr><tr><td><strong>真机帧率</strong></td><td>桌面端 WebView2 / WKWebView 与移动端尚未验证；无 GPU 的软件渲染环境不能代表真实帧率。</td><td>在目标设备上打开「性能面板」复测，必要时降低质量档或减少阴影灯。</td></tr></tbody></table></div>

### 7.3 动画与时间轴

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>项目</th><th>当前表现</th><th>建议做法</th></tr></thead><tbody><tr><td><strong>编辑能力</strong></td><td>只做关键帧级编辑，不提供 NLA、曲线编辑器、视频剪辑与批量关键帧操作；相机切换为瞬时切换，没有过渡。</td><td>需要复杂运镜时拆成多个相机切换；需要渐变过渡时用 MP4 在外部剪辑。</td></tr><tr><td><strong>数量上限</strong></td><td>场景最多 200 条轨道、每条 500 个关键帧、全场景 20,000 个关键帧、100 个相机切换，时长 0.1–600 秒。</td><td>尽量用一条轨道驱动一个属性；超限时拆分场景或降低采样密度。</td></tr><tr><td><strong>导出范围</strong></td><td>GLB/glTF 只写入节点变换动画；材质颜色/不透明度动画与动效预设不写入。相机切换在 GLB 中烘焙为专用相机轨迹，播放器不会切换「活动相机」。</td><td>需要材质动画时改用 MP4 交付；需要在播放器中切换相机时，在应用层按轨迹驱动。</td></tr></tbody></table></div>

### 7.4 导入与导出

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>项目</th><th>当前表现</th><th>建议做法</th></tr></thead><tbody><tr><td><strong>Draco 网格压缩</strong></td><td>浏览器导出不可用：编码器只有服务端版本，勾选后会回退为未压缩 GLB 并在提示中说明。</td><td>需要小体积时先减少面数与贴图尺寸；Draco 结果可在服务端管线生成。</td></tr><tr><td><strong>KTX2 纹理压缩</strong></td><td>未实现，界面不提供开关。</td><td>贴图按原始格式导出，控制分辨率与数量。</td></tr><tr><td><strong>USDZ 与 iOS AR</strong></td><td>只包含静态几何与材质；iOS AR Quick Look 实机未验证。</td><td>用 iPhone/iPad 的「文件」或 Safari 打开 USDZ，检查比例、朝向与材质。</td></tr><tr><td><strong>FBX 导入</strong></td><td>支持 ASCII 与二进制，但动画、骨骼与蒙皮不导入；FBX 不会进入素材库，只存在于当前场景；单个文件最多 25 MB、20,000 三角面。</td><td>需要复用 FBX 时重新导入；需要动画时转为关键帧或改用 GLB。</td></tr><tr><td><strong>视频导出</strong></td><td>上限 30 秒 / 1920×1080 / 60 fps；不支持 WebCodecs 的浏览器输出 WebM。</td><td>长视频分段导出后在外部拼接；导出期间保持页面可见。</td></tr><tr><td><strong>OBJ / STL</strong></td><td>OBJ 丢失层级、灯光、相机；STL 只保留三角面且不含材质。</td><td>需要完整结构时使用 GLB/glTF。</td></tr></tbody></table></div>

### 7.5 协作与发布

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>项目</th><th>当前表现</th><th>建议做法</th></tr></thead><tbody><tr><td><strong>发布页播放</strong></td><td>发布与分享链接需要写入云端数据库；当前版本未完成发布→分享页播放的端到端验证。</td><td>对外发布前先在可写环境发布一次，用分享链接确认动画、相机切换与封面正常。</td></tr><tr><td><strong>分享链接</strong></td><td>每个项目最多 5 个有效链接；撤销后已打开的页面是否立即失效取决于展示端。</td><td>失效链接请同时下架项目；重要场合使用最新链接。</td></tr><tr><td><strong>素材审核</strong></td><td>「存为素材」提交后需管理员审核，待审素材不会出现在公共素材库。</td><td>提交前在「我的素材」确认状态与驳回理由。</td></tr></tbody></table></div>

### 7.6 设备与浏览器

<div class="table-wrap"><table class="op-col-table"><thead><tr><th>项目</th><th>当前表现</th><th>建议做法</th></tr></thead><tbody><tr><td><strong>桌面客户端</strong></td><td>WebView2（Windows）与 WKWebView（macOS）尚未验证，快捷键与文件保存行为可能不同。</td><td>遇到差异时先用 Chrome / Edge / Safari 浏览器版对照。</td></tr><tr><td><strong>视频编码</strong></td><td>支持 WebCodecs 的浏览器输出 MP4，其余输出 WebM；两者在部分播放器上的兼容性不同。</td><td>对外交付优先 MP4；WebM 可用支持 VP8/VP9 的播放器打开。</td></tr></tbody></table></div>

<div class="callout"><p>本章随版本更新；若界面表现与手册不一致，以<strong>导出预检</strong>与底栏「?」快捷键表为准，并反馈给维护者。</p></div>
