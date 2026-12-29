# DSH 工作台 v0.2 — 说明

本地研发状态台，安装在 DeepSeek Harness 的 Web 客户端中。它是单用户、本地运行的任务与证据控制台；浏览器协作（可选）依赖独立的 Chat Bridge 服务与 Edge 扩展，这两个组件不在本仓库中。

## 功能

- 在 DSH 左侧显示“工作台”入口；主面板包含总览、我的状态、任务中心、对话交接、技术会诊、证据/报告。
- 数据默认保存在 `~/.dsh-workbench/database/workbench.db`（Windows：`C:\Users\<你>\.dsh-workbench\database\workbench.db`）（SQLite，WAL 模式）；可用环境变量 `DSH_WORKBENCH_HOME` 改变数据根目录。
- 任务区分执行状态、验收状态、发布批准；运行退出码 0 不会自动成为验收通过。
- GPT 对话支持登记、同一时间只有一个活动对话、交接包和确认接收后的原子切换。
- 如果另外运行了 Chat Bridge（`127.0.0.1:8765`）并加载 Edge 扩展，工作台可显示桥接心跳、路由和消息；未运行时这些面板只显示未连接。
- 不读取 ChatGPT 额度，不自动唤醒 ChatGPT；不执行命令、不修改外部文件。

## 使用

- 在 DSH 左侧点击“工作台”。
- 用 CLI 更新状态、任务和证据（在仓库根目录运行）：

  ```powershell
  node bin\workbenchctl.mjs help
  node bin\workbenchctl.mjs seed      # 首次创建示例数据
  node bin\workbenchctl.mjs list
  ```

- 切换对话：在“对话交接”发起切换并生成交接包，目标对话确认接收后才会切换；未发起或未确认的切换不会改变活动对话。
- 运行测试：`node tests\acceptance.mjs`（使用临时数据目录，不写入真实数据）。

## 未验证项与限制

- 只在 Windows + 当前 DSH 版本上验证过；未验证其他 DSH 版本或其他操作系统。DSH 需要重新加载 bundle 后才会加载新的 host 代码。
- 浏览器桥接依赖 ChatGPT 页面 DOM，属于原型而非官方 API；页面结构变化可能导致回复采集失效；首次加载/刷新会跳过已有历史消息，只采集后续新回复。
- 不读取额度、不自动唤醒 ChatGPT，不保证长时间连续运行、附件和多账号切换。
- 状态由外部（agent 或人）通过 CLI/API 写入，不是进程自动探测。
- 验收：`tests/acceptance.mjs` 共 15 项，全部通过（测试生成的 `tests/artifacts/` 不入库）。
