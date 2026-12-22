import assert from "node:assert/strict";
import test from "node:test";
import { stripVTControlCharacters } from "node:util";
import { visibleWidth } from "@earendil-works/pi-tui";
import { renderStatusLines } from "../extensions/index.ts";

const theme = { fg: (_color: string, text: string) => text };
const leftParts = ["model (high)", "~/project/app", "main", "[+3 -2]"];
const rightParts = ["42 tok/s", "85%", "109k/1M (11%)"];
const rewindOne = "\x1b[38;5;214m◆ 1 checkpoint\x1b[39m";
const rewindMany = "\x1b[38;5;214m◆ 2 checkpoints\x1b[39m";
const rewindOneCp = "\x1b[38;5;214m1 cp\x1b[39m";
const rewindManyCp = "\x1b[38;5;214m2 cp\x1b[39m";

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

test("abbreviates checkpoint text while preserving its ANSI color codes", () => {
	const rewind = "\x1b[38;5;214m  ◆  1  checkpoint  \x1b[39m";
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${rewindOneCp}`));
	assert.equal(lines[0].split(rewindOneCp).length - 1, 1);
});

test("abbreviates checkpoint text inside OSC 8 hyperlinks", () => {
	const open = "\x1b]8;;https://example.com\x1b\\";
	const close = "\x1b]8;;\x1b\\";
	const rewind = `${open}◆ 2 checkpoints${close}`;
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${open}2 cp${close}`));
	assert.ok(!lines[0].includes("checkpoint"));
});

test("preserves rewind text when pi-tui cannot parse its terminal sequences", () => {
	const rewind = "\x9b38;5;214m◆ 1 checkpoint\x9b39m";
	assert.equal(stripVTControlCharacters(rewind), "◆ 1 checkpoint");
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${rewind}`));
	assert.equal(lines[0].split(rewind).length - 1, 1);
});

test("leaves non-matching rewind text and its ANSI codes unchanged", () => {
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
		assert.equal(lines.length, 1);
		assert.ok(lines[0].includes(`[+3 -2] · ${rewind}`));
		assert.equal(lines[0].split(rewind).length - 1, 1);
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
	const abbreviated = "\x1b[38;5;214m1\x1b[39m cp";
	assert.ok(lines[0].includes(`[+3 -2] · ${abbreviated}`));
	assert.ok(!lines[0].includes("\n"));
});

test("colors the rewind separator with theme dim output", () => {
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
	assert.ok(lines[0].includes(`[+3 -2]${dim(" · ")}${rewindOneCp}`));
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

test("keeps other extension statuses sorted and sanitized on the second line", () => {
	const lines = render(
		120,
		new Map([
			["zeta", " zeta\t  status "],
			["rewind", rewindOne],
			["alpha", "  alpha   \n  status  "],
		]),
	);
	assert.equal(lines.length, 2);
	assert.ok(lines[0].includes(rewindOneCp));
	assert.equal(lines[1], "alpha status zeta status");
	assert.ok(!lines[1].includes("checkpoint"));
});

test("truncates an overlong left side without leaking right-side content", () => {
	const lines = render(24, new Map([["rewind", rewindMany]]));
	assert.equal(lines.length, 1);
	assert.ok(visibleWidth(lines[0]) <= 24);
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
