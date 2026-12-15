# 开发地图

## 模拟与显示

游戏使用 TypeScript、Canvas 2D、DOM 和 Web Audio。esbuild 把模块编译为单个离线脚本，源码和素材仍各自独立。构建时复制 `public/` 作为静态根目录。没有服务端游戏逻辑。

| 位置 | 职责 |
| --- | --- |
| [src/main.ts](../src/main.ts) | 标题、选关、解锁、闯关、演示、暂停、结算与终局之间的切换 |
| [src/core/trial.ts](../src/core/trial.ts) | 一个房间的一次尝试，包括按键顺序、移动、碰撞、收集和结果 |
| [src/character/](../src/character/) | 猎人状态、参数、墙面接触、坡面、疾翔、摆荡与借力 |
| [src/combat/](../src/combat/) | 剑盾招式、敌人决策、部位判定、中毒与战斗演示 |
| [src/levels/](../src/levels/) | 七个独立章节文件、房间类型、关卡顺序、能力说明、输入记录 |
| [src/render/](../src/render/) | 地形缓存、角色图集枢轴、物件、虫丝、轨迹和粒子 |
| [src/platform/](../src/platform/) | 设备输入、合成音乐与音效、本地记录 |
| [src/ui/](../src/ui/) 与 [public/styles/](../public/styles/) | 菜单、按键提示、局内信息与触控布局 |
| [tests/](../tests/) 与 [scripts/](../scripts/) | 物理回归、通关路线、浏览器实测和调参与资源工具 |

浏览器帧只决定本次补跑多少个模拟步。每步耗时 1/120 秒，逻辑画布为 1280 × 720，脚底中心是角色原点。地形使用逻辑像素，y 向下为正。碰撞和资源变化发生在模拟中，画面、音效和记录消费动作事件。玩家按下第一个移动或动作键后才开始计时和移动环境物体。

每间房的演示只保留按键及其时长，在单独的 `Trial` 中运行同一套模拟。演示结束后恢复原实例。游戏逻辑不依赖画面的粒子随机数、帧率、浏览器存储或实际墙钟时间。

## 独立战斗房

[战斗房](../src/levels/arenas.ts) 和普通房间共享地形、出生点、120 Hz 步长和猎人移动。只有带 `arena` 的房间会创建 [Fight](../src/combat/fight.ts)。每步先消费输入和命中停顿，再执行移动、攻击、敌人行为、飞行物与胜负判定。战斗输入位在移动试炼中会被屏蔽。战斗房独立于章节数组，存档层也拒绝记录这些房间。

攻击按实际曝光的动作格启用。剑盾连击有两个独立的命中段，每段对同一个目标最多结算一次。敌人预备时锁定方向和目标。头部、吻端、尾尖和肩部位置来自三维动作导出的关节点表，表中 y 向上，运行时变为画布坐标。翼蛇龙额外记录每帧最低点以处理收翼落地。渲染器根据位置调整焦距，镜头、音效和特效不参与碰撞。

[演示按键](../src/combat/demos.ts) 复用输入回放器。`A`、`B`、`G` 对应连斩、盾击、举盾，`J` 仍然表示跳跃。战斗演示和普通试炼一样在独立实例中播放，结束后回到原进度。

## 常见改动

- **调高跳跃**　从 [tuning.ts](../src/character/tuning.ts) 的 `jump`、`gravity` 和 `release` 开始。先记下测量表，再检查旧关卡的按键串和新的可达范围。
- **增加房间**　用 [model.ts](../src/levels/model.ts) 中的地面、金纹树壁、斜坡、刺球和借力物构造关卡。把可通关的输入记录放进 [routes.ts](../src/levels/routes.ts)。详情见 [关卡设计技能](../.agents/skills/mhm-room-design/SKILL.md)。
- **修改主角**　[动作与帧区间](art-direction.md) 记录了 06A 的图集、锚点和可编辑来源。修改 [动作采样](../src/render/actor.ts) 后同步运行逐关回放。
- **改一关的场景**　每个章节的背景与默认地表在 [chapters.ts](../src/levels/chapters.ts) 选择。单块地形的 `skin` 可覆盖外观，`bark` 决定攀墙能力。房间可以用 `backdrop` 覆盖章节远景，例如 06-3 的蜕变巢穴。改变装饰不应影响碰撞。
- **区分怪物与地形**　`monsters` 存放可踏跃的飞鳐，其坐标表示背部借力点。`platforms` 内的 `rock(x, y, w, orbit(...))` 以左上角定义涌泉岩，沿平滑往返轨迹运动。每个 `Trial` 维护自己的 `surfaces`，模拟和渲染使用同一份当前坐标。涌泉岩只承接从上方的落地，站立时传递水平位移并贴合顶面，起跳时解除跟随。
- **增加操作设备**　输入适配器生成同一份按键位掩码。重复触发动作要有释放边沿。修改按键时同步 [pieces.ts](../src/ui/pieces.ts) 和操作指南。

## 资源管线

[public/assets/](../public/assets/) 中的 PNG、WebP、SVG 与 WOFF2 是可直接使用的交付资源。只需修改单个对象时可以替换同名文件，无需重新生成整套插画。

| 目录 | 内容 |
| --- | --- |
| `hunter/` | 角色动作图集 |
| `beasts/` | 贼龙、翼蛇龙、毒狗龙王图集和毒雾序列 |
| `objects/` | 出口、翔虫、藤环、琥珀、刺球与可踏跃的飞鳐 |
| `plants/` | 蕨类、垂藤、菌类和碎岩 |
| `terrain/` | 覆苔岩壁、树根和页岩 |
| `zones/` | 七个章节的远景与蜕变巢穴 |
| `ui/` | 标题主画面和透明标题标识 |
| `fonts/` | 字体子集和原始许可 |

所有运行资源都随项目提供。可选的 [像素制图脚本](../scripts/cold.py) 使用 Python、NumPy 和 Pillow。制作机的 `artifacts/habitat/` 保存八张远景、标题 `title` 和页岩 `shale` 的 PNG 原稿。`artifacts/cold/` 保存物件 `relics` 与植物 `foliage` 两张透明九宫格。藤环由脚本单独绘制，树根和覆苔岩壁从 `artifacts/legacy/` 的旧画稿重新调色。旧版打包工具 `scripts/pack_art.py` 只向该缓存目录输出。制作源和截图不参与游戏构建。

标题字库来自 [Google Fonts 的 Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc)。需要扩字时，将可变字体和授权文件放到 `artifacts/fonts/noto.ttf` 与 `artifacts/fonts/OFL.txt`。安装 fonttools 和 brotli 后执行 `python scripts/subset_font.py`，它从 HTML 和 TypeScript 选取字符，生成 850 字重子集。普通构建不依赖 Python。

### 重画战斗素材

普通构建直接使用已打包的 WebP。需要重新导出模型时，先按 [美术交接](art-direction.md) 备好本机的参考图和 Pillow、NumPy。怪物正交图在 `artifacts/combat/reference/` 下，分别命名为 `em059-orthographic.png`、`ems019-orthographic.png` 和 `ems049-orthographic.png`。两张小怪补充图用同一编号加 `-detail.png`。原始图片的比例和像素坐标要与这批图一致。

```sh
python -B scripts/combat_art.py reference
node scripts/bestiary/export.mjs
python -B scripts/combat_art.py jagras remobra wroggi miasma
node scripts/bestiary/models.mjs
```

导出器同时更新图格和碰撞点。只重画一只时，第二、三行都可只带该怪物的英文标识。最后一行可选，向忽略目录写入中立姿势的 GLB。动作由各自模型脚本驱动，GLB 不含骨骼动画。重打包猎人可用 `python -B scripts/combat_art.py --hunter ../output/MHM-art-studies/B-07`。两张场景原稿是本机 `artifacts/combat/shower.png` 和 `cistern.png`，用 `python -B scripts/combat_art.py shower cistern portrait` 生成远景及头像。

## 存档

`mhm.trials.v1` 中按关卡 ID 存储记录。可继续的房间由顺序表中第一个尚未通关的 ID 推导。计时采用模拟步数，通关收集位按次取并集，最佳时间只取完整通关。自由试跳和演示不写入正式记录。改动房间 ID 或排列时，先考虑已有浏览器存档是否需要迁移。
