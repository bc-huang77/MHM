# MHM 项目约定

本仓库是一款独立的横版动作试验场。当前目标是用短关验证借力、动量和空中决策。保留原创建模与插画，不引入其他游戏目录的依赖。

## 入口

- Node.js 22.18+。初次运行 `npm ci`，开发用 `npm run dev`。默认仅监听本机 7381 端口。同一游戏已有服务时复用。
- `src/core/trial.ts` 是固定步长模拟。`src/character/` 管动作、参数和碰撞，`src/levels/` 管房间、章节和路线，`src/render/` 管画面，`src/platform/` 管输入、声音与存档，`src/ui/` 管界面。资源放在 `public/assets/`。
- 模拟只接收按键和关卡数据。使用一个可重放的输入序列定位物理问题。计时、特效、音频和浏览器存储不能修改运动结果。
- 进度依赖稳定的关卡 ID。注意已有存档、演示、自由试跳与正常闯关的边界。改变动作或关卡后复查提示、参考路线和测试断言。

## 工作流

- 涉及角色造型、像素画风、场景、精灵图集或动画时，先读 [美术方向与动作交接](docs/art-direction.md)。已选 B 冷光像素和 06A 单手剑猎人，现有动作仍待重做。可用时加载 `$mhm-art-lab`；本机素材入口为仓库根目录的 `../output/MHM-art-studies/B-01/START.md`。这些参考不属于运行依赖。
- 新增房间、移动平台或调整教学节奏时看 [.agents/skills/mhm-room-design/SKILL.md](.agents/skills/mhm-room-design/SKILL.md)。
- 修改动作参数、处理碰撞或翔虫问题时看 [.agents/skills/mhm-movement-lab/SKILL.md](.agents/skills/mhm-movement-lab/SKILL.md)。
- 项目角色放在 `.codex/agents/`，可按具体任务使用 `mhm_level_designer` 和 `mhm_playtester`。项目技能放在 `.agents/skills/<name>/`。可复用命令集中在 `scripts/`，避免在各技能中复制实现。
- 将已经验证、可以复用的工作流沉淀进技能。场景约定、测量方法和决策取舍放在项目文档。截图、实验日志和用户导出的记录放在受忽略的 `artifacts/`，不纳入公开仓库。

## 验证和交付

运行 `npm run check` 检查类型、模拟测试和离线构建，再运行 `npm run test:browser`。浏览器游戏改动要实际试玩涉及的流程，覆盖开始、核心动作以及胜负或失败重试。自动输入仅是回归证据，注明真实手柄等未使用的设备。

保持资源路径相对入口，核实离线版不请求外部服务。提交前检查工作树、作者和远端，排除凭据、私人上下文与生成缓存。提交或推送遵循当前任务的授权范围。
