# pi-statusline

替换 [Pi](https://github.com/badlogic/pi-mono) 内置 footer 的轻量状态栏扩展。

```
k3.1-pro (high) · ~/project/app · main · [+3 -2] · 1 cp · 3 serv      42 tok/s · 85% · 109k/1M (11%)
```

## 显示内容

左侧：

- **模型 id 和思考强度**：当前激活模型的 id，括号内是 thinking level（off / minimal / low / medium / high / xhigh / max），切换时自动更新。
- **项目路径**：当前工作目录，home 目录缩写为 `~`。路径最多占 37 个终端显示列，超长时优先按目录边界保留末尾，并在开头用 `../` 表示省略。
- **git 分支名**：当前分支，切换分支时自动更新；不在 git 仓库时隐藏。
- **`[+3 -2]`**：工作区相对 `HEAD` 的增删行数（包含已暂存和未暂存的改动，来自 `git diff --numstat HEAD`）。仓库还没有任何提交时回退到未暂存的 diff；未跟踪的文件不计入。
- **`N cp`**：pi-rewind 通过 Pi 标准 `setStatus("rewind", text)` 发布的检查点状态，将传入的 `◆ N checkpoint(s)` 转换为 `N cp`（移除 `◆ `，并把 `checkpoint` / `checkpoints` 缩写为 `cp`），显示在 Git 统计之后、pi-sharp-agents 服务状态之前；未安装 pi-rewind 时不显示该项。
- **`N serv`**：pi-sharp-agents 的 `run_service` 通过标准 extension status key `run-services` 发布的服务状态，显示在 Git 统计和 pi-rewind 检查点状态之后；`0 serv` 也正常显示。未安装 pi-sharp-agents 时不显示该项。

右侧：

- **tok/s**：最近一次正常完成的 assistant 响应的平均输出速度，即 `message_end` 中精确的 `usage.output` 除以首末非空 delta 间隔秒数，四舍五入为整数，以 `N tok/s` 显示，上限 9999 tok/s。计时使用单调时钟 `performance.now()`，起点是首个非空内容 delta（`text_delta`、`thinking_delta`、`toolcall_delta`）到达时刻，终点是最后一个非空 delta 的到达时刻，不包含首 token 前的等待（TTFT/排队/prefill）、最后一个 delta 之后的 finish/usage chunk 等待、消息结束处理耗时和工具执行时间；分子为整次响应总 output tokens、分母为首末 delta 间隔，因此是客户端观测到的平均速度近似。响应生成过程中不更新数值（即使提供商返回非零流式累计 usage 也不更新），照常保留上一次有效值且不附加额外标记。只在 `message_end` 且 `stopReason` 为 `stop`、`toolUse` 或 `length` 时更新；`aborted`、`error` 等其他或非完成状态不覆盖已有值。首末非空 delta 间隔小于 0.5 秒（含只有一个非空 delta 导致间隔为 0）或 `usage.output` 不是有限正数（如缺失、`0`、`NaN`）时不生成新数值，保留上一次有效值；从未取得有效值时显示 `-`。
- **缓存命中率**：只显示百分比（如 `85%`），按最近一次 assistant 消息的 usage 计算：`cacheRead / (input + cacheRead + cacheWrite)`。不支持缓存的模型会显示 `0%`，无法取得有效值时显示 `-`。
- **context**：当前 context 的 token 数和占用百分比（如 `109k/1M (11%)`），超过 70% 变为警告色，超过 90% 变为错误色。`tokens` 无效时分子显示 `?`，`contextWindow` 无效时分母显示 `?`；无法计算百分比时显示 `?%`，两者均无效时为 `?/? (?%)`。

其余扩展通过 `ctx.ui.setStatus()` 设置的状态文本仍会显示在第二行，不会丢失；pi-rewind 的 `rewind` 和 pi-sharp-agents 的 `run-services` 状态按“已兼容插件”章节显示在主状态行，不适用于此规则。

## 已兼容插件

- **pi-rewind**：通过 Pi 标准 `setStatus("rewind", text)` 获取检查点统计，将传入的 `◆ N checkpoint(s)` 转换为 `N cp`（移除 `◆ `，并把 `checkpoint` / `checkpoints` 缩写为 `cp`），如 `· 1 cp`，显示在主状态行 Git 变更统计之后、`run-services` 之前，分隔符 ` · ` 由状态栏添加；去除扩展自带的终端颜色后，统一使用当前主题的 `dim` 色，与路径、分支、Git 统计、普通 serv、分隔符一致，并避免在第二行重复显示。未安装 pi-rewind 时不显示该项，也不影响现有布局。该兼容不直接读取检查点数据，也不增加 pi-rewind 依赖。
- **pi-sharp-agents**：`run_service` 通过 Pi 标准 `ctx.ui.setStatus("run-services", text)` 发布 `N serv` 状态。状态栏保留传入文本及其着色，在主状态行 Git 变更统计和 pi-rewind 检查点状态之后显示，如 `· 3 serv`，分隔符 ` · ` 由状态栏添加；`0 serv` 正常显示，且不会在第二行重复。该兼容不直接读取服务数据，也不增加 pi-sharp-agents 依赖。未安装 pi-statusline 时，原生 Pi TUI 仍通过标准 extension status 显示该状态。

## 安装

```bash
pi install git:github.com/cnzys/pi-statusline
```

或本地加载（不写入配置）：

```bash
pi -e ./path/to/pi-statusline
```

## 开发

```bash
npm install
npx tsc --noEmit
```

`@earendil-works/*` 声明在 `peerDependencies` 中（运行时由 Pi 提供），同时作为 `devDependencies` 安装，仅用于本地类型检查；`pi install` 不会安装开发依赖。
