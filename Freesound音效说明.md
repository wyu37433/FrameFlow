# 帧序 · Freesound 拟音

打开「项目操作 → 设置 → 交互音效」。浏览器首次打开时请先点击一次页面。默认使用 Freesound 拟音，已设置过静音、专注模式或经典音色的浏览器会沿用原偏好。开场仍然按需播放。

[13 秒连续试听](Freesound音效试听.mp3) 包含滑动、悬停、点按、输入、开关、滑杆、滚动、缩放、平移、右键、拖放、连线、面板开合、新增、编排和完成。试听文件为方便比较提高了整体音量。工作台使用你自己的音量设置。

- 「整体音量」控制交互音。调低「移动音量」可以单独减弱滑动、拖动中的摩擦声、滑杆刻度、滚动和缩放。调到 0 仍保留悬停、点击、提起与落位。分项试听区可以单独听 10 个代表音。
- 鼠标移动使用同一条循环音轨，速度控制响度和音高，指针的横向位置控制左右声道。停手、离开窗口或切到后台时淡出。拖拽时使用纸张纹理。框选数量变化时有刻度声，放开后确认选区。鼠标进入可用控件时轻响一次，移出再回来会重新响。同一按钮内图标、文字共用一个触发区域。按下并点击按钮有独立短音，连线、导入完成等结果提示保留。
- 「鼠标微光与点击粒子」可单独开关。保留 [21st.dev 磁吸按钮](https://21st.dev/@21st/components/magnetic-button) 与 [框选交互](https://21st.dev/@21st/components/marquee-select)，滑动参考 [React Bits Glow Cursor](https://reactbits.dev/animations/glow-cursor)。点击采用 Jatin Yadav 在 21st.dev 发布的 [ClickTriggerParticles](https://21st.dev/@jatin-yadav05/components/click-trigger-particles) 作为模板。根据公开演示独立实现，每次从点击处发出 12 颗薄荷绿、蓝紫和暖白粒子，在约半秒内清理。系统开启减少动态效果时关闭这些指针动画。视觉效果不接管真实鼠标，短剧导出不含界面音效与指针效果。

### 验证方式

打开「细腻反馈」，将鼠标逐个划过顶部按钮，之后在同一按钮的图标和文字间移动，最后连续点击两次。点「项目操作 → 设置」，可单独试听悬停与点按音。若浏览器限制自动播放，先在页面内点击一次。原生下拉列表在支持自定义选择器的桌面浏览器中支持逐项悬停，系统托管的弹出菜单只在选择框与选定值变化时提供反馈。

在安装了 Chrome 和 MySQL 的本机运行 `node tests/ui-suite.mjs feedback pointer sound`。测试在临时示例项目运行，检查声音触发次数、实际输出振幅和粒子自动清理。

## 选用的录音

以下八条 Freesound 素材的作者页均标注 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。取自站点提供的高音质 MP3 试听，经截取、滤波、调速、包络调整和分层混音制成。点击名称可核对原作者、许可与声音。

| 素材 | 作者 | 在帧序中的用途 |
| --- | --- | --- |
| [Clay pop](https://freesound.org/people/Funky_Audio/sounds/696560/) | Funky_Audio | 轻点、提起、落位的短音，连接和切换的触感 |
| [PaperSlide.wav](https://freesound.org/people/eyesonlegs/sounds/464302/) | eyesonlegs | 提起分镜、开合面板、切场、移除和编排 |
| [Low Hum UI Click 11](https://freesound.org/people/SignatureSoundsOrg/sounds/881018/) | SignatureSoundsOrg | 落位与撤销的低音 |
| [Starry UI Click 65](https://freesound.org/people/SignatureSoundsOrg/sounds/876012/) | SignatureSoundsOrg | 连线成功后的短尾音 |
| [Warm UI Click 6](https://freesound.org/people/SignatureSoundsOrg/sounds/883407/) | SignatureSoundsOrg | 确认修改、新增分镜 |
| [Stick – Whoosh 7 (Soft)](https://freesound.org/people/Sadiquecat/sounds/802465/) | Sadiquecat | 视图切换、面板展开、撤销和重做 |
| [Vintage Kodak Camera Shutter.wav](https://freesound.org/people/ThunderQuads/sounds/467185/) | ThunderQuads | 确认新增分镜、自动布局 |
| [Success notification](https://freesound.org/people/_lucy/sounds/780010/) | _lucy | 文件导入完成、AI 拆镜或网关结果返回、豆包队列收图完成 |

## 使用细节

- 「专注模式」省去高频声音和鼠标微光、火花。短剧预览、有声媒体播放和后台标签页会抑制交互音效。交互声音只在浏览器中播放，不写进短剧。
- 项目文件区一次批量导入只在结束时提示一次，部分成功用较轻的确认音，全部失败时保留文字提示。豆包分镜台打开时，检测到任务由进行中转为收图完成且队列已空才提示，打开历史记录不会响。
- 原有拟音位于 `public/sound/foley.wav`，含 16 个反馈音和保留的开场音轨，索引为 `src/sound/foley.json`。经典音色及开场音轨来自 SoundCN 的 Kenney CC0 素材，明细见 [项目说明](README.md#交互音效)。运行时只需本地音效文件。
- 新增的 14 个声音位于 `public/sound/pointer.wav`，索引为 `src/sound/pointer.json`。两套音色共用此组细节。轻点、开关与滑杆使用 Clay pop，悬停叠加 Starry UI Click，按键使用相机快门的短片段。滑动和拖动由 PaperSlide 与 Stick – Whoosh 分段交叠制成。滚动和平移以纸张声为主，缩放叠加 Warm 和 Low Hum。所有声音均取自上表。
