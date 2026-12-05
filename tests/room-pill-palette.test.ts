/**
 * Tests of src/room-pill-palette.ts, ported with it from "Better Xiaomi
 * Vacuum Map Card" (test/room-pill-palette.test.ts at commit 567298f2,
 * MIT, Copyright (c) 2021 Piotr Machowski). Unchanged apart from the import
 * path; the last block tests this card's use of it (primarySurface).
 */
import { describe, expect, it } from "vitest";

import {
    contrastRatio,
    parseCssColor,
    relativeLuminance,
    resolveRoomPillPalette,
    WCAG_AA_TEXT_CONTRAST,
} from "../src/room-pill-palette";

/**
 * The selected-room pill must stay readable in every theme: its name against its background, and
 * the badge's glyph against the badge, at WCAG AA (4.5:1). The palette is resolved from the theme's
 * CSS custom properties; a pair that would fall short is corrected rather than shown.
 */

const HA_LIGHT = { background: "#ffffff", text: "#212121", badge: "#03a9f4" };
const HA_DARK = { background: "#1c1c1c", text: "#e1e1e1", badge: "#03a9f4" };

describe("contrastRatio", () => {
    it("matches the WCAG reference values", () => {
        expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
        expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBeCloseTo(1, 5);
        // #767676 on white is the classic 4.54:1 boundary colour.
        expect(contrastRatio([0x76, 0x76, 0x76], [255, 255, 255])).toBeCloseTo(4.54, 2);
    });
});

describe("parseCssColor", () => {
    it("reads the forms a computed custom property can take", () => {
        expect(parseCssColor("#fff")).toEqual([255, 255, 255]);
        expect(parseCssColor(" #03a9f4 ")).toEqual([3, 169, 244]);
        expect(parseCssColor("#03a9f4ff")).toEqual([3, 169, 244]);
        expect(parseCssColor("rgb(1, 2, 3)")).toEqual([1, 2, 3]);
        expect(parseCssColor("rgba(1, 2, 3, 0.5)")).toEqual([1, 2, 3]);
        expect(parseCssColor("rgb(1 2 3 / 50%)")).toEqual([1, 2, 3]);
        expect(parseCssColor("white")).toEqual([255, 255, 255]);
        expect(parseCssColor("black")).toEqual([0, 0, 0]);
    });

    it("returns undefined for what it cannot read", () => {
        for (const value of ["", "var(--x)", "hsl(1, 2%, 3%)", "#12", "transparent", "not-a-colour"]) {
            expect(parseCssColor(value), value).toBeUndefined();
        }
    });
});

function check(palette: ReturnType<typeof resolveRoomPillPalette>): void {
    expect(contrastRatio(palette.text, palette.background)).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
    expect(contrastRatio(palette.badgeText, palette.badge)).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
}

describe("resolveRoomPillPalette", () => {
    it("meets AA with Home Assistant's default light and dark themes", () => {
        for (const theme of [HA_LIGHT, HA_DARK]) {
            const palette = resolveRoomPillPalette(theme);
            check(palette);
            // The theme's own pair is kept when it is readable.
            expect(palette.background).toEqual(parseCssColor(theme.background));
            expect(palette.text).toEqual(parseCssColor(theme.text));
        }
    });

    it("keeps the pill light in a light theme and dark in a dark one", () => {
        // A dark pill on a light dashboard (and the reverse) looks like a mistake next to Home
        // Assistant's own tooltips and cards, however readable it is.
        expect(relativeLuminance(resolveRoomPillPalette(HA_LIGHT).background)).toBeGreaterThan(0.8);
        expect(relativeLuminance(resolveRoomPillPalette(HA_DARK).background)).toBeLessThan(0.1);
    });

    it("never draws dark on dark or light on light, whatever the theme or override says", () => {
        const pairs = [
            { background: "#1c1c1c", text: "#212121" },
            { background: "#ffffff", text: "#eeeeee" },
            { background: "#777777", text: "#888888" },
            { background: "#03a9f4", text: "#ffffff" },
        ];
        for (const pair of pairs) check(resolveRoomPillPalette({ ...pair, badge: "#03a9f4" }));
    });

    it("picks a readable badge glyph for every badge colour", () => {
        for (let r = 0; r <= 255; r += 51) {
            for (let g = 0; g <= 255; g += 51) {
                for (let b = 0; b <= 255; b += 51) {
                    const badge = `rgb(${r}, ${g}, ${b})`;
                    check(resolveRoomPillPalette({ ...HA_LIGHT, badge }));
                    check(resolveRoomPillPalette({ ...HA_LIGHT, badge, badgeText: "#ffffff" }));
                }
            }
        }
    });

    it("keeps an explicit badge glyph colour that is readable", () => {
        const palette = resolveRoomPillPalette({ ...HA_LIGHT, badge: "#1565c0", badgeText: "#ffffff" });
        expect(palette.badgeText).toEqual([255, 255, 255]);
    });

    it("falls back to readable defaults when a colour cannot be read", () => {
        const palette = resolveRoomPillPalette({ background: "", text: "var(--nope)", badge: "hsl(1,2%,3%)" });
        check(palette);
    });

    it("edges the pill with a hairline in its text colour", () => {
        // The pill is set apart from the map by a soft shadow and a hairline drawn from the text
        // colour at low opacity (src/model/map_objects/room.ts), not by a hard outline.
        for (const theme of [HA_LIGHT, HA_DARK]) {
            const palette = resolveRoomPillPalette(theme);
            expect(palette.ring).toEqual(palette.text);
        }
    });

    it("deepens a theme badge until a white glyph reads on it, keeping its hue", () => {
        // Home Assistant's #03a9f4 gives a white glyph only 2.8:1. The badge keeps its blue but is
        // darkened just enough for white to reach 4.5:1, as the vendor app's white check intends.
        const palette = resolveRoomPillPalette({ ...HA_LIGHT, badge: "#03a9f4" });
        expect(palette.badgeText).toEqual([255, 255, 255]);
        expect(contrastRatio(palette.badgeText, palette.badge)).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
        expect(contrastRatio(palette.badgeText, palette.badge)).toBeLessThan(5.2);
        const [r, g, b] = palette.badge;
        expect(b).toBeGreaterThan(g);
        expect(g).toBeGreaterThan(r);
        expect(b / g).toBeCloseTo(0xf4 / 0xa9, 1);
        // A badge that already reads with white is left as it is.
        expect(resolveRoomPillPalette({ ...HA_LIGHT, badge: "#1565c0" }).badge).toEqual([0x15, 0x65, 0xc0]);
    });

    it("rings the badge when it would not stand out from the pill", () => {
        expect(resolveRoomPillPalette({ ...HA_DARK, badge: "#03a9f4" }).badgeRing).toBe(false);
        // The deepened HA blue stands out from a light pill as well.
        expect(resolveRoomPillPalette({ ...HA_LIGHT, badge: "#03a9f4" }).badgeRing).toBe(false);
        expect(resolveRoomPillPalette({ ...HA_DARK, badge: "#2a2a2a" }).badgeRing).toBe(true);
    });
});

import { primarySurface, pillColours } from "../src/theme-contrast";

describe("primarySurface (Roomba+ Card, U34)", () => {
    const ratio = (p: { bg: string; fg: string }) => contrastRatio(parseCssColor(p.fg)!, parseCssColor(p.bg)!);
    it("HA's default theme: white stays, the blue is darkened until it reads", () => {
        const p = primarySurface("#03a9f4", "#ffffff");
        expect(p.fg).toBe("rgb(255, 255, 255)");
        expect(ratio(p)).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
        expect(contrastRatio([255, 255, 255], [3, 169, 244])).toBeLessThan(3);   // the problem it solves
    });
    it("a readable theme pair is kept as it is", () =>
        expect(primarySurface("#1565c0", "#ffffff")).toEqual({ bg: "rgb(21, 101, 192)", fg: "rgb(255, 255, 255)" }));
    it("a dark text on a light primary gets black or white, the surface stays", () => {
        const p = primarySurface("#fdd835", "#777777");
        expect(p.bg).toBe("rgb(253, 216, 53)");
        expect(ratio(p)).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
    });
    it("unreadable values fall back to HA's colours, readable", () =>
        expect(ratio(primarySurface("var(--x)", ""))).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST));
});

describe("pillColours (Roomba+ Card 3.2, X2)", () => {
    const rgb = (v: string) => parseCssColor(v)!;
    it("HA light: the name reads on the card, the number on a deepened blue badge", () => {
        const c = pillColours("#ffffff", "#212121", "#03a9f4");
        expect(contrastRatio(rgb(c["--rpc-pill-text"]), rgb(c["--rpc-pill-bg"]))).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
        expect(contrastRatio(rgb(c["--rpc-pill-badge-text"]), rgb(c["--rpc-pill-badge"]))).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
        expect(c["--rpc-pill-badge"]).not.toBe("rgb(3, 169, 244)");   // the theme blue is too light for white
    });
    it("a badge that blends into the pill body gets a ring", () => {
        expect(pillColours("#1c1c1c", "#e1e1e1", "#202020")["--rpc-pill-badge-ring"]).not.toBe("none");
        expect(pillColours("#ffffff", "#212121", "#03a9f4")["--rpc-pill-badge-ring"]).toBe("none");
    });
    it("unreadable theme values fall back to Home Assistant's defaults", () => {
        const c = pillColours("", "var(--x)", undefined);
        expect(c["--rpc-pill-bg"]).toBe("rgb(255, 255, 255)");
    });
});
