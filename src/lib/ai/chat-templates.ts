import type { UnitRow } from "@/lib/works/types";

export interface ChatTemplate {
  label: string;
  text: string;
}

export interface ChatTemplateSet {
  templates: ChatTemplate[];
  targetTitle: string | null;
}

/** Build suggestions from a real, titled unit instead of assuming a particular episode exists. */
export function getChatTemplates(units: readonly Pick<UnitRow, "kind" | "title" | "docExists">[]): ChatTemplateSet {
  const targetUnit = units.find(
    (unit) => unit.kind !== "volume" && unit.docExists && unit.title.trim().length >= 2,
  );
  const targetTitle = targetUnit?.title.trim() ?? null;
  const unitTemplates: ChatTemplate[] = targetTitle
    ? [
        { label: `「${targetTitle}」を校正`, text: `「${targetTitle}」を校正して` },
        { label: "設定と照合", text: `「${targetTitle}」を人物設定と照合して` },
        { label: "文章を整える", text: `「${targetTitle}」の空行を整えて` },
        { label: "続きを書く", text: `「${targetTitle}」の続きを、人物設定を守って書いて` },
      ]
    : [];

  return {
    targetTitle,
    templates: [
      ...unitTemplates,
      { label: "設定を確認", text: "現在の設定をまとめて" },
      { label: "設定に保存", text: "次の内容を設定に保存して:\n" },
      { label: "設定メモを整理", text: "次のメモを設定にまとめて:\n" },
    ],
  };
}

export function getChatPlaceholder(targetTitle: string | null): string {
  const proofreadExample = targetTitle
    ? `「${targetTitle}」を校正して`
    : "対象の話のタイトルを添えて校正して";
  return `例: ${proofreadExample} / このメモを設定にまとめて / 主人公の動機を整理したい`;
}
