import type { Building } from "../model/wood";
import { aboutFeet, fullDate, kind } from "./words";

// The page only drafts this. A person sends it, to someone they choose.
export function draft(b: Building, checkedOn: string): string {
  const permit = b.open
    ? ` The city had not issued the permit when I checked on ${fullDate(checkedOn)}, so there may still be time to save the wood.`
    : "";
  const what = b.floors ? `a ${b.floors}-floor ${kind(b)}` : `${/^[aeiou]/.test(kind(b)) ? "an" : "a"} ${kind(b)}`;
  return `Subject: Old timber at ${b.address}, filed for demolition on ${fullDate(b.filed)}

Hello,

A full demolition was filed for ${b.address}, ${b.borough}, on ${fullDate(b.filed)}.${permit}

City records show ${what} built in ${b.year}. We estimate about ${aboutFeet(b.boardFeet)} board feet of old timber, or ${b.trees} trees. A crew would likely save ${b.treesLow} to ${b.treesHigh} trees' worth. This comes from public records. Nobody on our side has been inside.

Would you want to look at it? The filing number is ${b.id}.

Thank you,
[Your name]`;
}

// Opens the person's own mail app with the recipient left empty.
export function mailLink(text: string): string {
  const [first = "", ...rest] = text.split("\n");
  const hasSubject = /^subject:/i.test(first);
  const subject = hasSubject ? first.replace(/^subject:\s*/i, "") : "";
  const body = (hasSubject ? rest.join("\n") : text).trim().replace(/\n/g, "\r\n");
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
