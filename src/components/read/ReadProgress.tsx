"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const keyOf = (workId: string) => `novellm-read-${workId}`;

/** 読んでいる話を端末に覚える（しおり自動保存） */
export function SaveReadPosition({ workId, unitId }: { workId: string; unitId: string }) {
  useEffect(() => {
    try {
      window.localStorage.setItem(keyOf(workId), unitId);
    } catch {
      // 保存できなくても読書は続けられる
    }
  }, [workId, unitId]);
  return null;
}

/** 作品ページに「続きから読む」を出す */
export function ContinueReading({ slug, workId }: { slug: string; workId: string }) {
  const [unitId, setUnitId] = useState<string | null>(null);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(keyOf(workId));
    } catch {
      saved = null;
    }
    void Promise.resolve().then(() => setUnitId(saved));
  }, [workId]);
  if (!unitId) return null;
  return (
    <Link
      href={`/read/${slug}/${unitId}`}
      className="mt-4 inline-block bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
    >
      しおりの続きから読む →
    </Link>
  );
}
