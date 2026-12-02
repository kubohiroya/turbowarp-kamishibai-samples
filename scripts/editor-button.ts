export function editorProjectUrl(projectUrl: string): string {
  const editor = new URL(
    "https://kubohiroya.github.io/turbowarp-plus-editor/editor.html",
  );
  editor.searchParams.set("lang", "ja");
  editor.searchParams.set("twPlusYamlEditor", "1");
  editor.searchParams.set("project_url", projectUrl);
  return editor.href;
}
