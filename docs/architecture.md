# 开发地图

## 模拟与显示

游戏使用 TypeScript、Canvas 2D、DOM 和 Web Audio。esbuild 把模块编译为单个离线脚本，源码和素材仍各自独立。构建时复制 `public/` 作为静态根目录。没有服务端游戏逻辑。

| 位置 | 职责 |
| --- | --- |
| [src/main.ts](../src/main.ts) | 标题、选关、解锁、闯关、演示、暂停、结算与终局之间的切换 |
| [src/core/trial.ts](../src/core/trial.ts) | 一个房间的一次尝试，包括按键顺序、移动、碰撞、收集和结果 |
| [src/character/](../src/character/) | 猎人状态、参数、墙面接触、坡面、疾翔、摆荡与借力 |
| [src/levels/](../src/levels/) | 七个独立章节文件、房间类型、关卡顺序、能力说明、输入记录 |
| [src/render/](../src/render/) | 地形缓存、角色图集枢轴、物件、虫丝、轨迹和粒子 |
| [src/platform/](../src/platform/) | 设备输入、合成音乐与音效、本地记录 |
| [src/ui/](../src/ui/) 与 [public/styles/](../public/styles/) | 菜单、按键提示、局内信息与触控布局 |
| [tests/](../tests/) 与 [scripts/](../scripts/) | 物理回归、通关路线、浏览器实测和调参与资源工具 |

浏览器帧只决定本次补跑多少个模拟步。每步耗时 1/120 秒，逻辑画布为 1280 × 720，脚底中心是角色原点。地形使用逻辑像素，y 向下为正。碰撞和资源变化发生在模拟中，画面、音效和记录消费动作事件。玩家按下第一个移动或动作键后才开始计时和移动环境物体。

每间房的演示只保留按键及其时长，在单独的 `Trial` 中运行同一套模拟。演示结束后恢复原实例。游戏逻辑不依赖画面的粒子随机数、帧率、浏览器存储或实际墙钟时间。

## 常见改动

- **调高跳跃**　从 [tuning.ts](../src/character/tuning.ts) 的 `jump`、`gravity` 和 `release` 开始。先记下测量表，再检查旧关卡的按键串和新的可达范围。
- **增加房间**　用 [model.ts](../src/levels/model.ts) 中的地面、金纹树壁、斜坡、刺球和借力物构造关卡。把可通关的输入记录放进 [routes.ts](../src/levels/routes.ts)。详情见 [关卡设计技能](../.agents/skills/mhm-room-design/SKILL.md)。
- **修改主角**　[poses.webp](../public/assets/hunter/poses.webp) 是 4 × 4 的等分图集。第一排是站立、预备、起跳、下落，中间两排是跑动，最后一排是滑铲、疾翔、悬挂和贴墙。图集按比例采样，[actor.ts](../src/render/actor.ts) 中的单帧枢轴以 200 × 200 为参考坐标。
- **改一关的场景**　每个章节的背景与默认地表在 [chapters.ts](../src/levels/chapters.ts) 选择。单块地形的 `skin` 可覆盖外观，`bark` 决定攀墙能力，`scenery` 单独放置布景。改变装饰不应影响碰撞。
- **区分怪物与地形**　`monsters` 存放可踏跃的飞鳐，其坐标表示背部借力点。`platforms` 内的 `rock(x, y, w, orbit(...))` 以左上角定义浮岩，沿平滑往返轨迹运动。每个 `Trial` 维护自己的 `surfaces`，模拟和渲染使用同一份当前坐标。浮岩只承接从上方的落地，站立时传递水平位移并贴合顶面，起跳时解除跟随。
- **增加操作设备**　输入适配器生成同一份按键位掩码。重复触发动作要有释放边沿。修改按键时同步 [pieces.ts](../src/ui/pieces.ts) 和操作指南。

## 资源管线

[public/assets/](../public/assets/) 中的 WebP 与 WOFF2 是可直接使用的交付资源。只需修改单个对象时可以替换同名文件，无需重新生成整套插画。

| 目录 | 内容 |
| --- | --- |
| `hunter/` | 角色动作图集 |
| `objects/` | 出口、翔虫、金环、琥珀、路牌、刺球与可踏跃的飞鳐 |
| `plants/` | 可独立复用的植物、帐篷、矿灯和木箱 |
| `terrain/` | 草地、树干、晶岩和矿坑四种连续壁面 |
| `zones/` | 七张无角色的宽幅场景 |
| `ui/` | 标题主画面和透明标题标识 |
| `fonts/` | 字体子集和原始许可 |

美术处理脚本是可选的离线工具。要重新打整套图集，需要 Python 与 Pillow，在 `artifacts/art/` 提供以下同名源 PNG，并运行 `python scripts/pack_art.py`。批量重打会替换对应的运行时图片，单独美术调整可以直接维护 WebP。

- `cover` 及七张场景 `canopy roots nest falls mine hollow veil` 使用 16∶9 构图。
- `logo`、`hunter`、`objects`、`plants` 使用透明背景。角色为 4 × 4，物件为 3 × 3，装饰为 3 × 4。排列顺序以脚本为准。
- `cliffs` 是 2048 × 2048 的 2 × 2 墙面板。脚本按本版素材的像素边界切图，换图后检查切分边缘和角色脚底。
- 标题插画定下主角外形与色板，再生成各个动作与场景。透明素材通过色键抠图保留边缘。大尺寸中间图和插件状态仅留制作环境。

标题字库来自 [Google Fonts 的 Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc)。需要扩字时，将可变字体和授权文件放到 `artifacts/fonts/noto.ttf` 与 `artifacts/fonts/OFL.txt`。安装 fonttools 和 brotli 后执行 `python scripts/subset_font.py`，它从 HTML 和 TypeScript 选取字符，生成 850 字重子集。普通构建不依赖 Python。

## 存档

`mhm.trials.v1` 中按关卡 ID 存储记录。可继续的房间由顺序表中第一个尚未通关的 ID 推导。计时采用模拟步数，通关收集位按次取并集，最佳时间只取完整通关。自由试跳和演示不写入正式记录。改动房间 ID 或排列时，先考虑已有浏览器存档是否需要迁移。
