import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { stripVTControlCharacters } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, visibleWidth } from "@earendil-works/pi-tui";
import extension, { renderStatusLines } from "../extensions/index.ts";

const theme = { fg: (_color: string, text: string) => text };
const leftParts = ["model (high)", "~/project/app", "main", "[+3 -2]"];
const rightParts = ["42 tok/s", "85%", "109k/1M (11%)"];
const rewindOne = "\x1b[38;5;214m◆ 1 checkpoint\x1b[39m";
const rewindMany = "\x1b[38;5;214m◆ 2 checkpoints\x1b[39m";
const rewindOneCp = "1 cp";
const rewindManyCp = "2 cp";
const runServices = "\x1b[38;5;214m3 serv\x1b[39m";

function render(width: number, statuses: ReadonlyMap<string, string>): string[] {
	return renderStatusLines(width, theme, statuses, leftParts, rightParts);
}

test("places abbreviated rewind after git stats on the main line without duplicating it", () => {
	for (const [rewind, abbreviated] of [
		[rewindOne, rewindOneCp],
		[rewindMany, rewindManyCp],
	]) {
		const lines = render(120, new Map([["rewind", rewind]]));
		assert.equal(lines.length, 1);
		assert.ok(lines[0].includes(`[+3 -2] · ${abbreviated}`));
		assert.equal(lines[0].split(abbreviated).length - 1, 1);
		assert.ok(!lines[0].includes("checkpoint"));
		assert.equal(visibleWidth(lines[0]), 120);
	}
});

test("abbreviates singular and plural checkpoint statuses without ANSI", () => {
	for (const [rewind, abbreviated] of [
		["◆ 1 checkpoint", "1 cp"],
		["◆ 2 checkpoints", "2 cp"],
	]) {
		const lines = render(120, new Map([["rewind", rewind]]));
		assert.equal(lines.length, 1);
		assert.ok(lines[0].includes(`[+3 -2] · ${abbreviated}`));
		assert.ok(!lines[0].includes("checkpoint"));
	}
});

test("applies theme dim to abbreviated checkpoint text instead of preserving its ANSI color codes", () => {
	const dim = (text: string) => `\x1b[2m${text}\x1b[22m`;
	const coloredTheme = {
		fg: (color: string, text: string) => (color === "dim" ? dim(text) : text),
	};
	const rewind = "\x1b[38;5;214m  ◆  1  checkpoint  \x1b[39m";
	const lines = renderStatusLines(120, coloredTheme, new Map([["rewind", rewind]]), leftParts, rightParts);
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2]${dim(" · ")}${dim(rewindOneCp)}`));
	assert.ok(!lines[0].includes("38;5;214m"));
});

test("abbreviates checkpoint text inside OSC 8 hyperlinks and strips the hyperlink from rendering", () => {
	const open = "\x1b]8;;https://example.com\x1b\\";
	const close = "\x1b]8;;\x1b\\";
	const dim = (text: string) => `\x1b[2m${text}\x1b[22m`;
	const coloredTheme = {
		fg: (color: string, text: string) => (color === "dim" ? dim(text) : text),
	};
	const rewind = `${open}◆ 2 checkpoints${close}`;
	const lines = renderStatusLines(120, coloredTheme, new Map([["rewind", rewind]]), leftParts, rightParts);
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2]${dim(" · ")}${dim(rewindManyCp)}`));
	assert.ok(!lines[0].includes("checkpoint"));
	assert.ok(!lines[0].includes(open));
	assert.ok(!lines[0].includes(close));
});

test("preserves rewind text when pi-tui cannot parse its terminal sequences", () => {
	const rewind = "\x9b38;5;214m◆ 1 checkpoint\x9b39m";
	assert.equal(stripVTControlCharacters(rewind), "◆ 1 checkpoint");
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${rewind}`));
	assert.equal(lines[0].split(rewind).length - 1, 1);
});

test("strips ANSI from non-matching rewind text when rendering", () => {
	for (const rewind of [
		"◆ 1 checkpoint available",
		"prefix ◆ 1 checkpoint",
		"◆ 1 checkpoint suffix",
		"◆ checkpoints: 2",
		"◆ 2 checkpointing",
		"◆ x checkpoints",
		"◆ 1.5 checkpoints",
		"\x1b[38;5;214m  ◆  2  checkpoints available  \x1b[39m",
	]) {
		const lines = render(120, new Map([["rewind", rewind]]));
		const expected = stripTerminalSequences(rewind);
		assert.equal(lines.length, 1);
		assert.ok(lines[0].includes(`[+3 -2] · ${expected}`));
		assert.equal(lines[0].split(expected).length - 1, 1);
	}
});

test("does not add a separator for ANSI-only or ANSI-wrapped whitespace", () => {
	const left = leftParts.join(" · ");
	for (const rewind of [
		"\x1b[38;5;214m\x1b[39m",
		"\x1b[38;5;214m   \x1b[39m",
		"\x1b[38;5;214m\x1b[39m  \t  ",
	]) {
		const lines = render(120, new Map([["rewind", rewind]]));
		assert.equal(lines.length, 1);
		assert.ok(lines[0].startsWith(`${left}  `));
	}
});

test("abbreviates checkpoint text after normalizing line breaks", () => {
	const rewind = "\x1b[38;5;214m◆  1\x1b[39m\ncheckpoint";
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	const abbreviated = "1 cp";
	assert.ok(lines[0].includes(`[+3 -2] · ${abbreviated}`));
	assert.ok(!lines[0].includes("\n"));
});

test("colors abbreviated rewind and its separator with theme dim output", () => {
	const dim = (text: string) => `\x1b[2m${text}\x1b[22m`;
	const coloredTheme = {
		fg: (color: string, text: string) => (color === "dim" ? dim(text) : text),
	};
	const lines = renderStatusLines(
		120,
		coloredTheme,
		new Map([["rewind", rewindOne]]),
		leftParts,
		rightParts,
	);
	assert.ok(lines[0].includes(`[+3 -2]${dim(" · ")}${dim(rewindOneCp)}`));
	assert.ok(!lines[0].includes("38;5;214m"));
});

test("does not add a separator when rewind is absent", () => {
	const lines = render(120, new Map());
	const left = leftParts.join(" · ");
	assert.equal(lines.length, 1);
	assert.ok(lines[0].startsWith(`${left}  `));
});

test("ignores an empty rewind status", () => {
	const lines = render(120, new Map([["rewind", " \t\n "]]));
	const left = leftParts.join(" · ");
	assert.equal(lines.length, 1);
	assert.ok(lines[0].startsWith(`${left}  `));
});

test("places run-services after git stats on the main line without duplicating it", () => {
	const lines = render(120, new Map([["run-services", "3 serv"]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · 3 serv`));
	assert.equal(lines[0].split("3 serv").length - 1, 1);
	assert.equal(visibleWidth(lines[0]), 120);
});

test("displays zero run-services", () => {
	const lines = render(120, new Map([["run-services", "0 serv"]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · 0 serv`));
	assert.equal(lines[0].split("0 serv").length - 1, 1);
});

test("colors plain run-services text and its separator with dim", () => {
	const dim = (text: string) => `\x1b[2m${text}\x1b[22m`;
	const coloredTheme = {
		fg: (color: string, text: string) => (color === "dim" ? dim(text) : text),
	};
	for (const text of ["0 serv", "3 serv"]) {
		const lines = renderStatusLines(
			120,
			coloredTheme,
			new Map([["run-services", text]]),
			leftParts,
			rightParts,
		);
		assert.equal(lines.length, 1);
		assert.ok(lines[0].includes(`[+3 -2]${dim(" · ")}${dim(text)}`));
	}
});

test("does not add a separator for absent or blank run-services", () => {
	const left = leftParts.join(" · ");
	for (const statuses of [
		new Map<string, string>(),
		new Map([["run-services", ""]]),
		new Map([["run-services", " \t\n "]]),
		new Map([["run-services", "\x1b[38;5;214m\x1b[39m"]]),
		new Map([["run-services", "\x1b[38;5;214m  \t \x1b[39m"]]),
	]) {
		const lines = render(120, statuses);
		assert.equal(lines.length, 1);
		assert.ok(lines[0].startsWith(`${left}  `));
		assert.ok(!lines[0].includes("serv"));
	}
});

test("places run-services after rewind on the main line", () => {
	const lines = render(
		120,
		new Map([
			["rewind", rewindOne],
			["run-services", "3 serv"],
		]),
	);
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${rewindOneCp} · 3 serv`));
});

test("preserves run-services ANSI color codes", () => {
	const lines = render(120, new Map([["run-services", runServices]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${runServices}`));
	assert.equal(lines[0].split(runServices).length - 1, 1);

	const dim = (text: string) => `\x1b[2m${text}\x1b[22m`;
	const coloredTheme = {
		fg: (color: string, text: string) => (color === "dim" ? dim(text) : text),
	};
	const coloredLines = renderStatusLines(
		120,
		coloredTheme,
		new Map([["run-services", runServices]]),
		leftParts,
		rightParts,
	);
	assert.ok(coloredLines[0].includes(`[+3 -2]${dim(" · ")}${runServices}`));
	assert.ok(!coloredLines[0].includes(dim(runServices)));
});

test("keeps other extension statuses sorted and sanitized on the second line", () => {
	const lines = render(
		120,
		new Map([
			["zeta", " zeta\t  status "],
			["rewind", rewindOne],
			["run-services", "3 serv"],
			["alpha", "  alpha   \n  status  "],
		]),
	);
	assert.equal(lines.length, 2);
	assert.ok(lines[0].includes(`${rewindOneCp} · 3 serv`));
	assert.equal(lines[1], "alpha status zeta status");
	assert.ok(!lines[1].includes("checkpoint"));
	assert.ok(!lines[1].includes("serv"));
});

test("truncates an overlong left side without leaking right-side content", () => {
	const lines = render(24, new Map([["rewind", rewindMany]]));
	assert.equal(lines.length, 1);
	assert.ok(visibleWidth(lines[0]) <= 24);
	assert.ok(stripVTControlCharacters(lines[0]).endsWith("..."));
	assert.ok(!lines[0].includes("tok/s"));
});

test("truncates run-services with the overlong left side without leaking right-side content", () => {
	const left = leftParts.join(" · ");
	const width = visibleWidth(left) + 8;
	const lines = render(width, new Map([["run-services", "3 serv"]]));
	assert.equal(lines.length, 1);
	assert.ok(visibleWidth(lines[0]) <= width);
	assert.ok(stripVTControlCharacters(lines[0]).startsWith(left));
	assert.ok(stripVTControlCharacters(lines[0]).includes(" · 3 "));
	assert.ok(stripVTControlCharacters(lines[0]).endsWith("..."));
	assert.ok(!lines[0].includes("tok/s"));
});

test("truncates the right side while preserving left/right spacing", () => {
	const statuses = new Map([["rewind", rewindOne]]);
	const left = [...leftParts, rewindOneCp].join(" · ");
	const width = visibleWidth(left) + 8;
	const lines = render(width, statuses);
	assert.equal(lines.length, 1);
	assert.ok(lines[0].startsWith(left));
	const remainder = lines[0].slice(left.length);
	assert.equal(visibleWidth(remainder), 8);
	assert.equal(visibleWidth(lines[0]), width);
});

test("right-aligns the right side when space permits", () => {
	const lines = render(120, new Map([["rewind", rewindOne]]));
	assert.ok(lines[0].endsWith(rightParts.join(" · ")));
	assert.equal(visibleWidth(lines[0]), 120);
});

test("still truncates the generic second line on narrow screens", () => {
	const lines = render(10, new Map([["other", "a very long extension status"]]));
	assert.equal(lines.length, 2);
	assert.ok(visibleWidth(lines[1]) <= 10);
	assert.ok(stripVTControlCharacters(lines[1]).endsWith("..."));
});

type EventHandler = (event: any, c: any) => Promise<unknown>;

interface FooterInstance {
	render(width: number): string[];
	dispose?(): void;
}

interface HarnessOverrides {
	theme?: { fg(color: string, text: string): string };
	modelId?: string;
	hasModel?: boolean;
	thinkingLevel?: string;
}

async function createTpsHarness(
	t: TestContext,
	clock: { nowMs: number },
	overrides: HarnessOverrides = {},
) {
	const handlers = new Map<string, EventHandler>();
	let footerFactory:
		| ((tui: unknown, theme: unknown, footerData: unknown) => FooterInstance)
		| undefined;

	const ctx: {
		cwd: string;
		hasUI: boolean;
		model?: { id: string; contextWindow: number };
		thinkingLevel?: string;
		sessionManager: { getBranch(): unknown[] };
		ui: {
			setFooter(factory: (tui: unknown, theme: unknown, footerData: unknown) => FooterInstance): void;
		};
	} = {
		cwd: process.cwd(),
		hasUI: true,
		model: { id: "test-model", contextWindow: 100000 },
		sessionManager: { getBranch: () => [] },
		ui: {
			setFooter(factory: (tui: unknown, theme: unknown, footerData: unknown) => FooterInstance) {
				footerFactory = factory;
			},
		},
	};

	// 覆盖项只修改 ctx 初始值，默认路径与原行为完全等价，兼容既有 tok/s 测试。
	if (overrides.hasModel === false) {
		delete ctx.model;
	} else if (overrides.modelId !== undefined) {
		ctx.model = { id: overrides.modelId, contextWindow: 100000 };
	}
	if (overrides.thinkingLevel !== undefined) {
		ctx.thinkingLevel = overrides.thinkingLevel;
	}

	const piMock = {
		on(event: string, handler: EventHandler) {
			handlers.set(event, handler);
		},
	};

	extension(piMock as unknown as ExtensionAPI);
	await handlers.get("session_start")?.({}, ctx);

	const footerData = {
		getGitBranch: () => null,
		getExtensionStatuses: () => new Map<string, string>(),
		onBranchChange: () => () => {},
	};
	const tuiMock = { requestRender() {} };
	const footerInstance = footerFactory?.(tuiMock, overrides.theme ?? theme, footerData);
	assert.ok(footerInstance, "footer factory should be installed on session_start");
	const footer: FooterInstance = footerInstance;

	t.after(async () => {
		await handlers.get("session_shutdown")?.({}, ctx);
		footer.dispose?.();
	});

	async function emit(event: string, payload: Record<string, unknown>) {
		await handlers.get(event)?.(payload, ctx);
	}

	function tpsText(): string {
		const lines = footer.render(240).map((line) => stripVTControlCharacters(line));
		const match = /(\d+ tok\/s|-) · [^·]+ · [^·]+$/.exec(lines[0]);
		assert.ok(match, `unexpected footer line: ${lines[0]}`);
		return match[1];
	}

	async function messageStart(role = "assistant") {
		await emit("message_start", { message: { role } });
	}

	async function messageUpdate(
		atMs: number,
		type: string,
		delta: string,
		output: number | undefined = 0,
	) {
		clock.nowMs = atMs;
		await emit("message_update", {
			message: { role: "assistant", usage: output === undefined ? undefined : { output } },
			assistantMessageEvent: { type, delta },
		});
	}

	async function messageEnd(
		stopReason: string | undefined,
		usage: { output: number } | undefined,
		role = "assistant",
	) {
		await emit("message_end", { message: { role, stopReason, usage } });
	}

	async function runStream(options: {
		startMs: number;
		endMs: number;
		stopReason?: string;
		output?: number;
	}) {
		const { startMs, endMs, output = 100 } = options;
		const stopReason = "stopReason" in options ? options.stopReason : "stop";
		await messageStart();
		await messageUpdate(startMs, "text_delta", "a", 0);
		await messageUpdate(endMs, "text_delta", "b", 0);
		clock.nowMs = endMs + 5000;
		await messageEnd(stopReason, { output });
	}

	return { clock, emit, tpsText, messageStart, messageUpdate, messageEnd, runStream, footer };
}

function mockClock(t: TestContext, initialMs = 0) {
	const clock = { nowMs: initialMs };
	t.mock.method(performance, "now", () => clock.nowMs);
	return clock;
}

// 用显式标记包裹每个颜色 token，便于断言模型段整段取色与“其余信息仍为 dim”。
const markupTheme = { fg: (color: string, text: string) => `<${color}>${text}</${color}>` };

test("模型段整段使用 accent：step-5 (high) 首行开头同色且无 dim", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock, {
		theme: markupTheme,
		modelId: "step-5",
		thinkingLevel: "high",
	});
	const lines = h.footer.render(240);
	const line = lines[0];
	assert.ok(line.startsWith("<accent>step-5 (high)</accent>"));
	// 模型段（含后缀）不得由 dim 包裹，也不得残留单独的模型 id 取色。
	assert.ok(!line.includes("<dim> (high)</dim>"));
	assert.ok(!line.includes("<dim>step-5</dim>"));
	// 紧随其后的分隔符与其余左侧信息仍为 dim。
	assert.ok(line.includes("</accent><dim> · </dim>"));
});

test("模型段后缀覆盖各 thinking 级别并回退 off/缺失", async (t) => {
	const clock = mockClock(t);
	for (const level of ["off", "minimal", "low", "medium", "high", "xhigh", "max"]) {
		const h = await createTpsHarness(t, clock, {
			theme: markupTheme,
			modelId: "step-5",
			thinkingLevel: level,
		});
		assert.ok(
			h.footer.render(240)[0].startsWith(`<accent>step-5 (${level})</accent>`),
			`level ${level}`,
		);
	}

	// thinkingLevel 缺失时回退 off，且整段仍在 accent 内。
	const noLevel = await createTpsHarness(t, clock, { theme: markupTheme, modelId: "step-5" });
	assert.ok(noLevel.footer.render(240)[0].startsWith("<accent>step-5 (off)</accent>"));

	// model 缺失时回退 no-model，同样整段 accent。
	const noModel = await createTpsHarness(t, clock, {
		theme: markupTheme,
		hasModel: false,
		thinkingLevel: "high",
	});
	assert.ok(noModel.footer.render(240)[0].startsWith("<accent>no-model (high)</accent>"));
});

test("模型段可见文本与宽度不因取色改动而回归", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock, {
		theme: markupTheme,
		modelId: "step-5",
		thinkingLevel: "high",
	});
	const raw = h.footer.render(240)[0];
	// markupTheme 的颜色标记不是 ANSI 序列，需先剥离标记再核对可见文本。
	const visible = stripVTControlCharacters(raw).replace(/<\/?[a-z]+>/g, "");
	assert.ok(visible.startsWith("step-5 (high)"));
	// 取色标记不改变可见宽度：模型段宽度为 13，与取色方式无关。
	assert.equal(visibleWidth("step-5 (high)"), 13);
	assert.ok(!visible.includes("  ("));
	// 未改动路径下默认 theme 仍输出纯文本模型段，既有行为不受影响。
	const plain = await createTpsHarness(t, clock, { modelId: "step-5", thinkingLevel: "high" });
	assert.ok(stripVTControlCharacters(plain.footer.render(240)[0]).startsWith("step-5 (high)"));
});

test("tok/s: 首轮无值显示 - 且无流式 preview，结算使用最后非空 delta 时刻", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	assert.equal(h.tpsText(), "-");
	await h.messageStart();
	await h.messageUpdate(1000, "text_delta", "hello", 10);
	assert.equal(h.tpsText(), "-");
	await h.messageUpdate(3500, "text_delta", "world", 50);
	assert.equal(h.tpsText(), "-");

	clock.nowMs = 20000;
	await h.messageEnd("stop", { output: 100 });
	assert.equal(h.tpsText(), "40 tok/s");
});

test("tok/s: Kimi 流式 usage=0 期间保留旧值，正常结束后结算", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	await h.messageStart();
	await h.messageUpdate(1000, "text_delta", "a", 0);
	assert.equal(h.tpsText(), "-");
	await h.messageUpdate(5000, "thinking_delta", "b", 0);
	assert.equal(h.tpsText(), "-");
	await h.messageUpdate(9000, "text_delta", "c", 0);
	assert.equal(h.tpsText(), "-");

	clock.nowMs = 60000;
	await h.messageEnd("stop", { output: 240 });
	assert.equal(h.tpsText(), "30 tok/s");

	await h.messageStart();
	await h.messageUpdate(70000, "text_delta", "d", 0);
	assert.equal(h.tpsText(), "30 tok/s");
	await h.messageUpdate(75000, "toolcall_delta", "{}", 0);
	assert.equal(h.tpsText(), "30 tok/s");
	await h.messageUpdate(78000, "toolcall_delta", "", 0);
	assert.equal(h.tpsText(), "30 tok/s");
	await h.messageUpdate(80000, "text_delta", "e", 0);
	assert.equal(h.tpsText(), "30 tok/s");

	clock.nowMs = 95000;
	await h.messageEnd("stop", { output: 120 });
	assert.equal(h.tpsText(), "12 tok/s");
});

test("tok/s: stopReason 白名单与 usage 校验", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	await h.runStream({ startMs: 1000, endMs: 3500, output: 100 });
	assert.equal(h.tpsText(), "40 tok/s");

	const nonCompleted = ["aborted", "error", "pending", "deferred", undefined, "unknown"];
	for (let i = 0; i < nonCompleted.length; i += 1) {
		const base = 10000 + i * 10000;
		await h.runStream({ startMs: base, endMs: base + 1000, stopReason: nonCompleted[i], output: 500 });
		assert.equal(h.tpsText(), "40 tok/s");
	}

	// 非完成态不得残留计时状态污染下一轮。
	await h.messageStart();
	await h.messageUpdate(90000, "text_delta", "stale", 0);
	await h.messageEnd("aborted", { output: 500 });
	await h.messageUpdate(91000, "text_delta", "after-abort", 0);
	await h.messageEnd("stop", { output: 100 });
	assert.equal(h.tpsText(), "40 tok/s");

	// 全新 harness 无旧值时 aborted 仍为 "-"。
	const fresh = await createTpsHarness(t, clock);
	await fresh.runStream({ startMs: 1000, endMs: 2000, stopReason: "aborted", output: 500 });
	assert.equal(fresh.tpsText(), "-");

	const positiveReasons = ["stop", "toolUse", "length"];
	for (let i = 0; i < positiveReasons.length; i += 1) {
		const base = 200000 + i * 10000;
		await h.runStream({
			startMs: base,
			endMs: base + 1000,
			stopReason: positiveReasons[i],
			output: (i + 1) * 100,
		});
		assert.equal(h.tpsText(), `${(i + 1) * 100} tok/s`);
	}

	for (const badOutput of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
		const base = clock.nowMs + 10000;
		await h.messageStart();
		await h.messageUpdate(base, "text_delta", "x", 0);
		await h.messageUpdate(base + 1000, "text_delta", "y", 0);
		await h.messageEnd("stop", { output: badOutput });
		assert.equal(h.tpsText(), "300 tok/s");
	}

	const missingUsageBase = clock.nowMs + 10000;
	await h.messageStart();
	await h.messageUpdate(missingUsageBase, "text_delta", "x", 0);
	await h.messageUpdate(missingUsageBase + 1000, "text_delta", "y", 0);
	await h.messageEnd("stop", undefined);
	assert.equal(h.tpsText(), "300 tok/s");

	const nonAssistantBase = missingUsageBase + 10000;
	await h.messageStart();
	await h.messageUpdate(nonAssistantBase, "text_delta", "x", 0);
	await h.messageUpdate(nonAssistantBase + 1000, "text_delta", "y", 0);
	await h.messageEnd("stop", { output: 900 }, "toolResult");
	assert.equal(h.tpsText(), "300 tok/s");
});

test("tok/s: lastDeltaAt 排除尾部延迟与 *_end 事件干扰", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	clock.nowMs = 500;
	await h.emit("message_update", {
		message: { role: "assistant", usage: { output: 0 } },
		assistantMessageEvent: { type: "text_start" },
	});
	await h.messageStart();
	await h.messageUpdate(1000, "text_delta", "a", 10);
	await h.messageUpdate(3000, "text_delta", "b", 20);

	for (const type of ["text_end", "thinking_end", "toolcall_end"]) {
		clock.nowMs = 8000;
		await h.emit("message_update", {
			message: { role: "assistant", usage: { output: 20 } },
			assistantMessageEvent: { type },
		});
	}

	clock.nowMs = 120000;
	await h.messageEnd("stop", { output: 200 });
	assert.equal(h.tpsText(), "100 tok/s");
});

test("tok/s: 防尖峰与 500ms 边界", async (t) => {
	const clock = mockClock(t);
	const withBaseline = await createTpsHarness(t, clock);
	await withBaseline.runStream({ startMs: 1000, endMs: 3500, output: 100 });
	assert.equal(withBaseline.tpsText(), "40 tok/s");

	const fresh = await createTpsHarness(t, clock);
	assert.equal(fresh.tpsText(), "-");

	for (const h of [withBaseline, fresh]) {
		const expected = h === withBaseline ? "40 tok/s" : "-";

		// 单 delta：窗口为 0。
		await h.messageStart();
		await h.messageUpdate(5000, "text_delta", "only", 0);
		clock.nowMs = 5020;
		await h.messageEnd("stop", { output: 10000 });
		assert.equal(h.tpsText(), expected);

		// 两个非空 delta 同一时刻：窗口为 0。
		await h.messageStart();
		await h.messageUpdate(100000, "text_delta", "a", 0);
		await h.messageUpdate(100000, "text_delta", "b", 0);
		await h.messageEnd("stop", { output: 10000 });
		assert.equal(h.tpsText(), expected);

		// 亚阈值 499ms 不得触发尖峰。
		await h.messageStart();
		await h.messageUpdate(200000, "text_delta", "a", 0);
		await h.messageUpdate(200499, "text_delta", "b", 0);
		await h.messageEnd("stop", { output: 10000 });
		assert.equal(h.tpsText(), expected);
		assert.notEqual(h.tpsText(), "9999 tok/s");
	}

	await fresh.messageStart();
	await fresh.messageUpdate(300000, "text_delta", "a", 0);
	await fresh.messageUpdate(300500, "text_delta", "b", 0);
	await fresh.messageEnd("stop", { output: 50 });
	assert.equal(fresh.tpsText(), "100 tok/s");
});

test("tok/s: 连续多轮重置与 session_tree 清理", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	await h.messageStart();
	await h.messageUpdate(1000, "text_delta", "a", 0);
	await h.messageUpdate(11000, "text_delta", "b", 0);
	await h.messageEnd("stop", { output: 100 });
	assert.equal(h.tpsText(), "10 tok/s");

	await h.messageStart();
	await h.messageUpdate(20000, "text_delta", "a", 0);
	await h.messageUpdate(21000, "text_delta", "b", 0);
	await h.messageEnd("stop", { output: 50 });
	assert.equal(h.tpsText(), "50 tok/s");

	// 未闭合第 3 轮后直接开始第 4 轮，旧起点必须被 message_start 清除。
	await h.messageStart();
	await h.messageUpdate(30000, "text_delta", "a", 0);
	await h.messageUpdate(40000, "text_delta", "b", 0);

	await h.messageStart();
	clock.nowMs = 50000;
	await h.messageUpdate(51000, "text_delta", "only", 0);
	clock.nowMs = 52000;
	await h.messageEnd("stop", { output: 500 });
	assert.equal(h.tpsText(), "50 tok/s");

	await h.emit("session_tree", {});
	assert.equal(h.tpsText(), "-");

	await h.runStream({ startMs: 60000, endMs: 62000, output: 80 });
	assert.equal(h.tpsText(), "40 tok/s");
});

test("tok/s: clampTps 9999 上限保留", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	await h.messageStart();
	await h.messageUpdate(1000, "text_delta", "a", 0);
	await h.messageUpdate(1500, "text_delta", "b", 0);
	await h.messageEnd("stop", { output: 10000 });
	assert.equal(h.tpsText(), "9999 tok/s");
});

test("tok/s: 空 delta 与非内容事件不污染时间窗", async (t) => {
	const clock = mockClock(t);
	const h = await createTpsHarness(t, clock);

	clock.nowMs = 500;
	await h.messageStart();
	await h.emit("message_update", {
		message: { role: "assistant", usage: { output: 0 } },
		assistantMessageEvent: { type: "text_start" },
	});
	await h.messageUpdate(500, "toolcall_delta", "", 0);

	await h.messageUpdate(5000, "text_delta", "first", 0);
	await h.messageUpdate(7000, "toolcall_delta", "last", 0);

	clock.nowMs = 9000;
	await h.messageEnd("stop", { output: 100 });
	assert.equal(h.tpsText(), "50 tok/s");
});
