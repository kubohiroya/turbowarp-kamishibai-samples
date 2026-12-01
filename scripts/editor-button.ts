export function editorProjectUrl(projectUrl: string): string {
  const editor = new URL(
    "https://kubohiroya.github.io/turbowarp-plus-editor/editor.html",
  );
  editor.searchParams.set("lang", "ja");
  editor.searchParams.set("twPlusYamlEditor", "1");
  editor.searchParams.set("project_url", projectUrl);
  return editor.href;
}

/** Render the shared TurboWarp-Plus-Editor button without replacing the native site header. */
export function renderEditorButton(
  projectUrl: string,
  label = "TurboWarp-Plus-Editorで編集",
): string {
  const text = label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return `<a class="twpe-edit-button" href="${editorProjectUrl(projectUrl).replaceAll("&", "&amp;")}" target="_blank" rel="noopener noreferrer"><img src="https://kubohiroya.github.io/turbowarp-plus-editor/assets/icon.svg" width="32" height="32" alt="" aria-hidden="true">${text}</a>`;
}
