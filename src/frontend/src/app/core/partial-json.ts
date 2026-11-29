/**
 * A JSON text still arriving, closed as well as it can be: open strings and brackets are ended, a key or a value cut in
 * half is dropped. Null when nothing of it can be read yet.
 */
export function partialJson(text: string): unknown {
  let s = text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  s = s.slice(start);
  for (let tries = 0; tries < 8 && s; tries++) {
    const { closers, cut, inString, escaped } = scan(s);
    const body = inString ? (escaped ? s.slice(0, -1) : s.replace(/\\u[0-9a-fA-F]{0,3}$/, '')) + '"' : s.replace(/[,\s]+$/, '');
    try {
      return JSON.parse(body + closers);
    } catch {
      if (cut < 1) return null;
      s = s.slice(0, cut);
    }
  }
  return null;
}

/** What is open at the end, and the last place where the text can be cut. */
function scan(s: string): { closers: string; cut: number; inString: boolean; escaped: boolean } {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let cut = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{' || c === '[') {
      stack.push(c === '{' ? '}' : ']');
      if (i + 1 < s.length) cut = i + 1;
    } else if (c === '}' || c === ']') stack.pop();
    else if (c === ',') cut = i;
  }
  return { closers: stack.reverse().join(''), cut, inString, escaped };
}
