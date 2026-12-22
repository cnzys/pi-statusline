# pi-statusline

替换 [Pi](https://github.com/badlogic/pi-mono) 内置 footer 的轻量状态栏扩展。

```
k3.1-pro (high) · ~/project/app · main · [+3 -2] · 1 cp      42 tok/s · 85% · 109k/1M (11%)
```

## 显示内容

左侧：

- **模型 id 和思考强度**：当前激活模型的 id，括号内是 thinking level（off / minimal / low / medium / high / xhigh / max），切换时自动更新。
- **项目路径**：当前工作目录，home 目录缩写为 `~`。路径最多占 37 个终端显示列，超长时优先按目录边界保留末尾，并在开头用 `../` 表示省略。
- **git 分支名**：当前分支，切换分支时自动更新；不在 git 仓库时隐藏。
- **`[+3 -2]`**：工作区相对 `HEAD` 的增删行数（包含已暂存和未暂存的改动，来自 `git diff --numstat HEAD`）。仓库还没有任何提交时回退到未暂存的 diff；未跟踪的文件不计入。

右侧：

- **tok/s**：单次模型响应的 output tokens 除以实际生成耗时。计时从首个非空的文本、推理或工具调用 delta 开始，到 `message_end` 结束，不包含首 token 等待和工具执行时间；使用单调时钟计算间隔。提供商在流式期间返回累计 usage 时显示进行中的平均值，否则在响应结束后显示最终值。无法测量时不生成新数值，从未取得有效值时显示 `-`。
- **缓存命中率**：只显示百分比（如 `85%`），按最近一次 assistant 消息的 usage 计算：`cacheRead / (input + cacheRead + cacheWrite)`。不支持缓存的模型会显示 `0%`，无法取得有效值时显示 `-`。
- **context**：当前 context 的 token 数和占用百分比（如 `109k/1M (11%)`），超过 70% 变为警告色，超过 90% 变为错误色。`tokens` 无效时分子显示 `?`，`contextWindow` 无效时分母显示 `?`；无法计算百分比时显示 `?%`，两者均无效时为 `?/? (?%)`。

其余扩展通过 `ctx.ui.setStatus()` 设置的状态文本仍会显示在第二行，不会丢失；pi-rewind 的 `rewind` 状态按“已兼容插件”章节显示在主状态行，不适用于此规则。

## 已兼容插件

- **pi-rewind**：通过 Pi 标准 `setStatus("rewind", text)` 获取检查点统计，将传入的 `◆ N checkpoint(s)` 转换为 `N cp`（移除 `◆ `，并把 `checkpoint` / `checkpoints` 缩写为 `cp`），如 `· 1 cp`，显示在主状态行 Git 变更统计之后，分隔符 ` · ` 由状态栏添加；保留原着色，并避免在第二行重复显示。未安装 pi-rewind 时不显示该项，也不影响现有布局。该兼容不直接读取检查点数据，也不增加 pi-rewind 依赖。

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
