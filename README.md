# pi-statusline

替换 [Pi](https://github.com/badlogic/pi-mono) 内置 footer 的轻量状态栏扩展。

```
k3.1-pro (high) · ~/project/app · main · [+3 -2]      42 tok/s · cache 85% · context 11% (109k/1M)
```

## 显示内容

左侧：

- **模型 id 和思考强度**：当前激活模型的 id，括号内是 thinking level（off / minimal / low / medium / high / xhigh / max），切换时自动更新。
- **项目路径**：当前工作目录，home 目录缩写为 `~`。路径最多占 37 个终端显示列，超长时优先按目录边界保留末尾，并在开头用 `../` 表示省略。
- **git 分支名**：当前分支，切换分支时自动更新；不在 git 仓库时隐藏。
- **`[+3 -2]`**：工作区相对 `HEAD` 的增删行数（包含已暂存和未暂存的改动，来自 `git diff --numstat HEAD`）。仓库还没有任何提交时回退到未暂存的 diff；未跟踪的文件不计入。

右侧：

- **tok/s**：本轮所有 assistant 消息的 output tokens 之和除以本轮墙钟时间。流式期间显示进行中的平均值，本轮结束后冻结。
- **cache**：prompt 缓存命中率，按最近一次 assistant 消息的 usage 计算：`cacheRead / (input + cacheRead + cacheWrite)`。不支持缓存的模型会恒为 0%。
- **context**：当前 context 占用百分比和 token 数（如 `11% (109k/1M)`），超过 70% 变为警告色，超过 90% 变为错误色；还没有任何 assistant 消息时显示 `context ?`。

其他扩展通过 `ctx.ui.setStatus()` 设置的状态文本会显示在第二行，不会丢失。

## 安装

```bash
pi install git:github.com/cnzys/pi-statusline
```

或本地加载（不写入配置）：

```bash
pi -e ./path/to/pi-statusline
```

## 附带主题

包内提供可选主题 `pi-statusline-light`。该主题基于 Pi 1.10.0 的内置浅色主题，
将用户消息的普通文字颜色设为 `#d88e7e`，不为用户消息设置额外背景。
标题、行内代码和链接等 Markdown 元素仍使用对应的 `md*` 颜色。

安装包后，主题不会自动启用。执行 `/reload`，然后在 `/settings` 的
**Theme** 中选择 `pi-statusline-light`。

也可以仅为当前启动会话启用：

```bash
pi --use-theme pi-statusline-light
```

未设置 `theme` 时，Pi 默认使用随终端外观动态调整的 `system` 主题。
启用这个静态浅色主题后，其他界面颜色将以内置 `light` 主题为准，
不再跟随 `system` 动态调整；用户消息背景仍使用终端默认颜色。

## 开发

```bash
npm install
npx tsc --noEmit
```

`@earendil-works/*` 声明在 `peerDependencies` 中（运行时由 Pi 提供），同时作为 `devDependencies` 安装，仅用于本地类型检查；`pi install` 不会安装开发依赖。
