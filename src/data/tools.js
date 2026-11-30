// Single source of truth for the tools hosted under /tools.
// Each entry shows up automatically in the Nav "Tools" menu and in the /tools page switcher.
// To add a tool: append it here, map its id to a component in src/pages/ToolsPage.jsx,
// and add its tools.<key>.* strings (including tools.<key>.menu) to src/i18n/en.js and pt.js.
// If it needs a new route prefix, also check the rewrites in netlify.toml.
// The first tool is also what bare /tools shows.
const tools = [
  { id: "k8s-sizing", key: "k8s", path: "/tools/k8s-sizing" },
  { id: "k8s-policies", key: "policies", path: "/tools/k8s-policies" },
  { id: "gha-secure", key: "gha", path: "/tools/gha-secure" },
  { id: "iam-least-privilege", key: "iam", path: "/tools/iam-least-privilege" },
  { id: "aws-hidden-costs", key: "awsCosts", path: "/tools/aws-hidden-costs" },
];

export default tools;
