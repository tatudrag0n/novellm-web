"use client";

import { useEffect } from "react";

/**
 * [data-reveal] 要素が画面に入ったら is-revealed を付けて1回だけフェードインさせる。
 * 初期状態を隠すのは html.motion-ready のときだけ（layout の inline script が付与）。
 * 観測が始まったら html に motion-observed を付け、inline script 側の
 * フォールバック（一定時間で全表示）が誤発動しないようにする。
 */
export function RevealObserver() {
  useEffect(() => {
    document.documentElement.classList.add("motion-observed");
    const targets = document.querySelectorAll<HTMLElement>(
      "[data-reveal]:not(.is-revealed)",
    );
    if (targets.length === 0) return;
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      targets.forEach((el) => el.classList.add("is-revealed"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return null;
}
