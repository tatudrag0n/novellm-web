/** 貼り付け HTML の <ruby> を PM mark で扱える形へ変換する */
export function convertRubyTags(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  let changed = false;
  for (const ruby of Array.from(doc.querySelectorAll("ruby"))) {
    const rtText = ruby.querySelector("rt")?.textContent ?? "";
    const span = doc.createElement("span");
    span.setAttribute("data-ruby", rtText);
    const base = ruby.cloneNode(true) as HTMLElement;
    for (const rt of Array.from(base.querySelectorAll("rt, rp"))) rt.remove();
    span.innerHTML = base.innerHTML;
    ruby.replaceWith(span);
    changed = true;
  }
  return changed ? doc.body.innerHTML : html;
}
