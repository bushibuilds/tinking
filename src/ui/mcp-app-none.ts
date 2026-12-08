// Site build: no MCP host surrounds the page. Stands in for @modelcontextprotocol/ext-apps,
// so the MCP App code and its dependencies stay out of the bundle.
export class App {
  constructor(..._args: unknown[]) {
    throw new Error("No MCP host in the site build");
  }
}
export const applyDocumentTheme = (..._args: unknown[]): void => {};
export const applyHostStyleVariables = (..._args: unknown[]): void => {};
