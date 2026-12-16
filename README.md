# 帧序 FrameFlow · AI 短剧工作台　#AI短剧 #无限画布 #分镜 #配音

![帧序 FrameFlow，海边来信与灯塔的分镜](docs/cover.webp)

在一张无限画布上排分镜，给角色选定音色，逐句调整动作与停顿，再把生成结果放回对应镜头。

**[观看全部 8 段视频，含交互音效与双人对白](https://guangtouqiang.lat/blog/frameflow/)** · [本机启动](#quickstart) · [使用与部署手册](GUIDE.md) · [音效来源](Freesound音效说明.md)

## 从六个镜头开始

打开「我的项目」里的《雾海来信》，它有六个镜头，共 24 秒。把远景和特写拖到一起比较，再去时间线调整播放顺序。选中一个镜头，打开「角色表演」，为每个说话人绑定音色，再逐句设置表情、动作和停顿。

- **编排**　画布支持连线、框选、成组移动与撤销，素材库统一管理图片、视频和音频。
- **生成**　可用账号分担任务，同一账号串行处理。豆包网页、可选本地网关与模型 API 的配置见[接入说明](豆包API接入.md)。
- **协作**　React 19 与 Vite 7 前端，Node.js 与 Express 5 服务，MySQL 保存项目和权限。素材文件通过项目授权访问。

<a id="quickstart"></a>

## 在 Mac 上运行

准备 Node.js 24、MySQL 8.4，确保 `mysql` 和 `mysqld` 在 PATH 中。可双击 `启动帧序.command`，也可运行以下命令。

```sh
git clone https://github.com/wyu37433/FrameFlow.git
cd FrameFlow
npm ci
npm run build
npm run local
```

打开 [127.0.0.1:4831](http://127.0.0.1:4831)，首次进入后在头像菜单注册以保留项目。团队部署、FFmpeg、本机口型模型和浏览器配置详见[使用手册](GUIDE.md)。本仓库不含登录会话、私有项目或模型权重。真实提交可能消耗账号额度。

## 八段演示

点击动图可跳到博客里的对应视频。GIF 本身没有声音。队列使用模拟账号，口型样片使用本机模型，两者均不代表豆包真实出片结果。

### 01 · 在分镜间移动鼠标

[![在分镜间移动鼠标](docs/demos/pointer.gif)](https://guangtouqiang.lat/blog/frameflow/#pointer)

[播放原视频 · 有声 · 12.6 秒](https://guangtouqiang.lat/blog/frameflow/#pointer)

### 02 · 悬停和点击的区别

[![悬停和点击的区别](docs/demos/hover.gif)](https://guangtouqiang.lat/blog/frameflow/#hover)

[播放原视频 · 有声 · 8.8 秒](https://guangtouqiang.lat/blog/frameflow/#hover)

### 03 · 一次选中几个镜头

[![一次选中几个镜头](docs/demos/marquee.gif)](https://guangtouqiang.lat/blog/frameflow/#marquee)

[播放原视频 · 静音 · 9.1 秒](https://guangtouqiang.lat/blog/frameflow/#marquee)

### 04 · 按钮靠近指针

[![按钮靠近指针](docs/demos/magnetic.gif)](https://guangtouqiang.lat/blog/frameflow/#magnetic)

[播放原视频 · 静音 · 6.0 秒](https://guangtouqiang.lat/blog/frameflow/#magnetic)

### 05 · 从宫格切到时间线

[![从宫格切到时间线](docs/demos/transition.gif)](https://guangtouqiang.lat/blog/frameflow/#transition)

[播放原视频 · 静音 · 6.2 秒](https://guangtouqiang.lat/blog/frameflow/#transition)

### 06 · 两个账号怎样分镜头

[![两个账号怎样分镜头](docs/demos/queue.gif)](https://guangtouqiang.lat/blog/frameflow/#queue)

[播放原视频 · 静音 · 16.3 秒](https://guangtouqiang.lat/blog/frameflow/#queue)

### 07 · 林溪和顾阳先排一遍

[![林溪和顾阳先排一遍](docs/demos/rehearsal.gif)](https://guangtouqiang.lat/blog/frameflow/#rehearsal)

[播放原视频 · 有声 · 5.5 秒](https://guangtouqiang.lat/blog/frameflow/#rehearsal)

### 08 · 换成角色图，再看谁在说话

[![换成角色图，再看谁在说话](docs/demos/lipsync.gif)](https://guangtouqiang.lat/blog/frameflow/#lipsync)

[播放原视频 · 有声 · 5.4 秒](https://guangtouqiang.lat/blog/frameflow/#lipsync)

## 开发与验证

运行 `npm test` 执行单元测试。浏览器和联调步骤见[工作区验收](工作区验收.md)与[豆包验收](豆包验收.md)。涉及真实账号时，请先确认素材授权、额度和发送内容。请勿提交本机的 `.env`、`.runtime` 或上传目录。
