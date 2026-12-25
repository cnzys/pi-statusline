/**
 * pi-statusline
 *
 * 替换 Pi 内置 footer 的轻量状态栏：
 *
 *   k3.1-pro (high) · ~/project/app · main · [+3 -2]    42 tok/s · 85% · 109k/1M (11%)
 *
 * 左侧：模型 id（思考强度）、当前项目路径、git 分支、工作区增删行数。
 * 右侧：模型输出速度（tok/s）、prompt 缓存命中率、context 占用。
 * run-services 与 rewind 检查点状态显示在左侧 Git 统计后，其他扩展状态显示在第二行。
 */

import { execFile } from "node:child_process";
import { stripVTControlCharacters } from "node:util";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sliceByColumn, stripTerminalSequences, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

interface ThemeLike {
	fg(color: string, text: string): string;
}

interface FooterData {
	getGitBranch(): string | null;
	getExtensionStatuses(): ReadonlyMap<string, string>;
	onBranchChange(callback: () => void): () => void;
}

interface UsageLike {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

interface GitStats {
	added: number;
	deleted: number;
}

const MAX_PROJECT_PATH_WIDTH = 37;
const PATH_OMISSION_PREFIX = "../";

/** 长路径优先按目录边界保留末尾，开头用 ../ 表示省略。 */
export function shortenProjectPath(path: string, maxWidth = MAX_PROJECT_PATH_WIDTH): string {
	if (visibleWidth(path) <= maxWidth) return path;

	const normalizedPath = path.replace(/\\/g, "/");
	const segments = normalizedPath.split("/").filter(Boolean);
	let tail = "";
	// 不把 Windows 的盘符或相对路径的首段接在 ../ 后面。
	for (let i = segments.length - 1; i > 0; i -= 1) {
		const candidate = tail ? `${segments[i]}/${tail}` : segments[i];
		if (visibleWidth(PATH_OMISSION_PREFIX + candidate) > maxWidth) break;
		tail = candidate;
	}
	if (tail) return PATH_OMISSION_PREFIX + tail;

	// 最后一级目录自身就超长时，退化为按终端显示列保留末尾。
	const tailWidth = Math.max(0, maxWidth - visibleWidth(PATH_OMISSION_PREFIX));
	const end = visibleWidth(normalizedPath);
	const slicedTail = sliceByColumn(normalizedPath, Math.max(0, end - tailWidth), tailWidth, true);
	return PATH_OMISSION_PREFIX + slicedTail;
}

function cleanStatusText(text: string): string {
	return text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim();
}

/** 仅替换会破坏单行布局的控制字符，不折叠或修剪可打印文本。 */
function singleLineStatusText(text: string): string {
	return text.replace(/[\r\n\t]/g, " ");
}

/** 与 pi-tui 当前支持的 CSI、OSC 和 APC 序列边界一致。 */
function terminalSequenceLength(text: string, start: number): number {
	if (text[start] !== "\x1b") return 0;
	const next = text[start + 1];
	if (next === "[") {
		for (let i = start + 2; i < text.length; i += 1) {
			if (text[i] === "m" || text[i] === "G" || text[i] === "K" || text[i] === "H" || text[i] === "J") {
				return i + 1 - start;
			}
		}
		return 0;
	}
	if (next === "]" || next === "_") {
		for (let i = start + 2; i < text.length; i += 1) {
			if (text[i] === "\x07") return i + 1 - start;
			if (text[i] === "\x1b" && text[i + 1] === "\\") return i + 2 - start;
		}
	}
	return 0;
}

/** 按可见文本与终端序列交替切分；解析结果与 pi-tui 不一致时拒绝缩写。 */
function splitSupportedTerminalSequences(text: string): string[] | null {
	const parts: string[] = [];
	let plainStart = 0;
	for (let i = 0; i < text.length; i += 1) {
		if (text[i] !== "\x1b") continue;
		const length = terminalSequenceLength(text, i);
		if (length === 0) return null;
		parts.push(text.slice(plainStart, i), text.slice(i, i + length));
		i += length - 1;
		plainStart = i + 1;
	}
	parts.push(text.slice(plainStart));

	const visibleText = parts.filter((_, index) => index % 2 === 0).join("");
	return visibleText === stripTerminalSequences(text) ? parts : null;
}

/** 将完整的 checkpoint 状态缩写为 cp，并保留可见文本之间的终端序列。 */
function abbreviateRewindText(text: string): string {
	const visibleText = stripTerminalSequences(text);
	const match = /^\s*◆\s+(\d+)\s+checkpoints?\s*$/.exec(visibleText);
	if (!match) return text;

	const parts = splitSupportedTerminalSequences(text);
	if (!parts) return text;

	const numberStart = match[0].indexOf(match[1]);
	const numberEnd = numberStart + match[1].length;
	const checkpointStart = match[0].search(/checkpoints?/);
	let visibleIndex = 0;
	let result = "";
	for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
		const part = parts[partIndex];
		if (partIndex % 2 === 1) {
			result += part;
			continue;
		}
		for (let i = 0; i < part.length; i += 1) {
			if (visibleIndex >= numberStart && visibleIndex < numberEnd) result += part[i];
			else if (visibleIndex === checkpointStart) result += " cp";
			visibleIndex += 1;
		}
	}
	return result;
}

/** 组合主状态行与扩展状态第二行；rewind、run-services 依次固定在主行左侧末尾。 */
export function renderStatusLines(
	width: number,
	theme: ThemeLike,
	statuses: ReadonlyMap<string, string>,
	leftParts: string[],
	rightParts: string[],
): string[] {
	const dim = (text: string) => theme.fg("dim", text);
	const SEP = dim(" · ");
	const runServicesText = statuses?.get("run-services");
	const displayRunServicesText =
		typeof runServicesText === "string" ? singleLineStatusText(runServicesText) : "";
	const rewindText = statuses?.get("rewind");
	const displayRewindText =
		typeof rewindText === "string" ? abbreviateRewindText(singleLineStatusText(rewindText)) : "";
	// trim 仅用于判断两种状态是否有可见内容：rewind 显示时去除终端序列并统一应用 dim；
	// run-services 仍保留已着色文本的原色，仅对纯文本应用 dim。
	const hasRunServicesContent = stripVTControlCharacters(displayRunServicesText).trim().length > 0;
	const hasRewindContent = stripVTControlCharacters(displayRewindText).trim().length > 0;
	const mainLeftParts = [...leftParts];
	if (hasRewindContent) mainLeftParts.push(dim(stripTerminalSequences(displayRewindText)));
	if (hasRunServicesContent) {
		// 已着色的状态保留原色，纯文本才跟随 path/git 统计使用 dim。
		const hasTerminalSequences =
			stripVTControlCharacters(displayRunServicesText) !== displayRunServicesText;
		mainLeftParts.push(hasTerminalSequences ? displayRunServicesText : dim(displayRunServicesText));
	}
	const left = mainLeftParts.join(SEP);
	const right = rightParts.join(SEP);

	const leftWidth = visibleWidth(left);
	let line: string;
	if (leftWidth > width) {
		line = truncateToWidth(left, width, "...");
	} else {
		// 空间不够时先截断右侧，再保证左对齐。
		const availableForRight = width - leftWidth - 2;
		const rightText =
			visibleWidth(right) > availableForRight
				? truncateToWidth(right, Math.max(0, availableForRight), "")
				: right;
		const pad = " ".repeat(Math.max(0, width - leftWidth - visibleWidth(rightText)));
		line = left + pad + rightText;
	}

	const lines = [line];
	if (statuses && statuses.size > 0) {
		const parts = Array.from(statuses.entries())
			.filter(([key]) => key !== "run-services" && key !== "rewind")
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([, text]) => cleanStatusText(text))
			.filter(Boolean);
		if (parts.length > 0) lines.push(truncateToWidth(parts.join(" "), width, "..."));
	}
	return lines;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/** 0 -> "0k"，109000 -> "109k"，1000000 -> "1M"。 */
function formatTokens(n: number): string {
	if (n === 0) return "0k";
	if (n < 1000) return `${n}`;
	if (n < 1_000_000) {
		const v = n / 1000;
		return `${v >= 100 ? Math.round(v) : Number(v.toFixed(1))}k`;
	}
	const v = n / 1_000_000;
	return `${v >= 100 ? Math.round(v) : Number(v.toFixed(1))}M`;
}

export default function (pi: ExtensionAPI): void {
	let ctx: ExtensionContext | null = null;
	let requestRender: (() => void) | null = null;

	// ---- tok/s：单次模型响应的 output tokens 除以实际生成耗时。
	// 首个非空 delta 到最后一个非空 delta 计时，仅在正常完成的 message_end 用精确 output 结算；
	// 流式期间与未测量时不改变旧值。
	const MIN_DECODE_MS = 500;
	let outputStartMs: number | null = null;
	let lastDeltaAt: number | null = null;
	let liveTps: number | null = null;

	// ---- git diff 统计：render 是同步的，异步刷新缓存后主动 requestRender。
	let gitStats: GitStats | null = null;
	let gitStatsAvailable = false; // 是否处于 git 仓库且能取到 diff
	let lastGitRefreshMs = 0;
	let gitRefreshing = false;
	let gitTimer: ReturnType<typeof setInterval> | null = null;
	const GIT_REFRESH_INTERVAL_MS = 3000;

	function clampTps(value: number): number {
		// 流式抖动可能算出离谱的瞬时值，限制上限。
		return Math.min(value, 9999);
	}

	function refreshGitStats(force = false): void {
		const cwd = ctx?.cwd ?? process.cwd();
		const now = Date.now();
		if (gitRefreshing) return;
		if (!force && now - lastGitRefreshMs < GIT_REFRESH_INTERVAL_MS) return;
		gitRefreshing = true;
		lastGitRefreshMs = now;

		// `git diff HEAD` 同时覆盖已暂存和未暂存的改动；
		// 仓库还没有任何提交时回退到未暂存的 diff。
		const run = (args: string[], allowFallback: boolean) => {
			execFile("git", ["diff", "--numstat", ...args], { cwd }, (error, stdout) => {
				if (error) {
					if (allowFallback) {
						run([], false);
						return;
					}
					gitRefreshing = false;
					if (gitStatsAvailable) {
						gitStatsAvailable = false;
						gitStats = null;
						requestRender?.();
					}
					return;
				}
				let added = 0;
				let deleted = 0;
				for (const line of stdout.split("\n")) {
					const parts = line.split("\t");
					if (parts.length < 3) continue;
					// 二进制文件的增删列是 "-"，跳过。
					const a = Number(parts[0]);
					const d = Number(parts[1]);
					if (Number.isFinite(a)) added += a;
					if (Number.isFinite(d)) deleted += d;
				}
				gitRefreshing = false;
				const changed =
					!gitStatsAvailable || !gitStats || gitStats.added !== added || gitStats.deleted !== deleted;
				gitStatsAvailable = true;
				gitStats = { added, deleted };
				if (changed) requestRender?.();
			});
		};
		run(["HEAD"], true);
	}

	pi.on("session_start", async (_event, c) => {
		ctx = c;
		if (!c.hasUI || typeof c.ui.setFooter !== "function") return;

		refreshGitStats(true);
		gitTimer = setInterval(() => {
			refreshGitStats();
		}, GIT_REFRESH_INTERVAL_MS);
		gitTimer.unref?.();

		c.ui.setFooter((tui, theme: ThemeLike, footerData: FooterData) => {
			requestRender = () => tui.requestRender();
			const unsubscribe = footerData.onBranchChange(() => {
				refreshGitStats(true);
				tui.requestRender();
			});
			return {
				dispose: unsubscribe,
				invalidate() {},
				render: (width: number): string[] => renderFooter(width, theme, footerData),
			};
		});
	});

	pi.on("session_shutdown", async () => {
		if (gitTimer) {
			clearInterval(gitTimer);
			gitTimer = null;
		}
		requestRender = null;
		ctx = null;
	});

	pi.on("model_select", async (_event, c) => {
		ctx = c;
		requestRender?.();
	});
	pi.on("thinking_level_select", async (_event, c) => {
		ctx = c;
		requestRender?.();
	});
	pi.on("session_tree", async (_event, c) => {
		ctx = c;
		outputStartMs = null;
		lastDeltaAt = null;
		liveTps = null;
		requestRender?.();
	});

	pi.on("message_start", async (event, c) => {
		ctx = c;
		if (event.message.role === "assistant") {
			outputStartMs = null;
			lastDeltaAt = null;
		}
	});

	pi.on("message_update", async (event, c) => {
		ctx = c;
		if (event.message.role !== "assistant") return;
		const streamEvent = event.assistantMessageEvent;
		if (
			streamEvent.type !== "text_delta" &&
			streamEvent.type !== "thinking_delta" &&
			streamEvent.type !== "toolcall_delta"
		) {
			return;
		}
		if (!streamEvent.delta) return;

		const now = performance.now();
		if (outputStartMs === null) outputStartMs = now;
		lastDeltaAt = now;
	});

	pi.on("message_end", async (event, c) => {
		ctx = c;
		if (event.message.role !== "assistant") return;
		const firstDeltaMs = outputStartMs;
		const lastMs = lastDeltaAt;
		outputStartMs = null;
		lastDeltaAt = null;

		const output = event.message.usage?.output;
		const stopReason = event.message.stopReason;
		const isCompleted =
			stopReason === "stop" || stopReason === "toolUse" || stopReason === "length";

		if (isCompleted && firstDeltaMs !== null && lastMs !== null) {
			const elapsedMs = lastMs - firstDeltaMs;
			if (
				typeof output === "number" &&
				Number.isFinite(output) &&
				output > 0 &&
				elapsedMs >= MIN_DECODE_MS
			) {
				liveTps = clampTps((output * 1000) / elapsedMs);
			}
		}
		requestRender?.();
	});

	// 工具执行（bash/edit/write 等）很可能改动了工作区，结束后刷新 diff 统计。
	pi.on("tool_execution_end", async (_event, c) => {
		ctx = c;
		refreshGitStats();
	});

	function readContextUsage(): { tokens: number | null; window: number; percent: number | null } {
		const usage = typeof ctx?.getContextUsage === "function" ? ctx.getContextUsage() : null;
		const record = isRecord(usage) ? usage : null;
		const window =
			typeof record?.contextWindow === "number" && Number.isFinite(record.contextWindow) && record.contextWindow > 0
				? record.contextWindow
				: (ctx?.model?.contextWindow ?? 0);
		const tokens =
			typeof record?.tokens === "number" && Number.isFinite(record.tokens) && record.tokens >= 0
				? record.tokens
				: null;
		if (tokens === null || !Number.isFinite(window) || window <= 0) return { tokens, window, percent: null };
		const percent =
			typeof record?.percent === "number" && Number.isFinite(record.percent)
				? record.percent
				: (tokens / window) * 100;
		return { tokens, window, percent };
	}

	function lastAssistantUsage(): UsageLike | null {
		// 以 unknown 为起点做运行时检查，避免与 SessionEntry 的静态联合类型交叉后窄化异常。
		const branch = ctx?.sessionManager?.getBranch?.() as unknown[] | undefined;
		if (!Array.isArray(branch)) return null;
		for (let i = branch.length - 1; i >= 0; i -= 1) {
			const entry = branch[i];
			if (!isRecord(entry) || entry.type !== "message" || !isRecord(entry.message)) continue;
			const message = entry.message;
			if (message.role !== "assistant" || !isRecord(message.usage)) continue;
			const u = message.usage;
			if (
				typeof u.input === "number" &&
				typeof u.output === "number" &&
				typeof u.cacheRead === "number" &&
				typeof u.cacheWrite === "number"
			) {
				return { input: u.input, output: u.output, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite };
			}
		}
		return null;
	}

	function renderFooter(width: number, theme: ThemeLike, footerData: FooterData): string[] {
		try {
			const dim = (text: string) => theme.fg("dim", text);

			// ---- 左侧：模型（思考强度）· 项目路径 · 分支 · [+a -d] · rewind · run-services
			const leftParts: string[] = [];
			const modelId = ctx?.model?.id || "no-model";
			const thinkingLevel = ctx?.thinkingLevel || "off";
			leftParts.push(theme.fg("accent", modelId) + dim(` (${thinkingLevel})`));

			// 项目路径：home 目录缩写为 ~。Windows 下 cwd 与 HOME/USERPROFILE 的
			// 路径分隔符可能不一致（正斜杠 vs 反斜杠），比较前先统一归一化。
			const cwd = ctx?.cwd ?? process.cwd();
			const home = process.env.HOME || process.env.USERPROFILE;
			let projectPath = cwd;
			if (home) {
				const normalizedCwd = cwd.replace(/\\/g, "/");
				const normalizedHome = home.replace(/\\/g, "/").replace(/\/+$/, "");
				if (normalizedCwd === normalizedHome) projectPath = "~";
				else if (normalizedCwd.startsWith(`${normalizedHome}/`)) {
					projectPath = `~${cwd.slice(normalizedHome.length)}`;
				}
			}
			leftParts.push(dim(shortenProjectPath(projectPath)));
			const branch = footerData.getGitBranch();
			if (branch) leftParts.push(dim(branch));
			if (gitStatsAvailable && gitStats) {
				leftParts.push(dim(`[+${gitStats.added} -${gitStats.deleted}]`));
			}

			// ---- 右侧：tok/s · cache · context
			const rightParts: string[] = [];
			const tpsText =
				liveTps !== null && Number.isFinite(liveTps) && liveTps > 0 ? `${Math.round(liveTps)} tok/s` : "-";
			rightParts.push(dim(tpsText));

			const usage = lastAssistantUsage();
			const promptTokens = usage ? usage.input + usage.cacheRead + usage.cacheWrite : 0;
			const cacheText =
				promptTokens > 0 && usage ? `${Math.round((usage.cacheRead / promptTokens) * 100)}%` : "-";
			rightParts.push(dim(cacheText));

			const { tokens, window, percent } = readContextUsage();
			let contextColor = "dim";
			if (percent !== null && percent > 90) contextColor = "error";
			else if (percent !== null && percent > 70) contextColor = "warning";
			const tokensText = tokens !== null ? formatTokens(tokens) : "?";
			const windowText = Number.isFinite(window) && window > 0 ? formatTokens(window) : "?";
			const percentText = percent !== null ? `${Math.round(percent)}%` : "?%";
			const contextText = `${tokensText}/${windowText} (${percentText})`;
			rightParts.push(theme.fg(contextColor, contextText));

			return renderStatusLines(
				width,
				theme,
				footerData.getExtensionStatuses(),
				leftParts,
				rightParts,
			);
		} catch (error) {
			console.debug("[pi-statusline] Footer render failed:", error);
			return ["pi-statusline: render error"];
		}
	}
}
