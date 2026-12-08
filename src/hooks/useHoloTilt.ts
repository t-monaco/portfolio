import { useCallback, useEffect, useRef, useState } from "react";

// Holo "rare card" tilt. Desktop follows the pointer over the card; phones
// follow device tilt. Writes CSS vars on the element (no React re-renders):
//   --rx / --ry  rotation in deg, --hx / --hy  light position in %, --ho  foil strength
type OrientationCtor = typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<"granted" | "denied">;
};

const MAX_X = 10; // deg, up/down
const MAX_Y = 14; // deg, left/right

const clamp = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, v));

function reducedMotion() {
    return (
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}

export function useHoloTilt<T extends HTMLElement = HTMLDivElement>() {
    const ref = useRef<T>(null);
    // iOS only exposes motion after a tap grants permission.
    const [needsPermission, setNeedsPermission] = useState(() => {
        if (typeof window === "undefined" || reducedMotion()) return false;
        if (!window.matchMedia("(pointer: coarse)").matches) return false;
        const Ctor = window.DeviceOrientationEvent as OrientationCtor | undefined;
        return typeof Ctor?.requestPermission === "function";
    });

    const apply = useCallback((px: number, py: number, active: boolean) => {
        const el = ref.current;
        if (!el) return;
        const s = el.style;
        s.setProperty("--rx", `${active ? (0.5 - py) * 2 * MAX_X : 0}deg`);
        s.setProperty("--ry", `${active ? (px - 0.5) * 2 * MAX_Y : 0}deg`);
        s.setProperty("--hx", `${px * 100}%`);
        s.setProperty("--hy", `${py * 100}%`);
        s.setProperty("--ho", active ? "0.55" : "0.2");
    }, []);

    // Pointer (desktop / trackpad)
    useEffect(() => {
        const el = ref.current;
        if (!el || reducedMotion()) return;
        const onMove = (e: PointerEvent) => {
            if (e.pointerType === "touch") return;
            const r = el.getBoundingClientRect();
            apply(
                clamp((e.clientX - r.left) / r.width, 0, 1),
                clamp((e.clientY - r.top) / r.height, 0, 1),
                true
            );
        };
        const onLeave = () => apply(0.5, 0.5, false);
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerleave", onLeave);
        return () => {
            el.removeEventListener("pointermove", onMove);
            el.removeEventListener("pointerleave", onLeave);
        };
    }, [apply]);

    // Device tilt (phones). Baseline = how the phone is held when tilt starts.
    useEffect(() => {
        if (needsPermission || reducedMotion()) return;
        if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return;
        let base: { b: number; g: number } | null = null;
        let frame = 0;
        const onOrient = (e: DeviceOrientationEvent) => {
            if (e.beta == null || e.gamma == null) return;
            if (!base) base = { b: e.beta, g: e.gamma };
            const db = clamp(e.beta - base.b, -20, 20);
            const dg = clamp(e.gamma - base.g, -20, 20);
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() =>
                apply(0.5 + dg / 40, 0.5 + db / 40, true)
            );
        };
        window.addEventListener("deviceorientation", onOrient);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("deviceorientation", onOrient);
        };
    }, [needsPermission, apply]);

    const enableTilt = useCallback(async () => {
        const Ctor = window.DeviceOrientationEvent as OrientationCtor | undefined;
        if (typeof Ctor?.requestPermission !== "function") return;
        try {
            const res = await Ctor.requestPermission();
            if (res === "granted") setNeedsPermission(false);
        } catch {
            // Denied or not from a user gesture: keep the static card.
        }
    }, []);

    return { ref, needsPermission, enableTilt };
}
