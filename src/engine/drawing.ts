const MAX_DRAWING_CHARS = 200_000;
// Anything in a drawing that is more than shapes: code, a way out to another address or file, an embedded page.
const NOT_A_DRAWING = /<\s*(script|foreignObject|iframe|embed|object|audio|video|image|a|set|link|meta)\b|<!|<\?|\bon[a-z]+\s*=|javascript:|data:|@import|(?:xlink:)?href\s*=\s*["']?(?!#)|url\(\s*["']?(?!#)/i;

/** The drawing as a file's text, or null when it is not only a drawing. */
export function safeDrawing(svg: string): string | null {
  // Only up to the last -->: past it, each comment left open was read to the end again.
  const end = svg.lastIndexOf("-->") + 3;
  svg = svg.slice(0, end).replace(/<!--[\s\S]*?-->/g, "") + svg.slice(end);
  if (svg.length > MAX_DRAWING_CHARS || NOT_A_DRAWING.test(svg)) return null;
  return /^<svg\b[^>]*\bxmlns=/.test(svg) ? svg : svg.replace(/^<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
}
