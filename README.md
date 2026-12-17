# ClipForge · 开源 AI 视频剪辑工作台

融合 **Shotcut** 的广格式兼容、**Kdenlive** 的专业多轨/关键帧、**OpenShot** 的易用拖放，并原生补齐 **AI 能力** 的开源视频剪辑器原型。

> 本地优先 · AI 原生 · Agent 可编程 · 零依赖即可运行

![status](https://img.shields.io/badge/status-prototype-orange) ![license](https://img.shields.io/badge/license-MIT-blue)

## ✨ 特性

**专业剪辑（博采众长）**
- 多轨时间线：视频 / 音频 / 字幕 / 特效四类轨道
- 片段拖放、分割、修剪、波纹删除、撤销/重做
- 素材库、转场、滤镜、模板预设
- 播放器、时间码、安全框、缩放、快捷键

**文稿与 AI**
- ✍️ **AI 生成文稿** —— 输入主题，选择口播稿/分镜脚本/短视频文案/教程解说，一键生成并可「应用为字幕轨」
- 🔊 **AI 文稿转语音** —— 把文稿合成为带音色/语速控制的配音，自动生成对齐的配音轨 + 同步字幕轨（edge-tts / pyttsx3，缺依赖时 mock）
- 🎞️ **AI 按文稿自动成片** —— 依据文稿从素材库智能选镜、按节奏排序、自动加转场，一键铺满时间线（可配配音）
- 📝 **自动字幕与转写** —— Whisper 本地转写，生成可编辑字幕轨
- 🔇 **智能去静音 / 去口癖** —— VAD 检测静音与填充词，一键标记剪切
- 🎬 **场景检测与智能剪辑** —— 镜头分割、精彩度打分、自动粗剪/短片
- 🤖 **Agent 可编程剪辑** —— 自然语言 → 可撤销的剪辑计划

**转场 / 滤镜 / 模板（可直接应用）**
- 转场：淡入淡出、溶解、擦除、推入、缩放、旋转 —— 点选即应用到选中片段（未选中则应用到所有视频片段）
- 滤镜：明亮、暖色、冷色、电影感、复古、锐化 —— 应用后在预览区实时生效，片段上显示效果徽标
- 模板：6 套整体风格（转场 + 滤镜 + 字幕），一键套用；支持清除与恢复默认
- 效果集中管理：属性面板可单独调整选中片段转场，左侧面板提供清除/重置入口

**架构优势**
- 本地优先：素材与 AI 推理尽量在本机完成
- **零依赖启动**：没有 whisper / ffmpeg / flask 也能以 Mock 模式完整演示
- 同一套引擎同时服务 UI 与 Agent

## 🚀 快速开始

### 方式一：直接看前端（最快）

用浏览器打开 `web/index.html`，或用任意静态服务器：

```bash
cd web
python -m http.server 8000
# 浏览器访问 http://localhost:8000
```

无后端时前端自动使用内置 Mock 数据，所有交互、AI 按钮、Agent 对话都能演示。

### 方式二：启动真实 AI 引擎

```bash
cd server
python server.py 5000          # 零依赖，标准库启动
# 或安装可选依赖启用真实转写/导出：
# pip install -r requirements.txt
```

然后打开前端（方式一），页面状态栏会显示「AI: 真实引擎已连接」，AI 请求自动走后端。

### 完整演示

```bash
# 终端 1：后端
cd server && python server.py 5000
# 终端 2：前端
cd web && python -m http.server 8000
# 浏览器打开 http://localhost:8000
```

## 📁 项目结构

```
clipforge/
├── web/                       # 前端（原生 HTML/CSS/JS，无构建）
│   ├── index.html             # 主界面
│   ├── css/style.css          # Light 主题样式
│   └── js/app.js              # 全部交互逻辑
├── server/                    # 后端（Python 标准库，可选依赖）
│   ├── server.py              # HTTP 服务与路由
│   ├── ai_engine.py           # AI 引擎：真实能力 + Mock 降级
│   └── requirements.txt       # 可选：whisper / PySceneDetect 等
├── docs/
│   └── PRODUCT.md             # 产品方案：博采众长 + AI 能力 + 架构
└── samples/                   # 示例项目
```

## 🔌 API

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/health` | GET | 服务与引擎状态 |
| `/api/transcribe` | POST | 语音转写生成字幕 |
| `/api/detect-silence` | POST | 静音/口癖检测 |
| `/api/detect-scenes` | POST | 场景检测/精彩度打分 |
| `/api/agent` | POST | 自然语言 → 剪辑计划 |
| `/api/export` | POST | ffmpeg 导出 |

请求/响应均为 JSON。缺少依赖时返回结构一致的 Mock 数据（`mode: "mock"`）。

## 🎮 快捷键

| 键 | 功能 |
|----|------|
| `Space` | 播放 / 暂停 |
| `S` | 分割片段 |
| `Delete` | 删除选中片段 |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做 |
| `Ctrl+S` / `Ctrl+O` | 保存 / 打开项目（JSON） |
| `Ctrl+E` | 导出视频 |

**操作说明**：顶部「文件/编辑/AI 工具/视图」菜单均可点击展开并执行对应操作；播放器下方进度条可点击或拖动定位，鼠标悬停显示时间；点击时间标尺也可跳转；双击项目名称可重命名；素材双击或拖入时间线即可添加。

## 🗺 路线图

- **v0.1（当前）**：Web 原型 + 四项 AI 接口 + Agent + 导出
- **v0.2**：关键帧编辑、代理媒体、滤镜链
- **v0.3**：Tauri 桌面封装、独立 MCP Server
- **v1.0**：稳定版 + 插件系统

## 📄 许可

MIT —— 免费用于个人与商业项目。

---

*ClipForge 站在开源社区的肩上：感谢 Shotcut、Kdenlive、OpenShot 以及 Whisper、PySceneDetect 等项目的贡献。*
