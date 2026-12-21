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

function render(width: number, statuses: ReadonlyMap<string, string>): string[] {
	return renderStatusLines(width, theme, statuses, leftParts, rightParts);
}

test("places rewind after git stats on the main line without duplicating it", () => {
	for (const rewind of [rewindOne, rewindMany]) {
		const lines = render(120, new Map([["rewind", rewind]]));
		assert.equal(lines.length, 1);
		assert.ok(lines[0].includes(`[+3 -2] · ${rewind}`));
		assert.equal(lines[0].split(rewind).length - 1, 1);
		assert.equal(visibleWidth(lines[0]), 120);
	}
});

test("preserves rewind printable whitespace and ANSI exactly", () => {
	const rewind = "\x1b[38;5;214m  ◆  1  checkpoint  \x1b[39m";
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes(`[+3 -2] · ${rewind}`));
	assert.equal(lines[0].split(rewind).length - 1, 1);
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

test("keeps rewind on one line without collapsing printable whitespace", () => {
	const rewind = "\x1b[38;5;214m◆  1\x1b[39m\ncheckpoint";
	const lines = render(120, new Map([["rewind", rewind]]));
	assert.equal(lines.length, 1);
	assert.ok(lines[0].includes("\x1b[38;5;214m◆  1\x1b[39m checkpoint"));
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
	assert.ok(lines[0].includes(`[+3 -2]${dim(" · ")}${rewindOne}`));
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
	assert.ok(lines[0].includes(rewindOne));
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
	const left = [...leftParts, rewindOne].join(" · ");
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
